import { loadState, saveState, uid } from '../shared/storage.js';

const api = globalThis.browser || globalThis.chrome;

const THEME_TO_CONTAINER_COLOR = {
  'midnight-indigo': 'purple',
  'warm-terracotta': 'orange',
  'forest-sage': 'green',
  'rose-quartz': 'pink',
  'ocean-slate': 'blue',
  'paper-light': 'turquoise'
};

// Clicking toolbar icon toggles Firefox's native Left Sidebar.
api.action.onClicked.addListener(() => {
  api.sidebarAction?.toggle?.();
});

// ---------------------------------------------------------------------------
// Firefox Container-Isolated Spaces (contextualIdentities + tabs.hide/show)
// ---------------------------------------------------------------------------
export async function ensureSpaceContainers(state) {
  if (!api.contextualIdentities) return state;
  let existing = [];
  try {
    existing = await api.contextualIdentities.query({});
  } catch {
    return state;
  }

  let changed = false;
  for (const space of state.spaces) {
    const color = THEME_TO_CONTAINER_COLOR[space.themeId] || 'purple';
    let match = space.cookieStoreId
      ? existing.find((c) => c.cookieStoreId === space.cookieStoreId)
      : null;

    if (!match) {
      const targetName = `Arcfy: ${space.name}`;
      const legacyName = `Arc: ${space.name}`;
      match = existing.find((c) => c.name === targetName || c.name === legacyName);
    }

    if (!match) {
      try {
        match = await api.contextualIdentities.create({
          name: `Arcfy: ${space.name}`,
          color,
          icon: 'circle'
        });
        existing.push(match);
      } catch {
        match = null;
      }
    } else if (match.name !== `Arcfy: ${space.name}` || match.color !== color) {
      api.contextualIdentities
        .update(match.cookieStoreId, { name: `Arcfy: ${space.name}`, color })
        .catch(() => {});
    }

    if (match && space.cookieStoreId !== match.cookieStoreId) {
      space.cookieStoreId = match.cookieStoreId;
      changed = true;
    }
  }

  if (changed) {
    await saveState(state);
  }
  return state;
}

// Switch active Space, show its tabs, hide other Spaces' tabs, and focus a tab in the Space's container.
async function activateSpace(spaceId, { openBlankIfEmpty = true } = {}) {
  const state = await ensureSpaceContainers(await loadState());
  const target = state.spaces.find((s) => s.id === spaceId) || state.spaces[0];
  if (!target) return { ok: false };

  state.activeSpaceId = target.id;
  await saveState(state);

  const tabs = await api.tabs.query({ currentWindow: true });
  const spaceByCookieStore = new Map(
    state.spaces.filter((s) => s.cookieStoreId).map((s) => [s.cookieStoreId, s])
  );

  // Sync tab ownership by container first, then fallback to saved tabIds.
  const targetTabIds = [];
  const otherTabIds = [];

  for (const tab of tabs) {
    if (!tab.id) continue;
    const ownerByContainer = spaceByCookieStore.get(tab.cookieStoreId);
    const isTarget = ownerByContainer
      ? ownerByContainer.id === target.id
      : target.tabIds.includes(tab.id);

    if (isTarget) {
      targetTabIds.push(tab.id);
      if (!target.tabIds.includes(tab.id)) target.tabIds.push(tab.id);
    } else {
      otherTabIds.push(tab.id);
    }
  }

  // Ensure target space tabs are visible first.
  if (targetTabIds.length > 0 && api.tabs.show) {
    await api.tabs.show(targetTabIds).catch(() => {});
  }

  // Focus an existing tab in target Space, or create a new tab inside its isolated container!
  let focusedTabId = targetTabIds[0] ?? null;
  if (focusedTabId) {
    await api.tabs.update(focusedTabId, { active: true }).catch(() => {});
  } else if (openBlankIfEmpty) {
    const createOpts = {};
    if (target.cookieStoreId) createOpts.cookieStoreId = target.cookieStoreId;
    const created = await api.tabs.create(createOpts).catch(() => null);
    if (created?.id) {
      focusedTabId = created.id;
      if (!target.tabIds.includes(created.id)) {
        target.tabIds.push(created.id);
        await saveState(state);
      }
    }
  }

  // Hide all other Spaces' non-pinned, non-active tabs so Firefox's tab bar shows ONLY the active Space!
  if (otherTabIds.length > 0 && api.tabs.hide) {
    const hideable = otherTabIds.filter((id) => {
      if (id === focusedTabId) return false;
      const t = tabs.find((x) => x.id === id);
      return t && !t.pinned;
    });
    if (hideable.length > 0) {
      await api.tabs.hide(hideable).catch(() => {});
    }
  }

  return { ok: true, spaceId: target.id };
}

async function switchSpaceByDelta(delta) {
  const state = await loadState();
  if (!state.spaces?.length) return;
  const curIdx = Math.max(
    0,
    state.spaces.findIndex((s) => s.id === state.activeSpaceId)
  );
  const nextIdx = Math.max(0, Math.min(state.spaces.length - 1, curIdx + delta));
  if (nextIdx === curIdx) return;
  await activateSpace(state.spaces[nextIdx].id);
}

// ---------------------------------------------------------------------------
// Live Easel Framing Rules & Cookie Shim
// ---------------------------------------------------------------------------
const LIVE_CAPTURE_RULE_ID = 9001;
const liveFrameTabIds = new Set();

// Synchronous Firefox webRequestBlocking header stripper (strictly scoped to open Easel & Split View tabs).
// Firefox's DNR modifyHeaders with tabIds can miss moz-extension:// subframes; webRequestBlocking is 100% reliable.
if (api.webRequest?.onHeadersReceived) {
  const STRIP_HEADERS_RE =
    /^(x-frame-options|frame-options|content-security-policy|content-security-policy-report-only|x-content-security-policy|x-webkit-csp|cross-origin-embedder-policy|cross-origin-opener-policy|cross-origin-resource-policy)$/i;
  const easelPrefix = api.runtime.getURL('src/easel/easel.html');
  const splitPrefix = api.runtime.getURL('src/split/split.html');
  const isArcfyUrl = (u) => Boolean(u && (u.startsWith(easelPrefix) || u.startsWith(splitPrefix)));
  api.webRequest.onHeadersReceived.addListener(
    (details) => {
      const fromArcfyPage =
        isArcfyUrl(details.documentUrl) ||
        isArcfyUrl(details.originUrl) ||
        (Array.isArray(details.frameAncestors) && details.frameAncestors.some((a) => isArcfyUrl(a.url)));
      if (fromArcfyPage && typeof details.tabId === 'number') {
        liveFrameTabIds.add(details.tabId);
      }
      if (!fromArcfyPage && !liveFrameTabIds.has(details.tabId)) return;
      const responseHeaders = (details.responseHeaders || []).filter(
        (h) => !STRIP_HEADERS_RE.test(h.name)
      );
      return { responseHeaders };
    },
    { urls: ['<all_urls>'], types: ['sub_frame'] },
    ['blocking', 'responseHeaders']
  );
}

async function syncLiveCaptureRules(extraTabId = null) {
  try {
    const easelPrefix = api.runtime.getURL('src/easel/easel.html');
    const splitPrefix = api.runtime.getURL('src/split/split.html');
    // Firefox rejects moz-extension:// match patterns in tabs.query({ url }), so query all tabs and filter in JS
    const allTabs = await api.tabs.query({});
    liveFrameTabIds.clear();
    for (const t of allTabs) {
      if (
        typeof t.id === 'number' &&
        t.url &&
        (t.url.startsWith(easelPrefix) || t.url.startsWith(splitPrefix))
      ) {
        liveFrameTabIds.add(t.id);
      }
    }
    if (typeof extraTabId === 'number') liveFrameTabIds.add(extraTabId);
    const tabIds = [...liveFrameTabIds];

    if (!api.declarativeNetRequest?.updateSessionRules) return;

    const addRules =
      tabIds.length > 0
        ? [
            {
              id: LIVE_CAPTURE_RULE_ID,
              priority: 1,
              action: {
                type: 'modifyHeaders',
                responseHeaders: [
                  { header: 'x-frame-options', operation: 'remove' },
                  { header: 'frame-options', operation: 'remove' },
                  { header: 'content-security-policy', operation: 'remove' },
                  { header: 'content-security-policy-report-only', operation: 'remove' },
                  { header: 'x-content-security-policy', operation: 'remove' },
                  { header: 'x-webkit-csp', operation: 'remove' },
                  { header: 'cross-origin-embedder-policy', operation: 'remove' },
                  { header: 'cross-origin-opener-policy', operation: 'remove' },
                  { header: 'cross-origin-resource-policy', operation: 'remove' }
                ]
              },
              condition: {
                urlFilter: '*',
                tabIds,
                resourceTypes: ['sub_frame']
              }
            }
          ]
        : [];

    await api.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [LIVE_CAPTURE_RULE_ID],
      addRules
    });
  } catch {
    // Ignore if unavailable
  }
}

const FRAME_COMPAT_SCRIPT_ID = 'arc-easel-frame-compat';
async function ensureFrameCompatScript() {
  if (!api.scripting?.registerContentScripts) return;
  try {
    const existing = await api.scripting.getRegisteredContentScripts({
      ids: [FRAME_COMPAT_SCRIPT_ID]
    });
    if (existing.length > 0) return;
    await api.scripting.registerContentScripts([
      {
        id: FRAME_COMPAT_SCRIPT_ID,
        matches: ['<all_urls>'],
        allFrames: true,
        runAt: 'document_start',
        world: 'MAIN',
        js: ['src/content/easel-frame-compat.js']
      }
    ]);
  } catch {
    // Ignore if already registered
  }
}

async function initBackground() {
  api.runtime
    .setUninstallURL?.('https://github.com/matheusmos929/arcfy#uninstalling-the-firefox-theme')
    ?.catch?.(() => {});
  const state = await loadState();
  await ensureSpaceContainers(state);
  await syncLiveCaptureRules();
  await ensureFrameCompatScript();
}

initBackground();
api.runtime.onInstalled.addListener(async (details) => {
  await initBackground();
  if (details?.reason === 'install') {
    const { arcFirefoxSetupSeen } = await api.storage.local.get('arcFirefoxSetupSeen');
    if (!arcFirefoxSetupSeen) {
      api.tabs.create({ url: api.runtime.getURL('src/setup/setup.html') }).catch(() => {});
    }
  }
});
api.runtime.onStartup.addListener(initBackground);

// Track newly created tabs under their Container's Space (or active Space).
api.tabs.onCreated.addListener(async (tab) => {
  if (!tab.id) return;
  const state = await loadState();
  const byContainer = state.spaces.find(
    (s) => s.cookieStoreId && s.cookieStoreId === tab.cookieStoreId
  );
  const owner =
    byContainer ||
    state.spaces.find((s) => s.id === state.activeSpaceId) ||
    state.spaces[0];
  if (!owner) return;

  const alreadyAssigned = state.spaces.some((s) => s.tabIds.includes(tab.id));
  if (!alreadyAssigned) {
    owner.tabIds.push(tab.id);
    await saveState(state);
  }
});

api.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
  syncLiveCaptureRules();
  const state = await loadState();
  let changed = false;
  for (const space of state.spaces) {
    const idx = space.tabIds.indexOf(tabId);
    if (idx !== -1) {
      space.tabIds.splice(idx, 1);
      changed = true;
    }
  }
  if (changed) {
    await saveState(state);
  }
  // Keep a fresh New Tab in the active Space if the last visible tab was closed (e.g. via Cmd+W)
  if (!removeInfo?.isWindowClosing && typeof removeInfo?.windowId === 'number') {
    try {
      const winTabs = await api.tabs.query({ windowId: removeInfo.windowId });
      const visible = winTabs.filter((t) => !t.hidden);
      if (winTabs.length > 0 && visible.length === 0) {
        const activeSpace = state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];
        const opts = { windowId: removeInfo.windowId, active: true };
        if (activeSpace?.cookieStoreId) opts.cookieStoreId = activeSpace.cookieStoreId;
        await api.tabs.create(opts);
      }
    } catch {
      // Ignore if window already closed
    }
  }
});

// Keyboard shortcuts
api.commands.onCommand.addListener(async (command) => {
  if (command === 'prev-space') {
    await switchSpaceByDelta(-1);
  } else if (command === 'next-space') {
    await switchSpaceByDelta(1);
  } else if (command === 'open-command-bar') {
    api.runtime.sendMessage({ type: 'ARC_OPEN_COMMANDBAR' }).catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// Live Web Capture Helpers
// ---------------------------------------------------------------------------
async function startCaptureOnTab(tabId, targetEaselId = null) {
  try {
    await api.scripting.executeScript({
      target: { tabId },
      files: ['src/content/capture-overlay.js']
    });
    await api.tabs.sendMessage(tabId, {
      type: 'ARC_START_CAPTURE',
      targetEaselId
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Cannot capture this page' };
  }
}

async function cropDataUrl(dataUrl, rect, dpr, overlayDataUrl = null) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);

  const scale = dpr || 1;
  const sx = Math.max(0, Math.round(rect.x * scale));
  const sy = Math.max(0, Math.round(rect.y * scale));
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(rect.width * scale)));
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(rect.height * scale)));

  const canvas = new OffscreenCanvas(sw, sh);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();

  if (overlayDataUrl) {
    try {
      const ovRes = await fetch(overlayDataUrl);
      const ovBlob = await ovRes.blob();
      const ovBitmap = await createImageBitmap(ovBlob);
      ctx.drawImage(ovBitmap, 0, 0, sw, sh);
      ovBitmap.close();
    } catch {
      // Ignore overlay decode error
    }
  }

  const outBlob = await canvas.convertToBlob({ type: 'image/png' });
  const buf = await outBlob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function refreshLiveCapture(easelId, itemId) {
  const state = await loadState();
  const easel = state.easels?.[easelId];
  const item = easel?.items?.find((i) => i.id === itemId);
  if (!item || !item.sourceUrl) {
    return { ok: false, error: 'Capture source not found' };
  }

  let tempWin = null;
  try {
    const vpW = item.viewportWidth || 1280;
    const vpH = item.viewportHeight || 800;
    tempWin = await api.windows.create({
      url: item.sourceUrl,
      type: 'popup',
      width: vpW,
      height: vpH,
      focused: false
    });
    const tabId = tempWin.tabs?.[0]?.id;
    if (!tabId) throw new Error('Failed to open capture window');

    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        api.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 12000);
      function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          clearTimeout(timeout);
          api.tabs.onUpdated.removeListener(listener);
          setTimeout(resolve, 600);
        }
      }
      api.tabs.onUpdated.addListener(listener);
    });

    if (item.scrollX || item.scrollY) {
      await api.scripting
        .executeScript({
          target: { tabId },
          func: (x, y) => window.scrollTo(x, y),
          args: [item.scrollX || 0, item.scrollY || 0]
        })
        .catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
    }

    const dprRes = await api.scripting
      .executeScript({
        target: { tabId },
        func: () => window.devicePixelRatio || 1
      })
      .catch(() => [{ result: 1 }]);
    const dpr = dprRes?.[0]?.result || 1;

    const fullDataUrl = await api.tabs.captureVisibleTab(tempWin.id, { format: 'png' });
    const cropped = await cropDataUrl(fullDataUrl, item.cropRect, dpr);

    item.imageData = cropped;
    item.capturedAt = Date.now();
    easel.updatedAt = Date.now();
    await saveState(state);

    return { ok: true, imageData: cropped, capturedAt: item.capturedAt };
  } catch (err) {
    return { ok: false, error: err?.message || 'Refresh failed' };
  } finally {
    if (tempWin?.id) {
      api.windows.remove(tempWin.id).catch(() => {});
    }
  }
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'ARC_ENSURE_CONTAINERS') {
      const state = await loadState();
      await ensureSpaceContainers(state);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'ARC_SWITCH_SPACE') {
      const res = await activateSpace(msg.spaceId, {
        openBlankIfEmpty: msg.openBlankIfEmpty !== false
      });
      sendResponse(res);
      return;
    }

    if (msg.type === 'ARC_REGISTER_EASEL_TAB') {
      await Promise.all([syncLiveCaptureRules(), ensureFrameCompatScript()]);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'ARC_OPEN_BOOSTS') {
      const [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        sendResponse({ ok: false, error: 'No active tab' });
        return;
      }
      try {
        await api.scripting.executeScript({
          target: { tabId: activeTab.id },
          files: ['src/content/boost-runtime.js', 'src/content/boost-editor.js']
        });
        await api.tabs.sendMessage(activeTab.id, { type: 'ARC_TOGGLE_BOOST_EDITOR' });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Cannot boost this page' });
      }
      return;
    }

    if (msg.type === 'ARC_TRIGGER_CAPTURE') {
      const [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        sendResponse({ ok: false, error: 'No active tab' });
        return;
      }
      const res = await startCaptureOnTab(activeTab.id, msg.targetEaselId || null);
      sendResponse(res);
      return;
    }

    if (msg.type === 'ARC_LIST_EASELS') {
      const state = await loadState();
      const activeSpace =
        state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];
      const all = Object.values(state.easels || {});
      const inSpace = all
        .filter((e) => e.spaceId === activeSpace?.id)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const others = all
        .filter((e) => e.spaceId !== activeSpace?.id)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      sendResponse({
        ok: true,
        easels: [...inSpace, ...others].map((e) => ({ id: e.id, title: e.title }))
      });
      return;
    }

    if (msg.type === 'ARC_CAPTURE_ACTION' || msg.type === 'ARC_CAPTURE_REGION') {
      const tab = sender.tab;
      if (!tab?.windowId) {
        sendResponse({ ok: false, error: 'Missing sender tab' });
        return;
      }
      const fullDataUrl = await api.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const cropped = await cropDataUrl(fullDataUrl, msg.rect, msg.dpr, msg.overlayDataUrl || null);

      const action = msg.action || 'easel';
      if (action === 'copy' || action === 'save') {
        sendResponse({ ok: true, dataUrl: cropped });
        return;
      }

      const state = await loadState();
      const activeSpace =
        state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];

      let easelId = msg.targetEaselId;
      const forceNew = easelId === '__new__';
      if (forceNew || !easelId || !state.easels[easelId]) {
        const spaceEasels = Object.values(state.easels || {})
          .filter((e) => e.spaceId === activeSpace.id)
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        if (!forceNew && spaceEasels.length > 0) {
          easelId = spaceEasels[0].id;
        } else {
          easelId = uid('easel');
          const num = spaceEasels.length + 1;
          state.easels[easelId] = {
            id: easelId,
            title: `${activeSpace.name} Easel ${num}`,
            spaceId: activeSpace.id,
            background: '#161722',
            grid: true,
            updatedAt: Date.now(),
            items: [],
            strokes: []
          };
          activeSpace.pinned.push({
            id: uid('pin'),
            type: 'easel',
            easelId,
            title: state.easels[easelId].title
          });
        }
      }

      const easel = state.easels[easelId];
      const offset = (easel.items.length % 6) * 28;
      const cardW = Math.max(200, Math.min(560, Math.round(msg.rect.width)));
      const aspect = msg.rect.height / Math.max(1, msg.rect.width);
      const cardH = Math.max(100, Math.round(cardW * aspect));

      easel.items.push({
        id: uid('cap'),
        type: 'capture',
        live: !msg.overlayDataUrl,
        x: 140 + offset,
        y: 120 + offset,
        w: cardW,
        h: cardH,
        title: tab.title || new URL(tab.url).hostname,
        sourceUrl: tab.url,
        cropRect: msg.rect,
        scrollX: msg.scrollX || 0,
        scrollY: msg.scrollY || 0,
        viewportWidth: msg.viewportWidth || 1280,
        viewportHeight: msg.viewportHeight || 800,
        imageData: cropped,
        capturedAt: Date.now()
      });
      easel.updatedAt = Date.now();
      await saveState(state);

      const easelUrl = api.runtime.getURL(`src/easel/easel.html?id=${encodeURIComponent(easelId)}`);
      const existing = await api.tabs.query({ url: easelUrl });
      if (existing.length > 0) {
        await api.tabs.update(existing[0].id, { active: true });
      } else {
        await api.tabs.create({ url: easelUrl });
      }

      sendResponse({ ok: true, easelId });
      return;
    }

    if (msg.type === 'ARC_SYNC_LIVE_RULES') {
      await syncLiveCaptureRules(sender?.tab?.id ?? null);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'ARC_REFRESH_CAPTURE') {
      const res = await refreshLiveCapture(msg.easelId, msg.itemId);
      sendResponse(res);
      return;
    }

    if (msg.type === 'ARC_OPEN_PEEK') {
      await api.windows.create({
        url: msg.url,
        type: 'popup',
        width: 960,
        height: 700
      });
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false, error: 'Unknown message type' });
  })();
  return true;
});

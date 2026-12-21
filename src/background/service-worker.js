import { loadState, saveState, uid } from '../shared/storage.js';

// Open side panel automatically when the toolbar icon is clicked.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {});

// Allow live cropped iframes ONLY inside open Arcfy Easel tabs.
const LIVE_CAPTURE_RULE_ID = 9001;
async function syncLiveCaptureRules(extraTabId = null) {
  try {
    const easelPrefix = chrome.runtime.getURL('src/easel/easel.html');
    const splitPrefix = chrome.runtime.getURL('src/split/split.html');
    const [easelTabs, splitTabs] = await Promise.all([
      chrome.tabs.query({ url: `${easelPrefix}*` }),
      chrome.tabs.query({ url: `${splitPrefix}*` })
    ]);
    const tabIdSet = new Set(
      [...easelTabs, ...splitTabs]
        .map((t) => t.id)
        .filter((id) => typeof id === 'number')
    );
    if (typeof extraTabId === 'number') tabIdSet.add(extraTabId);
    const tabIds = [...tabIdSet];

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

    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [LIVE_CAPTURE_RULE_ID],
      addRules
    });
  } catch {
    // Ignore if API unavailable
  }
}

// Register MAIN-world cookie compatibility shim for live Easel iframes.
const FRAME_COMPAT_SCRIPT_ID = 'arc-easel-frame-compat';
async function ensureFrameCompatScript() {
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({
      ids: [FRAME_COMPAT_SCRIPT_ID]
    });
    if (existing.length > 0) return;
    await chrome.scripting.registerContentScripts([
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
    // Ignore if already registered or unavailable
  }
}

async function injectLeftSidebarIntoOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    for (const tab of tabs) {
      if (!tab.id || !tab.url) continue;
      if (/^https?:\/\//i.test(tab.url)) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['src/content/left-sidebar.js'] })
          .catch(() => {});
      }
    }
  } catch {
    // Ignore
  }
}

syncLiveCaptureRules();
ensureFrameCompatScript();
chrome.runtime.onInstalled.addListener(() => {
  syncLiveCaptureRules();
  ensureFrameCompatScript();
  injectLeftSidebarIntoOpenTabs();
});
chrome.runtime.onStartup.addListener(() => {
  syncLiveCaptureRules();
  ensureFrameCompatScript();
});

// Keep track of which Space owns newly created tabs.
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab.id) return;
  const state = await loadState();
  const activeSpace =
    state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];
  if (!activeSpace) return;

  // Don't duplicate if already assigned to any space.
  const alreadyAssigned = state.spaces.some((s) => s.tabIds.includes(tab.id));
  if (!alreadyAssigned) {
    activeSpace.tabIds.push(tab.id);
    await saveState(state);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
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
});

async function switchSpaceByDelta(delta) {
  const state = await loadState();
  if (!state.spaces?.length) return;
  const curIdx = Math.max(
    0,
    state.spaces.findIndex((s) => s.id === state.activeSpaceId)
  );
  const nextIdx = Math.max(0, Math.min(state.spaces.length - 1, curIdx + delta));
  if (nextIdx === curIdx) return;

  const target = state.spaces[nextIdx];
  state.activeSpaceId = target.id;
  await saveState(state);

  const tabs = await chrome.tabs.query({ currentWindow: true });
  const liveIds = new Set(tabs.map((t) => t.id));
  const firstLiveTab = target.tabIds.find((id) => liveIds.has(id));
  if (firstLiveTab) {
    chrome.tabs.update(firstLiveTab, { active: true }).catch(() => {});
  }
}

// Keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'prev-space') {
    await switchSpaceByDelta(-1);
    return;
  }
  if (command === 'next-space') {
    await switchSpaceByDelta(1);
    return;
  }
  if (command === 'toggle-left-sidebar') {
    const { arcLeftSidebar } = await chrome.storage.local.get('arcLeftSidebar');
    const current = { enabled: true, pinned: false, width: 268, ...(arcLeftSidebar || {}) };
    current.enabled = true;
    current.pinned = !current.pinned;
    await chrome.storage.local.set({ arcLeftSidebar: current });
    await injectLeftSidebarIntoOpenTabs();
    return;
  }
});

async function startCaptureOnTab(tabId, targetEaselId = null) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['src/content/capture-overlay.js']
    });
    await chrome.tabs.sendMessage(tabId, {
      type: 'ARC_START_CAPTURE',
      targetEaselId
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Cannot capture this page' };
  }
}

// Crop a captured dataUrl in the service worker using OffscreenCanvas + createImageBitmap.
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

// Refresh a Live Capture card by opening a temporary off-screen/background window or hidden tab,
// scrolling to its saved scroll position, capturing, cropping, and closing it.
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
    tempWin = await chrome.windows.create({
      url: item.sourceUrl,
      type: 'popup',
      width: vpW,
      height: vpH,
      focused: false,
      state: 'normal'
    });
    const tabId = tempWin.tabs?.[0]?.id;
    if (!tabId) throw new Error('Failed to open capture window');

    // Wait for page load complete (up to 12s).
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 12000);
      function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          clearTimeout(timeout);
          chrome.tabs.onUpdated.removeListener(listener);
          setTimeout(resolve, 600);
        }
      }
      chrome.tabs.onUpdated.addListener(listener);
    });

    // Scroll to saved offset if available.
    if (item.scrollX || item.scrollY) {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (x, y) => window.scrollTo(x, y),
        args: [item.scrollX || 0, item.scrollY || 0]
      }).catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
    }

    const dprRes = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.devicePixelRatio || 1
    }).catch(() => [{ result: 1 }]);
    const dpr = dprRes?.[0]?.result || 1;

    const fullDataUrl = await chrome.tabs.captureVisibleTab(tempWin.id, { format: 'png' });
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
      chrome.windows.remove(tempWin.id).catch(() => {});
    }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'ARC_REGISTER_EASEL_TAB') {
      await Promise.all([syncLiveCaptureRules(), ensureFrameCompatScript()]);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'ARC_SET_LEFT_SIDEBAR') {
      const { arcLeftSidebar } = await chrome.storage.local.get('arcLeftSidebar');
      const next = {
        enabled: true,
        pinned: false,
        width: 268,
        ...(arcLeftSidebar || {}),
        ...(typeof msg.pinned === 'boolean' ? { pinned: msg.pinned } : {})
      };
      next.enabled = true;
      await chrome.storage.local.set({ arcLeftSidebar: next });
      await injectLeftSidebarIntoOpenTabs();
      sendResponse({ ok: true, pinned: next.pinned });
      return;
    }

    if (msg.type === 'ARC_OPEN_BOOSTS') {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        sendResponse({ ok: false, error: 'No active tab' });
        return;
      }
      try {
        await chrome.scripting.executeScript({
          target: { tabId: activeTab.id },
          files: ['src/content/boost-runtime.js', 'src/content/boost-editor.js']
        });
        await chrome.tabs.sendMessage(activeTab.id, { type: 'ARC_TOGGLE_BOOST_EDITOR' });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Cannot boost this page' });
      }
      return;
    }

    if (msg.type === 'ARC_TRIGGER_CAPTURE') {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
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
      const fullDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const cropped = await cropDataUrl(fullDataUrl, msg.rect, msg.dpr, msg.overlayDataUrl || null);

      const action = msg.action || 'easel';
      if (action === 'copy' || action === 'save') {
        sendResponse({ ok: true, dataUrl: cropped });
        return;
      }

      const state = await loadState();
      const activeSpace =
        state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];

      // Pick target easel: explicitly requested, or latest easel in active space, or create one.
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

      // Open or focus the Easel tab so the user immediately sees their capture.
      const easelUrl = chrome.runtime.getURL(`src/easel/easel.html?id=${encodeURIComponent(easelId)}`);
      const existing = await chrome.tabs.query({ url: easelUrl });
      if (existing.length > 0) {
        await chrome.tabs.update(existing[0].id, { active: true });
      } else {
        await chrome.tabs.create({ url: easelUrl });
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
      await chrome.windows.create({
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

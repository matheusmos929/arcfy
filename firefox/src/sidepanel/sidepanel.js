import { loadState, saveState, getTheme, SPACE_THEMES, uid } from '../shared/storage.js';
import { importArcEaselFromUrl } from '../shared/arc-easel-import.js';

const SPACE_ICONS = [
  '✦', '◆', '◎', '★', '⚡', '⌘',
  '🏠', '💼', '💻', '🎨', '📚', '🔬',
  '🎧', '✈️', '💡', '🚀', '🌿', '🔥',
  '❤️', '🎯', '📅', '🛒', '🎮', '🌙'
];

let state = null;
let liveTabs = [];
let activeTabId = null;

// DOM refs
const sidebarShell = document.getElementById('app');
const omniboxForm = document.getElementById('omnibox-form');
const omniboxInput = document.getElementById('omnibox-input');
const favoritesGrid = document.getElementById('favorites-grid');
const spaceViewport = document.getElementById('space-viewport');
const spaceTrack = document.getElementById('space-track');
const swipeHintLeft = document.getElementById('swipe-hint-left');
const swipeHintRight = document.getElementById('swipe-hint-right');
const spaceCollapseBtn = document.getElementById('space-collapse-btn');
const spaceIconEl = document.getElementById('space-icon');
const spaceNameEl = document.getElementById('space-name');
const pinnedList = document.getElementById('pinned-list');
const todayList = document.getElementById('today-list');
const spaceDots = document.getElementById('space-dots');
const toastEl = document.getElementById('toast');

// Modal refs
const spaceModal = document.getElementById('space-modal');
const spaceModalTitle = document.getElementById('space-modal-title');
const spaceModalName = document.getElementById('space-modal-name');
const spaceModalHeader = document.getElementById('space-modal-header');
const spaceModalIconInput = document.getElementById('space-modal-icon-input');
const spaceIconFile = document.getElementById('space-icon-file');
const spaceIconPreview = document.getElementById('space-icon-preview');
const spaceModalColor = document.getElementById('space-modal-color');
const iconPicker = document.getElementById('icon-picker');
const themePicker = document.getElementById('theme-picker');
const btnDeleteSpace = document.getElementById('btn-delete-space');

let modalMode = 'edit'; // 'edit' | 'create'
let modalTargetSpaceId = null;
let modalSelectedIcon = '✦';
let modalCustomIcon = '';
let modalSelectedTheme = SPACE_THEMES[0].id;
let modalCustomColor = '';

function renderSpaceIconInto(el, space) {
  el.innerHTML = '';
  if (space.customIcon) {
    const img = document.createElement('img');
    img.className = 'space-custom-icon';
    img.src = space.customIcon;
    img.alt = space.name || '';
    el.appendChild(img);
  } else {
    el.textContent = space.icon || '✦';
  }
}

function resizeIconFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 1800);
}

function getActiveSpace() {
  return state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];
}

function getActiveSpaceIndex() {
  const idx = state.spaces.findIndex((s) => s.id === state.activeSpaceId);
  return idx === -1 ? 0 : idx;
}

function applyTheme(themeId, customColor = '') {
  const t = getTheme(themeId);
  const root = document.documentElement.style;
  if (customColor) {
    root.setProperty(
      '--bg',
      `linear-gradient(160deg, color-mix(in srgb, ${customColor} 30%, #141522) 0%, #12131e 60%, color-mix(in srgb, ${customColor} 22%, #151624) 100%)`
    );
    root.setProperty('--accent', customColor);
  } else {
    root.setProperty('--bg', t.bg);
    root.setProperty('--accent', t.accent);
  }
  root.setProperty('--surface', t.surface);
  root.setProperty('--surface-hover', t.surfaceHover);
  root.setProperty('--text', t.text);
  root.setProperty('--text-muted', t.textMuted);
  root.setProperty('--border', t.border);
}

function createSpaceTab(url) {
  const space = getActiveSpace();
  const opts = {};
  if (url) opts.url = url;
  if (space?.cookieStoreId) opts.cookieStoreId = space.cookieStoreId;
  return chrome.tabs.create(opts);
}

async function safeCloseTabs(idsOrId) {
  const ids = (Array.isArray(idsOrId) ? idsOrId : [idsOrId]).filter((id) => typeof id === 'number');
  if (ids.length === 0) return;
  const closeSet = new Set(ids);
  const allTabs = await chrome.tabs.query({ currentWindow: true });
  const remainingVisible = allTabs.filter((t) => !t.hidden && !closeSet.has(t.id));
  if (remainingVisible.length === 0) {
    await createSpaceTab();
  }
  await chrome.tabs.remove(ids);
}

async function syncTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  liveTabs = tabs;
  const active = tabs.find((t) => t.active);
  activeTabId = active?.id ?? null;

  const activeSpace = getActiveSpace();
  const spaceByCookieStore = new Map(
    state.spaces.filter((s) => s.cookieStoreId).map((s) => [s.cookieStoreId, s])
  );
  const assigned = new Set(state.spaces.flatMap((s) => s.tabIds));
  let changed = false;

  for (const t of tabs) {
    if (!t.id) continue;
    const containerOwner = spaceByCookieStore.get(t.cookieStoreId);
    if (containerOwner) {
      for (const s of state.spaces) {
        if (s.id !== containerOwner.id) {
          const idx = s.tabIds.indexOf(t.id);
          if (idx !== -1) {
            s.tabIds.splice(idx, 1);
            changed = true;
          }
        }
      }
      if (!containerOwner.tabIds.includes(t.id)) {
        containerOwner.tabIds.push(t.id);
        changed = true;
      }
    } else if (!assigned.has(t.id)) {
      activeSpace.tabIds.push(t.id);
      changed = true;
    }
  }
  // Prune dead tab IDs.
  const liveSet = new Set(tabs.map((t) => t.id));
  for (const s of state.spaces) {
    const filtered = s.tabIds.filter((id) => liveSet.has(id));
    if (filtered.length !== s.tabIds.length) {
      s.tabIds = filtered;
      changed = true;
    }
  }
  if (changed) {
    await saveState(state);
  }
}

function faviconForUrl(url, fallback) {
  if (fallback) return fallback;
  try {
    const host = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Drag & Drop State & Helpers (Favorites, Pinned, Folders, Today Tabs)
// ---------------------------------------------------------------------------
let dragPayload = null;

function clearDropIndicators() {
  document.querySelectorAll('.drop-before, .drop-after, .drop-into, .drop-zone-active').forEach((el) => {
    el.classList.remove('drop-before', 'drop-after', 'drop-into', 'drop-zone-active');
  });
}

function findInTree(list, itemId) {
  if (!Array.isArray(list)) return null;
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (entry.id === itemId) return { list, index: i, item: entry };
    if (entry.type === 'folder' && Array.isArray(entry.items)) {
      const found = findInTree(entry.items, itemId);
      if (found) return found;
    }
  }
  return null;
}

function isDescendant(folder, targetId) {
  if (!folder || folder.type !== 'folder' || !Array.isArray(folder.items)) return false;
  for (const child of folder.items) {
    if (child.id === targetId) return true;
    if (child.type === 'folder' && isDescendant(child, targetId)) return true;
  }
  return false;
}

function removePinnedItem(space, itemId) {
  const found = findInTree(space.pinned, itemId);
  if (!found) return null;
  return found.list.splice(found.index, 1)[0];
}

function makePinnedItemFromTodayTab(tabId) {
  const tab = liveTabs.find((t) => t.id === tabId);
  if (!tab?.url) return null;
  standaloneTodayTabIds.delete(tab.id);
  return {
    id: uid('pin'),
    type: 'tab',
    title: tab.title || tab.url,
    url: tab.url,
    favicon: tab.favIconUrl || '',
    tabId: tab.id
  };
}

function collectPinnedItems(list, out = []) {
  for (const item of list || []) {
    if (item.type === 'folder') {
      collectPinnedItems(item.items, out);
    } else {
      out.push(item);
    }
  }
  return out;
}

function isPinnedItemMatch(tab, item) {
  if (!tab || !item) return false;
  if (item.type === 'easel') {
    const easelUrl = chrome.runtime.getURL(`src/easel/easel.html?id=${encodeURIComponent(item.easelId)}`);
    return tab.url === easelUrl;
  }
  if (item.tabId && item.tabId === tab.id) return true;
  const tabNorm = normalizeUrlForMatch(tab.url);
  return Boolean(tabNorm && item.url && normalizeUrlForMatch(item.url) === tabNorm);
}

const standaloneTodayTabIds = new Set();

function findPinnedLiveTab(item, space) {
  if (!item) return null;
  const inSpace = (t) => !space?.cookieStoreId || t.cookieStoreId === space.cookieStoreId;
  if (item.tabId) {
    const byId = liveTabs.find((t) => inSpace(t) && t.id === item.tabId);
    if (byId) return byId;
  }
  return liveTabs.find(
    (t) => inSpace(t) && !standaloneTodayTabIds.has(t.id) && isPinnedItemMatch(t, item)
  ) || null;
}

function getClaimedSpaceTabIds(space) {
  const claimed = new Set();
  if (!space) return claimed;
  const spaceLiveTabs = (space.tabIds || [])
    .map((id) => liveTabs.find((t) => t.id === id))
    .filter(Boolean);
  const liveIdSet = new Set(liveTabs.map((t) => t.id));
  for (const id of standaloneTodayTabIds) {
    if (!liveIdSet.has(id)) standaloneTodayTabIds.delete(id);
  }

  const claimOne = (tabId, matcher) => {
    if (tabId) {
      const byId = spaceLiveTabs.find((t) => t.id === tabId && !claimed.has(t.id));
      if (byId) {
        claimed.add(byId.id);
        return;
      }
    }
    const byUrl = spaceLiveTabs.find(
      (t) => !claimed.has(t.id) && !standaloneTodayTabIds.has(t.id) && matcher(t)
    );
    if (byUrl) claimed.add(byUrl.id);
  };

  for (const fav of getSpaceFavorites(space)) {
    const favNorm = normalizeUrlForMatch(fav.url);
    claimOne(fav.tabId, (t) => Boolean(favNorm && normalizeUrlForMatch(t.url) === favNorm));
  }
  for (const item of collectPinnedItems(space.pinned)) {
    claimOne(item.tabId, (t) => isPinnedItemMatch(t, item));
  }
  return claimed;
}

function isPinnedTab(tab, space) {
  if (!tab || !space?.pinned?.length) return false;
  return collectPinnedItems(space.pinned).some((item) => isPinnedItemMatch(tab, item));
}

function createFolderIconSvg(collapsed) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 24 24');
  if (collapsed) {
    // Crisp closed folder
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('opacity', '0.88');
    path.setAttribute('d', 'M3 6.5A2.5 2.5 0 0 1 5.5 4h4.1c.66 0 1.3.26 1.77.73L12.64 6H18.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11z');
    svg.appendChild(path);
  } else {
    // Distinct Arc-style open folder with tilted front flap
    const back = document.createElementNS(ns, 'path');
    back.setAttribute('fill', 'currentColor');
    back.setAttribute('opacity', '0.45');
    back.setAttribute('d', 'M3 6.5A2.5 2.5 0 0 1 5.5 4h4c.66 0 1.3.26 1.77.73L12.5 6H18a2 2 0 0 1 2 2v2H4.8L3 16.5v-10z');
    const flap = document.createElementNS(ns, 'path');
    flap.setAttribute('fill', 'currentColor');
    flap.setAttribute('d', 'M4.7 10.5h16.2a1.4 1.4 0 0 1 1.36 1.72l-1.5 6.3A2 2 0 0 1 18.82 20H4.3a1.5 1.5 0 0 1-1.46-1.84l1.5-6.3a1.4 1.4 0 0 1 1.36-1.36z');
    svg.appendChild(back);
    svg.appendChild(flap);
  }
  return svg;
}

function getSpaceFavorites(space = getActiveSpace()) {
  if (!space) return [];
  if (!Array.isArray(space.favorites)) space.favorites = [];
  return space.favorites;
}

function normalizeUrlForMatch(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return url.replace(/\/+$/, '');
  }
}

function isFavoriteTab(tab, favs) {
  if (!tab || !favs?.length) return false;
  const tabNorm = normalizeUrlForMatch(tab.url);
  return favs.some(
    (f) =>
      (f.tabId && f.tabId === tab.id) ||
      (tabNorm && normalizeUrlForMatch(f.url) === tabNorm)
  );
}

let activeCtxMenu = null;
let lastCtxMenuAt = 0;
const selectedTodayIds = new Set();
let lastSelectedTodayId = null;

function getDraggedTodayIds() {
  if (!dragPayload || dragPayload.source !== 'today') return [];
  if (Array.isArray(dragPayload.tabIds) && dragPayload.tabIds.length > 0) {
    return dragPayload.tabIds;
  }
  return typeof dragPayload.tabId === 'number' ? [dragPayload.tabId] : [];
}

function clearTodaySelection() {
  if (selectedTodayIds.size > 0) {
    selectedTodayIds.clear();
  }
}

function closeContextMenu() {
  if (activeCtxMenu) {
    activeCtxMenu.remove();
    activeCtxMenu = null;
  }
}

function isNonPrimaryOrCtxClick(e) {
  return e.button !== 0 || e.ctrlKey || Date.now() - lastCtxMenuAt < 300;
}

document.addEventListener('click', closeContextMenu);
const ICON_PICKER_PRESETS = [
  '⭐', '🔥', '💼', '📧', '📅', '💬', '🎧', '🎬',
  '📚', '💡', '🚀', '🎨', '🛠️', '🧪', '🏠', '🌍',
  '📌', '⚡', '❤️', '✨', '🧠', '📝', '📊', '🔒',
  '🛒', '✈️', '🎮', '🌿', '✦', '◆', '◎', '▣'
];

const iconPickerModal = document.getElementById('icon-picker-modal');
const iconPickerGrid = document.getElementById('icon-picker-grid');
const iconPickerInput = document.getElementById('icon-picker-input');
let iconPickerCallback = null;

function closeIconPicker() {
  iconPickerModal?.classList.add('hidden');
  iconPickerCallback = null;
}

function openIconPickerModal(currentIcon, onSave) {
  if (!iconPickerModal || !iconPickerGrid || !iconPickerInput) return;
  iconPickerCallback = onSave;
  iconPickerInput.value = currentIcon || '';
  iconPickerGrid.innerHTML = '';
  for (const sym of ICON_PICKER_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `icon-pick-btn${sym === currentIcon ? ' selected' : ''}`;
    b.textContent = sym;
    b.addEventListener('click', async () => {
      const cb = iconPickerCallback;
      closeIconPicker();
      if (cb) await cb(sym);
    });
    iconPickerGrid.appendChild(b);
  }
  iconPickerModal.classList.remove('hidden');
  iconPickerInput.focus();
  iconPickerInput.select();
}

document.getElementById('btn-icon-cancel')?.addEventListener('click', closeIconPicker);
document.getElementById('btn-icon-restore')?.addEventListener('click', async () => {
  const cb = iconPickerCallback;
  closeIconPicker();
  if (cb) await cb('');
});
document.getElementById('btn-icon-save')?.addEventListener('click', async () => {
  const val = iconPickerInput?.value.trim() || '';
  const cb = iconPickerCallback;
  closeIconPicker();
  if (cb) await cb(val);
});
iconPickerInput?.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const val = iconPickerInput.value.trim();
    const cb = iconPickerCallback;
    closeIconPicker();
    if (cb) await cb(val);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeIconPicker();
  }
});
iconPickerModal?.addEventListener('click', (e) => {
  if (e.target === iconPickerModal) closeIconPicker();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeContextMenu();
    closeIconPicker();
    cmdbarModal?.classList.add('hidden');
    archiveModal?.classList.add('hidden');
    spaceModal?.classList.add('hidden');
    if (selectedTodayIds.size > 0) {
      clearTodaySelection();
      renderSpaceContent();
    }
  }
});
window.addEventListener('blur', closeContextMenu);

function openArcContextMenu(x, y, entries) {
  closeContextMenu();
  lastCtxMenuAt = Date.now();
  const menu = document.createElement('div');
  menu.className = 'arc-ctx-menu';
  menu.addEventListener('click', (e) => e.stopPropagation());
  menu.addEventListener('contextmenu', (e) => e.preventDefault());

  for (const entry of entries) {
    if (entry.sep) {
      const sep = document.createElement('div');
      sep.className = 'arc-ctx-sep';
      menu.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `arc-ctx-item${entry.danger ? ' danger' : ''}`;
    btn.disabled = Boolean(entry.disabled);

    const lbl = document.createElement('span');
    lbl.textContent = entry.label;
    btn.appendChild(lbl);

    if (entry.hint || entry.submenu) {
      const hint = document.createElement('span');
      hint.className = 'arc-ctx-hint';
      hint.textContent = entry.submenu ? '›' : entry.hint;
      btn.appendChild(hint);
    }

    if (entry.submenu) {
      const sub = document.createElement('div');
      sub.className = 'arc-ctx-sublist hidden';
      for (const subItem of entry.submenu) {
        const sbtn = document.createElement('button');
        sbtn.type = 'button';
        sbtn.className = 'arc-ctx-item';
        sbtn.disabled = Boolean(subItem.disabled);
        sbtn.textContent = subItem.label;
        sbtn.addEventListener('click', async () => {
          closeContextMenu();
          await subItem.action?.();
        });
        sub.appendChild(sbtn);
      }
      btn.addEventListener('click', () => {
        sub.classList.toggle('hidden');
      });
      menu.appendChild(btn);
      menu.appendChild(sub);
    } else {
      btn.addEventListener('click', async () => {
        closeContextMenu();
        await entry.action?.();
      });
      menu.appendChild(btn);
    }
  }

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(y, Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeCtxMenu = menu;
}

function extractUnreadBadge(title) {
  if (!title) return '';
  const numMatch = title.match(/(?:^|\s)[(\[]\s*(\d[\d,]*)\+?\s*[)\]]/);
  if (numMatch) {
    const n = parseInt(numMatch[1].replace(/,/g, ''), 10);
    if (n > 0) return n > 99 ? '99+' : String(n);
  }
  if (/^\s*[*•●]\s/.test(title)) return '•';
  return '';
}

function findFavoriteLiveTab(fav, space) {
  const favNorm = normalizeUrlForMatch(fav.url);
  const inSpace = (t) => !space?.cookieStoreId || t.cookieStoreId === space.cookieStoreId;
  if (fav.tabId) {
    const byId = liveTabs.find((t) => inSpace(t) && t.id === fav.tabId);
    if (byId) return byId;
  }
  return liveTabs.find(
    (t) =>
      inSpace(t) &&
      !standaloneTodayTabIds.has(t.id) &&
      normalizeUrlForMatch(t.url) === favNorm
  ) || null;
}

function openInSplitView(targetUrl) {
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    showToast('Open a webpage to use Split View');
    return;
  }
  const activeTab = liveTabs.find((t) => t.id === activeTabId);
  const currentUrl = activeTab?.url && /^https?:\/\//i.test(activeTab.url) ? activeTab.url : '';
  const left = currentUrl && normalizeUrlForMatch(currentUrl) !== normalizeUrlForMatch(targetUrl)
    ? currentUrl
    : targetUrl;
  const right = left === targetUrl ? 'https://www.google.com' : targetUrl;
  const splitUrl = chrome.runtime.getURL(
    `src/split/split.html?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}`
  );
  chrome.tabs.create({ url: splitUrl });
}

function openFavoriteContextMenu(e, fav, space) {
  e.preventDefault();
  e.stopPropagation();
  const liveTab = findFavoriteLiveTab(fav, space);
  const isMuted = Boolean(liveTab?.mutedInfo?.muted);
  const otherSpaces = state.spaces.filter((s) => s.id !== space.id);

  const moveTargets = [
    {
      label: 'Pinned in this Space',
      action: async () => {
        space.favorites = getSpaceFavorites(space).filter((f) => f.id !== fav.id);
        space.pinned.unshift({
          id: uid('pin'),
          type: 'tab',
          title: fav.title || fav.url,
          url: fav.url,
          favicon: fav.favicon || '',
          tabId: liveTab?.id || fav.tabId
        });
        await saveState(state);
        renderSpaceContent();
        showToast('Moved to Pinned');
      }
    },
    ...otherSpaces.map((target) => ({
      label: `${target.icon || '✦'} ${target.name}`,
      action: async () => {
        const targetFavs = getSpaceFavorites(target);
        if (targetFavs.length >= 20) {
          showToast(`${target.name} Favorites is full (max 20)`);
          return;
        }
        space.favorites = getSpaceFavorites(space).filter((f) => f.id !== fav.id);
        targetFavs.push({ ...fav, tabId: undefined });
        await saveState(state);
        renderSpaceContent();
        showToast(`Moved to ${target.name}`);
      }
    }))
  ];

  openArcContextMenu(e.clientX, e.clientY, [
    {
      label: 'Copy Link',
      hint: '⇧⌘C',
      action: async () => {
        await navigator.clipboard.writeText(fav.url).catch(() => {});
        showToast('Link copied');
      }
    },
    { sep: true },
    {
      label: 'Change Icon...',
      action: () => {
        openIconPickerModal(fav.customIcon || '', async (val) => {
          fav.customIcon = val;
          await saveState(state);
          renderFavorites();
        });
      }
    },
    {
      label: 'Rename...',
      action: async () => {
        const next = window.prompt('Favorite name:', fav.title || fav.url);
        if (next === null || !next.trim()) return;
        fav.title = next.trim();
        await saveState(state);
        renderFavorites();
      }
    },
    {
      label: isMuted ? 'Unmute' : 'Mute',
      disabled: !liveTab,
      action: async () => {
        if (!liveTab) return;
        await chrome.tabs.update(liveTab.id, { muted: !isMuted });
        showToast(isMuted ? 'Unmuted tab' : 'Muted tab');
      }
    },
    {
      label: 'Customize Page (Boost)',
      action: async () => {
        let targetTab = liveTab;
        if (targetTab) {
          await chrome.tabs.update(targetTab.id, { active: true });
        } else {
          targetTab = await createSpaceTab(fav.url);
        }
        setTimeout(() => {
          chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {});
        }, targetTab === liveTab ? 80 : 600);
      }
    },
    {
      label: 'Edit Favorite URL...',
      action: async () => {
        const next = window.prompt('Favorite URL:', fav.url);
        if (next === null || !next.trim()) return;
        fav.url = /^https?:\/\//i.test(next.trim()) ? next.trim() : `https://${next.trim()}`;
        await saveState(state);
        renderFavorites();
        showToast('Updated Favorite URL');
      }
    },
    { sep: true },
    {
      label: 'Open in Split View',
      action: () => openInSplitView(fav.url)
    },
    {
      label: 'Open in Peek Window',
      action: () => {
        chrome.runtime.sendMessage({ type: 'ARC_OPEN_PEEK', url: fav.url });
      }
    },
    {
      label: 'Duplicate',
      action: async () => {
        const created = await createSpaceTab(liveTab?.url || fav.url);
        if (created?.id) {
          standaloneTodayTabIds.add(created.id);
          renderSpaceContent();
        }
      }
    },
    {
      label: 'Move to',
      submenu: moveTargets
    },
    { sep: true },
    {
      label: 'Close Tab',
      hint: '⌘W',
      disabled: !liveTab,
      action: async () => {
        if (!liveTab) return;
        await safeCloseTabs(liveTab.id);
        fav.tabId = undefined;
        await saveState(state);
        renderSpaceContent();
      }
    },
    {
      label: 'Remove Favorite',
      danger: true,
      action: async () => {
        space.favorites = getSpaceFavorites(space).filter((f) => f.id !== fav.id);
        await saveState(state);
        renderSpaceContent();
      }
    }
  ]);
}

function getTabOverride(tabId) {
  return state?.tabOverrides?.[tabId] || null;
}

function setTabOverride(tabId, patch) {
  if (!state.tabOverrides || typeof state.tabOverrides !== 'object') {
    state.tabOverrides = {};
  }
  state.tabOverrides[tabId] = { ...(state.tabOverrides[tabId] || {}), ...patch };
}

function openTodayTabContextMenu(e, tab, space, spaceTabs, tabIndex) {
  e.preventDefault();
  e.stopPropagation();
  const isMuted = Boolean(tab.mutedInfo?.muted);
  const override = getTabOverride(tab.id);
  const tabsBelow = spaceTabs.slice(tabIndex + 1);
  const otherSpaces = state.spaces.filter((s) => s.id !== space.id);

  const moveTargets = [
    {
      label: '★ Favorites',
      action: async () => {
        const spaceFavs = getSpaceFavorites(space);
        if (spaceFavs.length >= 20) {
          showToast('Favorites is full (max 20)');
          return;
        }
        if (!tab.url || /^(chrome|edge|about):/i.test(tab.url)) return;
        if (!isFavoriteTab(tab, spaceFavs)) {
          spaceFavs.push({
            id: uid('fav'),
            title: override?.title || tab.title || tab.url,
            url: tab.url,
            favicon: tab.favIconUrl || '',
            customIcon: override?.customIcon || '',
            tabId: tab.id
          });
          await saveState(state);
          renderSpaceContent();
          showToast('Moved to Space Favorites');
        }
      }
    },
    {
      label: '↑ Pinned in this Space',
      action: async () => {
        if (!tab.url) return;
        space.pinned.push({
          id: uid('pin'),
          type: 'tab',
          title: override?.title || tab.title || tab.url,
          url: tab.url,
          favicon: tab.favIconUrl || '',
          customIcon: override?.customIcon || '',
          tabId: tab.id
        });
        await saveState(state);
        renderSpaceContent();
        showToast('Pinned to Space');
      }
    },
    ...otherSpaces.map((target) => ({
      label: `${target.icon || '✦'} ${target.name}`,
      action: async () => {
        if (!tab.url) return;
        const opts = { url: tab.url, active: false };
        if (target.cookieStoreId) opts.cookieStoreId = target.cookieStoreId;
        const created = await chrome.tabs.create(opts);
        if (created?.id) target.tabIds.push(created.id);
        await safeCloseTabs(tab.id);
        space.tabIds = space.tabIds.filter((id) => id !== tab.id);
        await saveState(state);
        renderSpaceContent();
        showToast(`Moved to ${target.name}`);
      }
    }))
  ];

  openArcContextMenu(e.clientX, e.clientY, [
    {
      label: 'Copy Link',
      action: async () => {
        if (!tab.url) return;
        await navigator.clipboard.writeText(tab.url).catch(() => {});
        showToast('Link copied');
      }
    },
    { sep: true },
    {
      label: 'Change Icon...',
      action: () => {
        openIconPickerModal(override?.customIcon || '', async (val) => {
          setTabOverride(tab.id, { customIcon: val });
          await saveState(state);
          renderSpaceContent();
        });
      }
    },
    {
      label: 'Rename...',
      action: async () => {
        const next = window.prompt('Tab name (leave blank to restore original):', override?.title || tab.title || '');
        if (next === null) return;
        setTabOverride(tab.id, { title: next.trim() });
        await saveState(state);
        renderSpaceContent();
      }
    },
    {
      label: isMuted ? 'Unmute' : 'Mute',
      action: async () => {
        await chrome.tabs.update(tab.id, { muted: !isMuted });
        showToast(isMuted ? 'Unmuted tab' : 'Muted tab');
      }
    },
    {
      label: 'Customize Page (Boost)',
      action: async () => {
        await chrome.tabs.update(tab.id, { active: true });
        setTimeout(() => {
          chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {});
        }, 80);
      }
    },
    { sep: true },
    {
      label: 'Open in Split View',
      action: () => openInSplitView(tab.url)
    },
    {
      label: 'Open in Peek Window',
      action: () => {
        if (tab.url) chrome.runtime.sendMessage({ type: 'ARC_OPEN_PEEK', url: tab.url });
      }
    },
    {
      label: 'Duplicate',
      action: async () => {
        if (tab.url) await createSpaceTab(tab.url);
      }
    },
    {
      label: 'Move to',
      submenu: moveTargets
    },
    { sep: true },
    {
      label: 'Archive Tab',
      action: async () => {
        if (!Array.isArray(state.archivedTabs)) state.archivedTabs = [];
        if (tab.url) {
          state.archivedTabs.unshift({
            title: override?.title || tab.title || tab.url,
            url: tab.url,
            archivedAt: Date.now()
          });
          state.archivedTabs = state.archivedTabs.slice(0, 100);
        }
        space.tabIds = space.tabIds.filter((id) => id !== tab.id);
        await saveState(state);
        await safeCloseTabs(tab.id);
        showToast('Archived tab');
      }
    },
    {
      label: 'Archive Tabs Below',
      disabled: tabsBelow.length === 0,
      action: async () => {
        if (tabsBelow.length === 0) return;
        if (!Array.isArray(state.archivedTabs)) state.archivedTabs = [];
        const belowIds = tabsBelow.map((t) => t.id);
        for (const t of tabsBelow) {
          if (t.url) {
            state.archivedTabs.unshift({
              title: getTabOverride(t.id)?.title || t.title || t.url,
              url: t.url,
              archivedAt: Date.now()
            });
          }
        }
        state.archivedTabs = state.archivedTabs.slice(0, 100);
        space.tabIds = space.tabIds.filter((id) => !belowIds.includes(id));
        await saveState(state);
        await safeCloseTabs(belowIds);
        showToast(`Archived ${belowIds.length} tab${belowIds.length === 1 ? '' : 's'}`);
      }
    }
  ]);
}

function renderFavorites() {
  favoritesGrid.innerHTML = '';
  const activeSpace = getActiveSpace();
  const favs = getSpaceFavorites(activeSpace);
  const activeTab = liveTabs.find((t) => t.id === activeTabId);

  favoritesGrid.ondragover = (e) => {
    if (!dragPayload) return;
    if (dragPayload.source === 'today' || dragPayload.source === 'pinned' || dragPayload.source === 'favorite') {
      e.preventDefault();
      favoritesGrid.classList.add('drop-zone-active');
    }
  };
  favoritesGrid.ondragleave = (e) => {
    if (!favoritesGrid.contains(e.relatedTarget)) {
      favoritesGrid.classList.remove('drop-zone-active');
    }
  };
  favoritesGrid.ondrop = async (e) => {
    e.preventDefault();
    clearDropIndicators();
    if (!dragPayload) return;
    const spaceFavs = getSpaceFavorites();
    if (dragPayload.source === 'today') {
      const ids = getDraggedTodayIds();
      let added = 0;
      for (const tid of ids) {
        if (spaceFavs.length >= 20) break;
        const tab = liveTabs.find((t) => t.id === tid);
        if (!tab?.url || /^(chrome|edge|about):/i.test(tab.url)) continue;
        if (isFavoriteTab(tab, spaceFavs)) continue;
        spaceFavs.push({
          id: uid('fav'),
          title: getTabOverride(tab.id)?.title || tab.title || tab.url,
          url: tab.url,
          favicon: tab.favIconUrl || '',
          customIcon: getTabOverride(tab.id)?.customIcon || '',
          tabId: tab.id
        });
        added++;
      }
      clearTodaySelection();
      if (added === 0) {
        showToast(spaceFavs.length >= 20 ? 'Favorites is full (max 20)' : 'Already in Space Favorites');
        return;
      }
      await saveState(state);
      renderSpaceContent();
      showToast(added === 1 ? 'Moved to Space Favorites' : `Moved ${added} tabs to Space Favorites`);
    } else if (dragPayload.source === 'pinned') {
      const space = getActiveSpace();
      const item = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (!item || item.type !== 'tab' || !item.url) return;
      if (spaceFavs.some((f) => normalizeUrlForMatch(f.url) === normalizeUrlForMatch(item.url))) {
        removePinnedItem(space, dragPayload.itemId);
        await saveState(state);
        renderSpaceContent();
        showToast('Already in Space Favorites');
        return;
      }
      if (spaceFavs.length >= 20) {
        showToast('Favorites is full (max 20)');
        return;
      }
      removePinnedItem(space, dragPayload.itemId);
      spaceFavs.push({
        id: uid('fav'),
        title: item.title || item.url,
        url: item.url,
        favicon: item.favicon || '',
        customIcon: item.customIcon || '',
        tabId: item.tabId
      });
      await saveState(state);
      renderSpaceContent();
      showToast('Moved to Space Favorites');
    }
  };

  for (let idx = 0; idx < favs.length; idx++) {
    const fav = favs[idx];
    const tile = document.createElement('div');
    const favLiveTab = findFavoriteLiveTab(fav, activeSpace);
    const isActive = Boolean(favLiveTab && favLiveTab.id === activeTabId);
    tile.className = `fav-tile${isActive ? ' active' : ''}`;
    tile.title = fav.title || fav.url;
    tile.draggable = true;

    tile.addEventListener('dragstart', (e) => {
      dragPayload = { source: 'favorite', favId: fav.id };
      tile.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', fav.id);
    });
    tile.addEventListener('dragend', () => {
      dragPayload = null;
      tile.classList.remove('dragging');
      clearDropIndicators();
    });
    tile.addEventListener('dragover', (e) => {
      if (dragPayload?.source === 'favorite' && dragPayload.favId !== fav.id) {
        e.preventDefault();
        e.stopPropagation();
        clearDropIndicators();
        tile.classList.add('drop-into');
      }
    });
    tile.addEventListener('drop', async (e) => {
      if (dragPayload?.source === 'favorite' && dragPayload.favId !== fav.id) {
        e.preventDefault();
        e.stopPropagation();
        clearDropIndicators();
        const spaceFavs = getSpaceFavorites();
        const fromIdx = spaceFavs.findIndex((f) => f.id === dragPayload.favId);
        const toIdx = spaceFavs.findIndex((f) => f.id === fav.id);
        if (fromIdx !== -1 && toIdx !== -1) {
          const [moved] = spaceFavs.splice(fromIdx, 1);
          spaceFavs.splice(toIdx, 0, moved);
          await saveState(state);
          renderFavorites();
        }
      }
    });

    if (fav.customIcon) {
      const span = document.createElement('span');
      span.className = 'fav-custom-icon';
      span.textContent = fav.customIcon;
      tile.appendChild(span);
    } else {
      const img = document.createElement('img');
      img.src = faviconForUrl(fav.url, fav.favicon);
      img.alt = fav.title || '';
      tile.appendChild(img);
    }

    tile.addEventListener('contextmenu', (e) => {
      openFavoriteContextMenu(e, fav, activeSpace);
    });

    const unread = extractUnreadBadge(favLiveTab?.title);
    if (unread) {
      const badge = document.createElement('span');
      badge.className = `fav-unread-badge${unread === '•' ? ' is-dot' : ''}`;
      if (unread !== '•') badge.textContent = unread;
      tile.appendChild(badge);
    }

    const rem = document.createElement('button');
    rem.className = 'fav-remove';
    rem.textContent = '×';
    rem.title = 'Remove Favorite';
    rem.addEventListener('click', async (e) => {
      e.stopPropagation();
      const space = getActiveSpace();
      if (!space) return;
      space.favorites = getSpaceFavorites(space).filter((f) => f.id !== fav.id);
      await saveState(state);
      renderSpaceContent();
    });
    tile.appendChild(rem);

    tile.addEventListener('click', async (e) => {
      if (isNonPrimaryOrCtxClick(e)) return;
      const space = getActiveSpace();
      const existing = findFavoriteLiveTab(fav, space);
      if (existing) {
        await chrome.tabs.update(existing.id, { active: true });
      } else {
        const created = await createSpaceTab(fav.url);
        if (created?.id) {
          const fresh = await loadState();
          const freshSpace = fresh.spaces.find((s) => s.id === space?.id) || fresh.spaces[0];
          const freshFav = freshSpace?.favorites?.find((f) => f.id === fav.id);
          if (freshFav) {
            freshFav.tabId = created.id;
            state = fresh;
            await saveState(fresh);
            renderSpaceContent();
          }
        }
      }
    });
    favoritesGrid.appendChild(tile);
  }

  if (favs.length === 0) {
    favoritesGrid.style.gridTemplateColumns = '1fr';
    if (activeSpace?.hideFavoritesHint) {
      favoritesGrid.classList.add('is-dismissed');
    } else {
      favoritesGrid.classList.remove('is-dismissed');
      const card = document.createElement('div');
      card.className = 'fav-empty-card';

      const dismiss = document.createElement('button');
      dismiss.className = 'fav-empty-dismiss';
      dismiss.type = 'button';
      dismiss.textContent = '×';
      dismiss.title = 'Dismiss';
      dismiss.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!activeSpace) return;
        activeSpace.hideFavoritesHint = true;
        await saveState(state);
        renderFavorites();
      });
      card.appendChild(dismiss);

      const badge = document.createElement('div');
      badge.className = 'fav-empty-star';
      badge.textContent = '★';
      card.appendChild(badge);

      const title = document.createElement('div');
      title.className = 'fav-empty-title';
      title.textContent = 'Drag to add Favorites';
      card.appendChild(title);

      const sub = document.createElement('div');
      sub.className = 'fav-empty-sub';
      sub.textContent = 'Favorites keep your most used sites and apps close';
      card.appendChild(sub);

      favoritesGrid.appendChild(card);
    }
  } else {
    favoritesGrid.classList.remove('is-dismissed');
    const cols = favs.length <= 3 ? favs.length : favs.length <= 9 ? 3 : 4;
    favoritesGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  }
}

function openEasel(easelId) {
  const url = chrome.runtime.getURL(`src/easel/easel.html?id=${encodeURIComponent(easelId)}`);
  const existing = liveTabs.find((t) => t.url === url);
  if (existing) {
    chrome.tabs.update(existing.id, { active: true });
  } else {
    chrome.tabs.create({ url });
  }
}

function startInlineRenamePinned(titleEl, item, isEasel) {
  const currentTitle = isEasel
    ? state.easels?.[item.easelId]?.title || item.title || 'Untitled Easel'
    : item.title || item.url;
  const parentRow = titleEl.closest('.tab-row');
  if (parentRow) parentRow.draggable = false;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'tab-rename-input';
  input.value = currentTitle;
  titleEl.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = async (commit) => {
    if (done) return;
    done = true;
    const val = input.value.trim();
    if (commit && val && val !== currentTitle) {
      item.title = val;
      if (isEasel && state.easels?.[item.easelId]) {
        state.easels[item.easelId].title = val;
      }
      await saveState(state);
    }
    renderSpaceContent();
  };

  input.addEventListener('mousedown', (e) => e.stopPropagation());
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  input.addEventListener('dragstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

function openPinnedContextMenu(e, space, item, titleEl) {
  e.preventDefault();
  e.stopPropagation();
  const isEasel = item.type === 'easel';
  const liveTab = liveTabs.find(
    (t) =>
      (!space?.cookieStoreId || t.cookieStoreId === space.cookieStoreId) &&
      isPinnedItemMatch(t, item)
  );
  const isMuted = Boolean(liveTab?.mutedInfo?.muted);
  const otherSpaces = state.spaces.filter((s) => s.id !== space.id);

  const moveTargets = [
    ...(!isEasel
      ? [
          {
            label: '★ Favorites',
            action: async () => {
              const spaceFavs = getSpaceFavorites(space);
              if (spaceFavs.length >= 20) {
                showToast('Favorites is full (max 20)');
                return;
              }
              removePinnedItem(space, item.id);
              spaceFavs.push({
                id: uid('fav'),
                title: item.title || item.url,
                url: item.url,
                favicon: item.favicon || '',
                customIcon: item.customIcon || '',
                tabId: liveTab?.id || item.tabId
              });
              await saveState(state);
              renderSpaceContent();
              showToast('Moved to Space Favorites');
            }
          }
        ]
      : []),
    ...otherSpaces.map((target) => ({
      label: `${target.icon || '✦'} ${target.name}`,
      action: async () => {
        const removed = removePinnedItem(space, item.id);
        if (!removed) return;
        removed.tabId = undefined;
        target.pinned.push(removed);
        await saveState(state);
        renderSpaceContent();
        showToast(`Moved to ${target.name}`);
      }
    }))
  ];

  const entries = [
    ...(!isEasel
      ? [
          {
            label: 'Copy Link',
            hint: '⇧⌘C',
            action: async () => {
              if (!item.url) return;
              await navigator.clipboard.writeText(item.url).catch(() => {});
              showToast('Link copied');
            }
          },
          { sep: true }
        ]
      : []),
    {
      label: 'Change Icon...',
      action: () => {
        openIconPickerModal(item.customIcon || '', async (val) => {
          item.customIcon = val;
          await saveState(state);
          renderSpaceContent();
        });
      }
    },
    {
      label: 'Rename...',
      action: () => {
        startInlineRenamePinned(titleEl, item, isEasel);
      }
    },
    ...(!isEasel
      ? [
          {
            label: isMuted ? 'Unmute' : 'Mute',
            disabled: !liveTab,
            action: async () => {
              if (!liveTab) return;
              await chrome.tabs.update(liveTab.id, { muted: !isMuted });
              showToast(isMuted ? 'Unmuted tab' : 'Muted tab');
            }
          },
          {
            label: 'Customize Page (Boost)',
            action: async () => {
              let targetTab = liveTab;
              if (targetTab) {
                await chrome.tabs.update(targetTab.id, { active: true });
              } else {
                targetTab = await createSpaceTab(item.url);
              }
              setTimeout(() => {
                chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {});
              }, targetTab === liveTab ? 80 : 600);
            }
          },
          {
            label: 'Edit Pinned Page',
            submenu: [
              {
                label: 'Replace Pinned URL with Current',
                disabled: !liveTab?.url,
                action: async () => {
                  if (!liveTab?.url) return;
                  item.url = liveTab.url;
                  if (liveTab.favIconUrl) item.favicon = liveTab.favIconUrl;
                  await saveState(state);
                  renderSpaceContent();
                  showToast('Replaced Pinned URL with current page');
                }
              },
              {
                label: 'Edit...',
                action: async () => {
                  const next = window.prompt('Pinned URL:', item.url);
                  if (next === null || !next.trim()) return;
                  item.url = /^https?:\/\//i.test(next.trim()) ? next.trim() : `https://${next.trim()}`;
                  await saveState(state);
                  renderSpaceContent();
                  showToast('Updated Pinned URL');
                }
              }
            ]
          },
          { sep: true },
          {
            label: 'Open in Split View',
            action: () => openInSplitView(item.url)
          },
          {
            label: 'Open in Peek Window',
            action: () => {
              if (item.url) chrome.runtime.sendMessage({ type: 'ARC_OPEN_PEEK', url: item.url });
            }
          },
          {
            label: 'Duplicate',
            action: async () => {
              const targetUrl = liveTab?.url || item.url;
              if (!targetUrl) return;
              const created = await createSpaceTab(targetUrl);
              if (created?.id) {
                standaloneTodayTabIds.add(created.id);
                renderSpaceContent();
              }
            }
          }
        ]
      : [{ sep: true }]),
    {
      label: 'Move to',
      submenu: moveTargets
    },
    { sep: true },
    ...(liveTab
      ? [
          {
            label: 'Close Tab',
            hint: '⌘W',
            action: async () => {
              await safeCloseTabs(liveTab.id);
              item.tabId = undefined;
              await saveState(state);
              renderSpaceContent();
            }
          }
        ]
      : []),
    {
      label: isEasel ? 'Remove Easel' : 'Remove Pin',
      danger: true,
      action: async () => {
        removePinnedItem(space, item.id);
        await saveState(state);
        renderSpaceContent();
      }
    }
  ];

  openArcContextMenu(e.clientX, e.clientY, entries);
}

function buildPinnedItemRow(space, item, parentList) {
  const row = document.createElement('div');
  const isEasel = item.type === 'easel';
  const openTab = findPinnedLiveTab(item, space);
  const isActive = Boolean(openTab && openTab.id === activeTabId);
  row.className = `tab-row${isEasel ? ' is-easel' : ''}${isActive ? ' active' : ''}`;
  row.draggable = true;

  row.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    dragPayload = { source: 'pinned', itemId: item.id };
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.id);
  });
  row.addEventListener('dragend', () => {
    dragPayload = null;
    row.classList.remove('dragging');
    clearDropIndicators();
  });
  row.addEventListener('dragover', (e) => {
    if (!dragPayload) return;
    if (dragPayload.source !== 'pinned' && dragPayload.source !== 'today') return;
    if (dragPayload.source === 'pinned') {
      if (dragPayload.itemId === item.id) return;
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, item.id)) return;
    }
    e.preventDefault();
    e.stopPropagation();
    clearDropIndicators();
    const r = row.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    row.classList.add(after ? 'drop-after' : 'drop-before');
  });
  row.addEventListener('drop', async (e) => {
    if (!dragPayload) return;
    if (dragPayload.source !== 'pinned' && dragPayload.source !== 'today') return;
    if (dragPayload.source === 'pinned' && dragPayload.itemId === item.id) return;
    e.preventDefault();
    e.stopPropagation();
    const r = row.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    clearDropIndicators();

    let movedItems = [];
    if (dragPayload.source === 'today') {
      movedItems = getDraggedTodayIds().map((tid) => makePinnedItemFromTodayTab(tid)).filter(Boolean);
      clearTodaySelection();
      if (movedItems.length === 0) return;
    } else {
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, item.id)) return;
      const moved = removePinnedItem(space, dragPayload.itemId);
      if (!moved) return;
      movedItems = [moved];
    }

    const targetIdx = parentList.findIndex((p) => p.id === item.id);
    const insertAt = targetIdx === -1 ? parentList.length : after ? targetIdx + 1 : targetIdx;
    parentList.splice(insertAt, 0, ...movedItems);
    await saveState(state);
    renderSpaceContent();
    if (dragPayload.source === 'today') {
      showToast(
        movedItems.length === 1
          ? (parentList === space.pinned ? 'Pinned to Space' : 'Pinned to Folder')
          : `Pinned ${movedItems.length} tabs`
      );
    }
  });

  const icon = document.createElement('span');
  icon.className = 'tab-favicon';
  if (item.customIcon) {
    icon.textContent = item.customIcon;
  } else if (isEasel) {
    icon.textContent = '▣';
  } else {
    const img = document.createElement('img');
    img.src = faviconForUrl(item.url, item.favicon);
    icon.appendChild(img);
  }
  row.appendChild(icon);

  const title = document.createElement('span');
  title.className = 'tab-title';
  title.textContent = isEasel
    ? state.easels?.[item.easelId]?.title || item.title || 'Untitled Easel'
    : item.title || item.url;
  if (isActive) {
    title.title = 'Click to rename';
    title.addEventListener('click', (e) => {
      e.stopPropagation();
      startInlineRenamePinned(title, item, isEasel);
    });
  }
  row.appendChild(title);

  row.addEventListener('contextmenu', (e) => {
    openPinnedContextMenu(e, space, item, title);
  });

  if (isEasel) {
    const badge = document.createElement('span');
    badge.className = 'easel-badge';
    badge.textContent = 'Easel';
    row.appendChild(badge);
  }

  const actions = document.createElement('div');
  actions.className = 'row-actions';
  const actionBtn = document.createElement('button');
  actionBtn.className = 'row-btn';
  if (openTab) {
    actionBtn.textContent = '−';
    actionBtn.title = 'Close Tab (keeps Pin)';
    actionBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await safeCloseTabs(openTab.id);
      item.tabId = undefined;
      await saveState(state);
      renderSpaceContent();
    });
  } else {
    actionBtn.textContent = '×';
    actionBtn.title = isEasel ? 'Remove Easel from Space' : 'Remove Pin';
    actionBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      removePinnedItem(space, item.id);
      await saveState(state);
      renderSpaceContent();
    });
  }
  actions.appendChild(actionBtn);
  row.appendChild(actions);

  row.addEventListener('click', async (e) => {
    if (isNonPrimaryOrCtxClick(e)) return;
    if (isEasel) {
      openEasel(item.easelId);
    } else {
      const existing = findPinnedLiveTab(item, space);
      if (existing) {
        await chrome.tabs.update(existing.id, { active: true });
      } else {
        const created = await createSpaceTab(item.url);
        if (created?.id) {
          const fresh = await loadState();
          const freshSpace = fresh.spaces.find((s) => s.id === space?.id) || fresh.spaces[0];
          const freshItem = freshSpace ? findInTree(freshSpace.pinned, item.id)?.item : null;
          if (freshItem) {
            freshItem.tabId = created.id;
            state = fresh;
            await saveState(fresh);
            renderSpaceContent();
          }
        }
      }
    }
  });

  return row;
}

function buildFolderGroup(space, folder, parentList) {
  if (!Array.isArray(folder.items)) folder.items = [];
  const group = document.createElement('div');
  group.className = 'folder-group';

  const row = document.createElement('div');
  row.className = 'tab-row folder-row';
  row.draggable = true;

  row.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    dragPayload = { source: 'pinned', itemId: folder.id };
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', folder.id);
  });
  row.addEventListener('dragend', () => {
    dragPayload = null;
    row.classList.remove('dragging');
    clearDropIndicators();
  });
  row.addEventListener('dragover', (e) => {
    if (!dragPayload) return;
    if (dragPayload.source !== 'pinned' && dragPayload.source !== 'today') return;
    if (dragPayload.source === 'pinned') {
      if (dragPayload.itemId === folder.id) return;
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, folder.id)) return;
    }
    e.preventDefault();
    e.stopPropagation();
    clearDropIndicators();

    const r = row.getBoundingClientRect();
    const relY = (e.clientY - r.top) / r.height;
    if (relY > 0.22 && relY < 0.78) {
      row.classList.add('drop-into');
    } else {
      row.classList.add(relY >= 0.5 ? 'drop-after' : 'drop-before');
    }
  });
  row.addEventListener('drop', async (e) => {
    if (!dragPayload) return;
    if (dragPayload.source !== 'pinned' && dragPayload.source !== 'today') return;
    if (dragPayload.source === 'pinned' && dragPayload.itemId === folder.id) return;
    e.preventDefault();
    e.stopPropagation();
    const dropInto = row.classList.contains('drop-into');
    const dropAfter = row.classList.contains('drop-after');
    clearDropIndicators();

    let movedItems = [];
    if (dragPayload.source === 'today') {
      movedItems = getDraggedTodayIds().map((tid) => makePinnedItemFromTodayTab(tid)).filter(Boolean);
      clearTodaySelection();
      if (movedItems.length === 0) return;
    } else {
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, folder.id)) return;
      const moved = removePinnedItem(space, dragPayload.itemId);
      if (!moved) return;
      movedItems = [moved];
    }

    if (dropInto) {
      folder.items.push(...movedItems);
      folder.collapsed = false;
      await saveState(state);
      renderSpaceContent();
      showToast(
        movedItems.length === 1
          ? `Moved into "${folder.title}"`
          : `Moved ${movedItems.length} tabs into "${folder.title}"`
      );
    } else {
      const targetIdx = parentList.findIndex((p) => p.id === folder.id);
      const insertAt = targetIdx === -1 ? parentList.length : dropAfter ? targetIdx + 1 : targetIdx;
      parentList.splice(insertAt, 0, ...movedItems);
      await saveState(state);
      renderSpaceContent();
    }
  });

  const glyph = document.createElement('span');
  glyph.className = 'folder-glyph';
  if (folder.customIcon) {
    glyph.textContent = folder.customIcon;
  } else {
    glyph.appendChild(createFolderIconSvg(Boolean(folder.collapsed)));
  }
  row.appendChild(glyph);

  const title = document.createElement('span');
  title.className = 'tab-title';
  title.textContent = folder.title || 'Folder';
  row.appendChild(title);

  function deepCloneTreeItem(node) {
    if (node.type === 'folder') {
      return {
        ...node,
        id: uid('fld'),
        items: (node.items || []).map(deepCloneTreeItem)
      };
    }
    return { ...node, id: uid('pin'), tabId: undefined };
  }

  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const folderName = folder.title || 'Folder';
    const childTabs = collectPinnedItems(folder.items).filter((it) => it.type === 'tab' && it.url);
    const otherSpaces = state.spaces.filter((s) => s.id !== space.id);

    const moveTargets = [
      ...otherSpaces.map((target) => ({
        label: `${target.icon || '✦'} ${target.name}`,
        action: async () => {
          const removed = removePinnedItem(space, folder.id);
          if (!removed) return;
          target.pinned.push(removed);
          await saveState(state);
          renderSpaceContent();
          showToast(`Moved "${folderName}" to ${target.name}`);
        }
      })),
      {
        label: '+ New Space...',
        action: async () => {
          const removed = removePinnedItem(space, folder.id);
          if (!removed) return;
          const newSpace = {
            id: uid('space'),
            name: folderName,
            headerTitle: '',
            icon: folder.customIcon || '✦',
            customIcon: '',
            themeId: space.themeId || 'midnight-indigo',
            customColor: '',
            favorites: [],
            pinned: [removed],
            tabIds: []
          };
          state.spaces.push(newSpace);
          state.activeSpaceId = newSpace.id;
          await saveState(state);
          await chrome.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {});
          await chrome.runtime.sendMessage({ type: 'ARC_SWITCH_SPACE', spaceId: newSpace.id, openBlankIfEmpty: true }).catch(() => {});
          renderSpaceContent();
          showToast(`Moved "${folderName}" to new Space`);
        }
      }
    ];

    openArcContextMenu(e.clientX, e.clientY, [
      {
        label: 'New Nested Folder...',
        action: async () => {
          const name = window.prompt('Nested folder name:', 'Subfolder');
          if (!name?.trim()) return;
          folder.items.unshift({
            id: uid('fld'),
            type: 'folder',
            title: name.trim(),
            collapsed: false,
            items: []
          });
          folder.collapsed = false;
          await saveState(state);
          renderSpaceContent();
        }
      },
      {
        label: `Turn "${folderName}" into Space`,
        action: async () => {
          removePinnedItem(space, folder.id);
          const newSpace = {
            id: uid('space'),
            name: folderName,
            headerTitle: '',
            icon: folder.customIcon || '✦',
            customIcon: '',
            themeId: space.themeId || 'midnight-indigo',
            customColor: '',
            favorites: [],
            pinned: (folder.items || []).map(deepCloneTreeItem),
            tabIds: []
          };
          state.spaces.push(newSpace);
          state.activeSpaceId = newSpace.id;
          await saveState(state);
          await chrome.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {});
          await chrome.runtime.sendMessage({ type: 'ARC_SWITCH_SPACE', spaceId: newSpace.id, openBlankIfEmpty: true }).catch(() => {});
          renderSpaceContent();
          showToast(`Turned "${folderName}" into a Space`);
        }
      },
      {
        label: 'Copy All Links',
        disabled: childTabs.length === 0,
        action: async () => {
          const urls = childTabs.map((t) => t.url).join('\n');
          await navigator.clipboard.writeText(urls).catch(() => {});
          showToast(`Copied ${childTabs.length} link${childTabs.length === 1 ? '' : 's'}`);
        }
      },
      {
        label: `Open All Tabs (${childTabs.length})`,
        disabled: childTabs.length === 0,
        action: async () => {
          for (const ct of childTabs) {
            await createSpaceTab(ct.url);
          }
        }
      },
      { sep: true },
      {
        label: 'Change Icon...',
        action: () => {
          openIconPickerModal(folder.customIcon || '', async (val) => {
            folder.customIcon = val;
            await saveState(state);
            renderSpaceContent();
          });
        }
      },
      {
        label: 'Rename...',
        action: async () => {
          const next = window.prompt('Folder name:', folderName);
          if (!next?.trim()) return;
          folder.title = next.trim();
          await saveState(state);
          renderSpaceContent();
        }
      },
      { sep: true },
      {
        label: 'Duplicate',
        action: async () => {
          const copy = deepCloneTreeItem(folder);
          copy.title = `${folderName} Copy`;
          const idx = parentList.findIndex((p) => p.id === folder.id);
          parentList.splice(idx === -1 ? parentList.length : idx + 1, 0, copy);
          await saveState(state);
          renderSpaceContent();
          showToast(`Duplicated "${folderName}"`);
        }
      },
      {
        label: 'Move to',
        submenu: moveTargets
      },
      { sep: true },
      {
        label: 'Delete',
        danger: true,
        action: async () => {
          removePinnedItem(space, folder.id);
          await saveState(state);
          renderSpaceContent();
          showToast(`Deleted "${folderName}"`);
        }
      }
    ]);
  });

  const actions = document.createElement('div');
  actions.className = 'row-actions';

  const addSubBtn = document.createElement('button');
  addSubBtn.className = 'row-btn';
  addSubBtn.textContent = '+';
  addSubBtn.title = 'New subfolder';
  addSubBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const name = window.prompt('Subfolder name:', 'Subfolder');
    if (!name?.trim()) return;
    folder.items.unshift({
      id: uid('fld'),
      type: 'folder',
      title: name.trim(),
      collapsed: false,
      items: []
    });
    folder.collapsed = false;
    await saveState(state);
    renderSpaceContent();
  });

  const renameBtn = document.createElement('button');
  renameBtn.className = 'row-btn';
  renameBtn.textContent = '✎';
  renameBtn.title = 'Rename folder';
  renameBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const next = window.prompt('Folder name:', folder.title || 'Folder');
    if (next && next.trim()) {
      folder.title = next.trim();
      await saveState(state);
      renderSpaceContent();
    }
  });

  const delBtn = document.createElement('button');
  delBtn.className = 'row-btn';
  delBtn.textContent = '×';
  delBtn.title = 'Delete folder (keeps items pinned)';
  delBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const idx = parentList.findIndex((p) => p.id === folder.id);
    if (idx !== -1) {
      parentList.splice(idx, 1, ...(folder.items || []));
      await saveState(state);
      renderSpaceContent();
    }
  });

  actions.append(addSubBtn, renameBtn, delBtn);
  row.appendChild(actions);

  row.addEventListener('click', async () => {
    folder.collapsed = !folder.collapsed;
    await saveState(state);
    renderSpaceContent();
  });

  group.appendChild(row);

  const children = document.createElement('div');
  children.className = `folder-children${folder.collapsed ? ' collapsed' : ''}`;

  if (folder.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'folder-empty';
    empty.textContent = 'Drag tabs or folders here';
    children.appendChild(empty);
  } else {
    for (const child of folder.items) {
      if (child.type === 'folder') {
        children.appendChild(buildFolderGroup(space, child, folder.items));
      } else {
        children.appendChild(buildPinnedItemRow(space, child, folder.items));
      }
    }
  }

  children.addEventListener('dragover', (e) => {
    if (!dragPayload) return;
    if (dragPayload.source !== 'pinned' && dragPayload.source !== 'today') return;
    if (dragPayload.source === 'pinned') {
      if (dragPayload.itemId === folder.id) return;
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, folder.id)) return;
    }
    e.preventDefault();
    e.stopPropagation();
    children.classList.add('drop-zone-active');
  });
  children.addEventListener('dragleave', (e) => {
    if (!children.contains(e.relatedTarget)) children.classList.remove('drop-zone-active');
  });
  children.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearDropIndicators();
    if (!dragPayload) return;
    let moved = null;
    if (dragPayload.source === 'today') {
      moved = makePinnedItemFromTodayTab(dragPayload.tabId);
    } else if (dragPayload.source === 'pinned') {
      if (dragPayload.itemId === folder.id) return;
      const dragged = findInTree(space.pinned, dragPayload.itemId)?.item;
      if (dragged?.type === 'folder' && isDescendant(dragged, folder.id)) return;
      moved = removePinnedItem(space, dragPayload.itemId);
    }
    if (!moved) return;
    folder.items.push(moved);
    folder.collapsed = false;
    await saveState(state);
    renderSpaceContent();
  });

  group.appendChild(children);
  return group;
}

function renderSpaceContent() {
  const space = getActiveSpace();
  applyTheme(space.themeId, space.customColor || '');
  renderSpaceIconInto(spaceIconEl, space);
  spaceNameEl.textContent = space.headerTitle || space.name;
  const isPinnedCollapsed = Boolean(space.pinnedCollapsed);
  spaceCollapseBtn?.classList.toggle('collapsed', isPinnedCollapsed);
  spaceCollapseBtn?.setAttribute('aria-expanded', String(!isPinnedCollapsed));
  pinnedList.classList.toggle('collapsed', isPinnedCollapsed);
  renderFavorites();

  // Render Pinned Tabs, Easels & Folders
  pinnedList.innerHTML = '';
  pinnedList.ondragover = (e) => {
    if (!dragPayload) return;
    if (dragPayload.source === 'today' || dragPayload.source === 'pinned') {
      e.preventDefault();
      pinnedList.classList.add('drop-zone-active');
    }
  };
  pinnedList.ondragleave = (e) => {
    if (!pinnedList.contains(e.relatedTarget)) pinnedList.classList.remove('drop-zone-active');
  };
  pinnedList.ondrop = async (e) => {
    e.preventDefault();
    clearDropIndicators();
    if (!dragPayload) return;
    if (dragPayload.source === 'today') {
      const movedItems = getDraggedTodayIds().map((tid) => makePinnedItemFromTodayTab(tid)).filter(Boolean);
      clearTodaySelection();
      if (movedItems.length === 0) return;
      space.pinned.push(...movedItems);
      await saveState(state);
      renderSpaceContent();
      showToast(movedItems.length === 1 ? 'Pinned to Space' : `Pinned ${movedItems.length} tabs to Space`);
    } else if (dragPayload.source === 'pinned') {
      const moved = removePinnedItem(space, dragPayload.itemId);
      if (!moved) return;
      space.pinned.push(moved);
      await saveState(state);
      renderSpaceContent();
    }
  };

  if (space.pinned.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = 'Drag tabs here, create a Folder, or open an Easel';
    pinnedList.appendChild(empty);
  } else {
    for (const item of space.pinned) {
      if (item.type === 'folder') {
        pinnedList.appendChild(buildFolderGroup(space, item, space.pinned));
      } else {
        pinnedList.appendChild(buildPinnedItemRow(space, item, space.pinned));
      }
    }
  }

  // Render Today Tabs (excluding the single live tab claimed by each Favorite or Pinned item)
  todayList.innerHTML = '';
  const spaceFavs = getSpaceFavorites(space);
  const claimedTabIds = getClaimedSpaceTabIds(space);
  const spaceTabs = space.tabIds
    .map((id) => liveTabs.find((t) => t.id === id))
    .filter((t) => t && !claimedTabIds.has(t.id));

  const NONE_SPLIT = -1;
  const renderedSplitIds = new Set();

  for (let tabIdx = 0; tabIdx < spaceTabs.length; tabIdx++) {
    const tab = spaceTabs[tabIdx];
    const hasSplit = typeof tab.splitViewId === 'number' && tab.splitViewId !== NONE_SPLIT && tab.splitViewId >= 0;
    if (hasSplit) {
      if (renderedSplitIds.has(tab.splitViewId)) continue;
      const paired = spaceTabs.filter((t) => t.splitViewId === tab.splitViewId);
      if (paired.length >= 2) {
        renderedSplitIds.add(tab.splitViewId);
        const pairEl = document.createElement('div');
        pairEl.className = `split-tab-pair${paired.some((p) => p.id === activeTabId) ? ' has-active' : ''}`;
        paired.slice(0, 2).forEach((pt) => {
          const half = document.createElement('div');
          half.className = `split-tab-half${pt.id === activeTabId ? ' active' : ''}`;
          const ov = getTabOverride(pt.id);
          const ic = document.createElement('span');
          ic.className = 'tab-favicon';
          if (ov?.customIcon) {
            ic.textContent = ov.customIcon;
          } else if (pt.favIconUrl) {
            const img = document.createElement('img');
            img.src = pt.favIconUrl;
            ic.appendChild(img);
          } else {
            ic.textContent = '○';
          }
          half.appendChild(ic);
          const tl = document.createElement('span');
          tl.className = 'tab-title';
          tl.textContent = ov?.title || pt.title || pt.url || 'Tab';
          half.appendChild(tl);
          half.addEventListener('click', (e) => {
            if (isNonPrimaryOrCtxClick(e)) return;
            chrome.tabs.update(pt.id, { active: true });
          });
          half.addEventListener('contextmenu', (e) => {
            const pIdx = spaceTabs.findIndex((x) => x.id === pt.id);
            openTodayTabContextMenu(e, pt, space, spaceTabs, pIdx);
          });
          pairEl.appendChild(half);
        });
        todayList.appendChild(pairEl);
        continue;
      }
    }

    // Arcfy Split View tab (src/split/split.html?left=...&right=...) rendered as Arc double-pill
    if (tab.url?.includes('src/split/split.html')) {
      let leftU = '';
      let rightU = '';
      try {
        const sp = new URL(tab.url).searchParams;
        leftU = sp.get('left') || '';
        rightU = sp.get('right') || '';
      } catch {}
      const pairEl = document.createElement('div');
      pairEl.className = `split-tab-pair${tab.id === activeTabId ? ' has-active' : ''}`;
      [leftU, rightU].forEach((u) => {
        const half = document.createElement('div');
        half.className = `split-tab-half${tab.id === activeTabId ? ' active' : ''}`;
        const ic = document.createElement('span');
        ic.className = 'tab-favicon';
        if (u) {
          const img = document.createElement('img');
          img.src = faviconForUrl(u);
          ic.appendChild(img);
        } else {
          ic.textContent = '◫';
        }
        half.appendChild(ic);
        const tl = document.createElement('span');
        tl.className = 'tab-title';
        let label = u || 'Split';
        try {
          label = new URL(u).hostname.replace(/^www\./, '');
        } catch {}
        tl.textContent = label;
        half.appendChild(tl);
        half.addEventListener('click', (e) => {
          if (isNonPrimaryOrCtxClick(e)) return;
          chrome.tabs.update(tab.id, { active: true });
        });
        half.addEventListener('contextmenu', (e) => {
          openTodayTabContextMenu(e, tab, space, spaceTabs, tabIdx);
        });
        pairEl.appendChild(half);
      });
      todayList.appendChild(pairEl);
      continue;
    }

    const override = getTabOverride(tab.id);
    const isSelected = selectedTodayIds.has(tab.id);
    const row = document.createElement('div');
    row.className = `tab-row${tab.id === activeTabId ? ' active' : ''}${isSelected ? ' selected' : ''}`;
    row.draggable = true;

    row.addEventListener('contextmenu', (e) => {
      if (selectedTodayIds.has(tab.id) && selectedTodayIds.size > 1) {
        e.preventDefault();
        e.stopPropagation();
        const selTabs = spaceTabs.filter((t) => selectedTodayIds.has(t.id));
        const otherSpaces = state.spaces.filter((s) => s.id !== space.id);
        openArcContextMenu(e.clientX, e.clientY, [
          {
            label: `Move ${selTabs.length} Tabs to`,
            submenu: [
              {
                label: '★ Favorites',
                action: async () => {
                  const spaceFavs = getSpaceFavorites(space);
                  let count = 0;
                  for (const st of selTabs) {
                    if (spaceFavs.length >= 20) break;
                    if (!st.url || /^(chrome|edge|about):/i.test(st.url) || isFavoriteTab(st, spaceFavs)) continue;
                    spaceFavs.push({ id: uid('fav'), title: getTabOverride(st.id)?.title || st.title || st.url, url: st.url, favicon: st.favIconUrl || '', tabId: st.id });
                    count++;
                  }
                  clearTodaySelection();
                  await saveState(state);
                  renderSpaceContent();
                  showToast(`Moved ${count} tabs to Favorites`);
                }
              },
              {
                label: '↑ Pinned in this Space',
                action: async () => {
                  const items = selTabs.map((st) => makePinnedItemFromTodayTab(st.id)).filter(Boolean);
                  space.pinned.push(...items);
                  clearTodaySelection();
                  await saveState(state);
                  renderSpaceContent();
                  showToast(`Pinned ${items.length} tabs`);
                }
              },
              ...otherSpaces.map((target) => ({
                label: `${target.icon || '✦'} ${target.name}`,
                action: async () => {
                  const idsToClose = [];
                  for (const st of selTabs) {
                    if (!st.url) continue;
                    const opts = { url: st.url, active: false };
                    if (target.cookieStoreId) opts.cookieStoreId = target.cookieStoreId;
                    const created = await chrome.tabs.create(opts);
                    if (created?.id) target.tabIds.push(created.id);
                    idsToClose.push(st.id);
                  }
                  space.tabIds = space.tabIds.filter((id) => !idsToClose.includes(id));
                  clearTodaySelection();
                  await saveState(state);
                  if (idsToClose.length) await safeCloseTabs(idsToClose);
                  renderSpaceContent();
                  showToast(`Moved ${idsToClose.length} tabs to ${target.name}`);
                }
              }))
            ]
          },
          { sep: true },
          {
            label: `Archive ${selTabs.length} Tabs`,
            action: async () => {
              if (!Array.isArray(state.archivedTabs)) state.archivedTabs = [];
              const ids = selTabs.map((t) => t.id);
              for (const st of selTabs) {
                if (st.url) state.archivedTabs.unshift({ title: getTabOverride(st.id)?.title || st.title || st.url, url: st.url, archivedAt: Date.now() });
              }
              state.archivedTabs = state.archivedTabs.slice(0, 100);
              space.tabIds = space.tabIds.filter((id) => !ids.includes(id));
              clearTodaySelection();
              await saveState(state);
              await safeCloseTabs(ids);
              showToast(`Archived ${ids.length} tabs`);
            }
          },
          {
            label: `Close ${selTabs.length} Tabs`,
            danger: true,
            action: async () => {
              const ids = selTabs.map((t) => t.id);
              space.tabIds = space.tabIds.filter((id) => !ids.includes(id));
              clearTodaySelection();
              await saveState(state);
              await safeCloseTabs(ids);
            }
          },
          { sep: true },
          {
            label: 'Clear Selection',
            action: () => {
              clearTodaySelection();
              renderSpaceContent();
            }
          }
        ]);
        return;
      }
      openTodayTabContextMenu(e, tab, space, spaceTabs, tabIdx);
    });

    row.addEventListener('dragstart', (e) => {
      const tabIds = selectedTodayIds.has(tab.id) && selectedTodayIds.size > 1
        ? spaceTabs.filter((t) => selectedTodayIds.has(t.id)).map((t) => t.id)
        : [tab.id];
      dragPayload = { source: 'today', tabId: tab.id, tabIds };
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', tabIds.join(','));
    });
    row.addEventListener('dragend', () => {
      dragPayload = null;
      row.classList.remove('dragging');
      clearDropIndicators();
    });
    row.addEventListener('dragover', (e) => {
      if (dragPayload?.source === 'today' && !getDraggedTodayIds().includes(tab.id)) {
        e.preventDefault();
        clearDropIndicators();
        const r = row.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        row.classList.add(after ? 'drop-after' : 'drop-before');
      }
    });
    row.addEventListener('drop', async (e) => {
      const draggedIds = getDraggedTodayIds();
      if (dragPayload?.source === 'today' && draggedIds.length > 0 && !draggedIds.includes(tab.id)) {
        e.preventDefault();
        const r = row.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        clearDropIndicators();

        space.tabIds = space.tabIds.filter((id) => !draggedIds.includes(id));
        const toIdx = space.tabIds.indexOf(tab.id);
        const insertAt = toIdx === -1 ? space.tabIds.length : after ? toIdx + 1 : toIdx;
        space.tabIds.splice(insertAt, 0, ...draggedIds);
        await saveState(state);
        renderSpaceContent();
      }
    });

    const icon = document.createElement('span');
    icon.className = 'tab-favicon';
    if (override?.customIcon) {
      icon.textContent = override.customIcon;
    } else if (tab.url?.includes('src/easel/easel.html')) {
      icon.textContent = '▣';
    } else if (tab.favIconUrl) {
      const img = document.createElement('img');
      img.src = tab.favIconUrl;
      icon.appendChild(img);
    } else {
      icon.textContent = '○';
    }
    row.appendChild(icon);

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = override?.title || tab.title || tab.url || 'New Tab';
    row.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const peekBtn = document.createElement('button');
    peekBtn.className = 'row-btn';
    peekBtn.textContent = '◱';
    peekBtn.title = 'Open in Peek Window';
    peekBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (tab.url) {
        chrome.runtime.sendMessage({ type: 'ARC_OPEN_PEEK', url: tab.url });
      }
    });

    const pinBtn = document.createElement('button');
    pinBtn.className = 'row-btn';
    pinBtn.textContent = '↑';
    pinBtn.title = 'Pin to Space';
    pinBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!tab.url) return;
      space.pinned.push({
        id: uid('pin'),
        type: 'tab',
        title: tab.title || tab.url,
        url: tab.url,
        favicon: tab.favIconUrl || '',
        tabId: tab.id
      });
      await saveState(state);
      renderSpaceContent();
      showToast('Pinned to Space');
    });

    const closeBtn = document.createElement('button');
    closeBtn.className = 'row-btn';
    closeBtn.textContent = '×';
    closeBtn.title = 'Close tab';
    closeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await safeCloseTabs(tab.id);
    });

    actions.append(peekBtn, pinBtn, closeBtn);
    row.appendChild(actions);

    row.addEventListener('click', (e) => {
      if (e.button !== 0 || Date.now() - lastCtxMenuAt < 300) return;
      const isMac = navigator.platform.toUpperCase().includes('MAC');
      const isMod = isMac ? e.metaKey : e.ctrlKey;
      if (e.shiftKey) {
        e.preventDefault();
        const anchorId = lastSelectedTodayId ?? activeTabId;
        const anchorIdx = spaceTabs.findIndex((t) => t.id === anchorId);
        const curIdx = tabIdx;
        if (anchorIdx !== -1) {
          const [start, end] = anchorIdx < curIdx ? [anchorIdx, curIdx] : [curIdx, anchorIdx];
          if (!isMod) selectedTodayIds.clear();
          for (let i = start; i <= end; i++) selectedTodayIds.add(spaceTabs[i].id);
        } else {
          selectedTodayIds.add(tab.id);
        }
        renderSpaceContent();
        return;
      }
      if (isMod) {
        e.preventDefault();
        if (selectedTodayIds.has(tab.id)) selectedTodayIds.delete(tab.id);
        else selectedTodayIds.add(tab.id);
        lastSelectedTodayId = tab.id;
        renderSpaceContent();
        return;
      }
      if (e.ctrlKey) return;
      clearTodaySelection();
      lastSelectedTodayId = tab.id;
      chrome.tabs.update(tab.id, { active: true });
    });

    todayList.appendChild(row);
  }

  // Render Bottom Space Dock (click to switch; right-click or double-click to edit)
  spaceDots.innerHTML = '';
  for (const s of state.spaces) {
    const btn = document.createElement('button');
    btn.className = `space-dot${s.id === space.id ? ' active' : ''}`;
    renderSpaceIconInto(btn, s);
    btn.title = `${s.name} (right-click or double-click to edit)`;
    btn.addEventListener('click', () => {
      const targetIdx = state.spaces.findIndex((x) => x.id === s.id);
      const currentIdx = getActiveSpaceIndex();
      if (targetIdx !== currentIdx) {
        switchToSpaceIndex(targetIdx, targetIdx > currentIdx ? 1 : -1);
      }
    });
    btn.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openSpaceModal('edit', s.id);
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openSpaceModal('edit', s.id);
    });

    if (s.id !== space.id) {
      btn.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        if (!['today', 'pinned', 'favorite'].includes(dragPayload.source)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        btn.classList.add('drop-zone-active');
      });
      btn.addEventListener('dragleave', () => {
        btn.classList.remove('drop-zone-active');
      });
      btn.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearDropIndicators();
        if (!dragPayload) return;
        const target = state.spaces.find((x) => x.id === s.id);
        if (!target || target.id === space.id) return;

        if (dragPayload.source === 'today') {
          const ids = getDraggedTodayIds();
          clearTodaySelection();
          const tabsToMove = ids
            .map((id) => liveTabs.find((t) => t.id === id))
            .filter((t) => t?.url);
          if (tabsToMove.length === 0) return;
          const newIds = [];
          const oldIds = [];
          for (const t of tabsToMove) {
            const opts = { url: t.url, active: false };
            if (target.cookieStoreId && !/^moz-extension:/i.test(t.url)) {
              opts.cookieStoreId = target.cookieStoreId;
            }
            const created = await chrome.tabs.create(opts);
            if (created?.id) {
              target.tabIds.push(created.id);
              newIds.push(created.id);
            }
            oldIds.push(t.id);
          }
          if (newIds.length > 0 && chrome.tabs.hide) {
            await chrome.tabs.hide(newIds).catch(() => {});
          }
          space.tabIds = space.tabIds.filter((id) => !oldIds.includes(id));
          await saveState(state);
          await safeCloseTabs(oldIds);
          renderSpaceContent();
          showToast(
            tabsToMove.length === 1
              ? `Moved to ${target.name}`
              : `Moved ${tabsToMove.length} tabs to ${target.name}`
          );
        } else if (dragPayload.source === 'pinned') {
          const moved = removePinnedItem(space, dragPayload.itemId);
          if (!moved) return;
          const clearTabIds = (node) => {
            if (!node) return;
            node.tabId = undefined;
            if (Array.isArray(node.items)) node.items.forEach(clearTabIds);
          };
          clearTabIds(moved);
          target.pinned.push(moved);
          await saveState(state);
          renderSpaceContent();
          showToast(`Moved to ${target.name}`);
        } else if (dragPayload.source === 'favorite') {
          const srcFavs = getSpaceFavorites(space);
          const dstFavs = getSpaceFavorites(target);
          if (dstFavs.length >= 20) {
            showToast(`${target.name} Favorites is full (max 20)`);
            return;
          }
          const idx = srcFavs.findIndex((f) => f.id === dragPayload.favId);
          if (idx === -1) return;
          const [movedFav] = srcFavs.splice(idx, 1);
          movedFav.tabId = undefined;
          dstFavs.push(movedFav);
          await saveState(state);
          renderSpaceContent();
          showToast(`Moved Favorite to ${target.name}`);
        }
      });
    }

    spaceDots.appendChild(btn);
  }
}

async function switchToSpaceIndex(newIdx, direction = 0) {
  if (newIdx < 0 || newIdx >= state.spaces.length) return;
  const target = state.spaces[newIdx];
  state.activeSpaceId = target.id;

  // Smooth horizontal slide-in animation matching swipe direction.
  if (direction !== 0) {
    spaceTrack.style.transition = 'none';
    spaceTrack.style.transform = `translateX(${direction * 42}px)`;
    spaceTrack.style.opacity = '0.25';
    renderSpaceContent();
    requestAnimationFrame(() => {
      spaceTrack.style.transition =
        'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease';
      spaceTrack.style.transform = 'translateX(0)';
      spaceTrack.style.opacity = '1';
    });
  } else {
    renderSpaceContent();
  }

  // Delegate container tab show/hide + activation to background.js
  await chrome.runtime.sendMessage({
    type: 'ARC_SWITCH_SPACE',
    spaceId: target.id,
    openBlankIfEmpty: true
  });
}

// ---------------------------------------------------------------------------
// Trackpad Horizontal Two-Finger Swipe Gesture Engine
// ---------------------------------------------------------------------------
let swipeAccum = 0;
let swipeResetTimer = null;
let swipeCooldownUntil = 0;

function hideSwipeHints() {
  swipeHintLeft.style.opacity = '0';
  swipeHintRight.style.opacity = '0';
}

sidebarShell.addEventListener(
  'wheel',
  (e) => {
    if (!spaceModal.classList.contains('hidden')) return;
    // Only intercept clearly horizontal gestures (two-finger trackpad swipe).
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    if (absX < 3 || absX <= absY * 1.15) return;

    e.preventDefault();

    const now = performance.now();
    if (now < swipeCooldownUntil) return;

    const currentIdx = getActiveSpaceIndex();
    // macOS natural scrolling: swiping fingers left gives positive deltaX -> move to next Space.
    swipeAccum += e.deltaX;

    const atStart = currentIdx === 0 && swipeAccum < 0;
    const atEnd = currentIdx === state.spaces.length - 1 && swipeAccum > 0;
    const damping = atStart || atEnd ? 0.18 : 0.65;
    const visualOffset = Math.max(-72, Math.min(72, -swipeAccum * damping));

    spaceTrack.style.transition = 'none';
    spaceTrack.style.transform = `translateX(${visualOffset}px)`;

    // Show adjacent Space preview pill while swiping
    if (swipeAccum > 18 && currentIdx < state.spaces.length - 1) {
      const next = state.spaces[currentIdx + 1];
      swipeHintRight.textContent = `${next.icon} ${next.name} →`;
      swipeHintRight.style.opacity = String(Math.min(1, swipeAccum / 55));
      swipeHintLeft.style.opacity = '0';
    } else if (swipeAccum < -18 && currentIdx > 0) {
      const prev = state.spaces[currentIdx - 1];
      swipeHintLeft.textContent = `← ${prev.icon} ${prev.name}`;
      swipeHintLeft.style.opacity = String(Math.min(1, -swipeAccum / 55));
      swipeHintRight.style.opacity = '0';
    } else {
      hideSwipeHints();
    }

    const TRIGGER_PX = 64;
    if (swipeAccum >= TRIGGER_PX && currentIdx < state.spaces.length - 1) {
      swipeAccum = 0;
      swipeCooldownUntil = now + 440;
      hideSwipeHints();
      switchToSpaceIndex(currentIdx + 1, 1);
      return;
    }
    if (swipeAccum <= -TRIGGER_PX && currentIdx > 0) {
      swipeAccum = 0;
      swipeCooldownUntil = now + 440;
      hideSwipeHints();
      switchToSpaceIndex(currentIdx - 1, -1);
      return;
    }

    // Snap back if the user stops swiping before threshold.
    clearTimeout(swipeResetTimer);
    swipeResetTimer = setTimeout(() => {
      swipeAccum = 0;
      hideSwipeHints();
      spaceTrack.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      spaceTrack.style.transform = 'translateX(0)';
    }, 150);
  },
  { passive: false }
);

// Keyboard fallback: Alt+Left / Alt+Right to switch Spaces
window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    const idx = getActiveSpaceIndex();
    if (e.key === 'ArrowRight' && idx < state.spaces.length - 1) {
      switchToSpaceIndex(idx + 1, 1);
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      switchToSpaceIndex(idx - 1, -1);
    }
  }
});

// Lock accidental pinch-zoom / keyboard zoom inside the sidebar panel
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey) e.preventDefault();
  },
  { passive: false }
);
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && ['+', '=', '-', '_', '0'].includes(e.key)) {
    e.preventDefault();
  }
});

// Arc-style URL Pill & Site Control Center Popover
const sitePopover = document.getElementById('site-popover');
const btnSiteMenu = document.getElementById('btn-site-menu');
const btnCopyUrl = document.getElementById('btn-copy-url');
let currentFullUrl = '';

function formatDisplayUrl(url) {
  if (!url) return '';
  if (url.includes('/src/easel/easel.html')) return 'Arcfy Easel';
  if (url.includes('/src/setup/setup.html')) return 'Arcfy Setup';
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.hostname.replace(/^www\./, '');
    }
    return url;
  } catch {
    return url;
  }
}

function syncUrlBar() {
  const active = liveTabs.find((t) => t.id === activeTabId);
  currentFullUrl = active?.url || '';
  if (document.activeElement !== omniboxInput) {
    omniboxInput.value = formatDisplayUrl(currentFullUrl);
  }
}

omniboxInput.addEventListener('focus', () => {
  omniboxInput.value = currentFullUrl;
  requestAnimationFrame(() => omniboxInput.select());
});

omniboxInput.addEventListener('blur', () => {
  omniboxInput.value = formatDisplayUrl(currentFullUrl);
});

function closeSitePopover() {
  sitePopover?.classList.add('hidden');
  btnSiteMenu?.classList.remove('open');
}

btnSiteMenu?.addEventListener('click', (e) => {
  e.stopPropagation();
  const isHidden = sitePopover.classList.toggle('hidden');
  btnSiteMenu.classList.toggle('open', !isHidden);
});

document.addEventListener('click', (e) => {
  if (!sitePopover || sitePopover.classList.contains('hidden')) return;
  if (!sitePopover.contains(e.target) && e.target !== btnSiteMenu && !btnSiteMenu?.contains(e.target)) {
    closeSitePopover();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSitePopover();
});

btnCopyUrl?.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!currentFullUrl) {
    showToast('No URL to copy');
    return;
  }
  try {
    await navigator.clipboard.writeText(currentFullUrl);
    showToast('Copied URL');
  } catch {
    showToast('Could not copy URL');
  }
});

document.getElementById('btn-nav-back')?.addEventListener('click', () => {
  closeSitePopover();
  if (activeTabId) chrome.tabs.goBack?.(activeTabId).catch?.(() => {});
});
document.getElementById('btn-nav-forward')?.addEventListener('click', () => {
  closeSitePopover();
  if (activeTabId) chrome.tabs.goForward?.(activeTabId).catch?.(() => {});
});
document.getElementById('btn-nav-reload')?.addEventListener('click', () => {
  closeSitePopover();
  if (activeTabId) chrome.tabs.reload?.(activeTabId).catch?.(() => {});
});

// ---------------------------------------------------------------------------
// Actions & Controls
// ---------------------------------------------------------------------------
omniboxForm.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const activeTab = liveTabs.find((t) => t.id === activeTabId);
  const url = activeTab?.url || '';
  const hasWebUrl = Boolean(url && /^https?:\/\//i.test(url));

  openArcContextMenu(e.clientX, e.clientY, [
    {
      label: 'Copy URL',
      hint: '⇧⌘C',
      disabled: !url,
      action: async () => {
        if (!url) return;
        await navigator.clipboard.writeText(url).catch(() => {});
        showToast('URL copied');
      }
    },
    {
      label: 'Copy Clean URL',
      disabled: !hasWebUrl,
      action: async () => {
        if (!hasWebUrl) return;
        let clean = url;
        try {
          const u = new URL(url);
          for (const key of [...u.searchParams.keys()]) {
            if (/^(utm_|fbclid|gclid|mc_cid|mc_eid|ref|igshid|si)$/i.test(key)) {
              u.searchParams.delete(key);
            }
          }
          clean = u.toString();
        } catch {}
        await navigator.clipboard.writeText(clean).catch(() => {});
        showToast('Clean URL copied');
      }
    },
    { sep: true },
    {
      label: 'Capture...',
      disabled: !hasWebUrl,
      action: () => {
        chrome.runtime.sendMessage({ type: 'ARC_TRIGGER_CAPTURE' }).catch(() => {});
      }
    },
    {
      label: 'Capture Visible Page',
      disabled: !hasWebUrl,
      action: async () => {
        try {
          const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png' });
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `arcfy-capture-${Date.now()}.png`;
          a.click();
          showToast('Saved page capture');
        } catch {
          showToast('Could not capture this page');
        }
      }
    },
    { sep: true },
    {
      label: 'Boost this Site',
      disabled: !hasWebUrl,
      action: () => {
        chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {});
      }
    },
    {
      label: 'Reload Page',
      disabled: !activeTabId,
      action: () => {
        if (activeTabId) chrome.tabs.reload(activeTabId);
      }
    }
  ]);
});

omniboxForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = omniboxInput.value.trim();
  if (!raw) return;
  let url = raw;
  if (!/^(https?|about|moz-extension|chrome|edge):/i.test(raw)) {
    if (/^[\w-]+(\.[\w-]+)+/.test(raw) && !raw.includes(' ')) {
      url = `https://${raw}`;
    } else {
      url = `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
    }
  }
  omniboxInput.blur();
  try {
    if (activeTabId) {
      await chrome.tabs.update(activeTabId, { url });
    } else {
      await createSpaceTab(url);
    }
  } catch {
    const isMac = navigator.platform.toUpperCase().includes('MAC');
    const shortcut = isMac ? 'Cmd+L, Cmd+V, Enter' : 'Ctrl+L, Ctrl+V, Enter';
    await navigator.clipboard.writeText(url).catch(() => {});
    showToast(`Browser blocks extensions from opening ${url}. Copied! Press ${shortcut}`);
  }
});

document.getElementById('btn-new-tab')?.addEventListener('click', () => {
  createSpaceTab();
});

document.getElementById('btn-inline-new-tab')?.addEventListener('click', () => {
  createSpaceTab();
});

document.getElementById('btn-new-easel')?.addEventListener('click', async () => {
  closeSitePopover();
  const space = getActiveSpace();
  const easelId = uid('easel');
  const count = Object.values(state.easels || {}).filter((e) => e.spaceId === space.id).length + 1;
  const title = `${space.name} Easel ${count}`;
  state.easels[easelId] = {
    id: easelId,
    title,
    spaceId: space.id,
    background: '#161722',
    grid: true,
    updatedAt: Date.now(),
    items: [],
    strokes: []
  };
  space.pinned.push({
    id: uid('pin'),
    type: 'easel',
    easelId,
    title
  });
  await saveState(state);
  renderSpaceContent();
  openEasel(easelId);
});

document.getElementById('btn-import-arc-easel')?.addEventListener('click', async () => {
  closeSitePopover();
  const input = window.prompt('Paste an Arc Easel share link (https://arc.net/e/...):');
  if (!input?.trim()) return;
  showToast('Importing Arc Easel...');
  try {
    const space = getActiveSpace();
    const imported = await importArcEaselFromUrl(input, space.id);
    state.easels[imported.id] = imported;
    space.pinned.push({
      id: uid('pin'),
      type: 'easel',
      easelId: imported.id,
      title: imported.title
    });
    await saveState(state);
    renderSpaceContent();
    showToast(`Imported "${imported.title}"`);
    openEasel(imported.id);
  } catch (err) {
    showToast(err?.message || 'Failed to import Arc Easel');
  }
});

document.getElementById('btn-boost')?.addEventListener('click', async () => {
  closeSitePopover();
  const res = await chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' });
  if (!res?.ok) {
    showToast(res?.error || 'Open a normal webpage to boost it');
  }
});

document.getElementById('btn-capture')?.addEventListener('click', async () => {
  closeSitePopover();
  const res = await chrome.runtime.sendMessage({ type: 'ARC_TRIGGER_CAPTURE' });
  if (!res?.ok) {
    showToast(res?.error || 'Open a normal webpage to capture');
  } else {
    showToast('Drag on the page to capture');
  }
});

document.getElementById('btn-new-folder')?.addEventListener('click', async () => {
  const name = window.prompt('New folder name:', 'Folder');
  if (!name?.trim()) return;
  const space = getActiveSpace();
  space.pinned.unshift({
    id: uid('fld'),
    type: 'folder',
    title: name.trim(),
    collapsed: false,
    items: []
  });
  await saveState(state);
  renderSpaceContent();
  showToast(`Created folder "${name.trim()}"`);
});

document.getElementById('btn-pin-current').addEventListener('click', async () => {
  const tab = liveTabs.find((t) => t.id === activeTabId);
  if (!tab?.url) return;
  const space = getActiveSpace();
  space.pinned.push({
    id: uid('pin'),
    type: 'tab',
    title: tab.title || tab.url,
    url: tab.url,
    favicon: tab.favIconUrl || '',
    tabId: tab.id
  });
  await saveState(state);
  renderSpaceContent();
  showToast('Pinned to Space');
});

document.getElementById('btn-clear-today').addEventListener('click', async () => {
  const space = getActiveSpace();
  const toClose = space.tabIds.filter((id) => id !== activeTabId);
  if (toClose.length === 0) {
    showToast('Nothing to clear');
    return;
  }
  for (const id of toClose) {
    const tab = liveTabs.find((t) => t.id === id);
    if (tab?.url) {
      state.archivedTabs.unshift({
        title: tab.title || tab.url,
        url: tab.url,
        spaceId: space.id,
        archivedAt: Date.now()
      });
    }
  }
  state.archivedTabs = state.archivedTabs.slice(0, 200);
  await saveState(state);
  await safeCloseTabs(toClose);
  showToast(`Archived ${toClose.length} tab${toClose.length === 1 ? '' : 's'}`);
});

// Space Modal (Create / Edit)
function openSpaceModal(mode, targetSpaceId = null) {
  modalMode = mode;
  const space =
    (targetSpaceId && state.spaces.find((s) => s.id === targetSpaceId)) || getActiveSpace();
  modalTargetSpaceId = mode === 'create' ? null : space.id;
  spaceModalTitle.textContent = mode === 'create' ? 'New Space' : `Edit "${space.name}"`;
  spaceModalName.value = mode === 'create' ? '' : space.name;
  if (spaceModalHeader) spaceModalHeader.value = mode === 'create' ? '' : space.headerTitle || '';
  modalSelectedIcon = mode === 'create' ? '🚀' : space.icon || '✦';
  modalCustomIcon = mode === 'create' ? '' : space.customIcon || '';
  modalSelectedTheme = mode === 'create' ? SPACE_THEMES[1].id : space.themeId;
  modalCustomColor = mode === 'create' ? '' : space.customColor || '';

  if (spaceModalIconInput) spaceModalIconInput.value = modalCustomIcon ? '' : modalSelectedIcon;
  if (spaceIconPreview) {
    spaceIconPreview.src = modalCustomIcon || '';
    spaceIconPreview.classList.toggle('hidden', !modalCustomIcon);
  }
  if (spaceModalColor) {
    spaceModalColor.value = modalCustomColor || getTheme(modalSelectedTheme).swatch;
  }

  btnDeleteSpace.classList.toggle('hidden', mode === 'create' || state.spaces.length <= 1);

  iconPicker.innerHTML = '';
  for (const ic of SPACE_ICONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `icon-choice${!modalCustomIcon && ic === modalSelectedIcon ? ' selected' : ''}`;
    b.textContent = ic;
    b.addEventListener('click', () => {
      modalSelectedIcon = ic;
      modalCustomIcon = '';
      if (spaceModalIconInput) spaceModalIconInput.value = ic;
      if (spaceIconPreview) spaceIconPreview.classList.add('hidden');
      iconPicker.querySelectorAll('.icon-choice').forEach((el) => el.classList.remove('selected'));
      b.classList.add('selected');
    });
    iconPicker.appendChild(b);
  }

  themePicker.innerHTML = '';
  for (const t of SPACE_THEMES) {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = `theme-swatch${!modalCustomColor && t.id === modalSelectedTheme ? ' selected' : ''}`;
    sw.style.background = t.swatch;
    sw.title = t.name;
    sw.addEventListener('click', () => {
      modalSelectedTheme = t.id;
      modalCustomColor = '';
      if (spaceModalColor) spaceModalColor.value = t.swatch;
      themePicker.querySelectorAll('.theme-swatch').forEach((el) => el.classList.remove('selected'));
      sw.classList.add('selected');
    });
    themePicker.appendChild(sw);
  }

  spaceModal.classList.remove('hidden');
  spaceModalName.focus();
  spaceModalName.select();
}

spaceModalIconInput?.addEventListener('input', () => {
  const val = spaceModalIconInput.value.trim();
  if (val) {
    modalSelectedIcon = val;
    modalCustomIcon = '';
    if (spaceIconPreview) spaceIconPreview.classList.add('hidden');
    iconPicker.querySelectorAll('.icon-choice').forEach((el) => {
      el.classList.toggle('selected', el.textContent === val);
    });
  }
});

document.getElementById('btn-upload-space-icon')?.addEventListener('click', () => {
  spaceIconFile?.click();
});

spaceIconFile?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    modalCustomIcon = await resizeIconFile(file);
    if (spaceIconPreview) {
      spaceIconPreview.src = modalCustomIcon;
      spaceIconPreview.classList.remove('hidden');
    }
    if (spaceModalIconInput) spaceModalIconInput.value = '';
    iconPicker.querySelectorAll('.icon-choice').forEach((el) => el.classList.remove('selected'));
  } catch {
    showToast('Could not load image');
  }
  e.target.value = '';
});

spaceModalColor?.addEventListener('input', () => {
  modalCustomColor = spaceModalColor.value;
  themePicker.querySelectorAll('.theme-swatch').forEach((el) => el.classList.remove('selected'));
});

document.getElementById('btn-space-theme').addEventListener('click', () => openSpaceModal('edit'));
document.getElementById('btn-add-space').addEventListener('click', () => openSpaceModal('create'));
document.getElementById('btn-open-setup')?.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/setup/setup.html') });
});
document.getElementById('btn-modal-cancel').addEventListener('click', () =>
  spaceModal.classList.add('hidden')
);

async function saveSpaceModal() {
  const name = spaceModalName.value.trim() || 'Untitled';
  const headerTitle = spaceModalHeader?.value.trim() || '';
  const icon = spaceModalIconInput?.value.trim() || modalSelectedIcon || '✦';
  if (modalMode === 'create') {
    const newSpace = {
      id: uid('space'),
      name,
      headerTitle,
      icon,
      customIcon: modalCustomIcon || '',
      themeId: modalSelectedTheme,
      customColor: modalCustomColor || '',
      favorites: [],
      pinned: [],
      tabIds: []
    };
    state.spaces.push(newSpace);
    state.activeSpaceId = newSpace.id;
  } else {
    const space =
      (modalTargetSpaceId && state.spaces.find((s) => s.id === modalTargetSpaceId)) ||
      getActiveSpace();
    space.name = name;
    space.headerTitle = headerTitle;
    space.icon = icon;
    space.customIcon = modalCustomIcon || '';
    space.themeId = modalSelectedTheme;
    space.customColor = modalCustomColor || '';
  }
  await saveState(state);
  await chrome.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {});
  spaceModal.classList.add('hidden');
  await refresh();
  if (modalMode === 'create') {
    await chrome.runtime.sendMessage({
      type: 'ARC_SWITCH_SPACE',
      spaceId: state.activeSpaceId,
      openBlankIfEmpty: true
    });
  }
}

document.getElementById('btn-modal-save').addEventListener('click', saveSpaceModal);
spaceModalName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveSpaceModal();
  }
});

btnDeleteSpace.addEventListener('click', async () => {
  if (state.spaces.length <= 1) return;
  const idx = state.spaces.findIndex((s) => s.id === (modalTargetSpaceId || state.activeSpaceId));
  if (idx === -1) return;
  state.spaces.splice(idx, 1);
  state.activeSpaceId = state.spaces[Math.max(0, idx - 1)].id;
  await saveState(state);
  await chrome.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {});
  spaceModal.classList.add('hidden');
  await refresh();
});

spaceCollapseBtn?.addEventListener('click', async () => {
  const space = getActiveSpace();
  if (!space) return;
  space.pinnedCollapsed = !space.pinnedCollapsed;
  await saveState(state);
  renderSpaceContent();
});

spaceCollapseBtn?.addEventListener('dragover', (e) => {
  if (dragPayload?.source === 'today') {
    e.preventDefault();
    const space = getActiveSpace();
    if (space?.pinnedCollapsed) {
      space.pinnedCollapsed = false;
      renderSpaceContent();
    }
  }
});

// ---------------------------------------------------------------------------
// Archived Tabs Drawer
// ---------------------------------------------------------------------------
const archiveModal = document.getElementById('archive-modal');
const archiveSearch = document.getElementById('archive-search');
const archiveList = document.getElementById('archive-list');

function renderArchiveList(filter = '') {
  if (!archiveList) return;
  archiveList.innerHTML = '';
  const q = filter.trim().toLowerCase();
  const items = (state?.archivedTabs || []).filter(
    (it) => !q || (it.title || '').toLowerCase().includes(q) || (it.url || '').toLowerCase().includes(q)
  );
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = q ? 'No matching archived tabs' : 'No archived tabs yet';
    archiveList.appendChild(empty);
    return;
  }
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'archive-item';
    btn.title = item.url || '';
    const t = document.createElement('span');
    t.className = 'archive-item-title';
    t.textContent = item.title || item.url;
    btn.appendChild(t);

    const badge = document.createElement('span');
    badge.className = 'cmdbar-item-badge';
    badge.textContent = 'Restore';
    btn.appendChild(badge);

    btn.addEventListener('click', async () => {
      if (item.url) await createSpaceTab(item.url);
      state.archivedTabs = (state.archivedTabs || []).filter((x) => x !== item);
      await saveState(state);
      archiveModal?.classList.add('hidden');
      showToast('Restored tab');
    });
    archiveList.appendChild(btn);
  }
}

document.getElementById('btn-archive-drawer')?.addEventListener('click', () => {
  if (!archiveModal) return;
  archiveSearch.value = '';
  renderArchiveList('');
  archiveModal.classList.remove('hidden');
  archiveSearch.focus();
});
archiveSearch?.addEventListener('input', () => renderArchiveList(archiveSearch.value));
document.getElementById('btn-archive-close')?.addEventListener('click', () => archiveModal?.classList.add('hidden'));
document.getElementById('btn-archive-clear')?.addEventListener('click', async () => {
  state.archivedTabs = [];
  await saveState(state);
  renderArchiveList('');
  showToast('Cleared archived tabs');
});
archiveModal?.addEventListener('click', (e) => {
  if (e.target === archiveModal) archiveModal.classList.add('hidden');
});

// ---------------------------------------------------------------------------
// Spotlight Command Bar (Cmd/Ctrl + K)
// ---------------------------------------------------------------------------
const cmdbarModal = document.getElementById('cmdbar-modal');
const cmdbarInput = document.getElementById('cmdbar-input');
const cmdbarList = document.getElementById('cmdbar-list');
let cmdbarItems = [];
let cmdbarActiveIdx = 0;

function buildCommandBarEntries(query) {
  const q = query.trim().toLowerCase();
  const entries = [];
  const space = getActiveSpace();

  // Actions
  const actions = [
    { label: 'New Easel', badge: 'Action', run: () => document.getElementById('btn-new-easel')?.click() },
    { label: 'Boost this Site', badge: 'Action', run: () => chrome.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {}) },
    { label: 'Capture Page', badge: 'Action', run: () => chrome.runtime.sendMessage({ type: 'ARC_TRIGGER_CAPTURE' }).catch(() => {}) },
    { label: 'Clear Today Tabs', badge: 'Action', run: () => document.getElementById('btn-clear-today')?.click() },
    { label: 'Open Archived Tabs', badge: 'Action', run: () => document.getElementById('btn-archive-drawer')?.click() },
    { label: 'Frameless Theme Setup & Updates', badge: 'Action', run: () => document.getElementById('btn-open-setup')?.click() }
  ];
  for (const a of actions) {
    if (!q || a.label.toLowerCase().includes(q)) entries.push(a);
  }

  // Spaces
  for (const s of state?.spaces || []) {
    const lbl = `${s.icon || '✦'} Switch to ${s.name}`;
    if (!q || lbl.toLowerCase().includes(q)) {
      entries.push({
        label: lbl,
        badge: 'Space',
        run: async () => {
          state.activeSpaceId = s.id;
          await saveState(state);
          await chrome.runtime.sendMessage({ type: 'ARC_SWITCH_SPACE', spaceId: s.id }).catch(() => {});
          renderSpaceContent();
        }
      });
    }
  }

  // Open Tabs
  for (const t of liveTabs) {
    const lbl = getTabOverride(t.id)?.title || t.title || t.url || 'Tab';
    if (!q || lbl.toLowerCase().includes(q) || (t.url || '').toLowerCase().includes(q)) {
      entries.push({
        label: lbl,
        badge: 'Tab',
        run: () => chrome.tabs.update(t.id, { active: true })
      });
    }
  }

  // Pinned & Easels in active Space
  if (space) {
    for (const p of collectPinnedItems(space.pinned)) {
      const lbl = p.type === 'easel' ? state.easels?.[p.easelId]?.title || p.title || 'Easel' : p.title || p.url;
      if (!q || (lbl || '').toLowerCase().includes(q) || (p.url || '').toLowerCase().includes(q)) {
        entries.push({
          label: lbl,
          badge: p.type === 'easel' ? 'Easel' : 'Pinned',
          run: () => (p.type === 'easel' ? openEasel(p.easelId) : createSpaceTab(p.url))
        });
      }
    }
  }

  // Direct URL / Web Search fallback
  if (q) {
    entries.push({
      label: `Search or open "${query.trim()}"`,
      badge: 'Web',
      run: () => {
        const raw = query.trim();
        const url = /^https?:\/\//i.test(raw)
          ? raw
          : /^[\w-]+(\.[\w-]+)+/.test(raw) && !raw.includes(' ')
            ? `https://${raw}`
            : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
        createSpaceTab(url);
      }
    });
  }

  return entries.slice(0, 14);
}

function renderCommandBar() {
  if (!cmdbarList) return;
  cmdbarItems = buildCommandBarEntries(cmdbarInput.value);
  cmdbarActiveIdx = Math.min(cmdbarActiveIdx, Math.max(0, cmdbarItems.length - 1));
  cmdbarList.innerHTML = '';
  cmdbarItems.forEach((entry, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cmdbar-item${idx === cmdbarActiveIdx ? ' active' : ''}`;
    const lbl = document.createElement('span');
    lbl.className = 'cmdbar-item-title';
    lbl.textContent = entry.label;
    btn.appendChild(lbl);
    const b = document.createElement('span');
    b.className = 'cmdbar-item-badge';
    b.textContent = entry.badge;
    btn.appendChild(b);
    btn.addEventListener('click', async () => {
      cmdbarModal.classList.add('hidden');
      await entry.run?.();
    });
    cmdbarList.appendChild(btn);
  });
}

function openCommandBar() {
  if (!cmdbarModal) return;
  cmdbarInput.value = '';
  cmdbarActiveIdx = 0;
  cmdbarModal.classList.remove('hidden');
  renderCommandBar();
  cmdbarInput.focus();
}

cmdbarInput?.addEventListener('input', () => {
  cmdbarActiveIdx = 0;
  renderCommandBar();
});
cmdbarInput?.addEventListener('keydown', async (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdbarActiveIdx = (cmdbarActiveIdx + 1) % Math.max(1, cmdbarItems.length);
    renderCommandBar();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdbarActiveIdx = (cmdbarActiveIdx - 1 + Math.max(1, cmdbarItems.length)) % Math.max(1, cmdbarItems.length);
    renderCommandBar();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const picked = cmdbarItems[cmdbarActiveIdx];
    cmdbarModal.classList.add('hidden');
    if (picked) await picked.run?.();
  } else if (e.key === 'Escape') {
    cmdbarModal.classList.add('hidden');
  }
});
document.getElementById('btn-cmdbar-close')?.addEventListener('click', () => {
  cmdbarModal?.classList.add('hidden');
});
cmdbarModal?.addEventListener('click', (e) => {
  if (e.target === cmdbarModal) cmdbarModal.classList.add('hidden');
});

document.getElementById('btn-open-cmdbar')?.addEventListener('click', () => {
  if (cmdbarModal?.classList.contains('hidden')) openCommandBar();
  else cmdbarModal?.classList.add('hidden');
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'ARC_OPEN_COMMANDBAR') {
    if (cmdbarModal?.classList.contains('hidden')) openCommandBar();
    else cmdbarModal?.classList.add('hidden');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmdbarModal?.classList.contains('hidden')) openCommandBar();
    else cmdbarModal?.classList.add('hidden');
  }
});

// Live updates from Chrome tab events & storage changes
async function refresh() {
  state = await loadState();
  await syncTabs();
  syncUrlBar();
  renderFavorites();
  renderSpaceContent();
}

chrome.tabs.onCreated.addListener(refresh);
chrome.tabs.onRemoved.addListener(refresh);
chrome.tabs.onUpdated.addListener((_, info) => {
  if (info.title || info.url || info.status === 'complete' || info.favIconUrl) refresh();
});
chrome.tabs.onActivated.addListener(refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.arcState) refresh();
});

// Ensure Firefox Containers exist for all Spaces on sidebar load.
chrome.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {}).finally(refresh);

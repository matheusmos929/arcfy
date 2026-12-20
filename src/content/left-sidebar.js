// Left-Edge Arc Sidebar Drawer for Microsoft Edge & Chrome.
// Injects an isolated Shadow DOM drawer hosting Arcfy's sidebar on the left edge,
// supporting both Hover-to-Reveal (auto-hide) and Pinned modes.

(() => {
  if (window !== window.top) return;
  if (window.__arcLeftSidebarInstalled) return;
  window.__arcLeftSidebarInstalled = true;

  const STORAGE_KEY = 'arcLeftSidebar';
  const DEFAULT_PREFS = { enabled: true, pinned: false, width: 268 };
  const isEaselPage =
    location.protocol.includes('extension') && location.pathname.includes('/src/easel/easel.html');

  let prefs = { ...DEFAULT_PREFS };
  let hovered = false;
  let hideTimer = null;
  let origMarginLeft = null;

  const host = document.createElement('div');
  host.id = 'arc-preserved-left-root';
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    zIndex: '2147483646',
    pointerEvents: 'none'
  });

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
    }
    .hotzone {
      position: fixed;
      top: 0;
      left: 0;
      width: 7px;
      height: 100vh;
      z-index: 2147483646;
      pointer-events: auto;
      background: transparent;
    }
    .edge-pill {
      position: fixed;
      top: 50%;
      left: 2px;
      transform: translateY(-50%);
      width: 4px;
      height: 54px;
      border-radius: 999px;
      background: rgba(129, 140, 248, 0.45);
      box-shadow: 0 0 10px rgba(0, 0, 0, 0.35);
      opacity: 0.55;
      transition: opacity 0.2s ease, width 0.15s ease, background 0.15s ease;
      pointer-events: none;
    }
    .hotzone:hover .edge-pill {
      opacity: 1;
      width: 5px;
      background: rgba(129, 140, 248, 0.9);
    }
    .drawer {
      position: fixed;
      top: 8px;
      bottom: 8px;
      left: 8px;
      width: 268px;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.12);
      transform: translateX(calc(-100% - 20px));
      opacity: 0;
      pointer-events: none;
      transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease,
        top 180ms ease, bottom 180ms ease, left 180ms ease, border-radius 180ms ease;
      z-index: 2147483647;
      background: #141522;
    }
    .drawer.open {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
    }
    .drawer.pinned {
      top: 0;
      bottom: 0;
      left: 0;
      border-radius: 0;
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.32), 1px 0 0 rgba(255, 255, 255, 0.08);
    }
    .drawer.resizing {
      transition: none;
    }
    .drawer iframe {
      width: 100%;
      height: 100%;
      border: none;
      display: block;
      background: transparent;
    }
    .resizer {
      position: absolute;
      top: 0;
      right: 0;
      width: 6px;
      height: 100%;
      cursor: ew-resize;
      z-index: 5;
      background: transparent;
    }
    .resizer:hover {
      background: rgba(129, 140, 248, 0.35);
    }
    .hidden {
      display: none !important;
    }
  `;

  const hotzone = document.createElement('div');
  hotzone.className = 'hotzone';
  const pill = document.createElement('div');
  pill.className = 'edge-pill';
  hotzone.appendChild(pill);

  const drawer = document.createElement('div');
  drawer.className = 'drawer';

  const iframe = document.createElement('iframe');
  iframe.src = chrome.runtime.getURL('src/sidepanel/sidepanel.html?mode=left');
  iframe.allow = 'clipboard-write';
  drawer.appendChild(iframe);

  const resizer = document.createElement('div');
  resizer.className = 'resizer';
  drawer.appendChild(resizer);

  shadow.append(style, hotzone, drawer);

  function applyPageOffset(shouldPush) {
    if (isEaselPage) {
      const header = document.querySelector('.easel-header');
      if (header) {
        header.style.left = shouldPush ? `${prefs.width + 16}px` : '16px';
      }
      return;
    }
    if (shouldPush) {
      if (origMarginLeft === null) {
        origMarginLeft = document.documentElement.style.marginLeft || '';
      }
      document.documentElement.style.marginLeft = `${prefs.width}px`;
    } else if (origMarginLeft !== null) {
      document.documentElement.style.marginLeft = origMarginLeft;
      origMarginLeft = null;
    }
  }

  function render() {
    if (!prefs.enabled) {
      hotzone.classList.add('hidden');
      drawer.classList.remove('open', 'pinned');
      applyPageOffset(false);
      return;
    }
    hotzone.classList.remove('hidden');
    drawer.style.width = `${prefs.width}px`;
    const isOpen = prefs.pinned || hovered;
    drawer.classList.toggle('open', isOpen);
    drawer.classList.toggle('pinned', prefs.pinned);
    hotzone.classList.toggle('hidden', isOpen);
    applyPageOffset(prefs.pinned);
  }

  function openHover() {
    clearTimeout(hideTimer);
    hovered = true;
    render();
  }

  function scheduleCloseHover() {
    clearTimeout(hideTimer);
    if (prefs.pinned) return;
    hideTimer = setTimeout(() => {
      hovered = false;
      render();
    }, 220);
  }

  hotzone.addEventListener('mouseenter', openHover);
  hotzone.addEventListener('click', () => {
    prefs.enabled = true;
    prefs.pinned = true;
    hovered = true;
    chrome.storage.local.set({ [STORAGE_KEY]: prefs });
    render();
  });
  drawer.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  drawer.addEventListener('mouseleave', scheduleCloseHover);

  // Drag-resize sidebar width
  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    drawer.classList.add('resizing');
    iframe.style.pointerEvents = 'none';
    const startX = e.clientX;
    const startW = prefs.width;

    function onMove(ev) {
      prefs.width = Math.max(220, Math.min(380, Math.round(startW + (ev.clientX - startX))));
      drawer.style.width = `${prefs.width}px`;
      if (prefs.pinned) applyPageOffset(true);
    }

    function onUp() {
      drawer.classList.remove('resizing');
      iframe.style.pointerEvents = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      chrome.storage.local.set({ [STORAGE_KEY]: prefs });
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  // Listen for pin/hide messages from the sidebar iframe or service worker
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
      prefs = { ...DEFAULT_PREFS, ...changes[STORAGE_KEY].newValue };
      render();
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'ARC_TOGGLE_LEFT_SIDEBAR') {
      prefs.enabled = true;
      prefs.pinned = !prefs.pinned;
      hovered = prefs.pinned;
      chrome.storage.local.set({ [STORAGE_KEY]: prefs });
      render();
      sendResponse({ ok: true, pinned: prefs.pinned });
    }
  });

  // Mount cleanly once documentElement exists
  function mount() {
    if (!document.documentElement.contains(host)) {
      document.documentElement.appendChild(host);
    }
    chrome.storage.local.get(STORAGE_KEY).then((res) => {
      if (res?.[STORAGE_KEY]) {
        prefs = { ...DEFAULT_PREFS, ...res[STORAGE_KEY] };
      } else {
        chrome.storage.local.set({ [STORAGE_KEY]: prefs });
      }
      render();
    });
  }

  if (document.documentElement) {
    mount();
  } else {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  }
})();

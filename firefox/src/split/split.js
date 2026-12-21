const api = globalThis.browser || globalThis.chrome;
const root = document.getElementById('split-root');
const divider = document.getElementById('split-divider');
const leftPane = root.querySelector('[data-pane="left"]');
const rightPane = root.querySelector('[data-pane="right"]');
const popover = document.getElementById('site-popover');
const popoverSecurity = document.getElementById('popover-security');
const popoverHost = document.getElementById('popover-host');
const toastEl = document.getElementById('split-toast');

const params = new URLSearchParams(location.search);
let leftUrl = normalizeInputUrl(params.get('left') || 'https://en.wikipedia.org');
let rightUrl = normalizeInputUrl(params.get('right') || 'https://www.google.com');
let activePopoverSide = null;
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 1800);
}

function normalizeInputUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'https://www.google.com';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed) && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function hostLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Split';
  }
}

function updateAddressAndTitle() {
  document.title = `${hostLabel(leftUrl)} | ${hostLabel(rightUrl)}`;
  const next = new URL(location.href);
  next.searchParams.set('left', leftUrl);
  next.searchParams.set('right', rightUrl);
  history.replaceState(null, '', next.toString());
}

function setPaneUrl(side, url) {
  const pane = side === 'left' ? leftPane : rightPane;
  const input = pane.querySelector('.pane-url-input');
  const frame = pane.querySelector('.pane-frame');
  const normalized = normalizeInputUrl(url);
  if (side === 'left') leftUrl = normalized;
  else rightUrl = normalized;
  input.value = normalized;
  frame.src = normalized;
  updateAddressAndTitle();
}

function closePopover() {
  popover.classList.add('hidden');
  root.classList.remove('popover-open');
  activePopoverSide = null;
  root.querySelectorAll('.pane-controls-btn').forEach((b) => b.classList.remove('open'));
}

function openPopover(side, anchorBtn) {
  if (activePopoverSide === side && !popover.classList.contains('hidden')) {
    closePopover();
    return;
  }
  closePopover();
  activePopoverSide = side;
  anchorBtn.classList.add('open');
  root.classList.add('popover-open');
  const url = side === 'left' ? leftUrl : rightUrl;
  popoverSecurity.textContent = url.startsWith('https://') ? '🔒 Secure' : '⚠ Not Secure';
  popoverHost.textContent = hostLabel(url);

  popover.classList.remove('hidden');
  const btnRect = anchorBtn.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - popRect.width - 8, btnRect.left + btnRect.width / 2 - popRect.width / 2));
  popover.style.left = `${left}px`;
  popover.style.top = `${btnRect.bottom + 6}px`;
}

document.addEventListener('click', (e) => {
  if (!popover.contains(e.target) && !e.target.closest('.pane-controls-btn')) {
    closePopover();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePopover();
});

popover.querySelectorAll('[data-pop]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const action = btn.dataset.pop;
    const side = activePopoverSide || 'left';
    const curUrl = side === 'left' ? leftUrl : rightUrl;
    const pane = side === 'left' ? leftPane : rightPane;
    closePopover();

    if (action === 'copy') {
      await navigator.clipboard.writeText(curUrl).catch(() => {});
      showToast('URL copied');
    } else if (action === 'boost') {
      await api.tabs.create({ url: curUrl });
      setTimeout(() => {
        api.runtime.sendMessage({ type: 'ARC_OPEN_BOOSTS' }).catch(() => {});
      }, 700);
    } else if (action === 'capture') {
      try {
        const dataUrl = await api.tabs.captureVisibleTab(null, { format: 'png' });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `arcfy-split-${Date.now()}.png`;
        a.click();
        showToast('Saved Split View capture');
      } catch {
        showToast('Could not capture Split View');
      }
    } else if (action === 'popout') {
      api.tabs.create({ url: curUrl });
    } else if (action === 'swap') {
      const a = leftUrl;
      const b = rightUrl;
      setPaneUrl('left', b);
      setPaneUrl('right', a);
    } else if (action === 'reset') {
      leftPane.style.flex = '1 1 50%';
      rightPane.style.flex = '1 1 50%';
    } else if (action === 'reload') {
      pane.querySelector('.pane-frame').src = curUrl;
    }
  });
});

function bindPane(side, pane) {
  const form = pane.querySelector('.pane-url-form');
  const input = pane.querySelector('.pane-url-input');
  const frame = pane.querySelector('.pane-frame');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur();
    setPaneUrl(side, input.value);
  });

  pane.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      const curUrl = side === 'left' ? leftUrl : rightUrl;
      const otherUrl = side === 'left' ? rightUrl : leftUrl;
      if (action === 'copy') {
        await navigator.clipboard.writeText(curUrl).catch(() => {});
        showToast('URL copied');
      } else if (action === 'controls') {
        openPopover(side, btn);
      } else if (action === 'reload') {
        frame.src = curUrl;
      } else if (action === 'swap') {
        const a = leftUrl;
        const b = rightUrl;
        setPaneUrl('left', b);
        setPaneUrl('right', a);
      } else if (action === 'close') {
        location.href = otherUrl;
      }
    });
  });
}

// Draggable center divider
let dragging = false;
divider.addEventListener('mousedown', (e) => {
  e.preventDefault();
  closePopover();
  dragging = true;
  root.classList.add('resizing');
});

window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  const rect = root.getBoundingClientRect();
  const pct = Math.max(20, Math.min(80, ((e.clientX - rect.left) / rect.width) * 100));
  leftPane.style.flex = `0 0 ${pct}%`;
  rightPane.style.flex = `1 1 ${100 - pct}%`;
});

window.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  root.classList.remove('resizing');
});

divider.addEventListener('dblclick', () => {
  leftPane.style.flex = '1 1 50%';
  rightPane.style.flex = '1 1 50%';
});

async function ensureSplitHostPermission() {
  if (!api?.permissions?.contains) return;
  try {
    const hasAll = await api.permissions.contains({ origins: ['<all_urls>'] });
    if (hasAll) return;
    const bar = document.createElement('div');
    bar.style.cssText =
      'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(30,32,48,0.96);border:1px solid rgba(129,140,248,0.5);color:#f4f4f8;font-size:12.5px;box-shadow:0 10px 30px rgba(0,0,0,0.45);';
    const msg = document.createElement('span');
    msg.textContent = 'Enable site permission so Split View can load protected sites.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Enable';
    btn.style.cssText =
      'border:none;border-radius:999px;padding:5px 12px;background:#6366f1;color:#fff;font-size:12px;font-weight:600;cursor:pointer;';
    btn.addEventListener('click', async () => {
      const granted = await api.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
      if (granted) {
        bar.remove();
        await api.runtime.sendMessage({ type: 'ARC_SYNC_LIVE_RULES' }).catch(() => {});
        setPaneUrl('left', leftUrl);
        setPaneUrl('right', rightUrl);
      }
    });
    bar.appendChild(msg);
    bar.appendChild(btn);
    document.body.appendChild(bar);
  } catch {
    // Ignore
  }
}

bindPane('left', leftPane);
bindPane('right', rightPane);
(async () => {
  await api.runtime.sendMessage({ type: 'ARC_SYNC_LIVE_RULES' }).catch(() => {});
  ensureSplitHostPermission();
  setPaneUrl('left', leftUrl);
  setPaneUrl('right', rightUrl);
})();

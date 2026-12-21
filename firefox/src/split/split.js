const api = globalThis.browser || globalThis.chrome;
const root = document.getElementById('split-root');
const divider = document.getElementById('split-divider');
const leftPane = root.querySelector('[data-pane="left"]');
const rightPane = root.querySelector('[data-pane="right"]');

const params = new URLSearchParams(location.search);
let leftUrl = normalizeInputUrl(params.get('left') || 'https://en.wikipedia.org');
let rightUrl = normalizeInputUrl(params.get('right') || 'https://www.google.com');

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

function bindPane(side, pane) {
  const form = pane.querySelector('.pane-url-form');
  const input = pane.querySelector('.pane-url-input');
  const frame = pane.querySelector('.pane-frame');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur();
    setPaneUrl(side, input.value);
  });

  pane.querySelectorAll('.pane-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const curUrl = side === 'left' ? leftUrl : rightUrl;
      const otherUrl = side === 'left' ? rightUrl : leftUrl;
      if (action === 'reload') {
        frame.src = curUrl;
      } else if (action === 'swap') {
        const a = leftUrl;
        const b = rightUrl;
        setPaneUrl('left', b);
        setPaneUrl('right', a);
      } else if (action === 'popout') {
        api.tabs.create({ url: curUrl });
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

bindPane('left', leftPane);
bindPane('right', rightPane);
setPaneUrl('left', leftUrl);
setPaneUrl('right', rightUrl);

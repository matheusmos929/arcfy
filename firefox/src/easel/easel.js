import { loadState, saveState, uid } from '../shared/storage.js';
import { importArcEaselFromUrl } from '../shared/arc-easel-import.js';

const COLORS = ['#818cf8', '#fef08a', '#f472b6', '#34d399', '#fb923c', '#f4f4f8'];

const params = new URLSearchParams(location.search);
let easelId = params.get('id') || 'easel_welcome';
let state = null;
let easel = null;

// Canvas camera state
let panX = 0;
let panY = 0;
let zoom = 1;
let activeTool = 'select';
let activeColor = COLORS[0];
let selectedItemId = null;
let playMode = false;
let spacePressed = false;
let saveTimer = null;
let toastTimer = null;

// DOM refs
const appEl = document.getElementById('easel-app');
const viewport = document.getElementById('canvas-viewport');
const world = document.getElementById('canvas-world');
const itemsLayer = document.getElementById('items-layer');
const strokesGroup = document.getElementById('strokes-group');
const arrowsGroup = document.getElementById('arrows-group');
const draftGroup = document.getElementById('draft-group');
const titleInput = document.getElementById('easel-title');
const saveStatus = document.getElementById('save-status');
const zoomLabel = document.getElementById('btn-zoom-reset');
const swatchesEl = document.getElementById('color-swatches');
const toastEl = document.getElementById('easel-toast');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 1800);
}

function scheduleSave() {
  saveStatus.textContent = 'Saving...';
  easel.updatedAt = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await saveState(state);
    saveStatus.textContent = 'Saved';
  }, 220);
}

function screenToWorld(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - panX) / zoom,
    y: (clientY - rect.top - panY) / zoom
  };
}

function applyTransform() {
  if (panX === 0 && panY === 0 && zoom === 1) {
    world.style.transform = 'none';
  } else {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
  }
  viewport.style.backgroundPosition = `${panX}px ${panY}px`;
  viewport.style.backgroundSize = `${24 * zoom}px ${24 * zoom}px`;
  zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
}

function setTool(tool) {
  activeTool = tool;
  viewport.className = `canvas-viewport${easel?.grid ? ' show-grid' : ''} tool-${tool}`;
  document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });
}

function renderSwatches() {
  swatchesEl.innerHTML = '';
  for (const c of COLORS) {
    const btn = document.createElement('button');
    btn.className = `swatch${c === activeColor ? ' selected' : ''}`;
    btn.style.background = c;
    btn.addEventListener('click', () => {
      activeColor = c;
      renderSwatches();
      // If a note or shape is selected, recolor it!
      if (selectedItemId) {
        const item = easel.items.find((i) => i.id === selectedItemId);
        if (item) {
          if (item.type === 'note') item.bg = c;
          else item.color = c;
          renderItems();
          scheduleSave();
        }
      }
    });
    swatchesEl.appendChild(btn);
  }
}

function renderVectors() {
  strokesGroup.innerHTML = '';
  arrowsGroup.innerHTML = '';

  for (const stroke of easel.strokes || []) {
    if (stroke.type === 'arrow') {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', stroke.x1);
      line.setAttribute('y1', stroke.y1);
      line.setAttribute('x2', stroke.x2);
      line.setAttribute('y2', stroke.y2);
      line.setAttribute('stroke', stroke.color || '#818cf8');
      line.setAttribute('stroke-width', String(stroke.width || 3));
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', 'url(#arrowhead)');
      arrowsGroup.appendChild(line);
    } else if (stroke.points?.length > 1) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const d = stroke.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
        .join(' ');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', stroke.color || '#818cf8');
      path.setAttribute('stroke-width', String(stroke.width || 3));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      strokesGroup.appendChild(path);
    }
  }
}

function layoutLiveStage(stage, item) {
  if (!stage || !item.cropRect) return;
  const availW = Math.max(40, item.w);
  const availH = Math.max(40, item.h);
  const cropW = Math.max(1, item.cropRect.width);
  const cropH = Math.max(1, item.cropRect.height);
  const scale = Math.max(availW / cropW, availH / cropH);
  stage.style.width = `${cropW}px`;
  stage.style.height = `${cropH}px`;
  stage.style.transform = Math.abs(scale - 1) < 0.015 ? 'none' : `scale(${scale})`;
}

function attachDragAndResize(el, item) {
  // Dragging the item
  el.addEventListener('mousedown', (e) => {
    if (playMode || activeTool !== 'select') return;
    if (e.target.closest('button') || e.target.classList.contains('resize-handle')) return;
    if (e.target.tagName === 'TEXTAREA' && selectedItemId === item.id) return;

    e.stopPropagation();
    selectedItemId = item.id;
    document.querySelectorAll('.easel-item').forEach((n) => n.classList.remove('selected'));
    el.classList.add('selected');

    const startMouse = screenToWorld(e.clientX, e.clientY);
    const startX = item.x;
    const startY = item.y;

    function onMove(ev) {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      item.x = Math.round(startX + (cur.x - startMouse.x));
      item.y = Math.round(startY + (cur.y - startMouse.y));
      el.style.left = `${item.x}px`;
      el.style.top = `${item.y}px`;
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      scheduleSave();
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  // Resize handle
  const handle = document.createElement('div');
  handle.className = 'resize-handle';
  handle.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    const startMouse = screenToWorld(e.clientX, e.clientY);
    const startW = item.w;
    const startH = item.h;

    function onMove(ev) {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      item.w = Math.max(100, Math.round(startW + (cur.x - startMouse.x)));
      item.h = Math.max(60, Math.round(startH + (cur.y - startMouse.y)));
      el.style.width = `${item.w}px`;
      el.style.height = `${item.h}px`;
      const stage = el.querySelector('.capture-live-stage');
      if (stage) layoutLiveStage(stage, item);
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      scheduleSave();
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
  el.appendChild(handle);

  // Delete button
  const del = document.createElement('button');
  del.className = 'item-delete-btn';
  del.textContent = '×';
  del.title = 'Delete item';
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    easel.items = easel.items.filter((i) => i.id !== item.id);
    if (selectedItemId === item.id) selectedItemId = null;
    renderItems();
    scheduleSave();
  });
  el.appendChild(del);
}

function renderItems() {
  itemsLayer.innerHTML = '';

  for (const item of easel.items || []) {
    const el = document.createElement('div');
    el.className = `easel-item${item.id === selectedItemId ? ' selected' : ''}`;
    el.style.left = `${item.x}px`;
    el.style.top = `${item.y}px`;
    el.style.width = `${item.w}px`;
    el.style.height = `${item.h}px`;

    if (item.type === 'capture') {
      const card = document.createElement('div');
      card.className = 'capture-card';

      const bar = document.createElement('div');
      bar.className = 'capture-bar';

      const title = document.createElement('span');
      title.className = 'capture-title';
      title.textContent = item.title || 'Live Capture';
      bar.appendChild(title);

      const actions = document.createElement('div');
      actions.className = 'capture-actions';

      const isLive = item.live !== false && Boolean(item.sourceUrl && item.cropRect);

      const liveToggleBtn = document.createElement('button');
      liveToggleBtn.className = `capture-btn${isLive ? ' live-on' : ''}`;
      if (isLive) {
        const dot = document.createElement('span');
        dot.className = 'live-dot';
        liveToggleBtn.append(dot, document.createTextNode('Live'));
        liveToggleBtn.title = 'Live web view active (click to pause to static snapshot)';
      } else {
        liveToggleBtn.textContent = 'Static';
        liveToggleBtn.title = 'Static snapshot (click to enable real-time Live view)';
      }
      liveToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        item.live = !isLive;
        renderItems();
        scheduleSave();
        showToast(item.live ? 'Live view enabled' : 'Switched to static snapshot');
      });

      let liveFrameRef = null;
      const refreshBtn = document.createElement('button');
      refreshBtn.className = 'capture-btn';
      refreshBtn.textContent = '↻';
      refreshBtn.title = isLive ? 'Reload live view' : 'Re-capture static snapshot';
      refreshBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (isLive && liveFrameRef) {
          liveFrameRef.src = item.sourceUrl;
          showToast('Live view reloaded');
          return;
        }
        refreshBtn.classList.add('spinning');
        const res = await chrome.runtime.sendMessage({
          type: 'ARC_REFRESH_CAPTURE',
          easelId: easel.id,
          itemId: item.id
        });
        refreshBtn.classList.remove('spinning');
        if (res?.ok) {
          item.imageData = res.imageData;
          item.capturedAt = res.capturedAt;
          renderItems();
          showToast('Snapshot updated');
        } else {
          showToast(res?.error || 'Could not refresh capture');
        }
      });

      const openBtn = document.createElement('button');
      openBtn.className = 'capture-btn';
      openBtn.textContent = '↗';
      openBtn.title = `Open ${item.sourceUrl}`;
      openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.sourceUrl) chrome.tabs.create({ url: item.sourceUrl });
      });

      actions.append(liveToggleBtn, refreshBtn, openBtn);
      bar.appendChild(actions);
      card.appendChild(bar);

      const imgWrap = document.createElement('div');
      imgWrap.className = 'capture-img-wrap';

      if (item.imageData) {
        const poster = document.createElement('img');
        poster.className = 'capture-poster';
        poster.src = item.imageData;
        poster.alt = item.title || 'Capture';
        imgWrap.appendChild(poster);
      }

      if (isLive) {
        const stage = document.createElement('div');
        stage.className = 'capture-live-stage';
        layoutLiveStage(stage, item);

        const iframe = document.createElement('iframe');
        iframe.className = 'capture-live-frame';
        iframe.name = 'arc-easel-live-frame';
        iframe.src = item.sourceUrl;
        iframe.loading = 'eager';
        iframe.allow = 'autoplay; clipboard-read; clipboard-write';
        iframe.setAttribute('scrolling', 'no');
        const scrollX = item.scrollX || 0;
        const scrollY = item.scrollY || 0;
        const frameW = (item.viewportWidth || 1280) + scrollX;
        const frameH = (item.viewportHeight || 800) + scrollY;
        const offsetX = (item.cropRect.x || 0) + scrollX;
        const offsetY = (item.cropRect.y || 0) + scrollY;
        iframe.style.width = `${frameW}px`;
        iframe.style.height = `${frameH}px`;
        iframe.style.left = `${-offsetX}px`;
        iframe.style.top = `${-offsetY}px`;
        liveFrameRef = iframe;

        stage.appendChild(iframe);
        imgWrap.appendChild(stage);

        const shield = document.createElement('div');
        shield.className = 'capture-shield';
        imgWrap.appendChild(shield);
      }

      card.appendChild(imgWrap);

      el.appendChild(card);
    } else if (item.type === 'note') {
      const card = document.createElement('div');
      card.className = 'note-card';
      card.style.background = item.bg || '#fef08a';
      const ta = document.createElement('textarea');
      ta.className = 'note-textarea';
      ta.value = item.text || '';
      ta.style.color = item.color || '#1c1b22';
      ta.readOnly = playMode;
      ta.placeholder = 'Write a note...';
      ta.addEventListener('input', () => {
        item.text = ta.value;
        scheduleSave();
      });
      card.appendChild(ta);
      el.appendChild(card);
    } else if (item.type === 'text') {
      const box = document.createElement('div');
      box.className = 'text-block';
      const ta = document.createElement('textarea');
      ta.className = 'text-textarea';
      ta.value = item.text || '';
      ta.style.color = item.color || '#f4f4f8';
      ta.style.fontSize = `${item.fontSize || 22}px`;
      ta.style.fontWeight = String(item.fontWeight || 650);
      ta.readOnly = playMode;
      ta.placeholder = 'Type heading...';
      ta.addEventListener('input', () => {
        item.text = ta.value;
        scheduleSave();
      });
      box.appendChild(ta);
      el.appendChild(box);
    } else if (item.type === 'shape') {
      const shape = document.createElement('div');
      shape.className = 'shape-frame';
      const c = item.color || '#818cf8';
      if (item.filled) {
        shape.style.background = c;
        shape.style.opacity = '0.88';
        shape.style.borderColor = 'rgba(255, 255, 255, 0.35)';
      } else {
        shape.style.borderColor = c;
        shape.style.background = `${c}16`;
      }
      if (typeof item.borderRadius === 'number') {
        shape.style.borderRadius = `${item.borderRadius}px`;
      } else if (item.isEllipse) {
        shape.style.borderRadius = '9999px';
      }
      el.appendChild(shape);
    } else if (item.type === 'image') {
      const card = document.createElement('div');
      card.className = 'image-card';
      const img = document.createElement('img');
      img.src = item.imageData;
      card.appendChild(img);
      el.appendChild(card);
    }

    attachDragAndResize(el, item);
    itemsLayer.appendChild(el);
  }
}

// ---------------------------------------------------------------------------
// Infinite Canvas Pan & Pinch-Zoom
// ---------------------------------------------------------------------------
viewport.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinch-to-zoom or Ctrl+wheel
      const rect = viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const prevZoom = zoom;
      const factor = Math.exp(-e.deltaY * 0.008);
      zoom = Math.max(0.25, Math.min(3.5, zoom * factor));
      panX = mx - ((mx - panX) * zoom) / prevZoom;
      panY = my - ((my - panY) * zoom) / prevZoom;
    } else {
      // Smooth 2D trackpad pan
      panX -= e.deltaX;
      panY -= e.deltaY;
    }
    applyTransform();
  },
  { passive: false }
);

// Canvas interactions: Pan, Create Items, Draw Strokes, Draw Arrows
viewport.addEventListener('mousedown', (e) => {
  const isBackground = e.target === viewport || e.target === world;

  // Middle click, Space+drag, or Play-mode drag on background pans the canvas
  if (e.button === 1 || spacePressed || (playMode && e.button === 0 && isBackground)) {
    e.preventDefault();
    viewport.classList.add('panning');
    const sx = e.clientX;
    const sy = e.clientY;
    const origX = panX;
    const origY = panY;
    function onMove(ev) {
      panX = origX + (ev.clientX - sx);
      panY = origY + (ev.clientY - sy);
      applyTransform();
    }
    function onUp() {
      viewport.classList.remove('panning');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return;
  }

  if (playMode || e.button !== 0) return;

  if (activeTool === 'select') {
    if (isBackground) {
      selectedItemId = null;
      document.querySelectorAll('.easel-item').forEach((n) => n.classList.remove('selected'));
    }
    return;
  }

  const pt = screenToWorld(e.clientX, e.clientY);

  if (activeTool === 'text' || activeTool === 'note' || activeTool === 'shape') {
    const newItem =
      activeTool === 'text'
        ? {
            id: uid('txt'),
            type: 'text',
            x: Math.round(pt.x),
            y: Math.round(pt.y),
            w: 280,
            h: 80,
            text: '',
            fontSize: 24,
            fontWeight: 650,
            color: activeColor
          }
        : activeTool === 'note'
          ? {
              id: uid('note'),
              type: 'note',
              x: Math.round(pt.x),
              y: Math.round(pt.y),
              w: 240,
              h: 170,
              text: '',
              bg: activeColor === '#818cf8' ? '#fef08a' : activeColor,
              color: '#1c1b22'
            }
          : {
              id: uid('shp'),
              type: 'shape',
              x: Math.round(pt.x),
              y: Math.round(pt.y),
              w: 280,
              h: 190,
              color: activeColor
            };

    easel.items.push(newItem);
    selectedItemId = newItem.id;
    setTool('select');
    renderItems();
    scheduleSave();
    return;
  }

  if (activeTool === 'draw') {
    const points = [[pt.x, pt.y]];
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', activeColor);
    path.setAttribute('stroke-width', '3');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    draftGroup.appendChild(path);

    function onMove(ev) {
      const p = screenToWorld(ev.clientX, ev.clientY);
      points.push([p.x, p.y]);
      const d = points.map((q, i) => `${i === 0 ? 'M' : 'L'} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ');
      path.setAttribute('d', d);
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      draftGroup.innerHTML = '';
      if (points.length > 2) {
        easel.strokes.push({ id: uid('str'), type: 'pen', color: activeColor, width: 3, points });
        renderVectors();
        scheduleSave();
      }
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return;
  }

  if (activeTool === 'arrow') {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', pt.x);
    line.setAttribute('y1', pt.y);
    line.setAttribute('x2', pt.x);
    line.setAttribute('y2', pt.y);
    line.setAttribute('stroke', activeColor);
    line.setAttribute('stroke-width', '3');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('marker-end', 'url(#arrowhead)');
    draftGroup.appendChild(line);

    let end = pt;
    function onMove(ev) {
      end = screenToWorld(ev.clientX, ev.clientY);
      line.setAttribute('x2', end.x);
      line.setAttribute('y2', end.y);
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      draftGroup.innerHTML = '';
      if (Math.hypot(end.x - pt.x, end.y - pt.y) > 14) {
        easel.strokes.push({
          id: uid('arr'),
          type: 'arrow',
          color: activeColor,
          width: 3,
          x1: pt.x,
          y1: pt.y,
          x2: end.x,
          y2: end.y
        });
        renderVectors();
        scheduleSave();
      }
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.code === 'Space') {
    spacePressed = true;
    viewport.classList.add('panning');
    return;
  }
  if (e.key === 'v' || e.key === 'V') setTool('select');
  else if (e.key === 't' || e.key === 'T') setTool('text');
  else if (e.key === 'n' || e.key === 'N') setTool('note');
  else if (e.key === 'r' || e.key === 'R') setTool('shape');
  else if (e.key === 'a' || e.key === 'A') setTool('arrow');
  else if (e.key === 'd' || e.key === 'D') setTool('draw');
  else if ((e.key === 'Backspace' || e.key === 'Delete') && selectedItemId) {
    easel.items = easel.items.filter((i) => i.id !== selectedItemId);
    selectedItemId = null;
    renderItems();
    scheduleSave();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    spacePressed = false;
    viewport.classList.remove('panning');
  }
});

// Paste image from clipboard directly onto the Easel!
window.addEventListener('paste', (e) => {
  if (playMode) return;
  const items = e.clipboardData?.items || [];
  for (const it of items) {
    if (it.type.startsWith('image/')) {
      const file = it.getAsFile();
      if (!file) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
        easel.items.push({
          id: uid('img'),
          type: 'image',
          x: Math.round(center.x - 180),
          y: Math.round(center.y - 120),
          w: 360,
          h: 240,
          imageData: reader.result
        });
        renderItems();
        scheduleSave();
        showToast('Image pasted onto Easel');
      };
      reader.readAsDataURL(file);
    }
  }
});

// Toolbar & Header Controls
document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

titleInput.addEventListener('input', () => {
  easel.title = titleInput.value || 'Untitled Easel';
  document.title = `${easel.title} · Arcfy Easel`;
  // Sync title in pinned sidebar entries
  for (const s of state.spaces) {
    for (const p of s.pinned) {
      if (p.type === 'easel' && p.easelId === easel.id) p.title = easel.title;
    }
  }
  scheduleSave();
});

document.getElementById('btn-grid').addEventListener('click', () => {
  easel.grid = !easel.grid;
  viewport.classList.toggle('show-grid', easel.grid);
  scheduleSave();
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
  zoom = Math.min(3.5, zoom * 1.15);
  applyTransform();
});

document.getElementById('btn-zoom-out').addEventListener('click', () => {
  zoom = Math.max(0.25, zoom / 1.15);
  applyTransform();
});

document.getElementById('btn-zoom-reset').addEventListener('click', () => {
  panX = 0;
  panY = 0;
  zoom = 1;
  applyTransform();
});

document.getElementById('btn-play-mode').addEventListener('click', () => {
  playMode = !playMode;
  appEl.classList.toggle('play-mode', playMode);
  document.getElementById('btn-play-mode').textContent = playMode ? 'Edit' : 'Play';
  document.querySelectorAll('.note-textarea, .text-textarea').forEach((ta) => {
    ta.readOnly = playMode;
  });
});

document.getElementById('btn-add-image').addEventListener('click', () => {
  document.getElementById('image-file').click();
});

document.getElementById('image-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
    easel.items.push({
      id: uid('img'),
      type: 'image',
      x: Math.round(center.x - 180),
      y: Math.round(center.y - 120),
      w: 360,
      h: 240,
      imageData: reader.result
    });
    renderItems();
    scheduleSave();
  };
  reader.readAsDataURL(file);
  e.target.value = '';
});

document.getElementById('btn-import-arc').addEventListener('click', async () => {
  const input = window.prompt('Paste an Arc Easel share link (https://arc.net/e/...):');
  if (!input?.trim()) return;
  showToast('Importing Arc Easel...');
  try {
    const targetSpaceId = easel?.spaceId || state.activeSpaceId;
    const imported = await importArcEaselFromUrl(input, targetSpaceId);
    state.easels[imported.id] = imported;
    const space = state.spaces.find((s) => s.id === targetSpaceId) || state.spaces[0];
    if (space) {
      space.pinned.push({
        id: uid('pin'),
        type: 'easel',
        easelId: imported.id,
        title: imported.title
      });
    }
    await saveState(state);
    location.href = chrome.runtime.getURL(`src/easel/easel.html?id=${encodeURIComponent(imported.id)}`);
  } catch (err) {
    showToast(err?.message || 'Failed to import Arc Easel');
  }
});

document.getElementById('btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(easel, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(easel.title || 'easel').replace(/[^a-z0-9-_]+/gi, '_')}.easel.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

document.getElementById('btn-import').addEventListener('click', () => {
  document.getElementById('import-file').click();
});

document.getElementById('import-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const imported = JSON.parse(reader.result);
      easel.title = imported.title || easel.title;
      easel.items = Array.isArray(imported.items) ? imported.items : [];
      easel.strokes = Array.isArray(imported.strokes) ? imported.strokes : [];
      titleInput.value = easel.title;
      renderItems();
      renderVectors();
      await saveState(state);
      showToast('Easel imported');
    } catch {
      showToast('Invalid Easel JSON file');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

// Listen for new captures dropped into this Easel while it is open
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.arcState?.newValue?.easels?.[easelId]) {
    const incoming = changes.arcState.newValue.easels[easelId];
    if (incoming.updatedAt > (easel?.updatedAt || 0)) {
      state = changes.arcState.newValue;
      easel = incoming;
      renderItems();
      renderVectors();
    }
  }
});

async function init() {
  // Ensure declarativeNetRequest framing rule is active for this Easel tab before loading live iframes.
  await chrome.runtime.sendMessage({ type: 'ARC_REGISTER_EASEL_TAB' }).catch(() => {});
  state = await loadState();
  if (!state.easels[easelId]) {
    state.easels[easelId] = {
      id: easelId,
      title: 'Untitled Easel',
      spaceId: state.activeSpaceId,
      background: '#161722',
      grid: true,
      updatedAt: Date.now(),
      items: [],
      strokes: []
    };
    await saveState(state);
  }
  easel = state.easels[easelId];
  titleInput.value = easel.title;
  document.title = `${easel.title} · Arcfy Easel`;
async function ensureHostPermissionBanner() {
  const api = globalThis.browser || globalThis.chrome;
  if (!api?.permissions?.contains) return;
  try {
    const hasAll = await api.permissions.contains({ origins: ['<all_urls>'] });
    if (hasAll) return;
    if (document.getElementById('arcfy-perm-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'arcfy-perm-banner';
    bar.style.cssText =
      'position:fixed;top:62px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(30,32,48,0.96);border:1px solid rgba(129,140,248,0.5);color:#f4f4f8;font-size:12.5px;box-shadow:0 10px 30px rgba(0,0,0,0.45);';
    const msg = document.createElement('span');
    msg.textContent = 'Firefox needs site permission to embed live sites like Outlook.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Enable Live Views';
    btn.style.cssText =
      'border:none;border-radius:999px;padding:5px 12px;background:#6366f1;color:#fff;font-size:12px;font-weight:600;cursor:pointer;';
    btn.addEventListener('click', async () => {
      const granted = await api.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
      if (granted) {
        bar.remove();
        await chrome.runtime.sendMessage({ type: 'ARC_SYNC_LIVE_RULES' }).catch(() => {});
        renderItems();
      }
    });
    bar.appendChild(msg);
    bar.appendChild(btn);
    document.body.appendChild(bar);
  } catch {
    // Ignore
  }
}

  viewport.classList.toggle('show-grid', easel.grid !== false);
  await chrome.runtime.sendMessage({ type: 'ARC_SYNC_LIVE_RULES' }).catch(() => {});
  ensureHostPermissionBanner();
  renderSwatches();
  renderItems();
  renderVectors();
  applyTransform();
}

init();

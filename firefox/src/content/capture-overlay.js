// Arcfy Capture Tool overlay:
// - Smart visual element auto-snap (prefers cards, images, tables, figures; Up/Down arrows step parent/child)
// - Freehand drag-select fallback
// - Built-in annotation editor: Pencil, Square (outline & filled), Circle (outline & filled), Color picker, Opacity slider, Undo
// - Floating action bar: Add to Easel (with Easel picker), Copy Image, Save PNG, Redo

(() => {
  if (window.__arcCaptureListenerInstalled) return;
  window.__arcCaptureListenerInstalled = true;

  const api = globalThis.browser || globalThis.chrome;
  const SWATCHES = ['#f43f5e', '#facc15', '#34d399', '#38bdf8', '#818cf8', '#ffffff'];
  const INLINE_TAGS = new Set([
    'A', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SMALL', 'SUP', 'SUB',
    'CODE', 'MARK', 'ABBR', 'TIME', 'LABEL', 'FONT', 'BR', 'WBR', 'CITE', 'Q'
  ]);
  const VISUAL_TAGS = new Set([
    'IMG', 'FIGURE', 'PICTURE', 'VIDEO', 'CANVAS', 'SVG', 'TABLE',
    'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'PRE', 'IFRAME', 'FORM', 'SECTION'
  ]);

  let activeHost = null;
  let activeCleanupFns = [];

  function showPageToast(msg) {
    const toast = document.createElement('div');
    toast.textContent = msg;
    Object.assign(toast.style, {
      position: 'fixed',
      top: '18px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
      padding: '9px 16px',
      borderRadius: '999px',
      background: 'rgba(18, 19, 30, 0.94)',
      border: '1px solid rgba(129, 140, 248, 0.35)',
      color: '#f4f4f8',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      fontSize: '13px',
      fontWeight: '600',
      boxShadow: '0 10px 30px rgba(0,0,0,0.4)',
      transition: 'opacity 0.22s ease, transform 0.22s ease'
    });
    document.documentElement.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translate(-50%, -6px)';
      setTimeout(() => toast.remove(), 240);
    }, 1700);
  }

  function cleanup() {
    for (const fn of activeCleanupFns) {
      try { fn(); } catch {}
    }
    activeCleanupFns = [];
    if (activeHost) {
      activeHost.remove();
      activeHost = null;
    }
  }

  function clampRectToViewport(r) {
    const x = Math.max(0, Math.round(r.left));
    const y = Math.max(0, Math.round(r.top));
    const right = Math.min(window.innerWidth, Math.round(r.right));
    const bottom = Math.min(window.innerHeight, Math.round(r.bottom));
    return {
      x,
      y,
      width: Math.max(0, right - x),
      height: Math.max(0, bottom - y)
    };
  }

  function hasVisualBox(el) {
    try {
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      const hasBg = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
      const hasBorder =
        parseFloat(cs.borderTopWidth) > 0 ||
        parseFloat(cs.borderLeftWidth) > 0 ||
        parseFloat(cs.borderRightWidth) > 0 ||
        parseFloat(cs.borderBottomWidth) > 0;
      const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
      return hasBg || hasBorder || hasShadow;
    } catch {
      return false;
    }
  }

  // Build an ordered list of meaningful visual elements under (clientX, clientY),
  // skipping tiny inline fragments and full-page wrappers, so the best card/widget snaps first
  // and Up/Down arrows can step cleanly through parent/child layers.
  function collectCandidateElements(clientX, clientY) {
    const raw = document.elementsFromPoint(clientX, clientY);
    const candidates = [];
    const seenRects = new Set();

    for (const el of raw) {
      if (!el || el === activeHost || el === document.documentElement || el === document.body) {
        continue;
      }
      if (INLINE_TAGS.has(el.tagName)) continue;

      const r = clampRectToViewport(el.getBoundingClientRect());
      if (r.width < 36 || r.height < 28) continue;
      if (r.width > window.innerWidth * 0.96 && r.height > window.innerHeight * 0.94) continue;

      const key = `${r.x},${r.y},${r.width},${r.height}`;
      if (seenRects.has(key)) continue;
      seenRects.add(key);

      let score = 0;
      if (VISUAL_TAGS.has(el.tagName)) score += 3;
      if (hasVisualBox(el)) score += 2;
      if (el.tagName === 'P' || el.tagName === 'LI' || el.tagName === 'H1' || el.tagName === 'H2') {
        score += 1;
      }
      // Prefer medium-sized content blocks over giant page wrappers
      const areaRatio = (r.width * r.height) / (window.innerWidth * window.innerHeight);
      if (areaRatio > 0.01 && areaRatio < 0.65) score += 2;

      candidates.push({ el, rect: r, score });
    }

    if (candidates.length === 0) return [];

    // Pick the best-scoring candidate near the innermost layers as default index 0,
    // while keeping DOM hierarchy order for Up/Down stepping.
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < Math.min(candidates.length, 6); i++) {
      if (candidates[i].score > bestScore) {
        bestScore = candidates[i].score;
        bestIdx = i;
      }
    }
    return { list: candidates, defaultIdx: bestIdx };
  }

  async function startOverlay(defaultEaselId) {
    cleanup();

    let easels = [];
    try {
      const res = await api.runtime.sendMessage({ type: 'ARC_LIST_EASELS' });
      if (res?.ok && Array.isArray(res.easels)) easels = res.easels;
    } catch {
      easels = [];
    }

    const host = document.createElement('div');
    activeHost = host;
    Object.assign(host.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      pointerEvents: 'auto'
    });
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
      .backdrop {
        position: fixed;
        inset: 0;
        cursor: crosshair;
        user-select: none;
        background: rgba(10, 11, 18, 0.18);
      }
      .banner {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        padding: 8px 15px;
        border-radius: 999px;
        background: rgba(18, 19, 30, 0.92);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f4f4f8;
        font-size: 12.5px;
        font-weight: 600;
        box-shadow: 0 10px 30px rgba(0,0,0,0.38);
        backdrop-filter: blur(12px);
        pointer-events: none;
        white-space: nowrap;
      }
      .sel-box {
        position: fixed;
        display: none;
        border: 2px solid #818cf8;
        border-radius: 10px;
        background: rgba(129, 140, 248, 0.08);
        box-shadow: 0 0 0 9999px rgba(10, 11, 18, 0.45);
        pointer-events: none;
        transition: left 60ms ease, top 60ms ease, width 60ms ease, height 60ms ease;
      }
      .sel-box.dragging, .sel-box.locked {
        transition: none;
      }
      .sel-box.locked {
        background: transparent;
        border-color: #a5b4fc;
        pointer-events: auto;
      }
      .annot-canvas {
        display: none;
        width: 100%;
        height: 100%;
        border-radius: 8px;
        cursor: crosshair;
      }
      .sel-box.locked .annot-canvas {
        display: block;
      }
      .dims {
        position: absolute;
        top: -26px;
        left: 0;
        padding: 2px 7px;
        border-radius: 6px;
        background: rgba(18, 19, 30, 0.92);
        color: #c7d2fe;
        font-size: 11px;
        font-weight: 650;
        white-space: nowrap;
        pointer-events: none;
      }
      .action-bar {
        position: fixed;
        display: none;
        flex-direction: column;
        gap: 6px;
        padding: 7px 9px;
        border-radius: 13px;
        background: rgba(18, 19, 30, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55);
        backdrop-filter: blur(14px);
        z-index: 10;
      }
      .action-bar.visible {
        display: flex;
      }
      .bar-row {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-wrap: nowrap;
      }
      .bar-sep {
        width: 1px;
        height: 20px;
        background: rgba(255, 255, 255, 0.14);
        margin: 0 2px;
      }
      .act-btn, .tool-btn {
        border: none;
        border-radius: 8px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
        background: rgba(255, 255, 255, 0.08);
        color: #f4f4f8;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        white-space: nowrap;
      }
      .tool-btn {
        width: 30px;
        height: 28px;
        padding: 0;
        font-size: 14px;
      }
      .act-btn:hover, .tool-btn:hover {
        background: rgba(255, 255, 255, 0.16);
      }
      .tool-btn.active {
        background: rgba(129, 140, 248, 0.28);
        color: #c7d2fe;
        box-shadow: inset 0 0 0 1.5px #818cf8;
      }
      .act-btn.primary {
        background: #818cf8;
        color: #0e101a;
      }
      .act-btn.primary:hover {
        background: #a5b4fc;
      }
      .swatches {
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .swatch {
        width: 17px;
        height: 17px;
        border-radius: 50%;
        border: 2px solid transparent;
        cursor: pointer;
        padding: 0;
      }
      .swatch.active {
        border-color: #ffffff;
        transform: scale(1.15);
      }
      .color-input {
        width: 22px;
        height: 22px;
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 6px;
        padding: 0;
        background: transparent;
        cursor: pointer;
      }
      .opacity-wrap {
        display: flex;
        align-items: center;
        gap: 5px;
        color: rgba(244, 244, 248, 0.72);
        font-size: 11px;
        font-weight: 600;
      }
      .opacity-slider {
        width: 64px;
        accent-color: #818cf8;
        cursor: pointer;
      }
      .opacity-val {
        min-width: 30px;
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .easel-select {
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.07);
        color: #f4f4f8;
        font-size: 12px;
        font-weight: 500;
        padding: 5px 8px;
        max-width: 145px;
        outline: none;
      }
      .easel-select option {
        background: #1a1b2b;
        color: #f4f4f8;
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';

    const banner = document.createElement('div');
    banner.className = 'banner';
    banner.textContent = 'Click to snap (↑/↓ to expand/shrink) or drag to crop · Esc to cancel';

    const box = document.createElement('div');
    box.className = 'sel-box';
    const dims = document.createElement('div');
    dims.className = 'dims';
    const canvas = document.createElement('canvas');
    canvas.className = 'annot-canvas';
    box.append(dims, canvas);

    const actionBar = document.createElement('div');
    actionBar.className = 'action-bar';

    // Row 1: Annotation tools + colors + opacity + undo
    const editRow = document.createElement('div');
    editRow.className = 'bar-row';

    const TOOLS = [
      { id: 'pencil', glyph: '✎', title: 'Pencil (freehand)' },
      { id: 'rect-outline', glyph: '□', title: 'Square (outline)' },
      { id: 'rect-fill', glyph: '■', title: 'Square (filled)' },
      { id: 'circle-outline', glyph: '○', title: 'Circle (outline)' },
      { id: 'circle-fill', glyph: '●', title: 'Circle (filled)' }
    ];

    let activeTool = 'pencil';
    let activeColor = SWATCHES[0];
    let activeOpacity = 1;
    const toolButtons = [];

    for (const t of TOOLS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tool-btn${t.id === activeTool ? ' active' : ''}`;
      b.textContent = t.glyph;
      b.title = t.title;
      b.addEventListener('click', () => {
        activeTool = t.id;
        toolButtons.forEach((btn, idx) => btn.classList.toggle('active', TOOLS[idx].id === activeTool));
      });
      toolButtons.push(b);
      editRow.appendChild(b);
    }

    const sep1 = document.createElement('span');
    sep1.className = 'bar-sep';
    editRow.appendChild(sep1);

    const swatchesWrap = document.createElement('div');
    swatchesWrap.className = 'swatches';
    const swatchEls = [];
    for (const c of SWATCHES) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `swatch${c === activeColor ? ' active' : ''}`;
      sw.style.background = c;
      sw.title = c;
      sw.addEventListener('click', () => {
        activeColor = c;
        colorInput.value = c;
        swatchEls.forEach((el, idx) => el.classList.toggle('active', SWATCHES[idx] === c));
      });
      swatchEls.push(sw);
      swatchesWrap.appendChild(sw);
    }

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'color-input';
    colorInput.value = activeColor;
    colorInput.title = 'Custom color';
    colorInput.addEventListener('input', () => {
      activeColor = colorInput.value;
      swatchEls.forEach((el) => el.classList.remove('active'));
    });

    swatchesWrap.appendChild(colorInput);
    editRow.appendChild(swatchesWrap);

    const sepOpacity = document.createElement('span');
    sepOpacity.className = 'bar-sep';
    editRow.appendChild(sepOpacity);

    const opacityWrap = document.createElement('label');
    opacityWrap.className = 'opacity-wrap';
    opacityWrap.title = 'Stroke / fill opacity';
    const opacitySlider = document.createElement('input');
    opacitySlider.type = 'range';
    opacitySlider.className = 'opacity-slider';
    opacitySlider.min = '15';
    opacitySlider.max = '100';
    opacitySlider.value = '100';
    const opacityVal = document.createElement('span');
    opacityVal.className = 'opacity-val';
    opacityVal.textContent = '100%';
    opacitySlider.addEventListener('input', () => {
      const pct = Number(opacitySlider.value);
      activeOpacity = pct / 100;
      opacityVal.textContent = `${pct}%`;
    });
    opacityWrap.append(opacitySlider, opacityVal);
    editRow.appendChild(opacityWrap);

    const sep2 = document.createElement('span');
    sep2.className = 'bar-sep';
    editRow.appendChild(sep2);

    const btnUndo = document.createElement('button');
    btnUndo.type = 'button';
    btnUndo.className = 'tool-btn';
    btnUndo.textContent = '↶';
    btnUndo.title = 'Undo (Cmd+Z)';
    editRow.appendChild(btnUndo);

    // Row 2: Output actions
    const outputRow = document.createElement('div');
    outputRow.className = 'bar-row';

    const easelSelect = document.createElement('select');
    easelSelect.className = 'easel-select';
    for (const e of easels) {
      const opt = document.createElement('option');
      opt.value = e.id;
      opt.textContent = e.title || 'Untitled Easel';
      if (defaultEaselId && e.id === defaultEaselId) opt.selected = true;
      easelSelect.appendChild(opt);
    }
    const newOpt = document.createElement('option');
    newOpt.value = '__new__';
    newOpt.textContent = '+ New Easel';
    if (easels.length === 0) newOpt.selected = true;
    easelSelect.appendChild(newOpt);

    const btnEasel = document.createElement('button');
    btnEasel.className = 'act-btn primary';
    btnEasel.textContent = '▣ Add to Easel';

    const btnCopy = document.createElement('button');
    btnCopy.className = 'act-btn';
    btnCopy.textContent = '📋 Copy';

    const btnSave = document.createElement('button');
    btnSave.className = 'act-btn';
    btnSave.textContent = '↓ Save';

    const btnRedo = document.createElement('button');
    btnRedo.className = 'act-btn';
    btnRedo.textContent = '↺';
    btnRedo.title = 'Select again';

    const btnCancel = document.createElement('button');
    btnCancel.className = 'act-btn';
    btnCancel.textContent = '×';
    btnCancel.title = 'Cancel (Esc)';

    outputRow.append(easelSelect, btnEasel, btnCopy, btnSave, btnRedo, btnCancel);
    actionBar.append(editRow, outputRow);
    shadow.append(style, backdrop, banner, box, actionBar);

    // Annotation canvas state
    let shapes = [];
    let draftShape = null;
    let isDrawing = false;

    function clearCanvasBitmap() {
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    function drawShape(ctx, s) {
      ctx.save();
      ctx.globalAlpha = typeof s.opacity === 'number' ? s.opacity : 1;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.lineWidth || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (s.tool === 'pencil' && s.points?.length > 1) {
        ctx.beginPath();
        ctx.moveTo(s.points[0][0], s.points[0][1]);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i][0], s.points[i][1]);
        }
        ctx.stroke();
      } else if (s.tool === 'rect-outline' || s.tool === 'rect-fill') {
        const rx = Math.min(s.x1, s.x2);
        const ry = Math.min(s.y1, s.y2);
        const rw = Math.abs(s.x2 - s.x1);
        const rh = Math.abs(s.y2 - s.y1);
        if (s.tool === 'rect-fill') {
          ctx.fillRect(rx, ry, rw, rh);
        } else {
          ctx.strokeRect(rx, ry, rw, rh);
        }
      } else if (s.tool === 'circle-outline' || s.tool === 'circle-fill') {
        const cx = (s.x1 + s.x2) / 2;
        const cy = (s.y1 + s.y2) / 2;
        const rx = Math.abs(s.x2 - s.x1) / 2;
        const ry = Math.abs(s.y2 - s.y1) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        if (s.tool === 'circle-fill') {
          ctx.fill();
        } else {
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function redrawCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);
      for (const s of shapes) drawShape(ctx, s);
      if (draftShape) drawShape(ctx, draftShape);
      ctx.restore();
    }

    function doUndo() {
      if (shapes.length > 0) {
        shapes.pop();
        redrawCanvas();
      }
    }
    btnUndo.addEventListener('click', doUndo);

    function getCanvasPt(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || mode !== 'locked') return;
      e.stopPropagation();
      e.preventDefault();
      isDrawing = true;
      const pt = getCanvasPt(e);
      if (activeTool === 'pencil') {
        draftShape = {
          tool: 'pencil',
          color: activeColor,
          opacity: activeOpacity,
          lineWidth: 3,
          points: [[pt.x, pt.y]]
        };
      } else {
        draftShape = {
          tool: activeTool,
          color: activeColor,
          opacity: activeOpacity,
          lineWidth: 3,
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y
        };
      }
      redrawCanvas();
    });

    const onWinMove = (e) => {
      if (!isDrawing || !draftShape) return;
      const pt = getCanvasPt(e);
      if (draftShape.tool === 'pencil') {
        draftShape.points.push([pt.x, pt.y]);
      } else {
        draftShape.x2 = pt.x;
        draftShape.y2 = pt.y;
      }
      redrawCanvas();
    };

    const onWinUp = () => {
      if (!isDrawing || !draftShape) return;
      isDrawing = false;
      const valid =
        draftShape.tool === 'pencil'
          ? draftShape.points.length > 1
          : Math.hypot(draftShape.x2 - draftShape.x1, draftShape.y2 - draftShape.y1) > 4;
      if (valid) shapes.push(draftShape);
      draftShape = null;
      redrawCanvas();
    };

    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    activeCleanupFns.push(() => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
    });

    // Selection state
    let mode = 'hover'; // 'hover' | 'drag' | 'locked'
    let hoverCandidates = [];
    let hoverIdx = 0;
    let hoveredRect = null;
    let lockedRect = null;
    let startX = 0;
    let startY = 0;

    function renderBox(r) {
      if (!r || r.width < 12 || r.height < 12) {
        box.style.display = 'none';
        return;
      }
      box.style.display = 'block';
      box.style.left = `${r.x}px`;
      box.style.top = `${r.y}px`;
      box.style.width = `${r.width}px`;
      box.style.height = `${r.height}px`;
      dims.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
    }

    function positionActionBar(r) {
      actionBar.classList.add('visible');
      const barRect = actionBar.getBoundingClientRect();
      let left = r.x + r.width / 2 - barRect.width / 2;
      left = Math.max(12, Math.min(window.innerWidth - barRect.width - 12, left));
      let top = r.y + r.height + 12;
      if (top + barRect.height > window.innerHeight - 12) {
        top = Math.max(12, r.y - barRect.height - 12);
      }
      actionBar.style.left = `${Math.round(left)}px`;
      actionBar.style.top = `${Math.round(top)}px`;
    }

    function lockSelection(r) {
      mode = 'locked';
      lockedRect = r;
      shapes = [];
      draftShape = null;
      isDrawing = false;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      clearCanvasBitmap();
      box.classList.remove('dragging');
      box.classList.add('locked');
      banner.style.display = 'none';
      backdrop.style.cursor = 'default';
      renderBox(r);
      requestAnimationFrame(() => positionActionBar(r));
    }

    function resetToHover() {
      mode = 'hover';
      lockedRect = null;
      hoveredRect = null;
      hoverCandidates = [];
      hoverIdx = 0;
      shapes = [];
      draftShape = null;
      isDrawing = false;
      clearCanvasBitmap();
      canvas.width = 1;
      canvas.height = 1;
      box.classList.remove('locked', 'dragging');
      box.style.display = 'none';
      actionBar.classList.remove('visible');
      banner.style.display = '';
      backdrop.style.cursor = 'crosshair';
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && mode === 'locked') {
        e.preventDefault();
        e.stopPropagation();
        doUndo();
      } else if (mode === 'hover' && hoverCandidates.length > 1) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          hoverIdx = Math.min(hoverCandidates.length - 1, hoverIdx + 1);
          hoveredRect = hoverCandidates[hoverIdx].rect;
          renderBox(hoveredRect);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          hoverIdx = Math.max(0, hoverIdx - 1);
          hoveredRect = hoverCandidates[hoverIdx].rect;
          renderBox(hoveredRect);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    activeCleanupFns.push(() => window.removeEventListener('keydown', onKeyDown, true));

    function executeAction(action) {
      if (!lockedRect) return;
      const rect = { ...lockedRect };
      const targetEaselId = easelSelect.value;
      const overlayDataUrl = shapes.length > 0 ? canvas.toDataURL('image/png') : null;
      const payload = {
        type: 'ARC_CAPTURE_ACTION',
        action,
        targetEaselId,
        rect,
        overlayDataUrl,
        dpr: window.devicePixelRatio || 1,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight
      };

      cleanup();

      requestAnimationFrame(() => {
        requestAnimationFrame(async () => {
          try {
            const res = await api.runtime.sendMessage(payload);
            if (!res?.ok) {
              showPageToast(res?.error || 'Capture failed');
              return;
            }
            if (action === 'copy' && res.dataUrl) {
              const blob = await (await fetch(res.dataUrl)).blob();
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
              showPageToast('Copied capture to clipboard');
            } else if (action === 'save' && res.dataUrl) {
              const a = document.createElement('a');
              a.href = res.dataUrl;
              a.download = `arcfy-capture-${Date.now()}.png`;
              a.click();
              showPageToast('Saved capture PNG');
            }
          } catch {
            showPageToast('Capture failed — try Save PNG instead');
          }
        });
      });
    }

    backdrop.addEventListener('mousemove', (e) => {
      if (mode === 'hover') {
        host.style.pointerEvents = 'none';
        const found = collectCandidateElements(e.clientX, e.clientY);
        host.style.pointerEvents = 'auto';
        if (found && found.list?.length) {
          hoverCandidates = found.list;
          hoverIdx = found.defaultIdx;
          hoveredRect = hoverCandidates[hoverIdx].rect;
        } else {
          hoverCandidates = [];
          hoverIdx = 0;
          hoveredRect = null;
        }
        renderBox(hoveredRect);
      } else if (mode === 'drag') {
        const dragRect = {
          x: Math.min(startX, e.clientX),
          y: Math.min(startY, e.clientY),
          width: Math.abs(e.clientX - startX),
          height: Math.abs(e.clientY - startY)
        };
        if (dragRect.width >= 8 || dragRect.height >= 8) {
          box.classList.add('dragging');
          renderBox(dragRect);
        }
      }
    });

    backdrop.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || mode === 'locked') return;
      e.preventDefault();
      mode = 'drag';
      startX = e.clientX;
      startY = e.clientY;
    });

    backdrop.addEventListener('mouseup', (e) => {
      if (mode !== 'drag') return;
      const dx = Math.abs(e.clientX - startX);
      const dy = Math.abs(e.clientY - startY);

      if (dx < 8 && dy < 8) {
        if (hoveredRect && hoveredRect.width >= 16 && hoveredRect.height >= 16) {
          lockSelection(hoveredRect);
        } else {
          resetToHover();
        }
        return;
      }

      const rect = {
        x: Math.min(startX, e.clientX),
        y: Math.min(startY, e.clientY),
        width: dx,
        height: dy
      };
      if (rect.width >= 16 && rect.height >= 16) {
        lockSelection(rect);
      } else {
        resetToHover();
      }
    });

    btnEasel.addEventListener('click', () => executeAction('easel'));
    btnCopy.addEventListener('click', () => executeAction('copy'));
    btnSave.addEventListener('click', () => executeAction('save'));
    btnRedo.addEventListener('click', resetToHover);
    btnCancel.addEventListener('click', cleanup);

    document.documentElement.appendChild(host);
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'ARC_START_CAPTURE') {
      startOverlay(msg.targetEaselId || null);
      sendResponse({ ok: true });
    }
  });
})();

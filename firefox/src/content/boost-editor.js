// Arcfy Boosts Studio: Designed after Arc Browser's iconic Boost panel:
// - 2D draggable Color Pad (dotted grid + gradient border + live color puck)
// - Light/Dark Invert (💡), Sliders (🎛️), Clear Color (⊘)
// - 4×5 Aa Font Grid (20 distinct fonts matching Arc's palette)
// - Size & Case controls
// - Zap ⚡ & Code {} expandable drawers

(() => {
  if (window.__arcBoostEditorInstalled) return;
  window.__arcBoostEditorInstalled = true;

  const api = globalThis.browser || globalThis.chrome;
  const hostKey = location.hostname;

  const ARC_FONTS = [
    { id: 'system', label: 'Aa', title: 'System UI (click again to clear)', css: 'system-ui, -apple-system, sans-serif' },
    { id: 'sans', label: 'Aa', title: 'SF Sans', css: '-apple-system, BlinkMacSystemFont, sans-serif' },
    { id: 'helvetica', label: 'Aa', title: 'Helvetica Light', css: '"Helvetica Neue", Arial, sans-serif', weight: 300 },
    { id: 'geometric', label: 'Aa', title: 'Futura Geometric', css: 'Futura, "Century Gothic", sans-serif', weight: 600 },
    { id: 'rounded', label: 'Aa', title: 'Rounded', css: '"SF Pro Rounded", ui-rounded, sans-serif', weight: 700 },

    { id: 'heavy', label: 'Aa', title: 'Heavy Display', css: '"Arial Black", Impact, sans-serif', weight: 900 },
    { id: 'condensed', label: 'Aa', title: 'Condensed', css: '"Avenir Next Condensed", "Arial Narrow", sans-serif' },
    { id: 'mono', label: 'Aa', title: 'Monospace', css: '"SF Mono", ui-monospace, Menlo, monospace' },
    { id: 'typewriter', label: 'Aa', title: 'Typewriter', css: '"American Typewriter", "Courier New", monospace' },
    { id: 'serif', label: 'Aa', title: 'Classic Serif', css: 'Georgia, "Times New Roman", serif' },

    { id: 'didot', label: 'Aa', title: 'Didot Editorial', css: 'Didot, "Bodoni MT", serif' },
    { id: 'palatino', label: 'Aa', title: 'Palatino', css: 'Palatino, "Book Antiqua", serif' },
    { id: 'slab', label: 'Aa', title: 'Rockwell Slab', css: 'Rockwell, "American Typewriter", serif' },
    { id: 'chalk', label: 'Aa', title: 'Playful Chalk', css: '"Chalkboard SE", "Comic Sans MS", cursive' },
    { id: 'marker', label: 'Aa', title: 'Marker', css: '"Marker Felt", "Bradley Hand", cursive', style: 'italic' },

    { id: 'brush', label: 'Aa', title: 'Brush Script', css: '"Snell Roundhand", "Brush Script MT", cursive', style: 'italic' },
    { id: 'papyrus', label: 'Aa', title: 'Papyrus', css: 'Papyrus, fantasy' },
    { id: 'chancery', label: 'Aa', title: 'Chancery Script', css: '"Apple Chancery", "Zapfino", cursive' },
    { id: 'copperplate', label: 'Aa', title: 'Copperplate', css: 'Copperplate, "Baskerville", serif' },
    { id: 'symbols', label: '✌♋', title: 'Symbols / Wingdings', css: '"Apple Symbols", sans-serif' }
  ];

  const SIZE_STEPS = [90, 100, 110, 120, 130];
  const CASE_STEPS = [
    { id: 'none', label: 'Case' },
    { id: 'lowercase', label: 'case' },
    { id: 'uppercase', label: 'CASE' },
    { id: 'capitalize', label: 'Case Aa' }
  ];

  function defaultBoost() {
    return {
      enabled: true,
      zappedSelectors: [],
      color: {
        enabled: false,
        padX: 0.30,
        padY: 0.25,
        radius: 0.26,
        mainAngle: 2.35,
        subOffset: 2.1,
        bg: '#1c1d26',
        text: '#f4f4f8',
        accent: '#818cf8',
        invert: false,
        brightness: 100,
        contrast: 100,
        saturate: 100
      },
      font: {
        family: '',
        scale: 100,
        textCase: 'none'
      },
      customCss: ''
    };
  }

  function hslToHex(h, s, l) {
    s /= 100;
    l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const hex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
    return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
  }

  function colorFromWheel(mainAngle, radius, darkMode, subOffset = 2.1) {
    const normAngle = (a) => ((((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2));
    const hue = Math.round(normAngle(mainAngle) * 360) % 360;
    const subHue = Math.round(normAngle(mainAngle + subOffset) * 360) % 360;
    const rawDist = Math.min(1, Math.max(0, radius / 0.41));
    const dist = Math.pow(rawDist, 1.1);
    const sat = Math.round(dist * 92);
    const bgLight = darkMode ? Math.round(11 + dist * 20) : Math.round(98 - dist * 24);
    const bg = hslToHex(hue, sat, bgLight);
    const text = darkMode ? hslToHex(hue, Math.round(dist * 18), 94) : hslToHex(hue, Math.round(dist * 24), 14);
    const accentSat = Math.round(28 + dist * 66);
    const accent = hslToHex(subHue, accentSat, darkMode ? 68 : 40);
    const puck = hslToHex(hue, Math.max(8, sat), darkMode ? Math.round(34 + dist * 20) : Math.round(82 - dist * 30));
    const subPuck = hslToHex(subHue, Math.max(12, accentSat), darkMode ? 52 : 28);
    return { bg, text, accent, puck, subPuck };
  }

  function cssEscapeIdent(str) {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(str);
    return String(str).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.id && !/^\d/.test(el.id)) return `#${cssEscapeIdent(el.id)}`;
    const parts = [];
    let cur = el;
    for (let depth = 0; cur && cur.nodeType === 1 && cur !== document.body && depth < 4; depth++) {
      const tag = cur.tagName.toLowerCase();
      if (cur.id && !/^\d/.test(cur.id)) {
        parts.unshift(`#${cssEscapeIdent(cur.id)}`);
        break;
      }
      const classes = Array.from(cur.classList || [])
        .filter((c) => c.length > 1 && c.length < 32 && !/\d{4,}/.test(c))
        .slice(0, 2);
      let seg = tag;
      if (classes.length > 0) seg += classes.map((c) => `.${cssEscapeIdent(c)}`).join('');
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((ch) => ch.tagName === cur.tagName);
        if (same.length > 1) seg += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(seg);
      const candidate = parts.join(' > ');
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch {}
      cur = cur.parentElement;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  let activeRoot = null;
  let cleanupFns = [];

  function closeEditor() {
    for (const fn of cleanupFns) {
      try { fn(); } catch {}
    }
    cleanupFns = [];
    if (activeRoot) {
      activeRoot.remove();
      activeRoot = null;
    }
  }

  async function openEditor() {
    if (activeRoot) {
      closeEditor();
      return;
    }
    if (!hostKey) return;

    const stored = await api.storage.local.get('arcBoosts');
    const allBoosts = stored?.arcBoosts || {};
    let boost = {
      ...defaultBoost(),
      ...(allBoosts[hostKey] || {}),
      color: { ...defaultBoost().color, ...(allBoosts[hostKey]?.color || {}) },
      font: { ...defaultBoost().font, ...(allBoosts[hostKey]?.font || {}) }
    };

    async function persist() {
      const fresh = await api.storage.local.get('arcBoosts');
      const map = fresh?.arcBoosts || {};
      map[hostKey] = boost;
      await api.storage.local.set({ arcBoosts: map });
    }

    const host = document.createElement('div');
    host.id = 'arcfy-boost-root';
    activeRoot = host;
    Object.assign(host.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      zIndex: '2147483647'
    });
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
      .panel {
        position: fixed;
        top: 16px;
        right: 16px;
        width: 244px;
        max-height: calc(100vh - 32px);
        display: flex;
        flex-direction: column;
        border-radius: 18px;
        background: rgba(246, 246, 248, 0.96);
        border: 1px solid rgba(0, 0, 0, 0.08);
        color: #1c1b22;
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.28), 0 2px 8px rgba(0, 0, 0, 0.08);
        backdrop-filter: blur(20px);
        overflow: hidden;
        user-select: none;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 12px 8px;
        cursor: grab;
      }
      .header:active { cursor: grabbing; }
      .circle-btn {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: none;
        background: rgba(0, 0, 0, 0.14);
        color: #fff;
        font-size: 13px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }
      .circle-btn:hover { background: rgba(0, 0, 0, 0.26); }
      .reset-btn {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: none;
        background: transparent;
        color: rgba(0, 0, 0, 0.48);
        font-size: 15px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .reset-btn:hover { color: #1c1b22; background: rgba(0, 0, 0, 0.06); }
      .title-pill {
        border: none;
        border-radius: 8px;
        padding: 4px 10px;
        background: rgba(0, 0, 0, 0.06);
        color: #1c1b22;
        font-size: 12.5px;
        font-weight: 650;
        cursor: pointer;
        max-width: 150px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .title-pill.off {
        opacity: 0.48;
        text-decoration: line-through;
      }

      .body {
        padding: 4px 12px 12px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      /* 2D Color Pad */
      .color-pad-frame {
        position: relative;
        width: 100%;
        aspect-ratio: 1 / 1;
        border-radius: 18px;
        padding: 9px;
        background: conic-gradient(from 90deg, hsl(0, 92%, 56%), hsl(45, 95%, 54%), hsl(90, 82%, 52%), hsl(150, 82%, 48%), hsl(195, 92%, 52%), hsl(240, 88%, 56%), hsl(295, 86%, 56%), hsl(360, 92%, 56%));
        box-shadow: inset 0 1px 2px rgba(255,255,255,0.5), 0 6px 16px rgba(0,0,0,0.1);
      }
      .color-pad {
        position: relative;
        width: 100%;
        height: 100%;
        border-radius: 11px;
        background-color: #f9f9fb;
        background-image:
          radial-gradient(rgba(0, 0, 0, 0.14) 1px, transparent 1px),
          radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.55) 55%, rgba(255,255,255,0.12) 100%),
          conic-gradient(from 90deg, hsla(0, 92%, 56%, 0.2), hsla(45, 95%, 54%, 0.2), hsla(90, 82%, 52%, 0.2), hsla(150, 82%, 48%, 0.2), hsla(195, 92%, 52%, 0.2), hsla(240, 88%, 56%, 0.2), hsla(295, 86%, 56%, 0.2), hsla(360, 92%, 56%, 0.2));
        background-size: 8px 8px, 100% 100%, 100% 100%;
        cursor: crosshair;
        overflow: hidden;
      }
      .pad-ring {
        position: absolute;
        left: 50%;
        top: 50%;
        border-radius: 50%;
        border: 1.5px solid rgba(28, 27, 34, 0.45);
        transform: translate(-50%, -50%);
        pointer-events: none;
        z-index: 1;
      }
      .puck-main {
        position: absolute;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: 3px solid #ffffff;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
        transform: translate(-50%, -50%);
        pointer-events: none;
        z-index: 2;
      }
      .puck-sub {
        position: absolute;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 2.5px solid #ffffff;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
        transform: translate(-50%, -50%);
        pointer-events: auto;
        cursor: grab;
        z-index: 3;
      }
      .puck-sub:active {
        cursor: grabbing;
      }

      /* 3-button Color Action Row */
      .tri-row {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
      }
      .soft-btn {
        border: none;
        border-radius: 10px;
        height: 36px;
        background: rgba(0, 0, 0, 0.065);
        color: #2c2b33;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .soft-btn:hover { background: rgba(0, 0, 0, 0.11); }
      .soft-btn.active {
        background: #1c1b22;
        color: #ffffff;
      }

      /* Sliders Drawer */
      .sub-drawer {
        display: none;
        flex-direction: column;
        gap: 8px;
        padding: 9px 10px;
        border-radius: 12px;
        background: #ffffff;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
      }
      .sub-drawer.open { display: flex; }
      .slider-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
        font-weight: 600;
        color: rgba(28, 27, 34, 0.72);
      }
      .slider-row input[type="range"] {
        width: 112px;
        accent-color: #4f46e5;
      }

      /* 4×5 Font Grid */
      .font-card {
        background: #ffffff;
        border-radius: 14px;
        padding: 8px;
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 4px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.06);
      }
      .font-cell {
        border: none;
        border-radius: 8px;
        height: 30px;
        background: transparent;
        color: rgba(28, 27, 34, 0.65);
        font-size: 13.5px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background 0.12s ease, color 0.12s ease;
      }
      .font-cell:hover {
        background: rgba(0, 0, 0, 0.06);
        color: #111;
      }
      .font-cell.active {
        background: #1c1b22;
        color: #ffffff;
      }

      /* Size & Case Row */
      .duo-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }

      /* Full-width Zap & Code Rows */
      .wide-btn {
        width: 100%;
        border: none;
        border-radius: 10px;
        height: 38px;
        padding: 0 12px;
        background: rgba(0, 0, 0, 0.065);
        color: #1c1b22;
        font-size: 13px;
        font-weight: 650;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .wide-btn:hover { background: rgba(0, 0, 0, 0.11); }
      .wide-btn.zapping {
        background: #f43f5e;
        color: #ffffff;
      }

      .zap-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 120px;
        overflow-y: auto;
      }
      .zap-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 6px;
        border-radius: 7px;
        background: rgba(0, 0, 0, 0.045);
        font-size: 10.5px;
      }
      .zap-sel {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .mini-btn {
        border: none;
        border-radius: 6px;
        padding: 3px 7px;
        font-size: 10.5px;
        font-weight: 650;
        cursor: pointer;
        background: rgba(0, 0, 0, 0.08);
        color: #1c1b22;
      }
      .mini-btn:hover { background: rgba(0, 0, 0, 0.16); }

      .css-box {
        width: 100%;
        height: 115px;
        border-radius: 9px;
        border: 1px solid rgba(0, 0, 0, 0.12);
        background: #f6f6f9;
        color: #1c1b22;
        padding: 7px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        line-height: 1.4;
        resize: vertical;
        outline: none;
        user-select: text;
      }
      .code-footer {
        display: flex;
        justify-content: space-between;
        gap: 6px;
      }

      /* Live Zap Highlight Box */
      .zap-highlight {
        position: fixed;
        display: none;
        pointer-events: none;
        border: 2px solid #f43f5e;
        background: rgba(244, 63, 94, 0.16);
        border-radius: 8px;
        z-index: 2147483645;
        transition: left 45ms ease, top 45ms ease, width 45ms ease, height 45ms ease;
      }
      .zap-label {
        position: absolute;
        top: -22px;
        left: 0;
        padding: 2px 7px;
        border-radius: 5px;
        background: #f43f5e;
        color: #fff;
        font-size: 10.5px;
        font-weight: 700;
        white-space: nowrap;
      }
    `;

    const zapHighlight = document.createElement('div');
    zapHighlight.className = 'zap-highlight';
    const zapLabel = document.createElement('div');
    zapLabel.className = 'zap-label';
    zapHighlight.appendChild(zapLabel);

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.innerHTML = `
      <div class="header" id="drag-handle">
        <button id="btn-close" class="circle-btn" type="button" title="Close (Esc)">×</button>
        <button id="btn-enabled" class="title-pill" type="button" title="Click to toggle Boost ON/OFF">My Boost ▾</button>
        <button id="btn-reset" class="reset-btn" type="button" title="Reset this site's Boost">↺</button>
      </div>
      <div class="body">
        <div class="color-pad-frame" id="pad-frame">
          <div class="color-pad" id="color-pad">
            <div class="pad-ring" id="pad-ring"></div>
            <div class="puck-main" id="puck-main"></div>
            <div class="puck-sub" id="puck-sub"></div>
          </div>
        </div>

        <div class="tri-row">
          <button id="btn-invert" class="soft-btn" type="button" title="Toggle Dark / Light">💡</button>
          <button id="btn-sliders" class="soft-btn" type="button" title="Contrast, Brightness & Saturation">🎛️</button>
          <button id="btn-clear-color" class="soft-btn" type="button" title="Clear Color Tint">⊘</button>
        </div>

        <div id="sliders-drawer" class="sub-drawer">
          <div class="slider-row"><span>Contrast</span><input id="rng-contrast" type="range" min="70" max="140" value="100" /></div>
          <div class="slider-row"><span>Brightness</span><input id="rng-brightness" type="range" min="70" max="130" value="100" /></div>
          <div class="slider-row"><span>Saturation</span><input id="rng-saturate" type="range" min="0" max="160" value="100" /></div>
        </div>

        <div id="font-card" class="font-card"></div>

        <div class="duo-row">
          <button id="btn-size" class="soft-btn" type="button" title="Cycle text size">Size</button>
          <button id="btn-case" class="soft-btn" type="button" title="Cycle text case">Case</button>
        </div>

        <button id="btn-zap" class="wide-btn" type="button">
          <span>Zap</span>
          <span>⚡</span>
        </button>
        <div id="zap-drawer" class="sub-drawer">
          <div class="slider-row">
            <span>Zapped (<span id="zap-count">0</span>)</span>
            <button id="btn-zap-clear" class="mini-btn" type="button">Restore All</button>
          </div>
          <div id="zap-list" class="zap-list"></div>
        </div>

        <button id="btn-code" class="wide-btn" type="button">
          <span>Code</span>
          <span>{}</span>
        </button>
        <div id="code-drawer" class="sub-drawer">
          <textarea id="txt-css" class="css-box" spellcheck="false"></textarea>
          <div class="code-footer">
            <button id="btn-export-boost" class="mini-btn" type="button">Export JSON</button>
            <button id="btn-import-boost" class="mini-btn" type="button">Import JSON</button>
            <input id="file-import-boost" type="file" accept="application/json" hidden />
          </div>
        </div>
      </div>
    `;

    shadow.append(style, zapHighlight, panel);
    document.documentElement.appendChild(host);

    const $ = (sel) => shadow.querySelector(sel);
    const btnEnabled = $('#btn-enabled');
    const padFrame = $('#pad-frame');
    const colorPad = $('#color-pad');
    const padRing = $('#pad-ring');
    const puckMain = $('#puck-main');
    const puckSub = $('#puck-sub');
    const btnInvert = $('#btn-invert');
    const btnSliders = $('#btn-sliders');
    const slidersDrawer = $('#sliders-drawer');
    const rngContrast = $('#rng-contrast');
    const rngBrightness = $('#rng-brightness');
    const rngSaturate = $('#rng-saturate');
    const fontCard = $('#font-card');
    const btnSize = $('#btn-size');
    const btnCase = $('#btn-case');
    const btnZap = $('#btn-zap');
    const zapDrawer = $('#zap-drawer');
    const zapCount = $('#zap-count');
    const zapList = $('#zap-list');
    const btnCode = $('#btn-code');
    const codeDrawer = $('#code-drawer');
    const txtCss = $('#txt-css');
    txtCss.placeholder = `/* Custom CSS for ${hostKey} */`;

    // Build 4×5 Arc font grid
    const fontBtns = [];
    for (const f of ARC_FONTS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'font-cell';
      b.textContent = f.label;
      b.title = f.title;
      b.style.fontFamily = f.css;
      if (f.weight) b.style.fontWeight = String(f.weight);
      if (f.style) b.style.fontStyle = f.style;
      b.addEventListener('click', () => {
        boost.enabled = true;
        boost.font.family = boost.font.family === f.id ? '' : f.id;
        syncUI();
        persist();
      });
      fontBtns.push({ el: b, id: f.id });
      fontCard.appendChild(b);
    }

    function syncUI() {
      btnEnabled.textContent = boost.enabled ? 'My Boost ▾' : 'Boost Off ▾';
      btnEnabled.classList.toggle('off', !boost.enabled);

      // Color Pad pucks
      const mainAngle = typeof boost.color.mainAngle === 'number' ? boost.color.mainAngle : 2.35;
      const radius = typeof boost.color.radius === 'number' ? boost.color.radius : 0.26;
      const subOffset = typeof boost.color.subOffset === 'number' ? boost.color.subOffset : 2.1;
      const dark = Boolean(boost.color.invert);
      const derived = colorFromWheel(mainAngle, radius, dark, subOffset);

      const mainX = 50 + Math.cos(mainAngle) * radius * 100;
      const mainY = 50 + Math.sin(mainAngle) * radius * 100;
      const subAngle = mainAngle + subOffset;
      const subX = 50 + Math.cos(subAngle) * radius * 100;
      const subY = 50 + Math.sin(subAngle) * radius * 100;

      const ringDiameter = Math.max(0, radius * 200);
      padRing.style.width = `${ringDiameter.toFixed(1)}%`;
      padRing.style.height = `${ringDiameter.toFixed(1)}%`;
      padRing.style.opacity = radius > 0.03 ? '1' : '0';

      puckMain.style.left = `${mainX.toFixed(1)}%`;
      puckMain.style.top = `${mainY.toFixed(1)}%`;
      puckMain.style.background = boost.color.enabled ? derived.puck : '#66666b';

      puckSub.style.left = `${subX.toFixed(1)}%`;
      puckSub.style.top = `${subY.toFixed(1)}%`;
      puckSub.style.background = boost.color.enabled ? derived.subPuck : '#242429';

      padFrame.style.background =
        'conic-gradient(from 90deg, hsl(0, 92%, 56%), hsl(45, 95%, 54%), hsl(90, 82%, 52%), hsl(150, 82%, 48%), hsl(195, 92%, 52%), hsl(240, 88%, 56%), hsl(295, 86%, 56%), hsl(360, 92%, 56%))';

      btnInvert.classList.toggle('active', Boolean(boost.color.invert));
      rngContrast.value = String(boost.color.contrast ?? 100);
      rngBrightness.value = String(boost.color.brightness ?? 100);
      rngSaturate.value = String(boost.color.saturate ?? 100);

      // Fonts
      for (const fb of fontBtns) {
        fb.el.classList.toggle('active', fb.id === (boost.font.family || ''));
      }

      // Size & Case labels
      const sc = boost.font.scale ?? 100;
      btnSize.textContent = sc === 100 ? 'Size' : `Size ${sc}%`;
      btnSize.classList.toggle('active', sc !== 100);

      const caseObj = CASE_STEPS.find((c) => c.id === (boost.font.textCase || 'none')) || CASE_STEPS[0];
      btnCase.textContent = caseObj.label;
      btnCase.classList.toggle('active', caseObj.id !== 'none');

      // Zaps
      const zaps = boost.zappedSelectors || [];
      zapCount.textContent = String(zaps.length);
      zapDrawer.classList.toggle('open', zaps.length > 0 || zapActive);
      zapList.innerHTML = '';
      for (let i = 0; i < zaps.length; i++) {
        const sel = zaps[i];
        const row = document.createElement('div');
        row.className = 'zap-item';
        const span = document.createElement('span');
        span.className = 'zap-sel';
        span.textContent = sel;
        span.title = sel;
        const restore = document.createElement('button');
        restore.className = 'mini-btn';
        restore.type = 'button';
        restore.textContent = '↩';
        restore.addEventListener('click', () => {
          boost.zappedSelectors.splice(i, 1);
          syncUI();
          persist();
        });
        row.append(span, restore);
        zapList.appendChild(row);
      }

      if (txtCss.value !== (boost.customCss || '')) {
        txtCss.value = boost.customCss || '';
      }
    }

    // OG Arc Concentric Ring Wheel: both pucks ride on the same shared saturation ring centered at (50%, 50%)
    let draggingPad = false;
    let draggingSub = false;
    function applyPadFromEvent(e) {
      const r = colorPad.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      const radius = Math.max(0.02, Math.min(0.41, Math.hypot(dx, dy)));
      const mainAngle = Math.atan2(dy, dx);
      const subOffset = typeof boost.color.subOffset === 'number' ? boost.color.subOffset : 2.1;
      const dark = Boolean(boost.color.invert);
      const derived = colorFromWheel(mainAngle, radius, dark, subOffset);
      boost.enabled = true;
      boost.color.enabled = true;
      boost.color.mainAngle = mainAngle;
      boost.color.radius = radius;
      boost.color.subOffset = subOffset;
      boost.color.bg = derived.bg;
      boost.color.text = derived.text;
      boost.color.accent = derived.accent;
      syncUI();
      persist();
    }

    function applySubDialFromEvent(e) {
      const r = colorPad.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      const mainAngle = typeof boost.color.mainAngle === 'number' ? boost.color.mainAngle : 2.35;
      const radius = Math.max(0.08, typeof boost.color.radius === 'number' ? boost.color.radius : 0.26);
      const subOffset = Math.atan2(dy, dx) - mainAngle;
      const dark = Boolean(boost.color.invert);
      const derived = colorFromWheel(mainAngle, radius, dark, subOffset);
      boost.enabled = true;
      boost.color.enabled = true;
      boost.color.mainAngle = mainAngle;
      boost.color.radius = radius;
      boost.color.subOffset = subOffset;
      boost.color.bg = derived.bg;
      boost.color.text = derived.text;
      boost.color.accent = derived.accent;
      syncUI();
      persist();
    }

    puckSub.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      draggingSub = true;
      applySubDialFromEvent(e);
    });
    colorPad.addEventListener('mousedown', (e) => {
      if (e.target === puckSub) return;
      e.preventDefault();
      draggingPad = true;
      applyPadFromEvent(e);
    });
    const onPadMove = (e) => {
      if (draggingSub) applySubDialFromEvent(e);
      else if (draggingPad) applyPadFromEvent(e);
    };
    const onPadUp = () => {
      draggingPad = false;
      draggingSub = false;
    };
    window.addEventListener('mousemove', onPadMove);
    window.addEventListener('mouseup', onPadUp);
    cleanupFns.push(() => {
      window.removeEventListener('mousemove', onPadMove);
      window.removeEventListener('mouseup', onPadUp);
    });

    // Header actions
    $('#btn-close').addEventListener('click', closeEditor);
    btnEnabled.addEventListener('click', () => {
      boost.enabled = !boost.enabled;
      syncUI();
      persist();
    });
    $('#btn-reset').addEventListener('click', () => {
      boost = defaultBoost();
      setZapMode(false);
      syncUI();
      persist();
    });

    // Draggable header
    $('#drag-handle').addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const rect = panel.getBoundingClientRect();
      const ox = e.clientX - rect.left;
      const oy = e.clientY - rect.top;
      panel.style.right = 'auto';
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      function onMove(ev) {
        panel.style.left = `${Math.max(8, Math.min(window.innerWidth - rect.width - 8, ev.clientX - ox))}px`;
        panel.style.top = `${Math.max(8, Math.min(window.innerHeight - 60, ev.clientY - oy))}px`;
      }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Color row buttons
    btnInvert.addEventListener('click', () => {
      boost.enabled = true;
      boost.color.invert = !boost.color.invert;
      if (boost.color.enabled) {
        const mainAngle = typeof boost.color.mainAngle === 'number' ? boost.color.mainAngle : 2.35;
        const radius = typeof boost.color.radius === 'number' ? boost.color.radius : 0.26;
        const subOffset = typeof boost.color.subOffset === 'number' ? boost.color.subOffset : 2.1;
        const derived = colorFromWheel(mainAngle, radius, boost.color.invert, subOffset);
        boost.color.bg = derived.bg;
        boost.color.text = derived.text;
        boost.color.accent = derived.accent;
      }
      syncUI();
      persist();
    });
    btnSliders.addEventListener('click', () => {
      const open = slidersDrawer.classList.toggle('open');
      btnSliders.classList.toggle('active', open);
    });
    $('#btn-clear-color').addEventListener('click', () => {
      boost.color.enabled = false;
      boost.color.invert = false;
      boost.color.contrast = 100;
      boost.color.brightness = 100;
      boost.color.saturate = 100;
      syncUI();
      persist();
    });

    rngContrast.addEventListener('input', () => {
      boost.enabled = true;
      boost.color.contrast = Number(rngContrast.value);
      persist();
    });
    rngBrightness.addEventListener('input', () => {
      boost.enabled = true;
      boost.color.brightness = Number(rngBrightness.value);
      persist();
    });
    rngSaturate.addEventListener('input', () => {
      boost.enabled = true;
      boost.color.saturate = Number(rngSaturate.value);
      persist();
    });

    // Size & Case cycling buttons
    btnSize.addEventListener('click', () => {
      boost.enabled = true;
      const curIdx = SIZE_STEPS.indexOf(boost.font.scale ?? 100);
      boost.font.scale = SIZE_STEPS[(curIdx + 1) % SIZE_STEPS.length];
      syncUI();
      persist();
    });

    btnCase.addEventListener('click', () => {
      boost.enabled = true;
      const curIdx = CASE_STEPS.findIndex((c) => c.id === (boost.font.textCase || 'none'));
      boost.font.textCase = CASE_STEPS[(curIdx + 1) % CASE_STEPS.length].id;
      syncUI();
      persist();
    });

    // ⚡ Live Zap Mode
    let zapActive = false;
    let hoveredZapEl = null;

    function setZapMode(on) {
      zapActive = on;
      btnZap.classList.toggle('zapping', on);
      btnZap.firstElementChild.textContent = on ? 'Zapping... (Esc to stop)' : 'Zap';
      if (!on) {
        zapHighlight.style.display = 'none';
        hoveredZapEl = null;
      }
      syncUI();
    }

    btnZap.addEventListener('click', () => setZapMode(!zapActive));
    $('#btn-zap-clear').addEventListener('click', () => {
      boost.zappedSelectors = [];
      syncUI();
      persist();
    });

    const onZapMove = (e) => {
      if (!zapActive) return;
      if ((e.composedPath?.() || []).includes(host)) {
        zapHighlight.style.display = 'none';
        hoveredZapEl = null;
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === host || el === document.documentElement || el === document.body) {
        zapHighlight.style.display = 'none';
        hoveredZapEl = null;
        return;
      }
      hoveredZapEl = el;
      const r = el.getBoundingClientRect();
      zapHighlight.style.display = 'block';
      zapHighlight.style.left = `${Math.round(r.left)}px`;
      zapHighlight.style.top = `${Math.round(r.top)}px`;
      zapHighlight.style.width = `${Math.round(r.width)}px`;
      zapHighlight.style.height = `${Math.round(r.height)}px`;
      zapLabel.textContent = `⚡ Zap ${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}`;
    };

    const onZapClick = (e) => {
      if (!zapActive) return;
      if ((e.composedPath?.() || []).includes(host)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!hoveredZapEl) return;
      const sel = buildSelector(hoveredZapEl);
      if (sel && !boost.zappedSelectors.includes(sel)) {
        boost.enabled = true;
        boost.zappedSelectors.push(sel);
        syncUI();
        persist();
      }
      zapHighlight.style.display = 'none';
      hoveredZapEl = null;
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (zapActive) {
          e.preventDefault();
          e.stopPropagation();
          setZapMode(false);
        } else {
          closeEditor();
        }
      }
    };

    window.addEventListener('mousemove', onZapMove, true);
    window.addEventListener('click', onZapClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    cleanupFns.push(() => {
      window.removeEventListener('mousemove', onZapMove, true);
      window.removeEventListener('click', onZapClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
    });

    // Code drawer
    btnCode.addEventListener('click', () => {
      codeDrawer.classList.toggle('open');
    });

    let cssTimer = null;
    txtCss.addEventListener('input', () => {
      boost.enabled = true;
      boost.customCss = txtCss.value;
      clearTimeout(cssTimer);
      cssTimer = setTimeout(persist, 160);
    });

    $('#btn-export-boost').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ domain: hostKey, boost }, null, 2)], {
        type: 'application/json'
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${hostKey}.arcfy-boost.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    $('#btn-import-boost').addEventListener('click', () => $('#file-import-boost').click());
    $('#file-import-boost').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          const incoming = parsed.boost || parsed;
          boost = {
            ...defaultBoost(),
            ...incoming,
            color: { ...defaultBoost().color, ...(incoming.color || {}) },
            font: { ...defaultBoost().font, ...(incoming.font || {}) }
          };
          syncUI();
          persist();
        } catch {}
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    syncUI();
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'ARC_TOGGLE_BOOST_EDITOR') {
      openEditor();
      sendResponse({ ok: true });
    }
  });
})();

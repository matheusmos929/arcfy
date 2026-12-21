// Arcfy Boosts runtime: auto-applies saved per-domain Boosts (Zap, Color, 20 Arc Fonts, Size/Case, Custom CSS)
// at document_start and updates live whenever arcBoosts changes in storage.

(() => {
  if (window !== window.top) return;
  if (window.__arcBoostRuntimeInstalled) return;
  window.__arcBoostRuntimeInstalled = true;

  const api = globalThis.browser || globalThis.chrome;
  const STYLE_ID = 'arcfy-boost-style';
  const hostKey = location.hostname;
  if (!hostKey) return;

  const FONT_STACKS = {
    system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif',
    helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    geometric: 'Futura, "Century Gothic", "Trebuchet MS", sans-serif',
    rounded: '"SF Pro Rounded", ui-rounded, "Nunito", -apple-system, sans-serif',
    heavy: '"Arial Black", Impact, "Haettenschweiler", sans-serif',
    condensed: '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif',
    mono: '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    typewriter: '"American Typewriter", "Courier New", Courier, monospace',
    serif: 'Georgia, "Times New Roman", serif',
    didot: 'Didot, "Bodoni MT", "Times New Roman", serif',
    palatino: 'Palatino, "Palatino Linotype", "Book Antiqua", serif',
    slab: 'Rockwell, "Arvo", "American Typewriter", serif',
    chalk: '"Chalkboard SE", "Comic Sans MS", cursive',
    marker: '"Marker Felt", "Bradley Hand", cursive',
    brush: '"Snell Roundhand", "Brush Script MT", cursive',
    papyrus: 'Papyrus, "Luminari", fantasy',
    chancery: '"Apple Chancery", "Zapfino", cursive',
    copperplate: 'Copperplate, "Baskerville", serif',
    symbols: 'Wingdings, Webdings, "Apple Symbols", sans-serif'
  };

  function buildBoostCss(boost) {
    if (!boost || boost.enabled === false) return '';
    const rules = [];

    // 1. Zapped elements
    if (Array.isArray(boost.zappedSelectors) && boost.zappedSelectors.length > 0) {
      const valid = boost.zappedSelectors.filter((s) => typeof s === 'string' && s.trim());
      if (valid.length > 0) {
        rules.push(`${valid.join(',\n')} {\n  display: none !important;\n}`);
      }
    }

    // 2. Color & Visual Filters
    const c = boost.color || {};
    if (c.enabled) {
      const bg = c.bg || '#141522';
      const text = c.text || '#f4f4f8';
      const accent = c.accent || '#818cf8';
      const isDark = Boolean(c.invert);
      const surface = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)';
      const border = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.14)';
      rules.push(`
        html, body {
          background-color: ${bg} !important;
          color: ${text} !important;
        }
        :where(body *:not(img):not(video):not(picture):not(canvas):not(svg):not(svg *):not(#arcfy-boost-root):not(#arcfy-boost-root *):not(#arc-preserved-left-root):not(#arc-preserved-left-root *)) {
          background-color: transparent !important;
          color: ${text} !important;
          border-color: ${border} !important;
        }
        :where(header, nav, aside, footer, pre, code, blockquote, table, th, input, textarea, select, [role="dialog"], [role="menu"]):not(#arcfy-boost-root):not(#arcfy-boost-root *) {
          background-color: ${surface} !important;
        }
        body :where(h1, h2, h3):not(#arcfy-boost-root *) {
          color: ${accent} !important;
        }
        body a:not(#arcfy-boost-root *),
        body a:not(#arcfy-boost-root *) * {
          color: ${accent} !important;
        }
        body button:not(#arcfy-boost-root *),
        body [role="button"]:not(#arcfy-boost-root *) {
          border-color: ${accent} !important;
        }
        ::selection {
          background: ${accent} !important;
          color: ${bg} !important;
        }
      `);
    }

    const filters = [];
    if (c.invert && !c.enabled) filters.push('invert(1) hue-rotate(180deg)');
    if (typeof c.brightness === 'number' && c.brightness !== 100) filters.push(`brightness(${c.brightness}%)`);
    if (typeof c.contrast === 'number' && c.contrast !== 100) filters.push(`contrast(${c.contrast}%)`);
    if (typeof c.saturate === 'number' && c.saturate !== 100) filters.push(`saturate(${c.saturate}%)`);
    if (filters.length > 0) {
      rules.push(`html { filter: ${filters.join(' ')} !important; }`);
      if (c.invert && !c.enabled) {
        rules.push(
          `img, video, picture, canvas, iframe, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }`
        );
      }
    }

    // 3. Typography (20 Arc Fonts + Size + Case)
    const f = boost.font || {};
    if (f.family && FONT_STACKS[f.family]) {
      rules.push(
        `body, body *:not(code):not(pre):not(kbd):not(samp):not(#arcfy-boost-root):not(#arcfy-boost-root *) { font-family: ${FONT_STACKS[f.family]} !important; }`
      );
    }
    if (typeof f.scale === 'number' && f.scale !== 100) {
      rules.push(`html { font-size: ${f.scale}% !important; }`);
    }
    if (f.textCase && f.textCase !== 'none') {
      rules.push(
        `body, body *:not(code):not(pre):not(#arcfy-boost-root):not(#arcfy-boost-root *) { text-transform: ${f.textCase} !important; }`
      );
    }

    // 4. Custom CSS
    if (typeof boost.customCss === 'string' && boost.customCss.trim()) {
      rules.push(boost.customCss);
    }

    return rules.join('\n\n');
  }

  function applyBoost(boost) {
    const css = buildBoostCss(boost);
    let styleEl = document.getElementById(STYLE_ID);
    if (!css) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    if (styleEl.textContent !== css) {
      styleEl.textContent = css;
    }
  }

  async function loadAndApply() {
    try {
      const { arcBoosts } = await api.storage.local.get('arcBoosts');
      applyBoost(arcBoosts?.[hostKey] || null);
    } catch {
      // Ignore
    }
  }

  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.arcBoosts) {
      const nextMap = changes.arcBoosts.newValue || {};
      applyBoost(nextMap[hostKey] || null);
    }
  });

  // Arc Peek: Shift+Click any link to open it in a Little Arc popup window
  window.addEventListener(
    'click',
    (e) => {
      if (!e.shiftKey || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      const href = anchor.href;
      if (!href || !/^https?:\/\//i.test(href)) return;
      e.preventDefault();
      e.stopPropagation();
      api.runtime.sendMessage({ type: 'ARC_OPEN_PEEK', url: href }).catch(() => {});
    },
    true
  );

  loadAndApply();
})();

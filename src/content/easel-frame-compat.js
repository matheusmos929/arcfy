// Compatibility shim for websites embedded inside Arcfy live Easel iframes.
// Strictly activates ONLY inside sub-frames hosted by an extension Easel page.
(() => {
  if (window === window.top) return;
  const ancestor = window.location.ancestorOrigins?.[0] || '';
  if (!ancestor.startsWith('chrome-extension://') && !ancestor.startsWith('extension://')) {
    return;
  }

  const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  if (!desc || !desc.get || !desc.set) return;

  const jar = new Map();
  const deleted = new Set();

  function parsePairs(str) {
    const map = new Map();
    if (!str) return map;
    for (const part of str.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) map.set(k, v);
    }
    return map;
  }

  function isExpired(raw) {
    const maxAge = raw.match(/;\s*max-age\s*=\s*(-?\d+)/i);
    if (maxAge && Number(maxAge[1]) <= 0) return true;
    const exp = raw.match(/;\s*expires\s*=\s*([^;]+)/i);
    if (exp) {
      const t = Date.parse(exp[1]);
      if (!Number.isNaN(t) && t <= Date.now()) return true;
    }
    return false;
  }

  Object.defineProperty(document, 'cookie', {
    configurable: true,
    enumerable: true,
    get() {
      let nativeStr = '';
      try {
        nativeStr = desc.get.call(this) || '';
      } catch {
        nativeStr = '';
      }
      const merged = parsePairs(nativeStr);
      for (const k of deleted) merged.delete(k);
      for (const [k, v] of jar.entries()) merged.set(k, v);
      return Array.from(merged.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
    set(raw) {
      const str = String(raw ?? '');
      const semi = str.indexOf(';');
      const pair = semi === -1 ? str : str.slice(0, semi);
      const eq = pair.indexOf('=');
      if (eq !== -1) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (k) {
          if (isExpired(str)) {
            jar.delete(k);
            deleted.add(k);
          } else {
            deleted.delete(k);
            jar.set(k, v);
          }
        }
      }

      let patched = str;
      if (location.protocol === 'https:' && !/;\s*samesite\s*=/i.test(patched)) {
        patched += '; SameSite=None';
        if (!/;\s*secure(\s*;|\s*$)/i.test(patched)) {
          patched += '; Secure';
        }
      }
      try {
        desc.set.call(this, patched);
      } catch {
        // Fallback jar already recorded the write.
      }
    }
  });
})();

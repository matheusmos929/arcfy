// Import shared Arc Browser Easels (https://arc.net/e/<ID>) directly into Arcfy.
import { uid } from './storage.js';

const FIRESTORE_BASE =
  'https://firestore.googleapis.com/v1/projects/bcny-arc-server/databases/(default)/documents/easels';

const ARC_COLOR_MAP = {
  pink: '#f472b6',
  rose: '#fb7185',
  red: '#f87171',
  orange: '#fb923c',
  yellow: '#facc15',
  green: '#34d399',
  teal: '#2dd4bf',
  blue: '#60a5fa',
  indigo: '#818cf8',
  purple: '#c084fc',
  violet: '#a78bfa',
  gray: '#94a3b8',
  grey: '#94a3b8',
  white: '#f4f4f8',
  black: '#1c1b22'
};

export function extractArcEaselId(input) {
  if (!input) return null;
  const trimmed = String(input).trim();
  const urlMatch = trimmed.match(/arc\.net\/e\/([A-Za-z0-9-]+)/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Fa-f0-9-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function unwrapFirestoreValue(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(unwrapFirestoreValue);
  if ('mapValue' in v) {
    const out = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) {
      out[k] = unwrapFirestoreValue(val);
    }
    return out;
  }
  return v;
}

const ARC_PALETTE_SHAPES = {
  chill: {
    pink: '#dfb8aa',
    rose: '#e4b7b2',
    red: '#e2a39e',
    orange: '#e8c19e',
    yellow: '#eadba2',
    green: '#b4d3bc',
    teal: '#a9d0cc',
    blue: '#adc5de',
    indigo: '#b7bde2',
    purple: '#cab7de',
    gray: '#c8c6cc',
    white: '#f5f2ee',
    black: '#23222a'
  }
};

function mapArcColor(colorVal, fallback = '#818cf8', palette = '') {
  if (!colorVal) return fallback;
  if (typeof colorVal === 'string') {
    const key = colorVal.toLowerCase();
    const pal = ARC_PALETTE_SHAPES[String(palette || '').toLowerCase()];
    if (pal && pal[key]) return pal[key];
    return ARC_COLOR_MAP[key] || (colorVal.startsWith('#') ? colorVal : fallback);
  }
  if (typeof colorVal === 'object' && 'red' in colorVal) {
    const r = Math.round((colorVal.red || 0) * 255);
    const g = Math.round((colorVal.green || 0) * 255);
    const b = Math.round((colorVal.blue || 0) * 255);
    return `rgb(${r}, ${g}, ${b})`;
  }
  return fallback;
}

export async function importArcEaselFromUrl(urlOrId, spaceId) {
  const arcId = extractArcEaselId(urlOrId);
  if (!arcId) {
    throw new Error('Please enter a valid arc.net/e/... link or Easel ID');
  }

  // 1. Fetch Easel metadata
  const metaRes = await fetch(`${FIRESTORE_BASE}/${encodeURIComponent(arcId)}`);
  if (!metaRes.ok) {
    if (metaRes.status === 403 || metaRes.status === 404) {
      throw new Error('Easel not found or private — make sure sharing is enabled in Arc');
    }
    throw new Error(`Failed to fetch Arc Easel (${metaRes.status})`);
  }
  const metaDoc = await metaRes.json();
  const meta = unwrapFirestoreValue({ mapValue: { fields: metaDoc.fields || {} } });

  // 2. Fetch all Easel objects (paginated)
  const rawDocs = [];
  let pageToken = '';
  for (let page = 0; page < 10; page++) {
    const qs = new URLSearchParams({ pageSize: '300' });
    if (pageToken) qs.set('pageToken', pageToken);
    const objRes = await fetch(`${FIRESTORE_BASE}/${encodeURIComponent(arcId)}/objects?${qs}`);
    if (!objRes.ok) throw new Error(`Failed to load Easel objects (${objRes.status})`);
    const objJson = await objRes.json();
    if (Array.isArray(objJson.documents)) {
      for (const d of objJson.documents) {
        rawDocs.push(unwrapFirestoreValue({ mapValue: { fields: d.fields || {} } }));
      }
    }
    if (!objJson.nextPageToken) break;
    pageToken = objJson.nextPageToken;
  }

  // Sort by zIndex ascending so background shapes stay behind cards & text
  rawDocs.sort((a, b) => (a.position?.zIndex || 0) - (b.position?.zIndex || 0));

  // Arc stores normalized [0..1] rects on a canonical ~2000x2000 canvas.
  const CANVAS_SCALE = 2000;
  let minX = Infinity;
  let minY = Infinity;
  for (const doc of rawDocs) {
    const r = doc.position?.rect;
    if (!r) continue;
    if (typeof r.x === 'number') minX = Math.min(minX, r.x * CANVAS_SCALE);
    if (typeof r.y === 'number') minY = Math.min(minY, r.y * CANVAS_SCALE);
  }
  const shiftX = Number.isFinite(minX) ? Math.round(80 - minX) : 0;
  const shiftY = Number.isFinite(minY) ? Math.round(80 - minY) : 0;

  const items = [];
  const strokes = [];

  for (const doc of rawDocs) {
    const rect = doc.position?.rect || { x: 0.05, y: 0.05, width: 0.2, height: 0.15 };
    const x = Math.round((rect.x || 0) * CANVAS_SCALE + shiftX);
    const y = Math.round((rect.y || 0) * CANVAS_SCALE + shiftY);
    const w = Math.max(60, Math.round((rect.width || 0.15) * CANVAS_SCALE));
    const h = Math.max(36, Math.round((rect.height || 0.08) * CANVAS_SCALE));
    const content = doc.content || {};

    if (content.webCard) {
      const wc = content.webCard;
      const layout = wc.captureLayoutInfo || {};
      const frame = layout.frameRelativeToViewport || null;
      const vpSize = Array.isArray(layout.webContentSize) ? layout.webContentSize : [1280, 800];
      const offset = Array.isArray(layout.webContentOffset) ? layout.webContentOffset : [0, 0];
      const vpW = Math.max(320, Math.round(vpSize[0] || 1280));
      const vpH = Math.max(240, Math.round(vpSize[1] || 800));
      // Arc macOS stores frameRelativeToViewport.y in bottom-up AppKit coordinates.
      const topDownY = frame ? vpH - (frame.y || 0) - (frame.height || h) : 0;
      const cropRect = frame
        ? {
            x: Math.max(0, Math.round(frame.x || 0)),
            y: Math.max(0, Math.round(topDownY)),
            width: Math.max(40, Math.round(frame.width || w)),
            height: Math.max(40, Math.round(frame.height || h))
          }
        : null;

      items.push({
        id: uid('cap'),
        type: 'capture',
        live: Boolean(wc.url && cropRect),
        x,
        y,
        w,
        h,
        title: wc.text || wc.url || 'Web Capture',
        sourceUrl: wc.url || '',
        cropRect,
        scrollX: Math.max(0, Math.round(offset[0] || 0)),
        scrollY: Math.max(0, Math.round(offset[1] || 0)),
        viewportWidth: vpW,
        viewportHeight: vpH,
        imageData: wc.image?.content?.url || '',
        capturedAt: Date.now()
      });
    } else if (content.image) {
      const imgUrl = content.image?.content?.url || '';
      if (imgUrl) {
        items.push({
          id: uid('img'),
          type: 'image',
          x,
          y,
          w,
          h,
          imageData: imgUrl
        });
      }
    } else if (content.text) {
      const txt = content.text;
      const style = txt.style || {};
      const para = style.paragraphStyle || 'body';
      const fontSize =
        para === 'title' ? 30 : para === 'heading' ? 22 : Math.max(15, Math.min(24, Math.round(h * 0.55)));
      const fontWeight = para === 'title' || para === 'heading' ? 700 : 500;
      const fill = style.fillStyle && style.fillStyle !== 'none';

      if (fill) {
        items.push({
          id: uid('note'),
          type: 'note',
          x,
          y,
          w,
          h: Math.max(56, h + 16),
          text: (txt.string || '').trimEnd(),
          bg: mapArcColor(style.color, '#fef08a'),
          color: '#1c1b22'
        });
      } else {
        items.push({
          id: uid('txt'),
          type: 'text',
          x,
          y,
          w: Math.max(100, w + 16),
          h: Math.max(40, h + 16),
          text: (txt.string || '').trimEnd(),
          fontSize,
          fontWeight,
          color: '#f4f4f8'
        });
      }
    } else if (content.shape) {
      const sh = content.shape;
      const shapeColor = mapArcColor(sh.color, '#dfb8aa', meta.palette || 'chill');
      items.push({
        id: uid('shp'),
        type: 'shape',
        x,
        y,
        w,
        h,
        color: shapeColor,
        filled: true,
        borderRadius: sh.type?.isEllipse ? 9999 : 4,
        isEllipse: Boolean(sh.type?.isEllipse)
      });
    } else if (content.arrow || content.line) {
      const ln = content.arrow || content.line;
      strokes.push({
        id: uid('arr'),
        type: 'arrow',
        color: mapArcColor(ln.color, '#818cf8'),
        width: 3,
        x1: x,
        y1: y,
        x2: x + w,
        y2: y + h
      });
    }
  }

  const newEaselId = uid('easel');
  return {
    id: newEaselId,
    title: meta.title || 'Imported Arc Easel',
    spaceId,
    sourceArcUrl: `https://arc.net/e/${arcId}`,
    background: '#161722',
    grid: true,
    updatedAt: Date.now(),
    items,
    strokes
  };
}

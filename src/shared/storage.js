// Shared state schema and chrome.storage.local helpers for Arcfy.

export const SPACE_THEMES = [
  {
    id: 'midnight-indigo',
    name: 'Midnight Indigo',
    bg: 'linear-gradient(160deg, #1b1d2e 0%, #141522 55%, #1d1831 100%)',
    accent: '#818cf8',
    surface: 'rgba(255, 255, 255, 0.07)',
    surfaceHover: 'rgba(255, 255, 255, 0.12)',
    text: '#f4f4f8',
    textMuted: 'rgba(244, 244, 248, 0.58)',
    border: 'rgba(255, 255, 255, 0.10)',
    swatch: '#6366f1'
  },
  {
    id: 'warm-terracotta',
    name: 'Warm Terracotta',
    bg: 'linear-gradient(160deg, #2b1a17 0%, #1f1412 55%, #301b14 100%)',
    accent: '#fb923c',
    surface: 'rgba(255, 240, 230, 0.07)',
    surfaceHover: 'rgba(255, 240, 230, 0.13)',
    text: '#fdf6f0',
    textMuted: 'rgba(253, 246, 240, 0.58)',
    border: 'rgba(255, 220, 195, 0.11)',
    swatch: '#f97316'
  },
  {
    id: 'forest-sage',
    name: 'Forest Sage',
    bg: 'linear-gradient(160deg, #13241e 0%, #0f1b17 55%, #172a23 100%)',
    accent: '#34d399',
    surface: 'rgba(230, 255, 245, 0.07)',
    surfaceHover: 'rgba(230, 255, 245, 0.13)',
    text: '#f0faf5',
    textMuted: 'rgba(240, 250, 245, 0.58)',
    border: 'rgba(200, 255, 230, 0.10)',
    swatch: '#10b981'
  },
  {
    id: 'rose-quartz',
    name: 'Rose Quartz',
    bg: 'linear-gradient(160deg, #2a1724 0%, #1d111a 55%, #2f1928 100%)',
    accent: '#f472b6',
    surface: 'rgba(255, 230, 245, 0.07)',
    surfaceHover: 'rgba(255, 230, 245, 0.13)',
    text: '#fdf2f8',
    textMuted: 'rgba(253, 242, 248, 0.58)',
    border: 'rgba(255, 200, 230, 0.11)',
    swatch: '#ec4899'
  },
  {
    id: 'ocean-slate',
    name: 'Ocean Slate',
    bg: 'linear-gradient(160deg, #112230 0%, #0d1822 55%, #132838 100%)',
    accent: '#38bdf8',
    surface: 'rgba(225, 245, 255, 0.07)',
    surfaceHover: 'rgba(225, 245, 255, 0.13)',
    text: '#f0f9ff',
    textMuted: 'rgba(240, 249, 255, 0.58)',
    border: 'rgba(190, 235, 255, 0.11)',
    swatch: '#0ea5e9'
  },
  {
    id: 'paper-light',
    name: 'Paper Light',
    bg: 'linear-gradient(160deg, #f3f1ec 0%, #ebe7df 55%, #f5f2eb 100%)',
    accent: '#4f46e5',
    surface: 'rgba(20, 20, 28, 0.055)',
    surfaceHover: 'rgba(20, 20, 28, 0.10)',
    text: '#1c1b22',
    textMuted: 'rgba(28, 27, 34, 0.56)',
    border: 'rgba(28, 27, 34, 0.10)',
    swatch: '#e5e0d5'
  }
];

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getDefaultState() {
  const defaultEaselId = 'easel_welcome';
  return {
    activeSpaceId: 'space_personal',
    spaces: [
      {
        id: 'space_personal',
        name: 'Personal',
        icon: '✦',
        themeId: 'midnight-indigo',
        favorites: [
          { id: 'fav_1', title: 'Google', url: 'https://www.google.com', favicon: 'https://www.google.com/s2/favicons?domain=google.com&sz=64' },
          { id: 'fav_2', title: 'GitHub', url: 'https://github.com', favicon: 'https://www.google.com/s2/favicons?domain=github.com&sz=64' },
          { id: 'fav_3', title: 'YouTube', url: 'https://www.youtube.com', favicon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64' }
        ],
        pinned: [
          {
            id: 'pin_welcome_easel',
            type: 'easel',
            easelId: defaultEaselId,
            title: 'Welcome Easel'
          }
        ],
        tabIds: []
      },
      {
        id: 'space_work',
        name: 'Work',
        icon: '◆',
        themeId: 'ocean-slate',
        favorites: [],
        pinned: [],
        tabIds: []
      },
      {
        id: 'space_research',
        name: 'Research',
        icon: '◎',
        themeId: 'forest-sage',
        favorites: [],
        pinned: [],
        tabIds: []
      }
    ],
    easels: {
      [defaultEaselId]: {
        id: defaultEaselId,
        title: 'Welcome Easel',
        spaceId: 'space_personal',
        background: '#161722',
        grid: true,
        updatedAt: Date.now(),
        items: [
          {
            id: 'item_welcome_title',
            type: 'text',
            x: 120,
            y: 90,
            w: 440,
            h: 110,
            text: 'Welcome to Arcfy Easels',
            fontSize: 32,
            fontWeight: 700,
            color: '#f4f4f8',
            bg: 'transparent'
          },
          {
            id: 'item_welcome_note',
            type: 'note',
            x: 120,
            y: 220,
            w: 320,
            h: 180,
            text: 'Tips:\n• Click the Camera icon in the sidebar (or press Cmd+Shift+E) on any site to drop a Live Web Capture here.\n• Drag to move, corner-drag to resize, pinch/scroll to zoom.\n• Swipe left/right with two fingers on the sidebar to switch Spaces!',
            color: '#1c1b22',
            bg: '#fef08a'
          }
        ],
        strokes: []
      }
    },
    archivedTabs: []
  };
}

export async function loadState() {
  const { arcState } = await chrome.storage.local.get('arcState');
  if (!arcState || !Array.isArray(arcState.spaces) || arcState.spaces.length === 0) {
    const initial = getDefaultState();
    await chrome.storage.local.set({ arcState: initial });
    return initial;
  }
  let migrated = false;
  const legacyFavs = Array.isArray(arcState.favorites) ? arcState.favorites : null;
  arcState.spaces.forEach((sp, idx) => {
    if (!Array.isArray(sp.favorites)) {
      sp.favorites = idx === 0 && legacyFavs ? [...legacyFavs] : [];
      migrated = true;
    }
  });
  if (migrated) {
    delete arcState.favorites;
    await chrome.storage.local.set({ arcState });
  }
  return arcState;
}

export async function saveState(state) {
  await chrome.storage.local.set({ arcState: state });
  return state;
}

export function getTheme(themeId) {
  return SPACE_THEMES.find((t) => t.id === themeId) || SPACE_THEMES[0];
}

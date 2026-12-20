const api = globalThis.browser || globalThis.chrome;

const cmdPreview = document.getElementById('cmd-preview');
const osHint = document.getElementById('os-hint');
const toastEl = document.getElementById('toast');
const osButtons = document.querySelectorAll('.os-tab');

let cssText = '';
let cssBase64 = '';
let currentOs = detectOs();
let toastTimer = null;

function detectOs() {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'mac';
  if (ua.includes('win')) return 'win';
  return 'linux';
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function buildCommand(os) {
  if (!cssBase64) return 'Loading...';
  if (os === 'mac') {
    return (
      `P=$(find "$HOME/Library/Application Support/Firefox/Profiles" -maxdepth 1 -type d -name '*default-release*' | head -n 1); ` +
      `[ -z "$P" ] && P=$(find "$HOME/Library/Application Support/Firefox/Profiles" -maxdepth 1 -type d -name '*default*' | head -n 1); ` +
      `mkdir -p "$P/chrome" && printf '%s' '${cssBase64}' | base64 -d > "$P/chrome/userChrome.css" && ` +
      `{ grep -q 'legacyUserProfileCustomizations.stylesheets' "$P/user.js" 2>/dev/null || printf '%s\n' 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);' >> "$P/user.js"; } && ` +
      `echo "Installed Arcfy theme into $P — restart Firefox!"`
    );
  }
  if (os === 'linux') {
    return (
      `P=$(find "$HOME/.mozilla/firefox" -maxdepth 1 -type d -name '*default-release*' | head -n 1); ` +
      `[ -z "$P" ] && P=$(find "$HOME/.mozilla/firefox" -maxdepth 1 -type d -name '*default*' | head -n 1); ` +
      `mkdir -p "$P/chrome" && printf '%s' '${cssBase64}' | base64 -d > "$P/chrome/userChrome.css" && ` +
      `{ grep -q 'legacyUserProfileCustomizations.stylesheets' "$P/user.js" 2>/dev/null || printf '%s\n' 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);' >> "$P/user.js"; } && ` +
      `echo "Installed Arcfy theme into $P — restart Firefox!"`
    );
  }
  // Windows PowerShell
  return (
    `$p = (Get-ChildItem "$env:APPDATA\\Mozilla\\Firefox\\Profiles" -Directory | Sort-Object LastWriteTime -Descending | Where-Object { $_.Name -like '*default*' } | Select-Object -First 1).FullName; ` +
    `New-Item -ItemType Directory -Force -Path "$p\\chrome" | Out-Null; ` +
    `[IO.File]::WriteAllBytes("$p\\chrome\\userChrome.css", [Convert]::FromBase64String("${cssBase64}")); ` +
    `Add-Content -Path "$p\\user.js" -Value 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);'; ` +
    `Write-Host "Installed Arcfy theme into $p - restart Firefox!"`
  );
}

function updateOsUI(os) {
  currentOs = os;
  osButtons.forEach((b) => b.classList.toggle('active', b.dataset.os === os));
  cmdPreview.textContent = buildCommand(os);
  if (os === 'mac') {
    osHint.textContent = 'Paste into Terminal (Cmd+Space → Terminal), press Enter, then restart Firefox.';
  } else if (os === 'win') {
    osHint.textContent = 'Paste into PowerShell, press Enter, then restart Firefox.';
  } else {
    osHint.textContent = 'Paste into your terminal, press Enter, then restart Firefox.';
  }
}

osButtons.forEach((btn) => {
  btn.addEventListener('click', () => updateOsUI(btn.dataset.os));
});

document.getElementById('btn-copy-cmd').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(buildCommand(currentOs));
    showToast('Command copied! Paste into Terminal & restart Firefox');
  } catch {
    showToast('Could not access clipboard — select and copy manually');
  }
});

document.getElementById('btn-download-css').addEventListener('click', () => {
  const blob = new Blob([cssText], { type: 'text/css' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'userChrome.css';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Downloaded userChrome.css');
});

document.getElementById('btn-open-easel').addEventListener('click', () => {
  const url = api.runtime.getURL('src/easel/easel.html?id=easel_welcome');
  api.tabs.create({ url });
});

document.getElementById('btn-backup-export')?.addEventListener('click', async () => {
  const data = await api.storage.local.get(['arcState', 'arcBoosts']);
  const payload = {
    app: 'Arcfy',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    arcState: data.arcState || null,
    arcBoosts: data.arcBoosts || {}
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `arcfy-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Exported full Arcfy backup');
});

document.getElementById('btn-backup-import')?.addEventListener('click', () => {
  document.getElementById('backup-file-input')?.click();
});

document.getElementById('backup-file-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      const toSave = {};
      if (parsed.arcState && Array.isArray(parsed.arcState.spaces)) {
        toSave.arcState = parsed.arcState;
      }
      if (parsed.arcBoosts && typeof parsed.arcBoosts === 'object') {
        toSave.arcBoosts = parsed.arcBoosts;
      }
      if (Object.keys(toSave).length === 0) {
        showToast('Invalid Arcfy backup file');
        return;
      }
      await api.storage.local.set(toSave);
      await api.runtime.sendMessage({ type: 'ARC_ENSURE_CONTAINERS' }).catch(() => {});
      showToast('Backup restored! Your Spaces, Easels & Boosts are ready.');
    } catch {
      showToast('Could not parse backup JSON');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

document.getElementById('btn-finish').addEventListener('click', async () => {
  await api.storage.local.set({ arcFirefoxSetupSeen: true });
  window.close();
});

async function init() {
  try {
    const res = await fetch(api.runtime.getURL('userChrome.css'));
    cssText = await res.text();
    cssBase64 = toBase64(cssText);
  } catch {
    cssText = '';
    cssBase64 = '';
  }
  updateOsUI(currentOs);
}

init();

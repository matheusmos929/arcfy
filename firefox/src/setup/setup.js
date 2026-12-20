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
      `for P in "$HOME/Library/Application Support/Firefox/Profiles/"*; do [ -d "$P" ] || continue; ` +
      `mkdir -p "$P/chrome"; ` +
      `(printf '%s' '${cssBase64}' | base64 -D 2>/dev/null || printf '%s' '${cssBase64}' | base64 -d) > "$P/chrome/userChrome.css"; ` +
      `grep -q 'legacyUserProfileCustomizations.stylesheets' "$P/user.js" 2>/dev/null || printf '%s\n' 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);' >> "$P/user.js"; ` +
      `echo "Installed Arcfy theme into $P"; done; echo "Done. Fully quit Firefox (Cmd+Q) and reopen it."`
    );
  }
  if (os === 'linux') {
    return (
      `for P in "$HOME/.mozilla/firefox/"*; do [ -d "$P" ] || continue; ` +
      `mkdir -p "$P/chrome"; ` +
      `printf '%s' '${cssBase64}' | base64 -d > "$P/chrome/userChrome.css"; ` +
      `grep -q 'legacyUserProfileCustomizations.stylesheets' "$P/user.js" 2>/dev/null || printf '%s\n' 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);' >> "$P/user.js"; ` +
      `echo "Installed Arcfy theme into $P"; done; echo "Done. Restart Firefox."`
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
    showToast('Could not access clipboard. Select and copy manually.');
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

function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const btnCheckUpdate = document.getElementById('btn-check-update');
const btnInstallUpdate = document.getElementById('btn-install-update');
const updateStatusEl = document.getElementById('update-status');

if (updateStatusEl && api?.runtime?.getManifest) {
  const ver = api.runtime.getManifest().version;
  updateStatusEl.textContent = `Installed version: v${ver}. Firefox checks for updates automatically, or click to check now.`;
}

btnCheckUpdate?.addEventListener('click', async () => {
  const currentVer = api?.runtime?.getManifest?.().version || '1.0.0';
  btnCheckUpdate.disabled = true;
  btnCheckUpdate.textContent = 'Checking...';
  try {
    const res = await fetch('https://raw.githubusercontent.com/matheusmos929/arcfy/main/updates.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = data?.addons?.['arcfy@matheusmos929.github.io']?.updates || [];
    const latest = list[list.length - 1];
    if (latest && compareSemver(latest.version, currentVer) > 0 && latest.update_link) {
      updateStatusEl.textContent = `Update available: v${latest.version} (you have v${currentVer}). Click Install Update to upgrade.`;
      btnInstallUpdate.href = latest.update_link;
      btnInstallUpdate.textContent = `Install v${latest.version}`;
      btnInstallUpdate.classList.remove('hidden');
      showToast(`Arcfy v${latest.version} is available!`);
    } else {
      updateStatusEl.textContent = `You're up to date (v${currentVer}).`;
      btnInstallUpdate.classList.add('hidden');
      showToast(`You're on the latest version (v${currentVer})`);
    }
  } catch {
    updateStatusEl.textContent = `Could not check for updates right now (installed: v${currentVer}).`;
    showToast('Update check failed');
  } finally {
    btnCheckUpdate.disabled = false;
    btnCheckUpdate.textContent = 'Check for Updates';
  }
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

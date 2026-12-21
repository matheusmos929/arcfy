<p align="center">
  <img src="assets/logo-512.png" alt="Arcfy Logo" width="110" />
</p>

<h1 align="center">Arcfy</h1>

<p align="center">
  <strong>Arcfy</strong> is an independent, open-source browser extension that brings isolated Spaces, nested Folders, Live Easels, Split View, Smart Capture with annotations, and Site Boosts to permanent, major browsers with <strong>zero build step</strong>.
</p>

> **Recommended Browser: Mozilla Firefox**
> Arcfy is built **Firefox-first** and delivers its optimal experience on **Mozilla Firefox**. Firefox is the only major, decades-old browser that natively gives extensions:
> - A true **Left Sidebar** (`sidebar_action`) on every page
> - **Container-isolated Spaces** (`contextualIdentities` + `tabs.hide`/`tabs.show`): completely independent Google, Outlook, and web app logins per Space inside **one single window**
> - A **frameless browser window** via `userChrome.css` (hides the top tab bar and auto-hides the address bar)
>
> A **Chromium build** (Microsoft Edge / Google Chrome) is also included in the root folder with Live Easels, Capture, Boosts, Nested Folders, and an injected Left-Edge Sidebar Drawer, with the caveat that Chromium does not allow extensions to isolate cookies per Space in a single window or hide the native browser chrome.

---

## Screenshots *(Mozilla Firefox)*

<table>
  <tr>
    <td width="30%" valign="top" align="center">
      <img src="assets/screenshots/sidebar.png" alt="Arcfy Left Sidebar with Nested Folders and Isolated Spaces" width="240" /><br />
      <sub><strong>Native Left Sidebar:</strong> URL pill, Favorites, Nested Folders &amp; Space Switcher</sub>
    </td>
    <td width="70%" valign="top" align="center">
      <img src="assets/screenshots/live-easel.png" alt="Arcfy Live Easel with Real-Time Web Capture" width="100%" /><br />
      <sub><strong>Live Arc Easel:</strong> Real-time web captures, sticky notes, drawing tools &amp; 1-click <code>arc.net/e/...</code> import</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="assets/screenshots/boosts-studio.png" alt="Arcfy Boosts Studio on Firefox" width="49%" />
      <img src="assets/screenshots/capture-editor.png" alt="Arcfy Smart Capture and Annotation Editor" width="49%" /><br />
      <sub><strong>Boosts Studio</strong> (left): 360° rainbow ring wheel, 20-font grid, Zap &amp; CSS &nbsp;|&nbsp; <strong>Smart Capture Editor</strong> (right): auto-snap, shapes, opacity &amp; Add to Easel</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="assets/screenshots/split-view.png" alt="Arcfy Split View with Site Controls Popover" width="49%" />
      <img src="assets/screenshots/setup-tab.png" alt="Arcfy Firefox First-Run Setup and Backup Tab" width="49%" /><br />
      <sub><strong>Split View</strong> (left): resizable side-by-side panes &amp; frosted Site Controls popover &nbsp;|&nbsp; <strong>First-Run Setup &amp; Backup</strong> (right): theme setup, auto-updates &amp; JSON backup</sub>
    </td>
  </tr>
</table>

---

## Features

### ✦ Sidebar, Spaces & Tab Management
- **URL Pill & Site Control Center:** Displays the active site's clean domain with inline **Copy URL (`🔗`)** and **Site Controls (`[🎛️]`)** popover (Back/Forward/Reload, Boost, Capture, New Easel).
- **Isolated Spaces (Firefox):** Each Space owns its own Firefox Container, so you can stay signed into different Google, Outlook, and work accounts in one window.
- **Two-Finger Trackpad Swipe & Shortcuts:** Swipe left/right anywhere on the sidebar or press `Alt+Shift+Left` / `Alt+Shift+Right` to switch Spaces.
- **Full Space Personalization:** Right-click or double-click any Space icon in the bottom dock to customize its **Space Name**, optional **Header Title**, **24 icons/emojis**, **custom uploaded image icon**, and **preset or custom theme color**.
- **Per-Space Responsive Favorites (up to 20) & Deduplication:** Each Space has its own Favorites grid that scales cleanly from 1 to 20 tiles, and open Favorite or Pinned tabs never duplicate in Today tabs.
- **Unlimited Nested Folders, Multi-Select & Drag-and-Drop:** Create collapsible folders inside folders, `Shift + Click` / `Cmd + Click` to multi-select Today tabs and drag or archive them together, click an active Pinned tab's title to rename inline, and collapse the Pinned section per Space.
- **Frosted Context Menus:** Right-click Favorites, Pinned tabs, Today tabs, Folders (*Turn into Space*, *Copy All Links*, *Change Icon*, *Duplicate*, *Move to*), or the Address Bar for full quick-action menus.
- **Split View & Peek Windows:** Right-click any tab for resizable side-by-side **Split View** (with `[🎛️]` Site Controls popover and double-pill sidebar capsules, plus native Firefox `splitViewId` pairing), and **`Shift + Click`** any link on a webpage to open it in a Peek popup window.
- **Spotlight Command Bar (`Alt + Shift + K`) & Archived Tabs Drawer (`📦`):** Jump to any tab, Space, Easel, or quick action from the keyboard, and search/restore archived tabs from the bottom-left Archive drawer.

### ▣ Infinite Live Easels
- **Real-Time Live Web Captures:** Embedded live cropped views (clock tickers, dashboards, calendars) that update continuously in real time, with instant **● Live / Static** toggle, reload, and Play/Edit mode.
- **Canvas Tools:** Pan & pinch-zoom, Text, Sticky Notes, Frames, Arrows, Freehand Pen, image upload & clipboard paste (`Cmd+V`), and JSON export/import.
- **Import Existing Arc Easels:** Click **Import Arc** inside any Easel and paste a shared `https://arc.net/e/...` link to convert it into a native, editable Arcfy Easel (preserving positions, pastel shapes, text, images, and live web capture crops).

### 📷 Smart Capture Tool + Annotation Editor
- **Smart Element Auto-Snap:** Hover any card, image, table, or widget to snap cleanly (press `↑` / `↓` to step up/down the DOM tree), or drag to crop freely.
- **Built-In Annotation Editor:** Pencil, Square (outline & filled), Circle (outline & filled), color swatches + custom color picker, **opacity slider** (`15%–100%`), and Undo (`Cmd+Z`).
- **One-Click Output:** Send straight to any Easel (or `+ New Easel`), **Copy** to clipboard, or **Save PNG**.

### 🎨 Arcfy Boosts Studio
- **Floating Boost Panel** per website, auto-applied at `document_start`:
  - **360° Concentric Rainbow Color Wheel** + **Light/Dark Toggle (`💡`)**, **Contrast / Brightness / Saturation sliders (`🎛️`)**, and **Clear (`⊘`)**
  - **4×5 Font Grid (20 curated fonts)** with click-again to unselect back to original
  - **`Size`** (`90%–130%`) & **`Case`** (*Normal / lowercase / UPPERCASE / Capitalize*) toggles
  - **⚡ Zap Tool:** Click any annoying banner, sidebar, or clutter on a site to permanently hide it (with per-item Restore & Restore All)
  - **`{}` Custom CSS** live editor + `.arcfy-boost.json` export/import

---

## Installation

### 1. Mozilla Firefox *(Recommended, Optimal Experience)*

#### Permanent 1-Click Install *(Signed by Mozilla, with Automatic Updates)*
1. Download **[arcfy-1.1.1.xpi](https://github.com/matheusmos929/arcfy/raw/main/arcfy-1.1.1.xpi)** (or drag-and-drop `arcfy-1.1.1.xpi` from this repo straight into Firefox).
2. Click **Add** when Firefox prompts to install **Arcfy**. It stays installed permanently across restarts and updates automatically via Firefox!
3. *(Optional, for the full frameless look)* Install **[firefox/userChrome.css](https://github.com/matheusmos929/arcfy/raw/main/firefox/userChrome.css)**:
   - **macOS (Recommended, No Terminal Needed):**
     > **Why manual on macOS?** Newer macOS versions block Terminal from accessing `~/Library/Application Support/Firefox/Profiles` (`Operation not permitted`) unless Terminal has Full Disk Access, and macOS strips execute permissions from downloaded `.command` files.
     1. Download **[userChrome.css](https://github.com/matheusmos929/arcfy/raw/main/firefox/userChrome.css)** (or click **Download userChrome.css** in Arcfy's `★` Setup tab). Make sure the filename is exactly `userChrome.css` (no `(1)` suffix).
     2. In Firefox, open **`about:profiles`**. Under your active profile (*"This is the profile in use"*), click **Open in Finder** next to **Root Directory** (not *Local Directory*).
     3. **Important:** macOS highlights your profile folder inside `Profiles` rather than opening inside it. **Double-click to open your `.default-release` profile folder**, create a folder named **`chrome`** inside it, and drop **`userChrome.css`** in there.
        The final path must look like:
        `Firefox > Profiles > xxxxxxxx.default-release > chrome > userChrome.css`
     4. Open **`about:config`** in Firefox, search for `toolkit.legacyUserProfileCustomizations.stylesheets`, and toggle it to **`true`**.
     5. Fully quit Firefox (**`Cmd + Q`**) and reopen it.
     *(If Terminal already has Full Disk Access in System Settings -> Privacy & Security -> Full Disk Access, you can also run `zsh firefox/install-theme.command`.)*
   - **Windows:** Double-click `firefox/install-theme.bat`, then restart Firefox.
   - **Linux:** Run `./firefox/install-theme.sh`, then restart Firefox.

#### Developer / Unpacked Install
1. Clone this repository.
2. Open **`about:debugging#/runtime/this-firefox`** in Firefox.
3. Click **Load Temporary Add-on…** and select **`firefox/manifest.json`**.

### Moving to Another Computer (Full Backup & Restore)
Click the **`★` Setup** icon in the bottom-right of the sidebar → **Export Backup** to save all your Spaces, custom icons, nested Folders, Favorites, Easels, and Boosts into a single `.json` file, then **Restore Backup** on your new computer.

### Uninstalling the Firefox Theme
Because Firefox extensions are sandboxed from disk, uninstalling Arcfy automatically opens this guide so you can restore Firefox's default top tabs and address bar in one step:

- **macOS:** Open **`about:profiles`** -> click **Open in Finder** next to your active profile's **Root Directory** -> double-click inside your `.default-release` folder -> delete `chrome/userChrome.css` (or restore `userChrome.css.pre-arcfy.bak` if present). If Terminal has Full Disk Access, you can also run `zsh firefox/uninstall-theme.command`.
- **Windows:** Double-click `firefox/uninstall-theme.bat`, or paste in PowerShell:
  ```powershell
  Get-ChildItem "$env:APPDATA\Mozilla\Firefox\Profiles" -Directory | ForEach-Object { $c="$($_.FullName)\chrome\userChrome.css"; if (Test-Path "$c.pre-arcfy.bak") { Move-Item "$c.pre-arcfy.bak" $c -Force } elseif (Test-Path $c) { Remove-Item $c -Force } }
  ```
- **Linux:** Run `./firefox/uninstall-theme.sh`, or paste in terminal:
  ```bash
  for P in "$HOME/.mozilla/firefox/"*; do [ -f "$P/chrome/userChrome.css.pre-arcfy.bak" ] && mv "$P/chrome/userChrome.css.pre-arcfy.bak" "$P/chrome/userChrome.css" || rm -f "$P/chrome/userChrome.css"; done
  ```
Then fully quit and reopen Firefox!

---

### 2. Microsoft Edge / Google Chrome *(Secondary Chromium Build)*

1. Open **`edge://extensions`** (Edge) or **`chrome://extensions`** (Chrome).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the **root repository folder** (the folder containing `manifest.json`).
4. Click the **Arcfy** toolbar icon to open the sidebar (on Edge, click the bottom-right sidebar pin icon to switch to the **Left-Edge Sidebar Drawer**; on Chrome, you can also set *Appearance → Side panel → Show on left*).

---

## Troubleshooting & Workarounds

- **macOS: `userChrome.css` did not hide the top tabs after restarting**
  - **Check the folder depth:** On `about:profiles`, clicking *Open in Finder* highlights your `.default-release` folder inside `Profiles` rather than opening inside it. Make sure the file is at `Profiles/<your-profile>.default-release/chrome/userChrome.css` (not `Profiles/chrome/userChrome.css`).
  - **Check Root vs. Local Directory:** Always use **Root Directory** (inside `Application Support/Firefox/Profiles`), not *Local Directory* (inside `Caches`).
  - **Check the exact filename:** Must be `userChrome.css` (capital `C`, no `(1)` suffix, no `.txt` extension).
  - **Fully quit Firefox:** Press **`Cmd + Q`** (closing the window with the red X leaves Firefox running on macOS) and reopen it.
- **macOS: Terminal returns `zsh: no matches found` or `Operation not permitted`**
  - Newer macOS versions block Terminal from reading `~/Library/Application Support/Firefox/Profiles`. Use the manual Finder steps above, or grant Terminal access in **System Settings -> Privacy & Security -> Full Disk Access**, then reopen Terminal.
- **macOS: Double-clicking `install-theme.command` says "you do not have appropriate access privileges"**
  - macOS strips execute permissions from `.command` files when downloaded or shared over chat/AirDrop. Use the manual Finder steps above, or run `zsh firefox/install-theme.command` from Terminal (after granting Full Disk Access).
- **Arcfy sidebar is closed after restarting Firefox**
  - Press **`Cmd + Shift + S`** (macOS) or **`Alt + Shift + S`** (Windows/Linux) to toggle the Left Sidebar back open.
- **A Live Easel capture shows Firefox's "cannot open this page" error (for example, Outlook Web)**
  - Some web apps (such as `outlook.live.com` / `outlook.office.com`) install a **Service Worker** that serves cached responses containing `X-Frame-Options` before Firefox's `webRequest` header stripper can run.
  - **Workaround:** Open **`about:serviceworkers`** in Firefox's address bar (`Cmd + L`), find the site (e.g. `outlook.live.com`), click **Unregister** (*Cancelar registro*), and click **`↻`** on the Easel card. Unregistering only clears the background cache script; it does not delete your data or log you out.
  - Also make sure **Access your data for all websites** is turned ON under `about:addons` -> **Arcfy** -> **Permissions** (Arcfy also shows a 1-click **Enable Live Views** banner if this permission is missing).
  - Sites with strict JavaScript frame-busters can still be kept as static snapshots (click the **● Live** pill) or opened in one click via the capture card's link button.

---

## Keyboard Shortcuts

| Action | macOS | Windows / Linux |
| :--- | :--- | :--- |
| **Previous Space** | `Alt + Shift + Left` | `Alt + Shift + Left` |
| **Next Space** | `Alt + Shift + Right` | `Alt + Shift + Right` |
| **Toggle Left Sidebar** | `Cmd + Shift + S` | `Alt + Shift + S` |
| **Open Command Bar** | `Alt + Shift + K` | `Alt + Shift + K` |

All shortcuts can be customized in `about:addons` (click the top-right gear `⚙️` -> **Manage Extension Shortcuts** in Firefox) or `edge://extensions/shortcuts` / `chrome://extensions/shortcuts`.

---

## Project Structure

```text
.
├── firefox/                 # Primary Firefox MV3 build (optimal experience)
│   ├── manifest.json
│   ├── userChrome.css       # Frameless Arc window stylesheet for Firefox
│   ├── install-theme.command
│   ├── assets/
│   └── src/
│       ├── background/      # Container Spaces, tabHide, live framing rules, captures
│       ├── content/         # Capture + editor, Boosts runtime & studio, iframe compat
│       ├── easel/           # Infinite Live Easel canvas
│       ├── setup/           # First-run setup tab
│       ├── shared/          # Storage schema & arc.net/e/... importer
│       └── sidepanel/       # Native Left Sidebar (URL pill, folders, DnD, swipe)
├── manifest.json            # Secondary Chromium (Edge/Chrome) MV3 build
├── assets/
└── src/
```

---

## License & Disclaimer

MIT License. See [LICENSE](LICENSE) for details.

*Arcfy is an independent, community-built open-source project and is not affiliated with, endorsed by, or sponsored by The Browser Company of New York Inc. or Mozilla. All trademarks belong to their respective owners.*

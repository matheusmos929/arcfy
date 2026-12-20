#!/bin/zsh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CSS_SRC="$SCRIPT_DIR/userChrome.css"
PROFILES_DIR="$HOME/Library/Application Support/Firefox/Profiles"

if [ ! -d "$PROFILES_DIR" ]; then
  echo "Error: Firefox Profiles folder not found at $PROFILES_DIR"
  echo "Make sure you have opened Firefox at least once."
  exit 1
fi

write_css() {
  local dest="$1"
  if [ -f "$CSS_SRC" ]; then
    cp "$CSS_SRC" "$dest"
  else
    cat <<'ARCFY_CSS_EOF' > "$dest"
/* ==========================================================================
   Arcfy - Firefox userChrome.css
   ========================================================================== */

#TabsToolbar,
#TabsToolbar-customization-target {
  visibility: collapse !important;
  height: 0 !important;
  min-height: 0 !important;
}

#sidebar-header {
  display: none !important;
}

#sidebar-splitter {
  width: 4px !important;
  border: none !important;
  background: transparent !important;
}

#sidebar-box {
  min-width: 220px !important;
  max-width: 380px !important;
}

#navigator-toolbox {
  position: relative !important;
  z-index: 100 !important;
  border-bottom: none !important;
  background: #141522 !important;
}

#nav-bar {
  position: relative !important;
  max-height: 0 !important;
  min-height: 0 !important;
  opacity: 0 !important;
  overflow: hidden !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
  border: none !important;
  transition: max-height 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease !important;
}

#navigator-toolbox::after {
  content: "";
  display: block;
  height: 6px;
  width: 100%;
  background: transparent;
}

#navigator-toolbox:hover #nav-bar,
#navigator-toolbox:focus-within #nav-bar,
#nav-bar[customizing] {
  max-height: 46px !important;
  opacity: 1 !important;
  overflow: visible !important;
  padding-top: 4px !important;
  padding-bottom: 4px !important;
}

#PersonalToolbar {
  visibility: collapse !important;
}

#browser {
  background: #141522 !important;
}

#tabbrowser-tabbox {
  margin: 0 6px 6px 2px !important;
  border-radius: 10px !important;
  overflow: hidden !important;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25) !important;
}
ARCFY_CSS_EOF
  fi
}

COUNT=0
for PROFILE in "$PROFILES_DIR"/*(/N); do
  mkdir -p "$PROFILE/chrome"
  if [ -f "$PROFILE/chrome/userChrome.css" ] && ! grep -q "Arcfy" "$PROFILE/chrome/userChrome.css" 2>/dev/null; then
    cp "$PROFILE/chrome/userChrome.css" "$PROFILE/chrome/userChrome.css.pre-arcfy.bak"
  fi
  write_css "$PROFILE/chrome/userChrome.css"
  if ! grep -q 'toolkit.legacyUserProfileCustomizations.stylesheets' "$PROFILE/user.js" 2>/dev/null; then
    printf '\nuser_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);\n' >> "$PROFILE/user.js"
  fi
  echo "Installed Arcfy theme in: $(basename "$PROFILE")"
  COUNT=$((COUNT + 1))
done

if [ "$COUNT" -eq 0 ]; then
  echo "No Firefox profiles found in $PROFILES_DIR."
  exit 1
fi

echo ""
echo "Done! Updated $COUNT Firefox profile(s)."
echo "Now fully quit Firefox (Cmd+Q) and reopen it."

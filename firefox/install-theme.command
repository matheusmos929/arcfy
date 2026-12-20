#!/bin/zsh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CSS_SRC="$SCRIPT_DIR/userChrome.css"
PROFILES_DIR="$HOME/Library/Application Support/Firefox/Profiles"

if [ ! -f "$CSS_SRC" ]; then
  echo "Error: Could not find userChrome.css next to this script."
  exit 1
fi

if [ ! -d "$PROFILES_DIR" ]; then
  echo "Error: Firefox Profiles folder not found at $PROFILES_DIR"
  echo "Make sure you have opened Firefox at least once."
  exit 1
fi

COUNT=0
for PROFILE in "$PROFILES_DIR"/*(/N); do
  mkdir -p "$PROFILE/chrome"
  if [ -f "$PROFILE/chrome/userChrome.css" ] && ! grep -q "Arcfy — Firefox userChrome.css" "$PROFILE/chrome/userChrome.css" 2>/dev/null; then
    cp "$PROFILE/chrome/userChrome.css" "$PROFILE/chrome/userChrome.css.pre-arcfy.bak"
  fi
  cp "$CSS_SRC" "$PROFILE/chrome/userChrome.css"
  if ! grep -q 'toolkit.legacyUserProfileCustomizations.stylesheets' "$PROFILE/user.js" 2>/dev/null; then
    printf '\nuser_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);\n' >> "$PROFILE/user.js"
  fi
  echo "✓ Installed Arcfy theme in: $(basename "$PROFILE")"
  COUNT=$((COUNT + 1))
done

if [ "$COUNT" -eq 0 ]; then
  echo "No Firefox profiles found in $PROFILES_DIR."
  exit 1
fi

echo ""
echo "Done! Updated $COUNT Firefox profile(s)."
echo "Now fully quit Firefox (Cmd+Q) and reopen it."

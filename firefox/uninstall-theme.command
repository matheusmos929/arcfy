#!/bin/zsh
set -e

PROFILES_DIR="$HOME/Library/Application Support/Firefox/Profiles"

if [ ! -d "$PROFILES_DIR" ]; then
  echo "Firefox Profiles folder not found at $PROFILES_DIR"
  exit 0
fi

COUNT=0
for PROFILE in "$PROFILES_DIR"/*(/N); do
  CSS="$PROFILE/chrome/userChrome.css"
  BAK="$PROFILE/chrome/userChrome.css.pre-arcfy.bak"
  if [ -f "$BAK" ]; then
    mv "$BAK" "$CSS"
    echo "✓ Restored original userChrome.css in: $(basename "$PROFILE")"
    COUNT=$((COUNT + 1))
  elif [ -f "$CSS" ] && grep -q "Arcfy — Firefox userChrome.css" "$CSS" 2>/dev/null; then
    rm -f "$CSS"
    echo "✓ Removed Arcfy userChrome.css in: $(basename "$PROFILE")"
    COUNT=$((COUNT + 1))
  fi
done

echo ""
echo "Done! Restored $COUNT Firefox profile(s)."
echo "Fully quit Firefox (Cmd+Q) and reopen it to restore the default tab & address bar."

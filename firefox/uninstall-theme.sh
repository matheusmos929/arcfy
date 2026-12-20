#!/usr/bin/env bash
set -e

PROFILES_DIR="$HOME/.mozilla/firefox"
[ -d "$PROFILES_DIR" ] || exit 0

COUNT=0
for PROFILE in "$PROFILES_DIR"/*; do
  [ -d "$PROFILE" ] || continue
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
echo "Done! Restored $COUNT Firefox profile(s). Restart Firefox."

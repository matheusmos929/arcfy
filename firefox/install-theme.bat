@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$src = Join-Path '%~dp0' 'userChrome.css';" ^
  "$root = Join-Path $env:APPDATA 'Mozilla\Firefox\Profiles';" ^
  "if (-not (Test-Path $root)) { Write-Host 'Firefox profiles folder not found.'; exit 1 }" ^
  "$profiles = Get-ChildItem $root -Directory;" ^
  "foreach ($p in $profiles) {" ^
  "  $chrome = Join-Path $p.FullName 'chrome'; New-Item -ItemType Directory -Force -Path $chrome | Out-Null;" ^
  "  $dest = Join-Path $chrome 'userChrome.css';" ^
  "  if ((Test-Path $dest) -and -not (Select-String -Path $dest -Pattern 'Arcfy' -Quiet)) { Copy-Item $dest ($dest + '.pre-arcfy.bak') -Force }" ^
  "  Copy-Item $src $dest -Force;" ^
  "  $userJs = Join-Path $p.FullName 'user.js';" ^
  "  if (-not (Test-Path $userJs) -or -not (Select-String -Path $userJs -Pattern 'legacyUserProfileCustomizations.stylesheets' -Quiet)) {" ^
  "    Add-Content -Path $userJs -Value 'user_pref(\"toolkit.legacyUserProfileCustomizations.stylesheets\", true);'" ^
  "  }" ^
  "  Write-Host ('Installed Arcfy theme in: ' + $p.Name)" ^
  "}" ^
  "Write-Host ''; Write-Host 'Done! Restart Firefox to apply.'"
pause

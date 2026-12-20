@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = Join-Path $env:APPDATA 'Mozilla\Firefox\Profiles';" ^
  "if (-not (Test-Path $root)) { exit 0 }" ^
  "foreach ($p in Get-ChildItem $root -Directory) {" ^
  "  $css = Join-Path $p.FullName 'chrome\userChrome.css';" ^
  "  $bak = $css + '.pre-arcfy.bak';" ^
  "  if (Test-Path $bak) { Move-Item $bak $css -Force; Write-Host ('Restored original userChrome.css in: ' + $p.Name) }" ^
  "  elseif ((Test-Path $css) -and (Select-String -Path $css -Pattern 'Arcfy' -Quiet)) { Remove-Item $css -Force; Write-Host ('Removed Arcfy userChrome.css in: ' + $p.Name) }" ^
  "}" ^
  "Write-Host ''; Write-Host 'Done! Restart Firefox to restore default tabs and address bar.'"
pause

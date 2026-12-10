$old = Get-ChildItem "C:\Users\MYPC~1\AppData\Local\Temp" -Directory -Filter "axio-g4-obs-*" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (($old -ne $null) -and (Test-Path "$($old.FullName)\owned.json")) {
  $owned = Get-Content "$($old.FullName)\owned.json" -Raw | ConvertFrom-Json
  foreach ($c in $owned.children) { try { Stop-Process -Id $c.pid -Force -ErrorAction SilentlyContinue } catch {} }
}
'killed old'
Set-Location 'E:\Workspace\Projects\Axioren'
Remove-Item Env:AXIO_OBS_ENABLED -ErrorAction SilentlyContinue
node audit/g4-acceptance/boot-observability.mjs 2>&1 | Select-Object -First 6

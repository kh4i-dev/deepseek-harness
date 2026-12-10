$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$owned = Get-Content "$root\owned.json" -Raw | ConvertFrom-Json
foreach ($c in $owned.children) { try { Stop-Process -Id $c.pid -Force -ErrorAction SilentlyContinue } catch {} }
'killed old harness'
Set-Location 'E:\Workspace\Projects\Axioren'
$env:AXIO_OBS_ENABLED = '0'
node audit/g4-acceptance/boot-observability.mjs 2>&1 | Select-Object -First 6

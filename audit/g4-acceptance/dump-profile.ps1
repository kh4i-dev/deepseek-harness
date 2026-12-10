$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-LId0tw'
Set-Location 'E:\Workspace\Projects\Axioren'
$env:DSH_HOME = Join-Path $root 'dsh-home'
$env:DSH_TELEMETRY_DISABLED = '1'
node --import tsx/esm apps/cli/src/bin.ts --profile jev --dump-config 2>&1 | Select-String -Pattern "axioren|error|Error|cannot|Cannot|not found" | Select-Object -First 12
"dump exit=$LASTEXITCODE"

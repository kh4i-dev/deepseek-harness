$wt = 'C:\Users\My PC\AppData\Local\Temp\axio-g4-freeze'
Set-Location $wt
"cwd: $(Get-Location)"
pnpm install --offline --ignore-scripts 2>&1 | Select-Object -Last 3
"install exit=$LASTEXITCODE"
pnpm exec vitest run packages/experimental/axioren-observability/tests/composition.spec.ts 2>&1 | Select-String -Pattern "Tests\s+\d+|passed|failed" | Select-Object -First 3
"observability exit=$LASTEXITCODE"
Push-Location extensions/jev-hub-bridge
node --test --test-concurrency=1 2>&1 | Select-String -Pattern "^. (tests|pass|fail)" | Select-Object -First 4
Pop-Location

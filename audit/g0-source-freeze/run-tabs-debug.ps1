Set-Location "E:\Workspace\Projects\Axioren"
$out = pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/axioren-command-plane.e2e.ts -t "seven working tabs" 2>&1 | Out-String
$lines = $out -split "`n"
$hit = $null
for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match 'AssertionError') { $hit = $i; break } }
if ($hit -ne $null) {
  $start = [Math]::Max(0, $hit - 4)
  $end = [Math]::Min($lines.Count - 1, $hit + 50)
  $lines[$start..$end] -join "`n"
} else {
  $lines | Select-Object -Last 40
}

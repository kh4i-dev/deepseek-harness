Set-Location "E:\Workspace\Projects\Axioren"
$pairs = @()
foreach ($f in git diff --cached --name-only) {
  if ($f -like '*.i18n.yaml') {
    $src = $f -replace '\.i18n\.yaml$', '.md'
    if (Test-Path $src) { $pairs += $src }
  }
}
"pairs: $($pairs -join ', ')"
if ($pairs.Count -gt 0) {
  node_modules/.bin/tsx scripts/verify-translation-pairing.ts --write @pairs 2>&1 | Select-Object -First 10
  $yamls = foreach ($p in $pairs) { $p -replace '\.md$', '.i18n.yaml' }
  git add -- $yamls
  git add -- $pairs
  node_modules/.bin/tsx scripts/verify-translation-pairing.ts --cached @pairs 2>&1 | Select-Object -First 8
  "check exit=$LASTEXITCODE"
}

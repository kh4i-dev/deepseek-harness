Set-Location "E:\Workspace\Projects\Axioren"
$files = @('extensions/jev-hub-bridge/README.i18n.yaml', 'packages/bundle/web-app/README.i18n.yaml')
foreach ($i in 1..5) {
  node_modules/.bin/tsx scripts/verify-translation-pairing.ts --write @files 2>&1 | Select-Object -First 3
  git add @files
  node_modules/.bin/tsx scripts/verify-translation-pairing.ts --cached @files 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { "CLEAN after iteration $i"; break }
  "iteration $i still failing (exit $LASTEXITCODE)"
}

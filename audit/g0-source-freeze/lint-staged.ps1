Set-Location "E:\Workspace\Projects\Axioren"
$staged = git diff --cached --name-only --diff-filter=ACMR | Where-Object { $_ -match '\.(ts|tsx|mts|cts|mjs)$' }
"staged code files: $($staged.Count)"
node_modules/.bin/tsx scripts/run-oxlint.ts --config .oxlintrc.staged.json --no-error-on-unmatched-pattern @staged 2>&1 | Select-Object -Last 45
"exit=$LASTEXITCODE"

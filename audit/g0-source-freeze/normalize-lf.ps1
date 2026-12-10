Set-Location "E:\Workspace\Projects\Axioren"
$files = git diff --cached --name-only
$fixed = @()
foreach ($f in $files) {
  if (-not (Test-Path $f)) { continue }
  $bytes = [System.IO.File]::ReadAllBytes($f)
  $crlf = 0
  for ($i = 0; $i -lt $bytes.Length - 1; $i++) { if ($bytes[$i] -eq 13 -and $bytes[$i+1] -eq 10) { $crlf++ } }
  if ($crlf -eq 0) { continue }
  $nullCount = 0
  foreach ($b in $bytes) { if ($b -eq 0) { $nullCount++ } }
  if ($nullCount -gt 0) { "SKIP binary: $f"; continue }
  $text = [System.Text.Encoding]::UTF8.GetString($bytes)
  $text = $text.Replace("`r`n", "`n")
  [System.IO.File]::WriteAllText($f, $text, (New-Object System.Text.UTF8Encoding($false)))
  $fixed += $f
}
"normalized $($fixed.Count) file(s):"
$fixed
git add -- ($fixed)

Set-Location "E:\Workspace\Projects\Axioren"
function Dump-Section($path, $heading) {
  $lines = Get-Content $path
  $start = -1
  for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -eq $heading) { $start = $i; break } }
  if ($start -lt 0) { "heading not found in $path"; return }
  $end = $lines.Count
  for ($j = $start + 1; $j -lt $lines.Count; $j++) { if ($lines[$j] -like '## *') { $end = $j; break } }
  "===== $path [$heading] lines $start..$end ====="
  $k = $start
  while ($k -lt $end) { $line = $lines[$k]; if ($line.Trim().Length -gt 110) { $line = $line.Substring(0, 110) + '…' }; "{0,4}: {1}" -f ($k + 1), $line; $k++ }
}
Dump-Section 'packages/bundle/web-app/README.md' '## Use this package'
Dump-Section 'packages/bundle/web-app/README.zh.md' '## 使用本组合'

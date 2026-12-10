Set-Location "E:\Workspace\Projects\Axioren"
$lines = [System.IO.File]::ReadAllLines('packages/bundle/web-app/README.zh.md')
$k = 29
while ($k -lt 107) {
  $line = $lines[$k]
  if ($line.Trim().Length -gt 110) { $line = $line.Substring(0, 110) + '…' }
  "{0,4}: {1}" -f ($k + 1), $line
  $k++
}

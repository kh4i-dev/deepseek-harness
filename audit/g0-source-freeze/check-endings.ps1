Set-Location "E:\Workspace\Projects\Axioren"
foreach ($f in @('extensions/jev-hub-bridge/README.md','extensions/jev-hub-bridge/README.zh.md','packages/bundle/web-app/README.md','packages/bundle/web-app/README.zh.md')) {
  $wt = [System.IO.File]::ReadAllBytes($f)
  $crlfWt = 0
  for ($i = 0; $i -lt $wt.Length - 1; $i++) { if ($wt[$i] -eq 13 -and $wt[$i+1] -eq 10) { $crlfWt++ } }
  $idxText = git show ":$f" | Out-String
  $crlfIdx = ([regex]::Matches($idxText, "`r`n")).Count
  "$f worktree-CRLF=$crlfWt index-CRLF~$crlfIdx"
}
"autocrlf=" + (git config core.autocrlf)
if (Test-Path .gitattributes) { Get-Content .gitattributes -TotalCount 6 } else { 'no .gitattributes' }

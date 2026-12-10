Set-Location "E:\Workspace\Projects\Axioren"
foreach ($f in @('packages/bundle/web-app/README.md','packages/bundle/web-app/README.zh.md','packages/bundle/web-app/README.i18n.yaml')) {
  $wt = git hash-object $f
  $ls = git ls-files -s -- $f
  $idx = ($ls -split '\s+')[1]
  "$f wt=$wt idx=$idx same=$($wt -eq $idx)"
}

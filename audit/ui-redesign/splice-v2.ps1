$ErrorActionPreference = 'Stop'
$file = (Resolve-Path "extensions/jev-hub-bridge/lib/client.js").Path
$cssFile = (Resolve-Path "audit/ui-redesign/workspace-css-v2.css").Path
$raw = [System.IO.File]::ReadAllText($file)
$nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
$lines = [System.IO.File]::ReadAllLines($file)

function Assert-Line([int]$n, [string]$prefix) {
  if ($n -gt $lines.Count) { throw "file has only $($lines.Count) lines; anchor $n missing" }
  if (-not $lines[$n-1].TrimStart().StartsWith($prefix)) {
    throw "anchor mismatch at line ${n}: expected prefix '$prefix', got: $($lines[$n-1])"
  }
}
Assert-Line 71  'function statusRank'
Assert-Line 188 'function Field'
Assert-Line 798 'const TABS'
Assert-Line 802 'function AxioPanel'
Assert-Line 1003 '}'
Assert-Line 1011 'const WORKSPACE_CSS = `'
Assert-Line 1327 '`'

# Inline radius literals -> DSW radius tokens, keyed by original line number.
$swaps = @(
  @{ n = 182;  old = 'borderRadius: 4';  new = "borderRadius: 'var(--dsw-radius-xs)'" },
  @{ n = 200;  old = 'borderRadius: 10'; new = 'borderRadius: 999' },
  @{ n = 228;  old = 'borderRadius: 5';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 315;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 355;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 387;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 409;  old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 432;  old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 623;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 633;  old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 650;  old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 670;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 686;  old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 705;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 787;  old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1341; old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-lg)'" },
  @{ n = 1380; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1386; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1537; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1592; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1597; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-sm)'" },
  @{ n = 1624; old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-lg)'" },
  @{ n = 1637; old = 'borderRadius: 6';  new = "borderRadius: 'var(--dsw-radius-md)'" },
  @{ n = 1688; old = 'borderRadius: 8';  new = "borderRadius: 'var(--dsw-radius-sm)'" }
)
foreach ($swap in $swaps) {
  $n = [int]$swap.n
  if (-not $lines[$n-1].Contains($swap.old)) { throw "swap target '$($swap.old)' not found at line ${n}: $($lines[$n-1])" }
  $lines[$n-1] = $lines[$n-1].Replace($swap.old, $swap.new)
}

$css = [System.IO.File]::ReadAllLines($cssFile)
if ($css -join '' -match '[`$]') { throw 'CSS template must not contain backticks or dollar signs' }

$out = New-Object System.Collections.Generic.List[string]
for ($n = 1; $n -le $lines.Count; $n++) {
  if ($n -ge 71 -and $n -le 75) { continue }      # statusRank + blank
  if ($n -ge 188 -and $n -le 193) { continue }    # Field + blank
  if ($n -ge 796 -and $n -le 1004) { continue }   # PANEL comment + TABS + AxioPanel + blank
  if ($n -ge 1011 -and $n -le 1327) {             # WORKSPACE_CSS template
    if ($n -eq 1011) {
      $out.Add('const WORKSPACE_CSS = `')
      foreach ($l in $css) { $out.Add($l) }
      $out.Add('`')
    }
    continue
  }
  $out.Add($lines[$n-1])
}

$full = ($out -join $nl) + $nl
# Feature CSS weight ceiling: emphasize with size or ink, never >500.
$full = $full.Replace('fontWeight: 600', 'fontWeight: 500').Replace('fontWeight: 700', 'fontWeight: 500')
# English-only workspace copy.
$full = $full.Replace("'SAU recovery'", "'After recovery'")
[System.IO.File]::WriteAllText($file, $full)
"splice done: $($out.Count) lines written"
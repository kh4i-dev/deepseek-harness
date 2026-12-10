$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$token = [regex]::Match((Get-Content "$root\web.log" -Raw), 'token=(\S+)').Groups[1].Value
$html = (Invoke-WebRequest -Uri "http://127.0.0.1:56673/?token=$token" -UseBasicParsing -TimeoutSec 10).Content
$idx = $html.IndexOf('axioren')
while ($idx -ge 0 -and $idx -lt $html.Length) {
  $start = [Math]::Max(0, $idx - 160)
  $len = [Math]::Min(340, $html.Length - $start)
  "=== at $idx ==="
  $html.Substring($start, $len)
  $next = $html.IndexOf('axioren', $idx + 10)
  if ($next -eq $idx) { break }
  $idx = $next
}

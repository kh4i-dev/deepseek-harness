$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$token = [regex]::Match((Get-Content "$root\web.log" -Raw), 'token=(\S+)').Groups[1].Value
$html = (Invoke-WebRequest -Uri "http://127.0.0.1:56673/?token=$token" -UseBasicParsing -TimeoutSec 10).Content
$bridgeIdx = $html.IndexOf('"id":"jev-hub-bridge"')
if ($bridgeIdx -lt 0) { $bridgeIdx = $html.IndexOf('jev-hub-bridge') }
"=== bridge row context ==="
$html.Substring([Math]::Max(0, $bridgeIdx - 120), 480)
$obsIdx = $html.IndexOf('"id":"@deepseek-ai/dsh-axioren-observability"')
"=== obs row context ==="
$html.Substring([Math]::Max(0, $obsIdx - 120), 480)

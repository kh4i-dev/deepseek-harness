$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$token = [regex]::Match((Get-Content "$root\web.log" -Raw), 'token=(\S+)').Groups[1].Value
$url = "http://127.0.0.1:56673/plugins/??@deepseek-ai/dsh-axioren-observability/client.js&rev=d208eacf9c15"
try {
  $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20
  "status=$($resp.StatusCode) len=$($resp.Content.Length)"
  "contains apply: $($resp.Content.Contains('sidebarRightTabs'))"
  "head: $($resp.Content.Substring(0, [Math]::Min(200, $resp.Content.Length)))"
} catch {
  "FETCH FAILED: $($_.Exception.Message)"
  if ($_.Exception.Response) { "status: $([int]$_.Exception.Response.StatusCode)" }
}

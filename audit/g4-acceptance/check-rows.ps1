$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$token = [regex]::Match((Get-Content "$root\web.log" -Raw), 'token=(\S+)').Groups[1].Value
$html = (Invoke-WebRequest -Uri "http://127.0.0.1:56673/?token=$token" -UseBasicParsing -TimeoutSec 10).Content
foreach ($pkg in @('dsh-client-connection', 'dsh-client-locale', 'dsh-client-ui-renderer', 'dsh-client-ui-session', 'dsh-client-ui-sidebar-right', 'dsh-client-ui-settings', 'jev-hub-bridge')) {
  $hasRow = $html.Contains("`"id`":`"@deepseek-ai/$pkg`"") -or $html.Contains("`"id`":`"$pkg`"")
  $hasMention = $html.Contains($pkg)
  "$pkg row=$hasRow mentioned=$hasMention"
}

$base = 'http://127.0.0.1:56673'
$mods = @(
  'plugins/??@deepseek-ai/dsh-client-connection/client.js',
  'plugins/??@deepseek-ai/dsh-client-locale/client.js',
  'plugins/??@deepseek-ai/dsh-client-ui-renderer/client.js',
  'plugins/??@deepseek-ai/dsh-client-ui-session/client.js',
  'plugins/??@deepseek-ai/dsh-client-ui-sidebar-right/client.js',
  'plugins/??@deepseek-ai/dsh-axioren-observability/client.js'
)
foreach ($m in $mods) {
  try {
    $r = Invoke-WebRequest -Uri "$base/$m" -UseBasicParsing -TimeoutSec 20
    "$($m.Substring(10, [Math]::Min(46, $m.Length - 10))) => $($r.StatusCode) len=$($r.Content.Length)"
  } catch {
    "$($m.Substring(10, [Math]::Min(46, $m.Length - 10))) => FAILED $([int]$_.Exception.Response.StatusCode)"
  }
}

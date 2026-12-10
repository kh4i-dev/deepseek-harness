$batchUrl = 'http://127.0.0.1:56673/plugins/??@deepseek-ai/dsh-client-ui-settings-agent-loop/client.js,@deepseek-ai/dsh-client-ui-settings-subagent/client.js,@deepseek-ai/dsh-client-ui-settings-web-search/client.js,@deepseek-ai/dsh-client-ui-plan/client.js,@deepseek-ai/dsh-client-ui-user-questions/client.js,@deepseek-ai/dsh-client-ui-trajectory/client.js,jev-hub-bridge/client.js,@deepseek-ai/dsh-typert-registry/client.js,@deepseek-ai/dsh-api-remote-access/client.js,@deepseek-ai/dsh-session-log-export/client.js,@deepseek-ai/dsh-client-file-upload/client.js,@deepseek-ai/dsh-api-remotes/client.js,@deepseek-ai/dsh-client-connection/client.js,@deepseek-ai/dsh-client-ui-deliverables/client.js,@deepseek-ai/dsh-axioren-observability/client.js,@deepseek-ai/dsh-api-session-controller/client.js,@deepseek-ai/dsh-api-workspace-controller/client.js,@deepseek-ai/dsh-client-ui-directory-picker-native/client.js&rev=5d7478820af0'
try {
  $resp = Invoke-WebRequest -Uri $batchUrl -UseBasicParsing -TimeoutSec 30
  "status=$($resp.StatusCode) len=$($resp.Content.Length)"
  $i = $resp.Content.IndexOf('axioren-observability')
  if ($i -ge 0) { "=== context around axioren ==="; $resp.Content.Substring([Math]::Max(0, $i - 200), 500) } else { "axioren NOT in batch response!" }
} catch { "FETCH FAILED: $($_.Exception.Message)" }

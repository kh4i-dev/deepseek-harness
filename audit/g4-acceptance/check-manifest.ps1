$root = 'C:\Users\MYPC~1\AppData\Local\Temp\axio-g4-obs-YSZmqT'
$token = [regex]::Match((Get-Content "$root\web.log" -Raw), 'token=(\S+)').Groups[1].Value
$html = (Invoke-WebRequest -Uri "http://127.0.0.1:56673/?token=$token" -UseBasicParsing -TimeoutSec 10).Content
"html contains axioren: $($html.Contains('axioren'))"
$src = [regex]::Matches($html, 'src="([^"]+)"') | ForEach-Object { $_.Groups[1].Value -replace '&amp;', '&' } | Select-Object -First 1
$u = "http://127.0.0.1:56673/$src"
$js = (Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 20).Content
"modules route len=$($js.Length) axioren=$($js.Contains('axioren')) jev=$($js.Contains('jev-hub-bridge'))"

# Run as the Windows account that owns the proxy folder after firewall approval.
$ErrorActionPreference = 'Stop'
$dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'NamdoProdOps\proxy'
Set-Location -LiteralPath $dir
$exe = Join-Path $dir 'caddy.exe'
$task = 'NamdoProd-Caddy'
$addresses = @(Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -AddressState Preferred |
    Where-Object { $_.IPAddress -notlike '169.254.*' })
if ($addresses.Count -ne 1) { throw 'Check the reserved IPv4 address of the Wi-Fi adapter.' }
$ip = $addresses[0].IPAddress
$hostName = 'order.namdomarket.or.kr'
if (!(Test-Path $exe)) { throw 'Caddy missing.' }
if (!(Get-NetFirewallRule -DisplayName 'NamdoProd-Caddy-Web' -ErrorAction SilentlyContinue)) {
    if (Get-Process consent -ErrorAction SilentlyContinue) { throw 'Complete the pending Windows administrator prompt first.' }
    $arguments = 'advfirewall firewall add rule name="NamdoProd-Caddy-Web" dir=in action=allow enable=yes profile=public interfacetype=wireless localip=' + $ip + ' protocol=TCP localport=80,443 program="' + $exe + '"'
    $process = Start-Process -FilePath "$env:SystemRoot\System32\netsh.exe" -WorkingDirectory "$env:SystemRoot\System32" -ArgumentList $arguments -Verb RunAs -WindowStyle Hidden -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw 'Firewall rule was not created.' }
}
$rule = Get-NetFirewallRule -DisplayName 'NamdoProd-Caddy-Web' -PolicyStore ActiveStore
$ports = $rule | Get-NetFirewallPortFilter
if ($rule.Enabled -ne 'True' -or $rule.Action -ne 'Allow' -or $rule.Direction -ne 'Inbound' -or
    ($rule | Get-NetFirewallApplicationFilter).Program -ne $exe -or
    ($rule | Get-NetFirewallAddressFilter).LocalAddress -notcontains $ip -or
    $ports.Protocol -ne 'TCP' -or $ports.LocalPort -notcontains '443' -or $ports.LocalPort -notcontains '80') {
    throw 'Check the Caddy firewall rule.'
}
if (!(Get-NetIPAddress -IPAddress $ip -AddressFamily IPv4)) { throw 'Check LAN address.' }
if ((Get-Content .\admin-ip.caddy -Raw).Trim() -notmatch '^remote_ip (\d{1,3}\.){3}\d{1,3} (\d{1,3}\.){3}\d{1,3}$') {
    throw 'Missing direct access list.'
}
if (Get-NetTCPConnection -State Listen -LocalPort 80,443 -ErrorAction SilentlyContinue) { throw 'Web port busy.' }
$resolved = (Resolve-DnsName $hostName -Type A -DnsOnly -NoHostsFile).IPAddress
$wan = (Invoke-RestMethod -Uri 'https://api.ipify.org' -TimeoutSec 10).Trim()
if ($resolved -notcontains $wan) { throw 'DNS mismatch.' }
$config = (Get-Content .\Caddyfile.staged -Raw).Replace('admin off', @'
admin off
	log default {
		output file ./caddy-runtime.log {
			roll_size 10MiB
			roll_keep 5
		}
	}
	servers {
		protocols h1 h2
	}
'@
)
if (Test-Path .\Caddyfile.live) { throw 'Live configuration already exists.' }
[IO.File]::WriteAllText("$dir\Caddyfile.live",$config)
& $exe validate --config Caddyfile.live --adapter caddyfile
if ($LASTEXITCODE) { throw 'Invalid Caddy configuration.' }
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$action = New-ScheduledTaskAction -Execute $exe -Argument 'run --config Caddyfile.live --adapter caddyfile' -WorkingDirectory $dir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2)
Register-ScheduledTask -TaskName $task -Principal $principal -Action $action -Settings $settings -Trigger $trigger | Select-Object TaskName,State
Start-ScheduledTask -TaskName $task

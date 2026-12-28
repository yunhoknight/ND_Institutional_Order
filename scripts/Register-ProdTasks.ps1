$ErrorActionPreference = 'Stop'
$dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'NamdoProdOps'
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
foreach ($mode in 'Health','Backup','Start') {
    $name = "NamdoProd-$mode"
    $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$dir\Prod-Ops.ps1`" $mode" -WorkingDirectory $dir
    $trigger = switch ($mode) {
        Health { New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) }
        Backup { New-ScheduledTaskTrigger -Daily -At '02:00' }
        Start { New-ScheduledTaskTrigger -AtLogOn -User $user }
    }
    $limit = if ($mode -eq 'Start') { [TimeSpan]::Zero } else { New-TimeSpan -Hours 2 }
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit $limit -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $name -Principal $principal -Action $action -Trigger $trigger -Settings $settings | Select-Object TaskName,State
}

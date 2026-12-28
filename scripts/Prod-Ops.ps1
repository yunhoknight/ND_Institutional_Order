param([Parameter(Mandatory)][ValidateSet('Start','Backup','Verify','Health','RestoreCheck')][string]$Mode)
$ErrorActionPreference = 'Stop'
$dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'NamdoProdOps'
$prod = 'C:\NamdoServer\production'
$backupDir = 'C:\NamdoServer\backups\institutional_prod'
Set-Location -LiteralPath $dir
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
function Test-Web {
    $client = [Net.WebClient]::new()
    $client.Proxy = $null
    try {
        $null = $client.DownloadString('http://127.0.0.1:8187/api/public/notices') | ConvertFrom-Json
        $client.ResponseHeaders['Content-Type'] -like 'application/json*'
    } catch { $false } finally { $client.Dispose() }
}
function Test-Archive($Path, [IO.Stream]$Destination = $null) {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($Path))
    $hash = [Security.Cryptography.SHA256]::Create()
    try {
        $length = 0L
        while (($size = $reader.ReadInt32()) -ne 0) {
            if ($size -lt 1 -or $size -gt 2097152) { throw 'Invalid block.' }
            $block = [Security.Cryptography.ProtectedData]::Unprotect($reader.ReadBytes($size),$null,$scope)
            $length += $block.Length
            if ($Destination) { $Destination.Write($block,0,$block.Length) }
            $null = $hash.TransformBlock($block,0,$block.Length,$null,0)
        }
        $null = $hash.TransformFinalBlock([byte[]]@(),0,0)
        $digest = [Security.Cryptography.ProtectedData]::Unprotect($reader.ReadBytes(4096),$null,$scope)
        if ($length -lt 1024 -or [Convert]::ToBase64String($hash.Hash) -cne [Convert]::ToBase64String($digest)) { throw 'Archive verification failed.' }
        Write-Host "Verified SQL bytes: $length"
    } finally { $reader.Dispose(); $hash.Dispose() }
}
function New-Backup {
    $path = Join-Path $backupDir ("prod-{0}.sql.dpapi" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $p = [Diagnostics.Process]::new()
    $p.StartInfo.FileName = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe'
    $p.StartInfo.Arguments = '--no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --user=intake_prod --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF --hex-blob --default-character-set=utf8mb4 --skip-add-drop-table institutional_prod'
    $p.StartInfo.UseShellExecute = $false
    $p.StartInfo.RedirectStandardOutput = $true
    $p.StartInfo.CreateNoWindow = $true
    $p.StartInfo.EnvironmentVariables['MYSQL_PWD'] = $credential.Password
    $writer = [IO.BinaryWriter]::new([IO.File]::Open("$path.partial",'CreateNew','Write'))
    $hash = [Security.Cryptography.SHA256]::Create()
    try {
        if (!$p.Start()) { throw 'Could not run mysqldump.' }
        $inputStream = [IO.BinaryReader]::new($p.StandardOutput.BaseStream)
        while (($block = $inputStream.ReadBytes(1048576)).Length -gt 0) {
            $null = $hash.TransformBlock($block,0,$block.Length,$null,0)
            $encrypted = [Security.Cryptography.ProtectedData]::Protect($block,$null,$scope)
            $writer.Write([int]$encrypted.Length)
            $writer.Write($encrypted)
        }
        $p.WaitForExit()
        if ($p.ExitCode -ne 0) { throw 'mysqldump failed.' }
        $null = $hash.TransformFinalBlock([byte[]]@(),0,0)
        $writer.Write([int]0)
        $writer.Write([Security.Cryptography.ProtectedData]::Protect($hash.Hash,$null,$scope))
    } finally { $writer.Dispose(); $hash.Dispose(); $p.Dispose() }
    Test-Archive "$path.partial"
    [IO.File]::Move("$path.partial",$path)
}
function Test-Restore {
    # Use a separate, empty schema and a dedicated account with no production rights.
    $latest = Get-ChildItem $backupDir -Filter 'prod-*.sql.dpapi' -File | Sort-Object Name -Descending | Select-Object -First 1
    if (!$latest) { throw 'No archive.' }
    Test-Archive $latest.FullName
    $restoreSecret = Read-Host 'Password for intake_restore (isolated recovery schema only)' -AsSecureString
    $client = [Diagnostics.Process]::new()
    try {
        $mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
        $options = '--no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --user=intake_restore --database=institutional_restore --batch --skip-column-names --binary-mode --max-allowed-packet=256M'
        $cli = $options.Split(' ')
        $env:MYSQL_PWD = [Net.NetworkCredential]::new('intake_restore',$restoreSecret).Password
        $empty = "SELECT (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()) WHERE DATABASE()='institutional_restore' AND SUBSTRING_INDEX(CURRENT_USER(),'@',1)='intake_restore';" | & $mysql @cli
        if ($LASTEXITCODE -ne 0 -or "$empty" -ne '0') { throw 'Need an empty recovery schema.' }
        $client.StartInfo.FileName = $mysql
        $client.StartInfo.Arguments = $options
        $client.StartInfo.UseShellExecute = $false
        $client.StartInfo.RedirectStandardInput = $true
        $client.StartInfo.RedirectStandardError = $true
        if (!$client.Start()) { throw 'Cannot start restore.' }
        $errors = $client.StandardError.ReadToEndAsync()
        try { Test-Archive $latest.FullName $client.StandardInput.BaseStream }
        finally { $client.StandardInput.Close(); $client.WaitForExit() }
        if ($client.ExitCode -ne 0) { throw 'Restore failed. Inspect the isolated schema.' }
        $result = "SELECT COUNT(*) FROM flyway_schema_history WHERE success=1 AND version='20';" | & $mysql @cli
        if ($LASTEXITCODE -ne 0 -or "$result" -ne '1') { throw 'Schema verification failed.' }
    } finally {
        Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
        $restoreSecret.Dispose()
        $client.Dispose()
    }
}
function Start-Server {
    if ((Get-FileHash "$dir\app.jar").Hash -ne (Get-Content "$dir\release.sha256" -Raw).Trim()) { throw 'Release mismatch.' }
    if (Get-ChildItem Env: | Where-Object Name -Match '^(SPRING_|FLYWAY_|JAVA_TOOL_OPTIONS$|JDK_JAVA_OPTIONS$|_JAVA_OPTIONS$)') { throw 'Conflicting environment.' }
    if (Test-Web) { return }
    $java = Join-Path ([Environment]::GetEnvironmentVariable('JAVA_HOME','Machine')) 'bin\java.exe'
    $mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
    try {
        $env:MYSQL_PWD = $credential.Password
        $ready = "SELECT COUNT(*) FROM staff_account WHERE enabled=1 AND username='manager' AND account_role='manager' AND revision>1 AND NOT EXISTS (SELECT 1 FROM staff_account WHERE enabled=1 AND username IN ('operator','uploader')) AND (SELECT IF(success=1,version,'failed') FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1)='20';" |
            & $mysql --no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --database=institutional_prod --user=intake_prod --batch --skip-column-names --connect-timeout=5
        if ($LASTEXITCODE -ne 0 -or $ready -ne '1') { throw 'Production preflight failed.' }
    } finally { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
    $env:NAMDO_MAIL_KEY = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes("$dir\mail-key.dpapi"),$null,$scope))
    $env:SPRING_DATASOURCE_PASSWORD = $credential.Password
    & $java -jar "$dir\app.jar" '--spring.profiles.active=mysql' '--spring.config.location=classpath:/' '--server.address=127.0.0.1' '--server.port=8187' '--server.servlet.session.cookie.name=NAMDO_PROD' '--spring.datasource.url=jdbc:mysql://127.0.0.1:3306/institutional_prod?connectionTimeZone=UTC' '--spring.datasource.username=intake_prod' '--spring.flyway.enabled=false' '--logging.file.name=server.log' '--logging.logback.rollingpolicy.max-history=14'
    if ($LASTEXITCODE -ne 0) { throw 'Java failed.' }
}
try {
    if ($Mode -in 'Backup','Start') {
        $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes("$dir\mysql.dpapi"),$null,$scope)
        try {
            $credential = [Net.NetworkCredential]::new('intake_prod',[Text.Encoding]::Unicode.GetString($bytes))
        } finally { [Array]::Clear($bytes,0,$bytes.Length) }
    }
    switch ($Mode) {
        Start { Start-Server }
        Backup { New-Backup }
        RestoreCheck { Test-Restore }
        Verify {
            $latest = Get-ChildItem $backupDir -Filter 'prod-*.sql.dpapi' -File | Sort-Object Name -Descending | Select-Object -First 1
            if (!$latest) { throw 'No archive.' }
            Test-Archive $latest.FullName
        }
        Health { if (!(Test-Web)) { throw 'Notices API unavailable.' } }
    }
    "$(Get-Date -Format o) OK" | Set-Content "$dir\$Mode.status"
} catch {
    "$(Get-Date -Format o) FAILED" | Set-Content "$dir\$Mode.status"
    throw
} finally {
    $credential = $null
    Remove-Item Env:SPRING_DATASOURCE_PASSWORD,Env:NAMDO_MAIL_KEY -ErrorAction SilentlyContinue
}

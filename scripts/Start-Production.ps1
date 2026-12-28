# Windows PowerShell 5.1, local production candidate only.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath 'C:\NamdoServer\production'
$java = Join-Path ([Environment]::GetEnvironmentVariable('JAVA_HOME','Machine')) 'bin\java.exe'
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
$keyPath = 'C:\NamdoServer\production\config\mail-key.dpapi'
$jar = (Get-FileHash .\app.jar).Hash
if ($jar -ne (Get-Content .\config\release.sha256 -Raw).Trim()) { throw 'Unverified release.' }
if (!(Test-Path $java) -or !(Test-Path $mysql)) { throw 'Missing Java or MySQL CLI.' }
if (Get-ChildItem Env: | Where-Object Name -Match '^(SPRING_|FLYWAY_|JAVA_TOOL_OPTIONS$|JDK_JAVA_OPTIONS$|_JAVA_OPTIONS$|NAMDO_MAIL_KEY$|MYSQL_PWD$)') {
    throw 'Conflicting environment. Start from a clean console.'
}
if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 8187) {
    throw 'Port 8187 already in use.'
}
$boot = @('-jar','.\app.jar','--spring.profiles.active=mysql','--spring.config.location=classpath:/',
    '--server.address=127.0.0.1','--server.port=8187','--server.servlet.session.cookie.name=NAMDO_PROD',
    '--spring.datasource.url=jdbc:mysql://127.0.0.1:3306/institutional_prod?connectionTimeZone=UTC',
    '--spring.datasource.username=intake_prod')

function Invoke-ProdSql([string]$Sql) {
    try {
        $env:MYSQL_PWD = $db.Password
        $result = $Sql | & $mysql --no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --database=institutional_prod --user=intake_prod --batch --skip-column-names --connect-timeout=5
        if ($LASTEXITCODE -ne 0) { throw 'Production SQL failed.' }
        return $result
    } finally { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
}

function New-ManagerHash {
    $first = Read-Host 'NEW app manager password (14-128 chars, unique)' -AsSecureString
    $second = Read-Host 'Repeat NEW app manager password' -AsSecureString
    try {
        $value = [Net.NetworkCredential]::new('manager',$first).Password
        if ($first.Length -lt 14 -or $first.Length -gt 128 -or [string]::IsNullOrWhiteSpace($value) -or
            $value -ceq $db.Password -or !$value.Equals([Net.NetworkCredential]::new('manager',$second).Password)) {
            throw 'Check password length, uniqueness and confirmation.'
        }
        $kdf = [Security.Cryptography.Rfc2898DeriveBytes]::new($value,16,600000,[Security.Cryptography.HashAlgorithmName]::SHA256)
        try { return [Convert]::ToBase64String($kdf.Salt) + ':' + [Convert]::ToBase64String($kdf.GetBytes(32)) }
        finally { $kdf.Dispose() }
    } finally { $first.Dispose(); $second.Dispose() }
}

Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$secret = Read-Host 'MySQL intake_prod password (input hidden)' -AsSecureString
try {
    if (!$secret.Length) { throw 'Password required.' }
    $db = [Net.NetworkCredential]::new('intake_prod',$secret)
    $count = Invoke-ProdSql "SELECT (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()) WHERE DATABASE()='institutional_prod' AND SUBSTRING_INDEX(CURRENT_USER(),'@',1)='intake_prod' AND @@port=3306;"
    if ("$count" -notmatch '^\d+$') { throw 'Unexpected DB identity.' }
    Write-Host "Connected to institutional_prod. Tables: $count"
    if ($count -eq '0') {
        $hash = New-ManagerHash
        if (!(Test-Path $keyPath)) {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try {
                $rng.GetBytes($bytes)
                $sealed = [Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope)
                $stream = [IO.File]::Open($keyPath,'CreateNew','Write')
                try { $stream.Write($sealed,0,$sealed.Length) } finally { $stream.Dispose() }
            } finally { $rng.Dispose(); [Array]::Clear($bytes,0,32) }
        }
        Write-Host 'Initializing empty database without a web listener...'
        try {
            $env:SPRING_DATASOURCE_PASSWORD = $db.Password
            & $java @boot '--spring.main.web-application-type=none'
            if ($LASTEXITCODE -ne 0) { throw 'Migration failed. Inspect DB before retrying.' }
        } finally { Remove-Item Env:SPRING_DATASOURCE_PASSWORD -ErrorAction SilentlyContinue }
        Invoke-ProdSql "UPDATE staff_account SET enabled=(username='manager'), password_hash=IF(username='manager','$hash',password_hash), revision=revision+1 WHERE username IN ('manager','operator','uploader') AND revision=1;"
    }
    if (!(Test-Path $keyPath)) { throw 'Existing database without its mail key. Review before starting.' }
    $ready = Invoke-ProdSql "SELECT COUNT(*) FROM staff_account WHERE enabled=1 AND username='manager' AND account_role='manager' AND revision>1 AND NOT EXISTS (SELECT 1 FROM staff_account WHERE enabled=1 AND username IN ('operator','uploader'));"
    if ($ready -ne '1') { throw 'Check production staff accounts before starting.' }
    $key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyPath),$null,$scope)
    try { $env:NAMDO_MAIL_KEY = [Convert]::ToBase64String($key) } finally { [Array]::Clear($key,0,$key.Length) }
    $env:SPRING_DATASOURCE_PASSWORD = $db.Password
    Write-Host 'Local production candidate: http://127.0.0.1:8187/'
    $version = Invoke-ProdSql "SELECT IF(success=1,version,'failed') FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1;"
    if ($version -ne '20') { throw 'Unexpected schema version. Review migration and backup first.' }
    & $java @boot '--spring.flyway.enabled=false'
    if ($LASTEXITCODE -ne 0) { throw 'Application failed.' }
} finally {
    Remove-Item Env:SPRING_DATASOURCE_PASSWORD,Env:NAMDO_MAIL_KEY -ErrorAction SilentlyContinue
    $db = $null
    $secret.Dispose()
}

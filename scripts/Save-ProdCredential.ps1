$ErrorActionPreference = 'Stop'
$dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'NamdoProdOps'
$file = Join-Path $dir 'mysql.dpapi'
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
if (Test-Path $file) { throw 'Credential exists. Rotate it separately.' }
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$secret = Read-Host 'MySQL intake_prod password for Windows automation (hidden)' -AsSecureString
try {
    if (!$secret.Length) { throw 'Password required.' }
    $env:MYSQL_PWD = [Net.NetworkCredential]::new('intake_prod',$secret).Password
    $check = "SELECT COUNT(*) FROM flyway_schema_history WHERE version='20' AND success=1 AND DATABASE()='institutional_prod' AND SUBSTRING_INDEX(CURRENT_USER(),'@',1)='intake_prod';" |
        & $mysql --no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --database=institutional_prod --user=intake_prod --batch --skip-column-names --connect-timeout=5
    if ($LASTEXITCODE -ne 0 -or $check -ne '1') { throw 'Database check failed. Nothing saved.' }
    $bytes = [Text.Encoding]::Unicode.GetBytes($env:MYSQL_PWD)
    try {
        $sealed = [Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope)
        $checkBytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed,$null,$scope)
        try {
            if (!$env:MYSQL_PWD.Equals([Text.Encoding]::Unicode.GetString($checkBytes))) { throw 'Credential verification failed.' }
        } finally { [Array]::Clear($checkBytes,0,$checkBytes.Length) }
    } finally { [Array]::Clear($bytes,0,$bytes.Length) }
    $temp = "$file.$([guid]::NewGuid()).tmp"
    [IO.File]::WriteAllBytes($temp,$sealed)
    [IO.File]::Move($temp,$file)
    Write-Host 'Credential saved. Keep this window open until Server ready.'
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
    $secret.Dispose()
}

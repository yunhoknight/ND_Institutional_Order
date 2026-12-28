$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath 'C:\NamdoServer\test'
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
$java = Join-Path ([Environment]::GetEnvironmentVariable('JAVA_HOME','Machine')) 'bin\java.exe'
foreach ($file in @($java, $mysql, '.\app.jar')) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file: $file" }
}
if (Get-ChildItem Env: | Where-Object Name -Match '^SPRING_(APPLICATION_JSON|CONFIG_|FLYWAY_|DATASOURCE_|PROFILES_)') {
    throw 'Conflicting Spring environment settings. Use a clean console.'
}
$secret = Read-Host 'MySQL intake_test password (input hidden)' -AsSecureString
try {
    if (!$secret.Length) { throw 'Password required.' }
    $credential = [Net.NetworkCredential]::new('intake_test', $secret)
    try {
        $env:MYSQL_PWD = $credential.Password
        & $mysql --no-defaults --no-login-paths --protocol=TCP --host=127.0.0.1 --port=3306 --user=intake_test --database=institutional_test --connect-timeout=5 --execute='SELECT CURRENT_USER(), DATABASE(), @@port, VERSION()'
        if ($LASTEXITCODE -ne 0) { throw 'MySQL CLI check failed. Spring Boot was not launched.' }
    } finally {
        Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
    }
    $env:SPRING_DATASOURCE_PASSWORD = $credential.Password
    & $java -jar '.\app.jar' '--spring.profiles.active=mysql' '--server.address=127.0.0.1' '--server.port=8188' '--spring.datasource.url=jdbc:mysql://127.0.0.1:3306/institutional_test?connectionTimeZone=UTC' '--spring.datasource.username=intake_test'
    if ($LASTEXITCODE -ne 0) { throw "Spring Boot exited with code $LASTEXITCODE" }
} finally {
    Remove-Item Env:SPRING_DATASOURCE_PASSWORD -ErrorAction SilentlyContinue
    $credential = $null
    $secret.Dispose()
}

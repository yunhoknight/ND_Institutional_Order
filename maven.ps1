$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot '.tools/apache-maven-3.9.9/bin/mvn.cmd'
if (!(Test-Path $exe)) {
  $dir = Join-Path $PSScriptRoot '.tools'
  New-Item -Force -ItemType Directory $dir | Out-Null
  $zip = Join-Path $dir 'maven.zip'
  $url = 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.9/apache-maven-3.9.9-bin.zip'
  curl.exe -fsSL $url -o $zip
  $hash = (Invoke-RestMethod "$url.sha512").Trim()
  if ((Get-FileHash $zip -Algorithm SHA512).Hash -ne $hash) { throw 'Maven checksum mismatch' }
  Expand-Archive $zip $dir -Force
}
& $exe @args
exit $LASTEXITCODE
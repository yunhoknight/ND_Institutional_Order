# Use a supplied deployment key or load a per-user, DPAPI-protected local demo key.
function Initialize-DemoMailKey {
  if ($env:NAMDO_MAIL_KEY) { return }
  Add-Type -AssemblyName System.Security
  $keyDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'NamdoInstitutionalOrders'
  [IO.Directory]::CreateDirectory($keyDir) | Out-Null
  $keyPath = Join-Path $keyDir 'demo-mail-key.dpapi'
  $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
  if (![IO.File]::Exists($keyPath)) {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $tmpPath = Join-Path $keyDir ([guid]::NewGuid().ToString('N') + '.tmp')
    try {
      $rng.GetBytes($bytes)
      $protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
      [IO.File]::WriteAllBytes($tmpPath, $protected)
      try { [IO.File]::Move($tmpPath, $keyPath) }
      catch [IO.IOException] { if (![IO.File]::Exists($keyPath)) { throw } }
    } finally {
      $rng.Dispose()
      [Array]::Clear($bytes, 0, $bytes.Length)
      if ([IO.File]::Exists($tmpPath)) { [IO.File]::Delete($tmpPath) }
    }
  }
  $key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyPath), $null, $scope)
  try { $env:NAMDO_MAIL_KEY = [Convert]::ToBase64String($key) }
  finally { [Array]::Clear($key, 0, $key.Length) }
}

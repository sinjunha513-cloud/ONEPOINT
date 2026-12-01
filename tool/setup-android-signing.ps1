param([string]$JavaHome = '')
$ErrorActionPreference = 'Stop'
$signingWorkspace = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$signingProperties = Join-Path $signingWorkspace 'android/key.properties'
$signingKeystore = Join-Path $signingWorkspace 'android/keystores/onepoint-upload.p12'
if ((Test-Path -LiteralPath $signingProperties) -or (Test-Path -LiteralPath $signingKeystore)) {
  if ((Test-Path -LiteralPath $signingProperties) -and (Test-Path -LiteralPath $signingKeystore)) { Write-Output 'Existing upload signing is preserved.'; exit 0 }
  throw 'Only part of the signing setup exists. Restore its matching backup; do not replace the upload key.'
}
if (-not $JavaHome) { $JavaHome = $env:JAVA_HOME }
if (-not $JavaHome) {
  try {
    $flutterJavaConfig = & flutter config --machine
    if ($LASTEXITCODE -eq 0) { $JavaHome = ($flutterJavaConfig | ConvertFrom-Json).'jdk-dir' }
  } catch { }
}
$signingKeytool = if ($JavaHome) { Join-Path $JavaHome 'bin/keytool.exe' } else { (Get-Command keytool -ErrorAction Stop).Source }
if (-not (Test-Path -LiteralPath $signingKeytool)) { throw 'A JDK with keytool is required.' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $signingKeystore) | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $signingWorkspace '.dart_tool') | Out-Null
$signingRandom = New-Object byte[] 32
$signingGenerator = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $signingGenerator.GetBytes($signingRandom) } finally { $signingGenerator.Dispose() }
$signingPassword = [Convert]::ToBase64String($signingRandom).Replace('+','-').Replace('/','_').TrimEnd('=')
$priorSigningPassword = $env:ONEPOINT_UPLOAD_KEY_PASSWORD
try {
  $env:ONEPOINT_UPLOAD_KEY_PASSWORD = $signingPassword
  $signingText = "storePassword=$signingPassword`nkeyPassword=$signingPassword`nkeyAlias=onepoint-upload`nstoreFile=../keystores/onepoint-upload.p12`n"
  [IO.File]::WriteAllText($signingProperties,$signingText,(New-Object System.Text.UTF8Encoding($false)))
  $signingPriorAction = $ErrorActionPreference
  try {
    $ErrorActionPreference = 'Continue'
    & $signingKeytool -genkeypair -keystore $signingKeystore -storetype PKCS12 -alias onepoint-upload -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=ONEPOINT Upload,OU=ONEPOINT,O=Seo and Junny,C=KR' -storepass:env ONEPOINT_UPLOAD_KEY_PASSWORD -keypass:env ONEPOINT_UPLOAD_KEY_PASSWORD *> (Join-Path $signingWorkspace '.dart_tool/android-keytool.log')
    $signingExit = $LASTEXITCODE
  } finally { $ErrorActionPreference = $signingPriorAction }
  if ($signingExit -ne 0) { throw 'Upload key creation failed. Preserve the keystore and key.properties together for recovery.' }
} finally {
  $env:ONEPOINT_UPLOAD_KEY_PASSWORD = $priorSigningPassword
  $signingPassword = $null
}
Write-Output 'Upload signing created. Back up android/key.properties and android/keystores/onepoint-upload.p12 together in private storage.'

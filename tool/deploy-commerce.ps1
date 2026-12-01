param(
  [ValidateSet('payments','payouts')][string]$Kind = 'payments',
  [ValidateSet('test','live')][string]$Mode = 'test',
  [string]$ClientKey = '',
  [switch]$Activate,
  [switch]$PlanOnly
)
$ErrorActionPreference = 'Stop'
$workspaceRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$stage = [IO.Path]::GetFullPath((Join-Path $workspaceRoot ".dart_tool/$Kind-deploy"))
if (-not $stage.StartsWith($workspaceRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid staging directory.' }
$priorDebug = $env:DEBUG
$priorTimeout = $env:FUNCTIONS_DISCOVERY_TIMEOUT
Push-Location $workspaceRoot
try {
  $env:DEBUG = $null
  $env:FIREBASE_CLI_DISABLE_UPDATE_CHECK = 'true'
  $env:FUNCTIONS_DISCOVERY_TIMEOUT = '120'
  $policy = Get-Content config/commerce-policy.json -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($Activate -and $Mode -eq 'live' -and ($policy.status -ne 'approved' -or $policy.approvalRequired -ne $false)) { throw 'Review and approve the commerce policy before live activation.' }
  & node tool/generate-public-policies.mjs --check
  if ($LASTEXITCODE -ne 0) { throw 'Public policies must match the reviewed configuration.' }
  if ($Activate -and $Mode -eq 'live') {
    $published = (Invoke-WebRequest -UseBasicParsing -Uri 'https://onlyonepoint-lesson.web.app/refund.html').Content
    $marker = 'name="onepoint-commerce-policy" content="' + $policy.version + '"'
    if (-not $published.Contains($marker)) { throw 'Publish the approved customer policy before activating live commerce.' }
  }
  if ($Kind -eq 'payments' -and -not $PlanOnly -and $ClientKey -notmatch "^${Mode}_(ck|gck)_[A-Za-z0-9_-]+$") { throw 'A matching public client key is required. Never pass a secret key as ClientKey.' }
  & npm run build --prefix functions
  if ($LASTEXITCODE -ne 0) { throw 'Function compilation failed.' }
  New-Item -ItemType Directory -Force -Path "$stage/functions" | Out-Null
  Copy-Item -LiteralPath 'functions/lib','functions/src' -Destination "$stage/functions" -Recurse -Force
  Copy-Item -LiteralPath 'functions/package.json','functions/package-lock.json','functions/tsconfig.json' -Destination "$stage/functions" -Force
  if (-not (Test-Path -LiteralPath "$stage/functions/node_modules")) { New-Item -ItemType Junction -Path "$stage/functions/node_modules" -Target (Join-Path $workspaceRoot 'functions/node_modules') | Out-Null }
  $encoding = New-Object System.Text.UTF8Encoding($false)
  $package = Get-Content functions/package.json -Raw | ConvertFrom-Json
  $package.main = "lib/src/${Kind}_index.js"
  # The payout entry point is singular; payment exports are deliberately curated.
  if ($Kind -eq 'payouts') { $package.main = 'lib/src/payout_index.js' }
  [IO.File]::WriteAllText("$stage/functions/package.json", ($package | ConvertTo-Json -Depth 30), $encoding)
  $active = if ($Activate) { 'true' } else { 'false' }
  $config = if ($Kind -eq 'payments') { "PAYMENT_PREPARATION_ENABLED=$active`nPAYMENT_GATEWAY_MODE=toss-$Mode`nLIVE_PAYMENTS_ENABLED=$active`nTOSS_PAYMENT_CLIENT_KEY=$ClientKey`nCHECKOUT_BASE_URL=https://onlyonepoint-lesson.web.app`nPLATFORM_FEE_BPS=1200`n" } else { "PAYOUT_GATEWAY_MODE=$Mode`nPAYOUTS_ENABLED=$active`n" }
  [IO.File]::WriteAllText("$stage/functions/.env.onlyonepoint-lesson", $config, $encoding)
  [IO.File]::WriteAllText("$stage/firebase.json", (@{functions=@{source='functions';codebase='default';ignore=@('node_modules','.git','*.log')}} | ConvertTo-Json -Depth 10), $encoding)
  $entry = if ($Kind -eq 'payments') { 'payments_index' } else { 'payout_index' }
  $targets = & node -e "process.stdout.write(Object.keys(require('./functions/lib/src/$entry.js')).map(n=>'functions:'+n).join(','))"
  if ($LASTEXITCODE -ne 0 -or -not $targets) { throw 'Could not enumerate functions.' }
  if ($PlanOnly) { Write-Output "Validated $Kind deployment package ($Mode); no deployment or activation performed."; Write-Output $targets; return }
  # Register secrets beforehand through the CLI's secure prompt. Explicit targets
  # preserve existing platform handlers; deployment never changes feature flags.
  & './security-tests/node_modules/.bin/firebase.cmd' deploy --config "$stage/firebase.json" --project onlyonepoint-lesson --only $targets --non-interactive --force
  if ($LASTEXITCODE -ne 0) { throw 'Commerce deployment failed. Check Secret Manager setup; do not paste keys into chat.' }
} finally {
  $env:DEBUG = $priorDebug
  $env:FUNCTIONS_DISCOVERY_TIMEOUT = $priorTimeout
  Pop-Location
}

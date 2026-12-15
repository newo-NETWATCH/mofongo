<#
Mofongo go-live: push the current working tree live to AWS (project mofongo, us-east-2).

Runs, in order:
  1. Commit the repo          git add -A + git commit  (-Push also pushes to origin)
  2. Build Lambda packages    build-matcher.ps1 + build-api.ps1 -> build/matcher, build/api
  3. terraform apply          infra/envs/dev  (shows a plan and asks before applying)
  4. Build + publish the web  npm run build -> s3 sync to the site bucket -> CloudFront invalidation

The site bucket and CloudFront distribution id are read from terraform outputs
(web_bucket_name / web_distribution_id), never hardcoded, so they follow the stack.

Prerequisites (already true on a working dev machine):
  - Signed in:          aws login --profile mofongo            (12h session)
  - Local, git-ignored: infra/envs/dev/terraform.tfvars, infra/envs/dev/backend.hcl, web/.env.production
  - Installed:          terraform, aws CLI, node/npm, python    (adds the default Windows Node dir
                        to PATH for this run if 'node' is not found; python builds the API package)

Examples:
  ./scripts/deploy.ps1 -Message "web: polish report screen"     # full go-live (commit + apply + web)
  ./scripts/deploy.ps1 -Message "infra: add output" -Push       # also push the commit to origin
  ./scripts/deploy.ps1 -SkipCommit -SkipInfra                   # just rebuild + republish the web
  ./scripts/deploy.ps1 -Message "..." -AutoApprove              # skip the interactive apply prompt
#>
param(
    [string]$Message,
    [switch]$SkipCommit,
    [switch]$Push,
    [switch]$SkipInfra,
    [switch]$SkipWeb,
    [switch]$AutoApprove,
    [string]$AwsProfile = 'mofongo',
    [string]$AwsRegion  = 'us-east-2'
)

$ErrorActionPreference = 'Stop'

$root   = Split-Path -Parent $PSScriptRoot
$tfDir  = Join-Path $root 'infra/envs/dev'
$webDir = Join-Path $root 'web'
$script:step = 0
function Write-Step($msg) { $script:step++; Write-Host "`n=== [$script:step] $msg ===" -ForegroundColor Cyan }

# --- Preflight -------------------------------------------------------------
if (-not $SkipCommit -and [string]::IsNullOrWhiteSpace($Message)) {
    throw "A commit message is required. Pass -Message '...', or -SkipCommit to deploy the current HEAD."
}

Write-Step 'Preflight: AWS sign-in'
aws sts get-caller-identity --profile $AwsProfile --region $AwsRegion --output text | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Not signed in. Run:  aws login --profile $AwsProfile" }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    $nodeDir = 'C:\Program Files\nodejs'
    if (Test-Path $nodeDir) { $env:PATH = "$nodeDir;$env:PATH" }
}

# --- 1. Commit -------------------------------------------------------------
if ($SkipCommit) {
    Write-Step 'Commit: skipped (-SkipCommit)'
} else {
    Write-Step 'Commit the repo'
    git -C $root add -A
    if ($LASTEXITCODE -ne 0) { throw 'git add failed' }
    if ([string]::IsNullOrWhiteSpace((git -C $root status --porcelain))) {
        Write-Host 'Nothing to commit; working tree clean.'
    } else {
        git -C $root commit -m $Message
        if ($LASTEXITCODE -ne 0) { throw 'git commit failed' }
        if ($Push) {
            git -C $root push
            if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
        }
    }
}

# --- 2. Build Lambda packages ----------------------------------------------
# terraform apply zips build/api and build/matcher as they are on disk, so stage fresh code first
# or a backend change will not ship (the function keeps its old source_code_hash). -SkipInfra
# skips this too, since without an apply nothing would pick the packages up.
if ($SkipInfra) {
    Write-Step 'Build Lambda packages: skipped (-SkipInfra)'
} else {
    Write-Step 'Build Lambda packages (matcher + api)'
    if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
        throw 'python is required to build the API Lambda package (build-api.ps1 runs pip).'
    }
    & (Join-Path $PSScriptRoot 'build-matcher.ps1')
    & (Join-Path $PSScriptRoot 'build-api.ps1')
}

# --- Terraform init (needed to apply and to read the web outputs) ----------
if (-not ($SkipInfra -and $SkipWeb)) {
    Write-Step 'Terraform init'
    $initArgs = @('-input=false')
    if (Test-Path (Join-Path $tfDir 'backend.hcl')) { $initArgs += '-backend-config=backend.hcl' }
    terraform -chdir=$tfDir init @initArgs
    if ($LASTEXITCODE -ne 0) { throw 'terraform init failed' }
}

# --- 3. Terraform apply ----------------------------------------------------
if ($SkipInfra) {
    Write-Step 'Terraform apply: skipped (-SkipInfra)'
} else {
    Write-Step 'Terraform plan'
    terraform -chdir=$tfDir plan -input=false -out=tfplan
    if ($LASTEXITCODE -ne 0) { throw 'terraform plan failed' }

    if (-not $AutoApprove) {
        $answer = Read-Host 'Apply this plan? Type "yes" to continue'
        if ($answer -ne 'yes') {
            Remove-Item (Join-Path $tfDir 'tfplan') -Force -ErrorAction SilentlyContinue
            throw 'Aborted at the apply confirmation.'
        }
    }

    Write-Step 'Terraform apply'
    terraform -chdir=$tfDir apply -input=false tfplan
    $applyExit = $LASTEXITCODE
    Remove-Item (Join-Path $tfDir 'tfplan') -Force -ErrorAction SilentlyContinue
    if ($applyExit -ne 0) { throw 'terraform apply failed' }
}

# --- 4. Build + publish the web -------------------------------------------
if ($SkipWeb) {
    Write-Step 'Web publish: skipped (-SkipWeb)'
} else {
    Write-Step 'Read web targets from terraform outputs'
    $bucket = (terraform -chdir=$tfDir output -raw web_bucket_name).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($bucket)) { throw 'Could not read web_bucket_name output' }
    $dist = (terraform -chdir=$tfDir output -raw web_distribution_id).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($dist)) { throw 'Could not read web_distribution_id output' }
    Write-Host "Bucket: $bucket   Distribution: $dist"

    Write-Step 'Build the web app (production config from web/.env.production)'
    Push-Location $webDir
    try {
        if (-not (Test-Path 'node_modules')) {
            if (Test-Path 'package-lock.json') { npm ci } else { npm install }
            if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'web build failed (is web/.env.production present?)' }
    } finally {
        Pop-Location
    }

    Write-Step 'Sync build to S3 (--delete removes stale assets)'
    aws s3 sync (Join-Path $webDir 'dist') "s3://$bucket" --delete --profile $AwsProfile --region $AwsRegion
    if ($LASTEXITCODE -ne 0) { throw 's3 sync failed' }

    Write-Step 'Invalidate CloudFront'
    aws cloudfront create-invalidation --distribution-id $dist --paths '/*' --profile $AwsProfile --region $AwsRegion --output text | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'cloudfront invalidation failed' }

    $url = (terraform -chdir=$tfDir output -raw web_url).Trim()
    Write-Host "`nLive: $url" -ForegroundColor Green
}

Write-Step 'Done'

$ErrorActionPreference = "Stop"

$repositoryRoot = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($repositoryRoot)) {
  throw "Run this script from inside the Git repository."
}
Set-Location $repositoryRoot

$branch = git branch --show-current
if ($LASTEXITCODE -ne 0 -or $branch -ne "main") {
  throw "This script only pushes the main branch. Current branch: $branch"
}

$remoteUrl = git remote get-url origin
if ($LASTEXITCODE -ne 0 -or $remoteUrl -notmatch "^https://github\.com/") {
  throw "The origin remote must use an https://github.com/ URL."
}

$username = Read-Host "GitHub username"
if ([string]::IsNullOrWhiteSpace($username)) {
  throw "A GitHub username is required."
}

$secureToken = Read-Host "GitHub Personal Access Token (hidden)" -AsSecureString
if ($secureToken.Length -eq 0) {
  throw "A GitHub token is required."
}

$askPassId = [Guid]::NewGuid().ToString("N")
$askPassScript = Join-Path $env:TEMP "git-askpass-$askPassId.ps1"
$askPassCommand = Join-Path $env:TEMP "git-askpass-$askPassId.cmd"
$secureTokenPointer = [IntPtr]::Zero
$previousAskPass = $env:GIT_ASKPASS
$previousTerminalPrompt = $env:GIT_TERMINAL_PROMPT

try {
  $secureTokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
  $env:GIT_PUSH_USERNAME = $username
  $env:GIT_PUSH_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secureTokenPointer)

  @'
param([string]$Prompt)
if ($Prompt -match "(?i)username") {
  [Console]::WriteLine($env:GIT_PUSH_USERNAME)
  exit 0
}
if ($Prompt -match "(?i)password") {
  [Console]::WriteLine($env:GIT_PUSH_TOKEN)
  exit 0
}
exit 1
'@ | Set-Content -LiteralPath $askPassScript -Encoding ASCII

  "@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$askPassScript`" %*`r`n" |
    Set-Content -LiteralPath $askPassCommand -Encoding ASCII

  $env:GIT_ASKPASS = $askPassCommand
  $env:GIT_TERMINAL_PROMPT = "0"

  $localCommit = git rev-parse refs/heads/main
  if ($LASTEXITCODE -ne 0) {
    throw "Could not read the local main commit."
  }
  $workingTree = git status --porcelain
  if ($LASTEXITCODE -ne 0) {
    throw "Could not check the working tree."
  }
  if ($workingTree) {
    throw "There are uncommitted changes. Commit them before running this script."
  }
  $remoteMain = git -c credential.helper= ls-remote --heads origin main
  if ($LASTEXITCODE -ne 0) {
    throw "Could not read origin/main. Check the remote URL and token access."
  }
  $remoteCommit = if ($remoteMain) { ($remoteMain -split "\s+")[0] } else { "" }
  if ($remoteCommit -eq $localCommit) {
    Write-Host "Nothing to push: origin/main already has the local main commit."
    return
  }

  git -c credential.helper= push origin main
  if ($LASTEXITCODE -ne 0) {
    throw "git push failed. Check the token's repository access and Contents: Read and write permission."
  }

  $remoteMain = git -c credential.helper= ls-remote --heads origin main
  if ($LASTEXITCODE -ne 0) {
    throw "Push completed, but could not verify origin/main."
  }
  $remoteCommit = if ($remoteMain) { ($remoteMain -split "\s+")[0] } else { "" }
  if ($remoteCommit -ne $localCommit) {
    throw "Push completed, but origin/main does not match the local main commit."
  }

  Write-Host "Verified origin/main at $localCommit."
}
finally {
  $env:GIT_ASKPASS = $previousAskPass
  $env:GIT_TERMINAL_PROMPT = $previousTerminalPrompt
  Remove-Item Env:GIT_PUSH_USERNAME -ErrorAction SilentlyContinue
  Remove-Item Env:GIT_PUSH_TOKEN -ErrorAction SilentlyContinue
  if ($secureTokenPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secureTokenPointer)
  }
  if ($secureToken) {
    $secureToken.Dispose()
  }
  Remove-Item -LiteralPath $askPassScript, $askPassCommand -Force -ErrorAction SilentlyContinue
}

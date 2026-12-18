param(
  [Parameter(Mandatory=$true)][string]$Fixture,
  [Parameter(Mandatory=$true)][int]$MergeRequest,
  [switch]$Initialize
)
$ErrorActionPreference='Stop'
$directory=Join-Path $env:LOCALAPPDATA 'Pandora\NonProd'
$credential=Join-Path $directory 'gitlab-read-api.dpapi'
if($Initialize){
  if(Test-Path -LiteralPath $credential){throw 'Isolated credential already exists; no credential was overwritten.'}
  $secret=Read-Host 'Enter the project service account read_api token (input hidden)' -AsSecureString
  if($secret.Length -eq 0){throw 'Empty credential'}
  New-Item -ItemType Directory -Force -Path $directory | Out-Null
  ConvertFrom-SecureString $secret | Set-Content -LiteralPath $credential
}
if(-not(Test-Path -LiteralPath $credential)){throw 'Initialize the isolated credential first'}
try{
  $protected=Get-Content -LiteralPath $credential -Raw | ConvertTo-SecureString
  $env:PANDORA_GITLAB_REHEARSAL_TOKEN=[System.Net.NetworkCredential]::new('', $protected).Password
  Push-Location (Split-Path $PSScriptRoot -Parent)
  try{
    node scripts/rehearse-gitlab-collector.mjs observe $Fixture $MergeRequest
    if($LASTEXITCODE -ne 0){throw 'Collector rehearsal failed'}
  }finally{Pop-Location}
}finally{
  Remove-Item Env:PANDORA_GITLAB_REHEARSAL_TOKEN -ErrorAction SilentlyContinue
  $protected=$null
  $secret=$null
}

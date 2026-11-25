# Deploy or update Photographicode on a VPS from this PC (one command).
# Usage: powershell -File deploy\deploy.ps1 -Ip 1.2.3.4 [-Domain menu.example.com] [-User ubuntu]
# Needs the server created with the public key ~/.ssh/photographicode_ed25519.pub.
param([Parameter(Mandatory)][string]$Ip, [string]$Domain = '', [string]$User = 'root')
$ErrorActionPreference = 'Stop'
$key = "$env:USERPROFILE\.ssh\photographicode_ed25519"
$root = Split-Path $PSScriptRoot -Parent
$tgz = Join-Path $env:TEMP 'photographicode.tgz'
$ssh = @('-i', $key, '-o', 'StrictHostKeyChecking=accept-new')

Write-Host "==> Packing app"
tar -czf $tgz -C $root server.mjs seed.mjs package.json package-lock.json public deploy
if ($LASTEXITCODE) { throw 'tar failed' }

Write-Host "==> Uploading to $User@$Ip"
scp @ssh $tgz "${User}@${Ip}:/tmp/photographicode.tgz"
if ($LASTEXITCODE) { throw 'upload failed' }

Write-Host "==> Installing (first run takes 2-4 minutes)"
ssh @ssh "${User}@${Ip}" "sudo mkdir -p /opt/photographicode && sudo tar -xzf /tmp/photographicode.tgz -C /opt/photographicode && sudo bash /opt/photographicode/deploy/setup.sh $Domain"
if ($LASTEXITCODE) { throw 'setup failed' }

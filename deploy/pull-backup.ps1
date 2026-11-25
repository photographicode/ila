# Pull the latest server backups to this PC (one command).
# Usage: powershell -File deploy\pull-backup.ps1 -Ip 1.2.3.4 [-User root] [-Out "$env:USERPROFILE\Documents\ila-backups"]
# Copies /var/backups/photographicode (nightly DB + uploads, kept 14 days) into a dated folder.
param(
  [Parameter(Mandatory)][string]$Ip,
  [string]$User = 'root',
  [string]$Out = "$env:USERPROFILE\Documents\ila-backups"
)
$ErrorActionPreference = 'Stop'
$key = "$env:USERPROFILE\.ssh\photographicode_ed25519"
$stamp = Get-Date -Format yyyy-MM-dd
$dest = Join-Path $Out $stamp
New-Item -ItemType Directory -Force -Path $dest | Out-Null

Write-Host "==> Pulling backups from $User@$Ip to $dest"
scp -i $key -o StrictHostKeyChecking=accept-new -r "${User}@${Ip}:/var/backups/photographicode/*" $dest
if ($LASTEXITCODE) { throw 'scp failed (check IP/user/key and that backups exist in /var/backups/photographicode)' }
Write-Host "==> Done. Files:"
Get-ChildItem -LiteralPath $dest | Format-Table Name,Length,LastWriteTime -AutoSize

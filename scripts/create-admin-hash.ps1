# US Trend Radar — Admin Password Hash & Session Secret Generator
# Generates PBKDF2-SHA256 password hash + random session secret for Netlify Environment Variables.
# Nothing is written to tracked project files.

param(
    [Parameter(Mandatory = $false)]
    [string]$Password
)

if (-not $Password) {
    $sec = Read-Host "Enter your chosen Admin password" -AsSecureString
    $ptr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    $Password = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($ptr)
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}

$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$salt = New-Object byte[] 16
$rng.GetBytes($salt)

$pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes(
    $Password,
    $salt,
    100000,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256
)
$hashBytes = $pbkdf2.GetBytes(32)

$saltHex = ([System.BitConverter]::ToString($salt) -replace '-', '').ToLowerInvariant()
$hashHex = ([System.BitConverter]::ToString($hashBytes) -replace '-', '').ToLowerInvariant()

$secretBytes = New-Object byte[] 32
$rng.GetBytes($secretBytes)
$sessionSecret = ([System.BitConverter]::ToString($secretBytes) -replace '-', '').ToLowerInvariant()

Write-Host ""
Write-Host "Copy these into Netlify -> Site configuration -> Environment variables:"
Write-Host "ADMIN_PASSWORD_HASH=pbkdf2`$100000`$$saltHex`$$hashHex"
Write-Host "ADMIN_SESSION_SECRET=$sessionSecret"
Write-Host ""

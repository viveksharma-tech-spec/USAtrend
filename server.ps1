# US Trend Radar — Local HTTP Server with Server-Side Admin Auth & CRUD APIs
param([int]$Port = 8080)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# Optional: load untracked local .env file if present (never committed)
$envFile = Join-Path $root ".env"
if (Test-Path $envFile) {
    Get-Content $envFile -Encoding UTF8 | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $idx = $line.IndexOf("=")
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
            if ($k -and -not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }
}

function Get-AuthEnv {
    $email = ([Environment]::GetEnvironmentVariable("ADMIN_EMAIL") + "").Trim()
    $hash = ([Environment]::GetEnvironmentVariable("ADMIN_PASSWORD_HASH") + "").Trim()
    $secret = ([Environment]::GetEnvironmentVariable("ADMIN_SESSION_SECRET") + "").Trim()
    return @{
        Email = $email
        Hash = $hash
        Secret = $secret
        Configured = (-not [string]::IsNullOrWhiteSpace($email) -and -not [string]::IsNullOrWhiteSpace($hash) -and -not [string]::IsNullOrWhiteSpace($secret))
    }
}

function ConvertTo-Base64Url([byte[]]$bytes) {
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function ConvertFrom-Base64Url([string]$b64url) {
    $s = $b64url.Replace('-', '+').Replace('_', '/')
    switch ($s.Length % 4) {
        2 { $s += "==" }
        3 { $s += "=" }
    }
    return [Convert]::FromBase64String($s)
}

function Test-ConstantTimeEqual([byte[]]$a, [byte[]]$b) {
    if ($null -eq $a -or $null -eq $b -or $a.Length -ne $b.Length) { return $false }
    $diff = 0
    for ($i = 0; $i -lt $a.Length; $i++) { $diff = $diff -bor ($a[$i] -bxor $b[$i]) }
    return ($diff -eq 0)
}

function Test-AdminPassword([string]$inputEmail, [string]$inputPassword, $authEnv) {
    if (-not $authEnv.Configured) { return $false }
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $e1 = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($inputEmail.Trim().ToLowerInvariant()))
    $e2 = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($authEnv.Email.Trim().ToLowerInvariant()))
    if (-not (Test-ConstantTimeEqual $e1 $e2)) { return $false }

    $parts = $authEnv.Hash.Split('$')
    if ($parts.Length -eq 4 -and $parts[0] -eq "pbkdf2") {
        $iter = [int]$parts[1]
        $salt = for ($i = 0; $i -lt $parts[2].Length; $i += 2) { [Convert]::ToByte($parts[2].Substring($i, 2), 16) }
        $expected = for ($i = 0; $i -lt $parts[3].Length; $i += 2) { [Convert]::ToByte($parts[3].Substring($i, 2), 16) }
        $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes(
            $inputPassword,
            [byte[]]$salt,
            $iter,
            [System.Security.Cryptography.HashAlgorithmName]::SHA256
        )
        $actual = $pbkdf2.GetBytes($expected.Length)
        return (Test-ConstantTimeEqual $actual ([byte[]]$expected))
    }
    return $false
}

function New-SessionToken([string]$email, [string]$secret) {
    $exp = [DateTimeOffset]::UtcNow.AddHours(8).ToUnixTimeMilliseconds()
    $payloadJson = (@{ email = $email; exp = $exp } | ConvertTo-Json -Compress)
    $payloadB64 = ConvertTo-Base64Url ([System.Text.Encoding]::UTF8.GetBytes($payloadJson))
    $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($secret))
    $sigB64 = ConvertTo-Base64Url ($hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payloadB64)))
    return "$payloadB64.$sigB64"
}

function Test-SessionRequest($request, $authEnv) {
    if (-not $authEnv.Configured) { return $false }
    $cookieHeader = $request.Headers["Cookie"]
    if (-not $cookieHeader) { return $false }
    $token = $null
    foreach ($part in $cookieHeader.Split(';')) {
        $kv = $part.Trim().Split('=', 2)
        if ($kv.Length -eq 2 -and $kv[0].Trim() -eq "ustr_admin_session") {
            $token = [System.Uri]::UnescapeDataString($kv[1].Trim())
            break
        }
    }
    if (-not $token) { return $false }
    $segments = $token.Split('.')
    if ($segments.Length -ne 2) { return $false }

    try {
        $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($authEnv.Secret))
        $expectedSig = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($segments[0]))
        $actualSig = ConvertFrom-Base64Url $segments[1]
        if (-not (Test-ConstantTimeEqual $expectedSig $actualSig)) { return $false }

        $payloadJson = [System.Text.Encoding]::UTF8.GetString((ConvertFrom-Base64Url $segments[0]))
        $payload = $payloadJson | ConvertFrom-Json
        $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        if ([long]$payload.exp -lt $nowMs) { return $false }
        return ($payload.email.ToString().Trim().ToLowerInvariant() -eq $authEnv.Email.Trim().ToLowerInvariant())
    } catch {
        return $false
    }
}

function Send-Json($response, [int]$statusCode, $obj) {
    $json = ($obj | ConvertTo-Json -Depth 12)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $response.StatusCode = $statusCode
    $response.ContentType = "application/json; charset=utf-8"
    $response.Headers["Cache-Control"] = "no-store"
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Read-JsonBody($request) {
    $reader = New-Object System.IO.StreamReader($request.InputStream, [System.Text.Encoding]::UTF8)
    $text = $reader.ReadToEnd()
    $reader.Close()
    if ([string]::IsNullOrWhiteSpace($text)) { return $null }
    return ($text | ConvertFrom-Json)
}

function Invoke-RebuildStatic {
    & (Join-Path $root "build.ps1") | Out-Null
}

$listener = $null
foreach ($tryPort in @($Port, 8081, 8082, 8090)) {
    try {
        $prefix = "http://localhost:$tryPort/"
        $listener = New-Object System.Net.HttpListener
        $listener.Prefixes.Add($prefix)
        $listener.Start()
        Write-Host "US Trend Radar server listening at: $prefix"
        break
    } catch { }
}

if (-not $listener -or -not $listener.IsListening) {
    Write-Error "Could not bind any local HTTP port."
    exit 1
}

$contentTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".webp" = "image/webp"
    ".xml"  = "application/xml; charset=utf-8"
    ".txt"  = "text/plain; charset=utf-8"
    ".md"   = "text/markdown; charset=utf-8"
}

while ($listener.IsListening) {
    try {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response
        $authEnv = Get-AuthEnv
        $isAuthed = Test-SessionRequest $request $authEnv

        $rawPath = [System.Uri]::UnescapeDataString($request.Url.LocalPath.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($rawPath)) { $rawPath = "index.html" }

        # API Endpoints
        if ($rawPath -eq "api/auth/login" -and $request.HttpMethod -eq "POST") {
            if (-not $authEnv.Configured) {
                Send-Json $response 503 @{ error = "Server auth env vars (ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET) are not configured." }
                $response.OutputStream.Close(); continue
            }
            try {
                $body = Read-JsonBody $request
            } catch {
                Send-Json $response 400 @{ error = "Invalid JSON payload." }
                $response.OutputStream.Close(); continue
            }
            if ($body -and (Test-AdminPassword ([string]$body.email) ([string]$body.password) $authEnv)) {
                $token = New-SessionToken $authEnv.Email $authEnv.Secret
                $response.Headers.Add("Set-Cookie", "ustr_admin_session=$([System.Uri]::EscapeDataString($token)); HttpOnly; Path=/; SameSite=Strict; Max-Age=28800")
                Send-Json $response 200 @{ ok = $true; email = $authEnv.Email }
            } else {
                Send-Json $response 401 @{ error = "Invalid email or password." }
            }
            $response.OutputStream.Close(); continue
        }

        if ($rawPath -eq "api/auth/logout" -and $request.HttpMethod -eq "POST") {
            $response.Headers.Add("Set-Cookie", "ustr_admin_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0")
            Send-Json $response 200 @{ ok = $true }
            $response.OutputStream.Close(); continue
        }

        if ($rawPath -eq "api/auth/session") {
            if (-not $isAuthed) {
                Send-Json $response 401 @{ authenticated = $false }
            } else {
                Send-Json $response 200 @{ authenticated = $true; email = $authEnv.Email; persistenceMode = "local-filesystem" }
            }
            $response.OutputStream.Close(); continue
        }

        if ($rawPath -eq "api/admin/content") {
            if (-not $isAuthed) {
                Send-Json $response 401 @{ error = "Authentication required." }
                $response.OutputStream.Close(); continue
            }
            $cfgPath = Join-Path $root "data\site-config.json"
            $artPath = Join-Path $root "data\articles.json"
            $drfPath = Join-Path $root "data\drafts.json"
            $trdPath = Join-Path $root "data\trends.json"
            $tlsPath = Join-Path $root "data\tools.json"

            if ($request.HttpMethod -eq "GET") {
                Send-Json $response 200 @{
                    persistenceMode = "local-filesystem"
                    config = (Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json)
                    articlesData = (Get-Content $artPath -Raw -Encoding UTF8 | ConvertFrom-Json)
                    draftsData = (Get-Content $drfPath -Raw -Encoding UTF8 | ConvertFrom-Json)
                    trendsData = (Get-Content $trdPath -Raw -Encoding UTF8 | ConvertFrom-Json)
                    toolsData = (Get-Content $tlsPath -Raw -Encoding UTF8 | ConvertFrom-Json)
                }
                $response.OutputStream.Close(); continue
            }

            if ($request.HttpMethod -eq "POST") {
                try { $body = Read-JsonBody $request } catch { Send-Json $response 400 @{ error = "Invalid JSON." }; $response.OutputStream.Close(); continue }
                $articlesObj = Get-Content $artPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $draftsObj = Get-Content $drfPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $trendsObj = Get-Content $trdPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $toolsObj = Get-Content $tlsPath -Raw -Encoding UTF8 | ConvertFrom-Json

                $action = $body.action
                if ($action -eq "save-article") {
                    $art = $body.article
                    $slug = ($art.slug + "").ToLowerInvariant()
                    $pub = [bool]$body.publishNow
                    $articlesList = @($articlesObj.articles | Where-Object { $_.slug -ne $slug })
                    $draftsList = @($draftsObj.drafts | Where-Object { $_.slug -ne $slug })
                    $art | Add-Member -NotePropertyName "status" -NotePropertyValue $(if ($pub) { "published" } else { "unpublished" }) -Force
                    if ($pub) { $articlesList = @($art) + $articlesList } else { $draftsList = @($art) + $draftsList }
                    $articlesObj.articles = $articlesList
                    $draftsObj.drafts = $draftsList
                    [System.IO.File]::WriteAllText($artPath, ($articlesObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    [System.IO.File]::WriteAllText($drfPath, ($draftsObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    if (-not $pub) { Remove-Item (Join-Path $root "articles\$slug.html") -Force -ErrorAction SilentlyContinue }
                    Invoke-RebuildStatic
                    Send-Json $response 200 @{ ok = $true; slug = $slug }
                    $response.OutputStream.Close(); continue
                }
                if ($action -eq "publish-article" -or $action -eq "unpublish-article") {
                    $slug = $body.slug + ""
                    $target = @($articlesObj.articles + $draftsObj.drafts | Where-Object { $_.slug -eq $slug }) | Select-Object -First 1
                    if (-not $target) { Send-Json $response 404 @{ error = "Not found" }; $response.OutputStream.Close(); continue }
                    $articlesList = @($articlesObj.articles | Where-Object { $_.slug -ne $slug })
                    $draftsList = @($draftsObj.drafts | Where-Object { $_.slug -ne $slug })
                    $pub = ($action -eq "publish-article")
                    $target | Add-Member -NotePropertyName "status" -NotePropertyValue $(if ($pub) { "published" } else { "unpublished" }) -Force
                    if ($pub) { $articlesList = @($target) + $articlesList } else { $draftsList = @($target) + $draftsList }
                    $articlesObj.articles = $articlesList
                    $draftsObj.drafts = $draftsList
                    [System.IO.File]::WriteAllText($artPath, ($articlesObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    [System.IO.File]::WriteAllText($drfPath, ($draftsObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    if (-not $pub) { Remove-Item (Join-Path $root "articles\$slug.html") -Force -ErrorAction SilentlyContinue }
                    Invoke-RebuildStatic
                    Send-Json $response 200 @{ ok = $true; slug = $slug }
                    $response.OutputStream.Close(); continue
                }
                if ($action -eq "delete-article") {
                    $slug = $body.slug + ""
                    $articlesObj.articles = @($articlesObj.articles | Where-Object { $_.slug -ne $slug })
                    $draftsObj.drafts = @($draftsObj.drafts | Where-Object { $_.slug -ne $slug })
                    [System.IO.File]::WriteAllText($artPath, ($articlesObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    [System.IO.File]::WriteAllText($drfPath, ($draftsObj | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    Remove-Item (Join-Path $root "articles\$slug.html") -Force -ErrorAction SilentlyContinue
                    Invoke-RebuildStatic
                    Send-Json $response 200 @{ ok = $true; slug = $slug }
                    $response.OutputStream.Close(); continue
                }
                if ($action -eq "save-trends") {
                    $body.trends.lastUpdated = (Get-Date).ToString("o")
                    [System.IO.File]::WriteAllText($trdPath, ($body.trends | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    Invoke-RebuildStatic
                    Send-Json $response 200 @{ ok = $true }
                    $response.OutputStream.Close(); continue
                }
                if ($action -eq "save-tools") {
                    $body.tools.lastVerified = (Get-Date).ToString("o")
                    [System.IO.File]::WriteAllText($tlsPath, ($body.tools | ConvertTo-Json -Depth 12), [System.Text.UTF8Encoding]::new($false))
                    Invoke-RebuildStatic
                    Send-Json $response 200 @{ ok = $true }
                    $response.OutputStream.Close(); continue
                }
                Send-Json $response 400 @{ error = "Unknown action" }
                $response.OutputStream.Close(); continue
            }
        }

        if ($rawPath -eq "api/admin/upload" -and $request.HttpMethod -eq "POST") {
            if (-not $isAuthed) {
                Send-Json $response 401 @{ error = "Authentication required." }
                $response.OutputStream.Close(); continue
            }
            try { $body = Read-JsonBody $request } catch { Send-Json $response 400 @{ error = "Invalid JSON." }; $response.OutputStream.Close(); continue }
            $extMap = @{ "image/jpeg" = ".jpg"; "image/png" = ".png"; "image/webp" = ".webp" }
            $ext = $extMap[($body.contentType + "").ToLowerInvariant()]
            if (-not $ext) { Send-Json $response 400 @{ error = "Only JPEG, PNG, and WebP allowed." }; $response.OutputStream.Close(); continue }
            $b64 = ($body.base64Data + "") -replace '^data:[^;]+;base64,', ''
            $bytes = [Convert]::FromBase64String($b64)
            if ($bytes.Length -eq 0 -or $bytes.Length -gt 3145728) { Send-Json $response 400 @{ error = "Invalid image size." }; $response.OutputStream.Close(); continue }
            $baseName = ([System.IO.Path]::GetFileNameWithoutExtension($body.filename + "")).ToLowerInvariant() -replace '[^a-z0-9-]+', '-'
            $baseName = $baseName.Trim('-')
            if (-not $baseName) { $baseName = "featured-image" }
            $safeName = "$baseName-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())$ext"
            $relPath = "assets/images/articles/$safeName"
            [System.IO.File]::WriteAllBytes((Join-Path $root $relPath.Replace('/', '\')), $bytes)
            Send-Json $response 200 @{ ok = $true; path = $relPath }
            $response.OutputStream.Close(); continue
        }

        # Server-Side Protection for /data/drafts.json and /admin/*
        if ($rawPath -eq "data/drafts.json" -and -not $isAuthed) {
            Send-Json $response 401 @{ error = "Unauthorized" }
            $response.OutputStream.Close(); continue
        }

        if ($rawPath -eq "admin" -or $rawPath -eq "admin/") {
            $rawPath = "admin/index.html"
        }

        if ($rawPath -like "admin/*" -and $rawPath -ne "admin/login.html" -and $rawPath -ne "admin/admin.css") {
            if (-not $isAuthed) {
                $response.StatusCode = 302
                $response.RedirectLocation = "/admin/login.html"
                $response.OutputStream.Close(); continue
            }
        }

        if ($rawPath -eq "admin/login.html" -and $isAuthed) {
            $response.StatusCode = 302
            $response.RedirectLocation = "/admin/index.html"
            $response.OutputStream.Close(); continue
        }

        $localPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $rawPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar)))
        if (-not $localPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
            $response.StatusCode = 403
            $response.OutputStream.Close(); continue
        }

        if (-not [System.IO.File]::Exists($localPath) -and $rawPath -like "articles/*") {
            $fallback = Join-Path $root "article.html"
            if ([System.IO.File]::Exists($fallback)) { $localPath = $fallback }
        }

        if ([System.IO.File]::Exists($localPath)) {
            $ext = [System.IO.Path]::GetExtension($localPath).ToLower()
            $response.ContentType = if ($contentTypes.ContainsKey($ext)) { $contentTypes[$ext] } else { "application/octet-stream" }
            $bytes = [System.IO.File]::ReadAllBytes($localPath)
            $response.ContentLength64 = $bytes.Length
            $response.StatusCode = 200
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $notFoundPath = Join-Path $root "404.html"
            $response.StatusCode = 404
            if ([System.IO.File]::Exists($notFoundPath)) {
                $response.ContentType = "text/html; charset=utf-8"
                $bytes = [System.IO.File]::ReadAllBytes($notFoundPath)
                $response.ContentLength64 = $bytes.Length
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
            }
        }
        $response.OutputStream.Close()
    } catch {
        # ignore client disconnects
    }
}

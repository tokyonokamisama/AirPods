# SoundArchive - zero-dependency static server for Windows (PowerShell 5.1+, built into Windows 10/11).
# Used automatically by start-windows.bat when Node.js is not installed.
#   powershell -ExecutionPolicy Bypass -File tools\serve.ps1 -Root dist -Port 4173
# Serves files only (GET/HEAD). Listens on localhost only. No upload endpoint, no logging of content.
param(
  [string]$Root = "dist",
  [int]$Port = 4173
)
$ErrorActionPreference = "Stop"
$rootPath = (Resolve-Path $Root).Path
if (-not (Test-Path (Join-Path $rootPath "index.html"))) {
  Write-Host "dist\index.html not found." -ForegroundColor Red
  exit 1
}
$types = @{
  ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"; ".mjs" = "text/javascript; charset=utf-8";
  ".css" = "text/css; charset=utf-8"; ".json" = "application/json; charset=utf-8"; ".webmanifest" = "application/manifest+json";
  ".svg" = "image/svg+xml"; ".png" = "image/png"; ".jpg" = "image/jpeg"; ".ico" = "image/x-icon"; ".txt" = "text/plain; charset=utf-8"
}
$csp = "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'; frame-ancestors 'none'"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host ""
Write-Host "  SoundArchive is running - all data stays in your browser" -ForegroundColor Cyan
Write-Host "  Open: http://localhost:$Port/"
Write-Host "  Press Ctrl+C to stop"
Write-Host ""
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response
    try {
      if ($req.HttpMethod -ne "GET" -and $req.HttpMethod -ne "HEAD") { $res.StatusCode = 405; $res.Close(); continue }
      $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ($path.EndsWith("/")) { $path += "index.html" }
      $file = [System.IO.Path]::GetFullPath((Join-Path $rootPath $path.TrimStart("/")))
      if (-not $file.StartsWith($rootPath)) { $res.StatusCode = 403; $res.Close(); continue }
      if (-not (Test-Path $file -PathType Leaf)) { $res.StatusCode = 404; $res.Close(); continue }
      $ext = [System.IO.Path]::GetExtension($file).ToLower()
      $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { "application/octet-stream" }
      $res.Headers.Add("Content-Security-Policy", $csp)
      $res.Headers.Add("X-Content-Type-Options", "nosniff")
      $res.Headers.Add("Referrer-Policy", "no-referrer")
      $res.Headers.Add("Cache-Control", "no-cache")
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $res.ContentLength64 = $bytes.Length
      if ($req.HttpMethod -eq "GET") { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    } catch {
      $res.StatusCode = 500
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}

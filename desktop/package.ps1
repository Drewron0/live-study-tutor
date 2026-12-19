$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
if ((node -p "process.arch") -ne "x64") { throw "Gunakan Node.js Windows x64." }
npm.cmd run build
if ($LASTEXITCODE) { throw "Build web gagal." }
$version = "1.0.4402.50"
$sdk = Join-Path $env:LOCALAPPDATA "LiveTutorBuild\WebView2-$version"
if (!(Test-Path "$sdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll")) {
    $archive = "$sdk.zip"
    New-Item (Split-Path $sdk) -ItemType Directory -Force | Out-Null
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $archive -UseBasicParsing
    New-Item $sdk -ItemType Directory -Force | Out-Null
    tar.exe -xf $archive -C $sdk
    if ($LASTEXITCODE) { throw "Ekstraksi SDK gagal." }
}
$out = Join-Path ([IO.Path]::GetTempPath()) ("LiveTutorBuild-" + [guid]::NewGuid())
New-Item -ItemType Directory "$out/runtime","$out/server","$out/licenses" | Out-Null
Copy-Item dist "$out/dist" -Recurse
Copy-Item server/prompts "$out/server/prompts" -Recurse
Copy-Item server/prompts "$out/prompts" -Recurse
Copy-Item (Get-Command node.exe).Source "$out/runtime/node.exe"
$nodeVersion = node -p "process.version"
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile "$out/licenses/node.txt" -UseBasicParsing
Copy-Item "$sdk/LICENSE*" "$out/licenses"
Copy-Item "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll","$sdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll","$sdk/runtimes/win-x64/native/WebView2Loader.dll" $out
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe /platform:x64 "/win32icon:desktop\icon.ico" "/resource:desktop\icon.ico,app.ico" "/out:$out/Live Tutor.exe" "/reference:$out/Microsoft.Web.WebView2.Core.dll" "/reference:$out/Microsoft.Web.WebView2.WinForms.dll" /reference:System.Security.dll /reference:System.Net.Http.dll .\desktop\Host.cs
if ($LASTEXITCODE) { throw "Build desktop gagal." }
node desktop/bundle.mjs $out
if ($LASTEXITCODE) { throw "Build backend gagal." }
New-Item -ItemType Directory release -Force | Out-Null
$zipPath = Join-Path (Get-Location) "release/Live-Tutor-Windows-x64.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($out, $zipPath)
Write-Host "App: $out/Live Tutor.exe"
Write-Host "Share: release/Live-Tutor-Windows-x64.zip"

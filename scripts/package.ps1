$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $projectRoot 'dist'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$files = @('manifest.json','background.js','rules.js','adapter.js','content.js','page-client.js','panel.html','panel.css','panel.js','icons','README.md') | ForEach-Object { Join-Path $projectRoot $_ }
Compress-Archive -LiteralPath $files -DestinationPath (Join-Path $destination 'AutoGPU-Chrome-v1.0.0.zip') -Force
Write-Output (Join-Path $destination 'AutoGPU-Chrome-v1.0.0.zip')

<#
  Render the shell probe in the system WebView2 runtime, the same engine Tauri 2
  uses on Windows, served from http://tauri.localhost like a Tauri app.
  This stands in for a Tauri build where no Rust toolchain is available: it
  measures the web engine, not Tauri's startup or packaging.

    powershell -File webview2-probe.ps1 -Sdk <extracted Microsoft.Web.WebView2 nupkg> -Web <folder> -Out <report.json> [-Page index.html] [-Width 640 -Height 480]
#>
param(
  [Parameter(Mandatory)] [string]$Sdk,
  [Parameter(Mandatory)] [string]$Web,
  [Parameter(Mandatory)] [string]$Out,
  [string]$Page = 'index.html',
  [int]$Width = 640,
  [int]$Height = 480,
  # Polled until it returns something other than null (WebView2 does not await promises).
  [string]$Script = 'window.__probe ?? null'
)
$ErrorActionPreference = 'Stop'
$spawnedAt = [int64]$env:POC_SPAWNED_AT
Add-Type -AssemblyName System.Windows.Forms
$env:PATH = "$Sdk\runtimes\win-x64\native;$env:PATH"
Add-Type -Path "$Sdk\lib\net462\Microsoft.Web.WebView2.Core.dll"
Add-Type -Path "$Sdk\lib\net462\Microsoft.Web.WebView2.WinForms.dll"

$form = New-Object System.Windows.Forms.Form
$form.ClientSize = New-Object System.Drawing.Size($Width, $Height)
$form.Text = 'WebView2 probe'
$wv = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$wv.Dock = 'Fill'
$form.Controls.Add($wv)

$userData = Join-Path $env:TEMP 'craken-poc-webview2'
$opts = New-Object Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions('--force-device-scale-factor=1')
$state = @{ phase = 'init'; task = $null; started = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
$envTask = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::CreateAsync($null, $userData, $opts)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 50
$timer.Add_Tick({
  switch ($state.phase) {
    'init' {
      if ($envTask.IsCompleted) { $state.task = $wv.EnsureCoreWebView2Async($envTask.Result); $state.phase = 'core' }
    }
    'core' {
      if ($state.task.IsCompleted) {
        $core = $wv.CoreWebView2
        $core.SetVirtualHostNameToFolderMapping('tauri.localhost', $Web, [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Allow)
        $state.version = $core.Environment.BrowserVersionString
        $core.Navigate("http://tauri.localhost/$Page")
        $state.phase = 'nav'
      }
    }
    'nav' {
      if (-not $wv.CoreWebView2.IsSuspended -and $wv.Source -and $wv.Source.AbsoluteUri.StartsWith('http://tauri.localhost')) {
        $state.task = $wv.CoreWebView2.ExecuteScriptAsync("($Script)")
        $state.phase = 'wait'
      }
    }
    'wait' {
      if ($state.task.IsCompleted) {
        $json = $state.task.Result
        if ($json -eq 'null') { $state.task = $wv.CoreWebView2.ExecuteScriptAsync("($Script)"); return }
        if ($true) {
          $marks = if ($spawnedAt) { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $spawnedAt } else { $null }
          $doc = "{`"shell`":`"webview2-host`",`"runtime`":`"$($state.version)`",`"msSinceSpawn`":$(if ($marks) { $marks } else { 'null' }),`"probe`":$json}"
          [IO.File]::WriteAllText($Out, $doc)
        }
        $timer.Stop(); $form.Close()
      }
    }
  }
})
$timer.Start()
[System.Windows.Forms.Application]::Run($form)

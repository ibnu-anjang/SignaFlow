Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

$ErrorActionPreference = 'Stop'

$repoDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $repoDir

$appBase = 'https://localhost'
$envFile = Join-Path $repoDir '.env'
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile) {
    if ($line -match '^\s*NEXT_PUBLIC_APP_URL\s*=\s*"?([^"\s]+)"?\s*$') {
      $appBase = $matches[1].TrimEnd('/')
    }
  }
}

$cmsUrl = "$appBase/dashboard"
$kioskUrl = "$appBase/kiosk"
$logFile = Join-Path $env:TEMP 'signaflow-ui-action.log'

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="SignaFlow - Kontrol &amp; Status"
        Width="640"
        Height="560"
        ResizeMode="CanMinimize"
        WindowStartupLocation="CenterScreen"
        Background="#111622"
        Foreground="#F1F5F9"
        FontFamily="Segoe UI">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="BtnBorder"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="10">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="BtnBorder" Property="Opacity" Value="0.86"/>
              </Trigger>
              <Trigger Property="IsPressed" Value="True">
                <Setter TargetName="BtnBorder" Property="Opacity" Value="0.72"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="BtnBorder" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <Grid Margin="22">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/>
      <RowDefinition Height="Auto"/>
    </Grid.RowDefinitions>

    <!-- Header -->
    <Grid Grid.Row="0" Margin="0,0,0,16">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="Auto"/>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="Auto"/>
      </Grid.ColumnDefinitions>
      <Border Grid.Column="0" Width="54" Height="54" CornerRadius="12" Background="#161C25" BorderBrush="#557267EF" BorderThickness="1.5" Padding="4" Margin="0,0,14,0">
        <Image x:Name="LogoImage" Stretch="Uniform"/>
      </Border>
      <StackPanel Grid.Column="1" VerticalAlignment="Center">
        <TextBlock Text="SignaFlow" FontSize="24" FontWeight="Bold" Foreground="#F8FAFC"/>
        <TextBlock Text="Digital Signage CMS &amp; Kiosk Launcher" FontSize="13" Foreground="#94A3B8"/>
      </StackPanel>
      <Border x:Name="StatusPill" Grid.Column="2" VerticalAlignment="Center" CornerRadius="14" Padding="14,7" Background="#2A1215" BorderBrush="#88F43F5E" BorderThickness="1">
        <TextBlock x:Name="StatusPillText" Text="MEMERIKSA..." FontSize="13" FontWeight="Bold" Foreground="#FDA4AF"/>
      </Border>
    </Grid>

    <!-- Status Summary Card -->
    <Border Grid.Row="1" Background="#161C25" BorderBrush="#337267EF" BorderThickness="1" CornerRadius="12" Padding="16" Margin="0,0,0,16">
      <StackPanel>
        <TextBlock x:Name="StatusDetailText" Text="Mengecek status server..." FontSize="14" FontWeight="SemiBold" Foreground="#F8FAFC" TextWrapping="Wrap"/>
        <TextBlock x:Name="UrlInfoText" Text="CMS: $cmsUrl   |   Kiosk: $kioskUrl" FontSize="12.5" Foreground="#94A3B8" Margin="0,6,0,0" TextWrapping="Wrap"/>
      </StackPanel>
    </Border>

    <!-- 5 Crucial Actions -->
    <Grid Grid.Row="2" Margin="0,0,0,14">
      <Grid.RowDefinitions>
        <RowDefinition Height="Auto"/>
        <RowDefinition Height="Auto"/>
        <RowDefinition Height="Auto"/>
      </Grid.RowDefinitions>
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="12"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>

      <Button x:Name="BtnOpenCms" Grid.Row="0" Grid.Column="0" Content="Buka Dashboard CMS" Height="44" Background="#7267EF" BorderThickness="0" Foreground="#FFFFFF" FontWeight="Bold" FontSize="14" Cursor="Hand" Margin="0,0,0,10"/>
      <Button x:Name="BtnOpenKiosk" Grid.Row="0" Grid.Column="2" Content="Buka Layar TV Kiosk" Height="44" Background="#1E293B" BorderBrush="#557267EF" BorderThickness="1" Foreground="#E2E8F0" FontWeight="SemiBold" FontSize="14" Cursor="Hand" Margin="0,0,0,10"/>

      <Button x:Name="BtnStart" Grid.Row="1" Grid.Column="0" Content="Nyalakan Server (Start)" Height="42" Background="#14532D" BorderBrush="#4434D399" BorderThickness="1" Foreground="#DCFCE7" FontWeight="SemiBold" FontSize="13.5" Cursor="Hand" Margin="0,0,0,10"/>
      <Button x:Name="BtnStop" Grid.Row="1" Grid.Column="2" Content="Matikan Server (Stop)" Height="42" Background="#4C1D24" BorderBrush="#66FB7185" BorderThickness="1" Foreground="#FFE4E6" FontWeight="SemiBold" FontSize="13.5" Cursor="Hand" Margin="0,0,0,10"/>

      <Button x:Name="BtnUpdate" Grid.Row="2" Grid.Column="0" Grid.ColumnSpan="3" Content="Update &amp; Rebuild dari Git" Height="40" Background="#1B2332" BorderBrush="#33FFFFFF" BorderThickness="1" Foreground="#E2E8F0" FontWeight="SemiBold" FontSize="13.5" Cursor="Hand"/>
    </Grid>

    <!-- Live Output Log -->
    <Border Grid.Row="3" Background="#0B0F17" BorderBrush="#22FFFFFF" BorderThickness="1" CornerRadius="10" Padding="12">
      <TextBox x:Name="LogBox" Background="Transparent" BorderThickness="0" Foreground="#CBD5E1" FontFamily="Consolas" FontSize="12.5" IsReadOnly="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto" Text="Siap. Server tetap berjalan di background meski jendela ini ditutup."/>
    </Border>

    <!-- Footer -->
    <Grid Grid.Row="4" Margin="0,14,0,0">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="Auto"/>
      </Grid.ColumnDefinitions>
      <TextBlock x:Name="BusyHintText" Grid.Column="0" VerticalAlignment="Center" Text="Menutup jendela ini tidak mematikan server." FontSize="12.5" Foreground="#64748B"/>
      <Button x:Name="BtnClose" Grid.Column="1" Content="Tutup Jendela" Width="130" Height="38" Background="#1E293B" BorderBrush="#33FFFFFF" BorderThickness="1" Foreground="#F8FAFC" FontWeight="SemiBold" FontSize="13" Cursor="Hand"/>
    </Grid>
  </Grid>
</Window>
"@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)

$logoImg = $window.FindName('LogoImage')
$statusPill = $window.FindName('StatusPill')
$statusPillText = $window.FindName('StatusPillText')
$statusDetailText = $window.FindName('StatusDetailText')
$btnOpenCms = $window.FindName('BtnOpenCms')
$btnOpenKiosk = $window.FindName('BtnOpenKiosk')
$btnStart = $window.FindName('BtnStart')
$btnStop = $window.FindName('BtnStop')
$btnUpdate = $window.FindName('BtnUpdate')
$btnClose = $window.FindName('BtnClose')
$logBox = $window.FindName('LogBox')
$busyHintText = $window.FindName('BusyHintText')

$pngIcon = Join-Path $repoDir 'public\signaflow-app-icon.png'
if (Test-Path $pngIcon) {
  try {
    $bmp = New-Object System.Windows.Media.Imaging.BitmapImage
    $bmp.BeginInit()
    $bmp.UriSource = New-Object System.Uri($pngIcon)
    $bmp.CacheOption = [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad
    $bmp.EndInit()
    $window.Icon = $bmp
    $logoImg.Source = $bmp
  } catch {}
}

$brushConverter = New-Object System.Windows.Media.BrushConverter
function New-Brush([string]$hex) {
  return $brushConverter.ConvertFromString($hex)
}

function Get-SignaStatus {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $dockerState = & docker inspect -f '{{.State.Running}}' signaflow-app 2>$null
    if ($LASTEXITCODE -eq 0 -and "$dockerState".Trim() -eq 'true') {
      $health = & docker inspect -f '{{.State.Health.Status}}' signaflow-app 2>$null
      $hText = if ($health) { "$health".Trim() } else { 'running' }
      return @{ Running = $true; Detail = $hText }
    }
  } catch {} finally {
    $ErrorActionPreference = $prevPref
  }
  return @{ Running = $false; Detail = 'mati' }
}

$script:activeProc = $null
$script:activeAction = ''
$script:openUrlOnSuccess = $null

function Set-UiBusy([bool]$busy, [string]$hint = '') {
  $btnStart.IsEnabled = -not $busy
  $btnStop.IsEnabled = -not $busy
  $btnUpdate.IsEnabled = -not $busy
  $btnOpenCms.IsEnabled = -not $busy
  $btnOpenKiosk.IsEnabled = -not $busy
  if ($hint) {
    $busyHintText.Text = $hint
  } elseif ($busy) {
    $busyHintText.Text = 'Sedang memproses...'
  } else {
    $busyHintText.Text = 'Menutup jendela ini tidak mematikan server.'
  }
}

function Refresh-StatusUi {
  $st = Get-SignaStatus
  if ($st.Running) {
    $statusPill.Background = New-Brush '#064E3B'
    $statusPill.BorderBrush = New-Brush '#34D399'
    $statusPillText.Foreground = New-Brush '#A7F3D0'
    $statusPillText.Text = "AKTIF ($($st.Detail))"
    $statusDetailText.Text = 'Server Docker SignaFlow berjalan normal dan siap digunakan.'
  } else {
    $statusPill.Background = New-Brush '#2A1215'
    $statusPill.BorderBrush = New-Brush '#FB7185'
    $statusPillText.Foreground = New-Brush '#FDA4AF'
    $statusPillText.Text = 'MATI'
    $statusDetailText.Text = 'Server belum aktif. Klik Nyalakan Server atau Buka Dashboard CMS untuk memulai.'
  }
  return $st
}

$procTimer = New-Object System.Windows.Threading.DispatcherTimer
$procTimer.Interval = [TimeSpan]::FromMilliseconds(400)
$procTimer.Add_Tick({
  if ($null -eq $script:activeProc) { return }
  if (-not $script:activeProc.HasExited) {
    if (Test-Path $logFile) {
      try {
        $txt = Get-Content $logFile -Raw -ErrorAction SilentlyContinue
        if ($txt) {
          $logBox.Text = $txt.Trim()
          $logBox.ScrollToEnd()
        }
      } catch {}
    }
    return
  }

  $exitCode = $script:activeProc.ExitCode
  $actionName = $script:activeAction
  $pendingUrl = $script:openUrlOnSuccess
  $script:activeProc = $null
  $script:activeAction = ''
  $script:openUrlOnSuccess = $null
  $procTimer.Stop()

  if (Test-Path $logFile) {
    try {
      $txt = Get-Content $logFile -Raw -ErrorAction SilentlyContinue
      if ($txt) {
        $logBox.Text = $txt.Trim()
        $logBox.ScrollToEnd()
      }
    } catch {}
  }

  Set-UiBusy $false
  $st = Refresh-StatusUi

  if ($exitCode -eq 0 -and $pendingUrl -and $st.Running) {
    Start-Process $pendingUrl
  } elseif ($exitCode -ne 0) {
    $statusDetailText.Text = "Aksi $actionName gagal (kode $exitCode). Periksa detail di kotak log."
  }
})

function Start-BgCommand([string]$actionName, [string]$cmdLine, [string]$openUrlAfter = $null) {
  if ($null -ne $script:activeProc) { return }
  Set-UiBusy $true "Menjalankan $actionName..."
  $logBox.Text = ">> $actionName..."
  $script:activeAction = $actionName
  $script:openUrlOnSuccess = $openUrlAfter
  Remove-Item -Force -ErrorAction SilentlyContinue $logFile

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'cmd.exe'
  $psi.Arguments = "/c `"$cmdLine > `"$logFile`" 2>&1`""
  $psi.WorkingDirectory = $repoDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true

  $script:activeProc = [System.Diagnostics.Process]::Start($psi)
  $procTimer.Start()
}

$btnOpenCms.Add_Click({
  $st = Get-SignaStatus
  if ($st.Running) {
    Start-Process $cmsUrl
  } else {
    Start-BgCommand 'Nyalakan Server' 'call scripts\windows\start.bat --no-open --bg' $cmsUrl
  }
})

$btnOpenKiosk.Add_Click({
  $st = Get-SignaStatus
  if ($st.Running) {
    Start-Process $kioskUrl
  } else {
    Start-BgCommand 'Nyalakan Server' 'call scripts\windows\start.bat --no-open --bg' $kioskUrl
  }
})

$btnStart.Add_Click({
  $st = Get-SignaStatus
  if ($st.Running) {
    Refresh-StatusUi | Out-Null
    $logBox.Text = "Server sudah AKTIF ($($st.Detail)) di $cmsUrl - tidak membuka tab browser baru."
  } else {
    Start-BgCommand 'Nyalakan Server' 'call scripts\windows\start.bat --no-open --bg' $cmsUrl
  }
})

$btnStop.Add_Click({
  $st = Get-SignaStatus
  if (-not $st.Running) {
    Refresh-StatusUi | Out-Null
    $logBox.Text = 'Server sudah dalam keadaan MATI.'
  } else {
    Start-BgCommand 'Matikan Server' 'call scripts\windows\stop.bat --no-pause'
  }
})

$btnUpdate.Add_Click({
  Start-BgCommand 'Update & Rebuild' 'call scripts\windows\update.bat --no-pause'
})

$btnClose.Add_Click({
  $window.Close()
})

$window.Add_ContentRendered({
  $st = Refresh-StatusUi
  if (-not $st.Running) {
    Start-BgCommand 'Auto-Start SignaFlow' 'call scripts\windows\start.bat --no-open --bg' $cmsUrl
  }
})

[void]$window.ShowDialog()

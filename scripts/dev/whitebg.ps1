param([int]$X,[int]$Y,[int]$W,[int]$H,[int]$Secs=9)
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System.Runtime.InteropServices; public class D { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[D]::SetProcessDPIAware() | Out-Null
$f = New-Object System.Windows.Forms.Form
$f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.ShowInTaskbar = $false
$f.BackColor = [System.Drawing.Color]::FromArgb(245,245,240)
$f.Bounds = New-Object System.Drawing.Rectangle ($X-40),($Y-40),($W+80),($H+80)
$f.Text = "claude-test-white"
$t = New-Object System.Windows.Forms.Timer; $t.Interval = $Secs*1000; $t.Add_Tick({ $f.Close() }); $t.Start()
[System.Windows.Forms.Application]::Run($f)

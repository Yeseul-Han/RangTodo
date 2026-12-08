param([string]$Name = "snap", [switch]$Focus, [switch]$Print, [double]$Scale = 0.4)
# Captures the widget window (title "랭 투두") (optionally bringing it to the foreground first).
Add-Type -AssemblyName System.Drawing
if (-not ("TTWin2" -as [type])) {
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class TTWin2 {
 public delegate bool EP(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, int e);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
 public struct RECT { public int L,T,R,B; }
 public static IntPtr Find(string t){ IntPtr f=IntPtr.Zero; EnumWindows((h,l)=>{ var sb=new StringBuilder(256); GetWindowText(h,sb,256); if(sb.ToString()==t){f=h;return false;} return true;},IntPtr.Zero); return f; }
}
"@
}
[TTWin2]::SetProcessDPIAware() | Out-Null
$hw = [TTWin2]::Find((-join [char[]](0xB7AD,0x20,0xD22C,0xB450)))
if ($hw -eq [IntPtr]::Zero) { "widget window not found"; exit 1 }
if ($Focus) { [TTWin2]::keybd_event(0x12,0,0,0); [TTWin2]::SetForegroundWindow($hw) | Out-Null; [TTWin2]::keybd_event(0x12,0,2,0); Start-Sleep -Milliseconds 900 }
$r = New-Object TTWin2+RECT; [TTWin2]::GetWindowRect($hw, [ref]$r) | Out-Null
$w = $r.R - $r.L; $h = $r.B - $r.T
$b = New-Object System.Drawing.Bitmap $w, $h; $g = [System.Drawing.Graphics]::FromImage($b); if ($Print) { $dc = $g.GetHdc(); [TTWin2]::PrintWindow($hw, $dc, 2) | Out-Null; $g.ReleaseHdc($dc) } else { $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size) }
$s = New-Object System.Drawing.Bitmap ([int]($w * $Scale)), ([int]($h * $Scale)); $g2 = [System.Drawing.Graphics]::FromImage($s); $g2.InterpolationMode = 'HighQualityBicubic'; $g2.DrawImage($b, 0, 0, $s.Width, $s.Height)
$dir = Join-Path $env:TEMP "timetable-shots"; New-Item -ItemType Directory -Force $dir | Out-Null; $out = Join-Path $dir "$Name.png"; $s.Save($out)
"saved $out (window $($r.L),$($r.T) ${w}x${h})"

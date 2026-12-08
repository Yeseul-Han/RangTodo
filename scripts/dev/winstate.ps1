param([switch]$Restore)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class WS {
 public delegate bool EP(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
 [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
 public static IntPtr Find(string t){ IntPtr f=IntPtr.Zero; EnumWindows((h,l)=>{ var sb=new StringBuilder(256); GetWindowText(h,sb,256); if(sb.ToString()==t){f=h;return false;} return true;},IntPtr.Zero); return f; }
}
"@
$hwnd=[WS]::Find((-join [char[]](0xB7AD,0x20,0xD22C,0xB450)))
if ($Restore) { [WS]::ShowWindow($hwnd,9) | Out-Null; Start-Sleep -Milliseconds 500 }
$ex=[WS]::GetWindowLong($hwnd,-20)
"iconic=$([WS]::IsIconic($hwnd)) visible=$([WS]::IsWindowVisible($hwnd)) toolwindow=$(($ex -band 0x80) -ne 0) appwindow=$(($ex -band 0x40000) -ne 0)"

param([int]$W,[int]$H)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class RW {
 public delegate bool EP(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
 public struct RECT { public int L,T,R,B; }
 public static IntPtr Find(string t){ IntPtr f=IntPtr.Zero; EnumWindows((h,l)=>{ var sb=new StringBuilder(256); GetWindowText(h,sb,256); if(sb.ToString()==t){f=h;return false;} return true;},IntPtr.Zero); return f; }
}
"@
[RW]::SetProcessDPIAware() | Out-Null
$hwnd=[RW]::Find((-join [char[]](0xB7AD,0x20,0xD22C,0xB450))); $r=New-Object RW+RECT; [RW]::GetWindowRect($hwnd,[ref]$r) | Out-Null
if ($W -gt 0) { [RW]::SetWindowPos($hwnd,[IntPtr]::Zero,$r.R-$W,$r.T,$W,$H,0x14) | Out-Null }
"$($r.L),$($r.T),$($r.R-$r.L)x$($r.B-$r.T)"

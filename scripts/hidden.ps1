<#
  Uygulamayı görünmeyen ayrı bir masaüstünde açar; hiçbir ekranda pencere çıkmaz. SPDX-License-Identifier: GPL-3.0-or-later
  .\scripts\hidden.ps1 -Exe <yol> -Out <klasör> [-Port 9333]   e2e/app.mjs'yi çalıştırır, sonra yalnız kendi açtığı süreci kapatır.
#>
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Out, [int]$Port = 9333)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class HiddenDesk {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktopW(string n, IntPtr d, IntPtr m, int f, uint a, IntPtr s);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcessW(string a, StringBuilder c, IntPtr p, IntPtr t, bool i, int f, IntPtr e, string d, ref SI s, out PI o);
  static IntPtr desk;
  public static int Start(string exe, string name) {
    desk = CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero); if (desk == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    var s = new SI(); s.cb = Marshal.SizeOf(typeof(SI)); s.desktop = "winsta0\\" + name; PI o;
    if (!CreateProcessW(exe, new StringBuilder("\"" + exe + "\""), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref s, out o)) throw new System.ComponentModel.Win32Exception();
    return o.pid;
  }
  public static void End() { if (desk != IntPtr.Zero) CloseDesktop(desk); }
}
'@
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { throw "$Port kullanımda" }
$env:STIPPLA_WINDOW = '0,0,1400,900'; $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"; $env:CDP = $Port
$id = [HiddenDesk]::Start((Resolve-Path $Exe).Path, "StipplaTest$PID"); $code = 1
try {
    for ($i = 0; $i -lt 60; $i++) { try { Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$Port/json/version" -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep -Milliseconds 500 } }
    node (Join-Path $PSScriptRoot '..\e2e\app.mjs') $Out; $code = $LASTEXITCODE
} finally { taskkill /PID $id /T /F 2>$null | Out-Null; [HiddenDesk]::End() }
exit $code

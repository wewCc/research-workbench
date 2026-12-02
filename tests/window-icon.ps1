# Read the large icon Windows associates with the tested Electron window.
param([long]$WindowHandle)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class WindowIcon {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  public static extern IntPtr SendMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
}
'@
$handle = [WindowIcon]::SendMessage([IntPtr]$WindowHandle, 0x007F, [IntPtr]1, [IntPtr]0)
if ($handle -eq [IntPtr]::Zero) { throw 'Windows returned no window icon.' }
$bitmap = [System.Drawing.Icon]::FromHandle($handle).ToBitmap()
$stream = New-Object System.IO.MemoryStream
try {
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  [Convert]::ToBase64String([System.Security.Cryptography.SHA256]::Create().ComputeHash($stream.ToArray()))
} finally {
  $stream.Dispose()
  $bitmap.Dispose()
}

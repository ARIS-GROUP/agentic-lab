# Prints whether the AgenticLab window is in the foreground (the one the user is looking at).
# Used to never reload or restart the application while it is being watched. Read-only.
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class AgenticFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
'@
$fg = 0
[void][AgenticFg]::GetWindowThreadProcessId([AgenticFg]::GetForegroundWindow(), [ref]$fg)
$app = Get-Process agenticlab -ErrorAction SilentlyContinue
if ($app -and ($app.Id -contains $fg)) { 'oui' } else { 'non' }

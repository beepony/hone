import { clipboard } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ClipboardSnapshot {
  text: string;
  html: string;
}

let savedClipboard: ClipboardSnapshot | null = null;
let lastActiveApp = '';
let lastActiveHwnd = '';

export function saveClipboardSnapshot(): ClipboardSnapshot {
  savedClipboard = {
    text: clipboard.readText(),
    html: clipboard.readHTML(),
  };
  return savedClipboard;
}

export function restoreClipboardSnapshot(): void {
  if (!savedClipboard) return;
  if (savedClipboard.html && savedClipboard.text) {
    clipboard.write({ text: savedClipboard.text, html: savedClipboard.html });
  } else if (savedClipboard.text) {
    clipboard.writeText(savedClipboard.text);
  }
  savedClipboard = null;
}

export async function getFrontmostAppName(): Promise<string> {
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('osascript', [
        '-e',
        'tell application "System Events" to get name of first application process whose frontmost is true',
      ]);
      const name = stdout.trim();
      if (name && name !== 'Electron' && name !== 'Hone') {
        lastActiveApp = name;
      }
      return name || lastActiveApp || 'Workplace App';
    }

    if (process.platform === 'win32') {
      const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$hwnd = [Win32]::GetForegroundWindow()
$pidOut = 0
[void][Win32]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
$proc = (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName
Write-Output "$($hwnd.ToInt64())|$proc"
`;
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psScript],
        { windowsHide: true }
      );
      const [hwndRaw = '', nameRaw = ''] = stdout.trim().split('|');
      const name = nameRaw.trim();
      const lower = name.toLowerCase();
      if (name && lower !== 'electron' && lower !== 'hone') {
        lastActiveApp = name;
        if (hwndRaw && /^\d+$/.test(hwndRaw.trim())) {
          lastActiveHwnd = hwndRaw.trim();
        }
      }
      return name || lastActiveApp || 'Workplace App';
    }
  } catch {
    // Fall back gracefully if accessibility permission isn't granted yet
  }
  return lastActiveApp || 'Workplace App';
}

export async function captureSelectedText(): Promise<{ text: string; sourceApp: string }> {
  const sourceApp = await getFrontmostAppName();
  const previous = saveClipboardSnapshot();
  const marker = `__HONE_EMPTY_${Date.now()}__`;
  clipboard.writeText(marker);

  try {
    if (process.platform === 'darwin') {
      await execFileAsync('osascript', [
        '-e',
        'tell application "System Events" to keystroke "c" using command down',
      ]);
    } else if (process.platform === 'win32') {
      await sleep(60);
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-WindowStyle',
          'Hidden',
          '-Command',
          '$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys("^c")',
        ],
        { windowsHide: true }
      );
    }
    await sleep(110);
  } catch {
    // Accessibility permission might be missing; gracefully fall back
  }

  const captured = clipboard.readText();
  restoreClipboardSnapshot();

  if (!captured || captured === marker) {
    return { text: previous.text || '', sourceApp };
  }

  return { text: captured, sourceApp };
}

export async function replaceSelectedText(
  newText: string,
  hidePopoverFirst: () => void
): Promise<{ replaced: boolean; fallbackCopied: boolean }> {
  saveClipboardSnapshot();
  clipboard.writeText(newText);
  hidePopoverFirst();
  await sleep(120);

  try {
    if (process.platform === 'darwin') {
      if (lastActiveApp) {
        await execFileAsync('osascript', [
          '-e',
          `tell application "${lastActiveApp.replace(/"/g, '\\"')}" to activate`,
          '-e',
          'delay 0.08',
          '-e',
          'tell application "System Events" to keystroke "v" using command down',
        ]);
      } else {
        await execFileAsync('osascript', [
          '-e',
          'tell application "System Events" to keystroke "v" using command down',
        ]);
      }
      await sleep(220);
      restoreClipboardSnapshot();
      return { replaced: true, fallbackCopied: false };
    }

    if (process.platform === 'win32') {
      const pasteScript = lastActiveHwnd
        ? `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Focus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
[void][Win32Focus]::SetForegroundWindow([IntPtr]${lastActiveHwnd})
Start-Sleep -Milliseconds 60
$ws = New-Object -ComObject WScript.Shell
$ws.SendKeys("^v")
`
        : '$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys("^v")';
      await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', pasteScript],
        { windowsHide: true }
      );
      await sleep(220);
      restoreClipboardSnapshot();
      return { replaced: true, fallbackCopied: false };
    }
  } catch {
    // Keep newText in clipboard so user can manually paste
  }

  return { replaced: false, fallbackCopied: true };
}

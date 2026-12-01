import { clipboard, ClipboardItem as ElectronClipboardItem, systemPreferences } from 'electron';
import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ClipboardSnapshot {
  text: string;
  html: string;
}

let lastActiveApp = '';
let lastActivePid: number | null = null;
let lastActiveBundleId = '';
let lastActiveHwnd = '';
let clipboardOpChain: Promise<unknown> = Promise.resolve();

function enqueueClipboardOp<T>(fn: () => Promise<T>): Promise<T> {
  const next = clipboardOpChain.then(fn, fn);
  clipboardOpChain = next.catch(() => undefined);
  return next;
}

interface WinWorkerPending {
  resolve: (line: string) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let winWorker: ChildProcessByStdio<Writable, Readable, null> | null = null;
let winWorkerReadyPromise: Promise<void> | null = null;
let winWorkerStdoutBuf = '';
let winWorkerQueue: WinWorkerPending[] = [];

const WIN_HELPER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class HoneWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  private const uint KEYEVENTF_KEYUP = 0x0002;
  public static bool FocusWindow(IntPtr targetHwnd) {
    if (targetHwnd == IntPtr.Zero || !IsWindow(targetHwnd)) return false;
    if (IsIconic(targetHwnd)) ShowWindow(targetHwnd, 9);
    IntPtr fg = GetForegroundWindow();
    uint fgPid = 0;
    uint targetPid = 0;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
    uint targetThread = GetWindowThreadProcessId(targetHwnd, out targetPid);
    uint curThread = GetCurrentThreadId();
    bool attachedFg = false;
    bool attachedTarget = false;
    try {
      if (fgThread != 0 && fgThread != curThread) {
        attachedFg = AttachThreadInput(curThread, fgThread, true);
      }
      if (targetThread != 0 && targetThread != curThread && targetThread != fgThread) {
        attachedTarget = AttachThreadInput(curThread, targetThread, true);
      }
      BringWindowToTop(targetHwnd);
      SetForegroundWindow(targetHwnd);
    } finally {
      if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
      if (attachedFg) AttachThreadInput(curThread, fgThread, false);
    }
    return GetForegroundWindow() == targetHwnd;
  }
  public static void SendCtrlKey(byte vk) {
    keybd_event(0xA0, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0xA1, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0x10, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0xA4, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0xA5, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0x12, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0x11, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0x11, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
  }
}
"@
[Console]::WriteLine("READY")
[Console]::Out.Flush()
while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ($line -eq "CAPTURE") {
    $hwnd = [HoneWin32]::GetForegroundWindow()
    $pidOut = 0
    [void][HoneWin32]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
    $proc = ""
    if ($pidOut -gt 0) {
      $p = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
      if ($p) { $proc = $p.ProcessName }
    }
    [HoneWin32]::SendCtrlKey(0x43)
    [Console]::WriteLine("OK|$($hwnd.ToInt64())|$proc")
    [Console]::Out.Flush()
  } elseif ($line -eq "FRONTMOST") {
    $hwnd = [HoneWin32]::GetForegroundWindow()
    $pidOut = 0
    [void][HoneWin32]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
    $proc = ""
    if ($pidOut -gt 0) {
      $p = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
      if ($p) { $proc = $p.ProcessName }
    }
    [Console]::WriteLine("OK|$($hwnd.ToInt64())|$proc")
    [Console]::Out.Flush()
  } elseif ($line.StartsWith("PASTE|")) {
    $hwndStr = $line.Substring(6).Trim()
    if ($hwndStr -match '^\\d+$') {
      $targetHwnd = [IntPtr]([Int64]$hwndStr)
      $focused = $false
      for ($i = 0; $i -lt 8; $i++) {
        if ([HoneWin32]::FocusWindow($targetHwnd)) {
          $focused = $true
          break
        }
        Start-Sleep -Milliseconds 25
      }
      if (-not $focused) {
        [Console]::WriteLine("ERR|FOCUS_FAILED")
        [Console]::Out.Flush()
        continue
      }
      Start-Sleep -Milliseconds 80
    }
    [HoneWin32]::SendCtrlKey(0x56)
    [Console]::WriteLine("OK")
    [Console]::Out.Flush()
  } elseif ($line -eq "EXIT") {
    break
  }
}
`;

function resetWinWorker(reason: string) {
  if (winWorker) {
    try {
      winWorker.kill();
    } catch {
      // ignore
    }
    winWorker = null;
  }
  winWorkerReadyPromise = null;
  winWorkerStdoutBuf = '';
  while (winWorkerQueue.length > 0) {
    const pending = winWorkerQueue.shift();
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
  }
}

function ensureWinWorker(): Promise<void> {
  if (process.platform !== 'win32') return Promise.resolve();
  if (winWorker && !winWorker.killed && winWorkerReadyPromise) {
    return winWorkerReadyPromise;
  }

  const encoded = Buffer.from(WIN_HELPER_SCRIPT, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NoLogo', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
  );
  winWorker = child;
  winWorkerStdoutBuf = '';

  winWorkerReadyPromise = new Promise<void>((resolveReady, rejectReady) => {
    let settledReady = false;
    const readyTimer = setTimeout(() => {
      if (!settledReady) {
        settledReady = true;
        resetWinWorker('Windows helper startup timed out');
        rejectReady(new Error('Windows helper startup timed out'));
      }
    }, 10000);

    child.stdout.on('data', (chunk: Buffer) => {
      winWorkerStdoutBuf += chunk.toString('utf8');
      let nlIndex = winWorkerStdoutBuf.indexOf('\n');
      while (nlIndex !== -1) {
        const line = winWorkerStdoutBuf.slice(0, nlIndex).trim();
        winWorkerStdoutBuf = winWorkerStdoutBuf.slice(nlIndex + 1);
        if (line) {
          if (!settledReady && line === 'READY') {
            settledReady = true;
            clearTimeout(readyTimer);
            resolveReady();
          } else if (winWorkerQueue.length > 0) {
            const pending = winWorkerQueue.shift()!;
            clearTimeout(pending.timer);
            pending.resolve(line);
          }
        }
        nlIndex = winWorkerStdoutBuf.indexOf('\n');
      }
    });

    child.on('exit', () => {
      clearTimeout(readyTimer);
      if (!settledReady) {
        settledReady = true;
        rejectReady(new Error('Windows helper exited prematurely'));
      }
      resetWinWorker('Windows helper exited');
    });

    child.on('error', (err) => {
      clearTimeout(readyTimer);
      if (!settledReady) {
        settledReady = true;
        rejectReady(err);
      }
      resetWinWorker(err.message);
    });
  });

  return winWorkerReadyPromise;
}

async function sendWinWorkerCommand(command: string, timeoutMs = 2000): Promise<string> {
  await ensureWinWorker();
  if (!winWorker || winWorker.killed) {
    throw new Error('Windows helper unavailable');
  }
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = winWorkerQueue.findIndex((p) => p.timer === timer);
      if (idx !== -1) winWorkerQueue.splice(idx, 1);
      reject(new Error(`Windows helper command timed out: ${command}`));
    }, timeoutMs);

    winWorkerQueue.push({ resolve, reject, timer });
    winWorker!.stdin.write(`${command}\n`);
  });
}

function parseWinFrontmostLine(line: string): string {
  const parts = line.split('|');
  const hwndRaw = (parts[1] || '').trim();
  const name = (parts[2] || '').trim();
  const lower = name.toLowerCase();
  if (name && lower !== 'electron' && lower !== 'hone') {
    lastActiveApp = name;
    if (hwndRaw && /^\d+$/.test(hwndRaw)) {
      lastActiveHwnd = hwndRaw;
    }
  }
  return name || lastActiveApp || 'Workplace App';
}

export function warmOsBridge(): void {
  if (process.platform === 'win32') {
    void ensureWinWorker().catch(() => {
      // Will retry lazily on next shortcut trigger
    });
  }
}

export function disposeOsBridge(): void {
  if (winWorker && !winWorker.killed) {
    try {
      winWorker.stdin.write('EXIT\n');
    } catch {
      // ignore
    }
  }
  resetWinWorker('Disposed');
}

export async function saveClipboardSnapshot(): Promise<ClipboardSnapshot> {
  let text = '';
  let html = '';
  try {
    text = await clipboard.readText();
  } catch {
    // ignore
  }
  try {
    const items = await clipboard.read();
    for (const item of items) {
      if (item.types.includes('text/html')) {
        const blob = await item.getType('text/html');
        html = await blob.text();
        break;
      }
    }
  } catch {
    // ignore
  }
  return { text, html };
}

export async function restoreClipboardSnapshot(snapshot: ClipboardSnapshot | null): Promise<void> {
  if (!snapshot) return;
  try {
    if (snapshot.html && snapshot.text) {
      await clipboard.write([
        new ElectronClipboardItem({
          'text/plain': snapshot.text,
          'text/html': snapshot.html,
        }),
      ]);
    } else if (snapshot.text) {
      await clipboard.writeText(snapshot.text);
    } else if (snapshot.html) {
      await clipboard.write([
        new ElectronClipboardItem({
          'text/html': snapshot.html,
        }),
      ]);
    } else {
      clipboard.clear();
    }
  } catch {
    if (snapshot.text) {
      await clipboard.writeText(snapshot.text).catch(() => undefined);
    }
  }
}

function escapeAppleScriptString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

const MAC_FRONTMOST_SCRIPT = `
tell application "System Events"
  set frontProc to first application process whose frontmost is true
  set procName to name of frontProc
  set procPid to unix id of frontProc
  set procBundle to ""
  try
    set procBundle to bundle identifier of frontProc
  end try
  if procBundle is missing value then set procBundle to ""
  return procName & "||" & (procPid as text) & "||" & procBundle
end tell
`.trim();

function buildMacActivateAndPasteScript(target: {
  pid: number | null;
  bundleId: string;
  appName: string;
}): string {
  const pidVal = target.pid && target.pid > 0 ? target.pid : 0;
  const bundleVal = escapeAppleScriptString(target.bundleId);
  const nameVal = escapeAppleScriptString(target.appName);
  return `
set targetPid to ${pidVal}
set targetBundle to "${bundleVal}"
set targetName to "${nameVal}"
set activated to false

tell application "System Events"
  if targetPid > 0 then
    try
      set targetProc to first application process whose unix id is targetPid
      set frontmost of targetProc to true
      set activated to true
    end try
  end if
  if not activated and targetBundle is not "" then
    try
      set targetProc to first application process whose bundle identifier is targetBundle
      set frontmost of targetProc to true
      set targetPid to unix id of targetProc
      set activated to true
    end try
  end if
end tell

if not activated and targetBundle is not "" then
  try
    tell application id targetBundle to activate
    set activated to true
  end try
end if

if not activated and targetName is not "" then
  try
    tell application "System Events"
      set targetProc to first application process whose name is targetName
      set frontmost of targetProc to true
      set targetPid to unix id of targetProc
      set activated to true
    end tell
  end try
end if

if not activated then
  return "ERR|ACTIVATE_FAILED"
end if

set activePid to 0
set activeBundle to ""
repeat 20 times
  try
    tell application "System Events"
      set frontProc to first application process whose frontmost is true
      set activePid to unix id of frontProc
      set activeBundle to ""
      try
        set activeBundle to bundle identifier of frontProc
      end try
      if activeBundle is missing value then set activeBundle to ""
    end tell
  end try
  if (targetPid > 0 and activePid is targetPid) or (targetBundle is not "" and activeBundle is targetBundle) then
    exit repeat
  end if
  delay 0.025
end repeat

if (targetPid > 0 and activePid is not targetPid) and (targetBundle is "" or activeBundle is not targetBundle) then
  return "ERR|FOCUS_TIMEOUT"
end if

delay 0.1
tell application "System Events" to key code 9 using {command down}
return "OK"
`.trim();
}

export async function getFrontmostAppName(): Promise<string> {
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('osascript', ['-e', MAC_FRONTMOST_SCRIPT]);
      const [rawName = '', rawPid = '', rawBundle = ''] = stdout.trim().split('||');
      const name = rawName.trim();
      const parsedPid = Number.parseInt(rawPid.trim(), 10);
      const bundleId = rawBundle.trim() === 'missing value' ? '' : rawBundle.trim();
      const isSelf =
        parsedPid === process.pid ||
        name === 'Hone' ||
        bundleId === 'com.hone.desktop' ||
        (name === 'Electron' && !bundleId);
      if (name && !isSelf) {
        lastActiveApp = name;
        lastActivePid = Number.isFinite(parsedPid) && parsedPid > 0 ? parsedPid : null;
        lastActiveBundleId = bundleId;
      }
      return name || lastActiveApp || 'Workplace App';
    }

    if (process.platform === 'win32') {
      const line = await sendWinWorkerCommand('FRONTMOST');
      return parseWinFrontmostLine(line);
    }
  } catch {
    // Fall back gracefully if accessibility permission isn't granted yet
  }
  return lastActiveApp || 'Workplace App';
}

async function waitForClipboardChange(marker: string, maxWaitMs = 180): Promise<string> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const current = await clipboard.readText();
    if (current && current !== marker) {
      return current;
    }
    await sleep(15);
  }
  return clipboard.readText();
}

export async function captureSelectedText(): Promise<{
  text: string;
  sourceApp: string;
  captureError?: 'accessibility' | 'empty';
}> {
  return enqueueClipboardOp(async () => {
    let sourceApp = lastActiveApp || 'Workplace App';

    if (process.platform === 'darwin') {
      sourceApp = await getFrontmostAppName();
      if (!systemPreferences.isTrustedAccessibilityClient(false)) {
        return { text: '', sourceApp, captureError: 'accessibility' };
      }
    }

    const previous = await saveClipboardSnapshot();
    const marker = `__HONE_EMPTY_${Date.now()}__`;
    await clipboard.writeText(marker);
    let captureError: 'accessibility' | 'empty' | undefined;

    try {
      if (process.platform === 'darwin') {
        // Wait briefly so physically held Shift/Cmd from the global shortcut releases
        // before synthesizing Cmd+C (physical ANSI keycode 8 = 'c', IME-independent).
        await sleep(80);
        await execFileAsync('osascript', [
          '-e',
          'tell application "System Events" to key code 8 using {command down}',
        ]);
      } else if (process.platform === 'win32') {
        const line = await sendWinWorkerCommand('CAPTURE');
        sourceApp = parseWinFrontmostLine(line);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (process.platform === 'darwin' && (msg.includes('1002') || msg.includes('not allowed'))) {
        captureError = 'accessibility';
      }
    }

    let captured = await waitForClipboardChange(marker, process.platform === 'darwin' ? 280 : 180);

    if (process.platform === 'darwin' && (!captured || captured === marker) && !captureError) {
      try {
        await sleep(100);
        await execFileAsync('osascript', [
          '-e',
          'tell application "System Events" to key code 8 using {command down}',
        ]);
        captured = await waitForClipboardChange(marker, 260);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('1002') || msg.includes('not allowed')) {
          captureError = 'accessibility';
        }
      }
    }

    await restoreClipboardSnapshot(previous);

    if (!captured || captured === marker) {
      return { text: '', sourceApp, captureError: captureError || 'empty' };
    }

    return { text: captured, sourceApp };
  });
}

export async function replaceSelectedText(
  newText: string,
  hidePopoverFirst: () => void
): Promise<{ replaced: boolean; fallbackCopied: boolean }> {
  return enqueueClipboardOp(async () => {
    if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
      await clipboard.writeText(newText);
      return { replaced: false, fallbackCopied: true };
    }

    const previous = await saveClipboardSnapshot();
    await clipboard.writeText(newText);
    hidePopoverFirst();
    await sleep(80);

    try {
      if (process.platform === 'darwin') {
        if (lastActivePid || lastActiveBundleId || lastActiveApp) {
          const script = buildMacActivateAndPasteScript({
            pid: lastActivePid,
            bundleId: lastActiveBundleId,
            appName: lastActiveApp,
          });
          const { stdout } = await execFileAsync('osascript', ['-e', script]);
          if (stdout.trim() !== 'OK') {
            return { replaced: false, fallbackCopied: true };
          }
        } else {
          await execFileAsync('osascript', [
            '-e',
            'tell application "System Events" to key code 9 using {command down}',
          ]);
        }
        await sleep(350);
        await restoreClipboardSnapshot(previous);
        return { replaced: true, fallbackCopied: false };
      }

      if (process.platform === 'win32') {
        const res = await sendWinWorkerCommand(`PASTE|${lastActiveHwnd || ''}`, 3000);
        if (res.trim() !== 'OK') {
          return { replaced: false, fallbackCopied: true };
        }
        await sleep(320);
        await restoreClipboardSnapshot(previous);
        return { replaced: true, fallbackCopied: false };
      }
    } catch {
      // Keep newText in clipboard so user can manually paste
    }

    return { replaced: false, fallbackCopied: true };
  });
}

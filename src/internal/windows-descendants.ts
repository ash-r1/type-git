/**
 * Stopping, on Windows, the processes a stopped Git command left behind (see `process-tree.ts` for
 * POSIX).
 *
 * Windows ends only the process it is asked to end, and Git does not stop its remote helper
 * (`git remote-http` and `git-remote-http.exe`) itself, so after an aborted `clone`, `fetch` or
 * `push` the helper keeps its connection open. Windows does not reparent: the helper keeps the
 * stopped Git's pid as its parent pid, so its descendants can still be found after Git has been
 * ended, and the adapters end Git first, as before, then look.
 *
 * Parent pids are not enough by themselves: Windows reuses pids, and a process whose parent has
 * exited keeps that parent's pid, so an unrelated process can name a pid that Git happens to hold.
 * (`taskkill /T` follows parent pids alone, which is why it is not used.) A process is therefore
 * taken as Git's child only when it was created while Git held the pid (between the spawn and the
 * stop), and a deeper descendant only when it was created after the parent it names.
 *
 * Git's background processes (see `isGitBackgroundProcess` in `process-tree.ts`, here with
 * `git maintenance run --detach`, which Git for Windows cannot detach) are left running with their
 * descendants.
 *
 * Windows PowerShell does the work, in a process of its own: it lists the processes with their
 * creation times, selects the descendants as above and ends each one through a handle, after
 * checking that the handle still holds the listed process. The adapters start it without waiting
 * for it, so the abort is not delayed; when it cannot run, nothing more than before happens. The
 * script stays within Constrained Language Mode. The listing (WMI) can be slow or fail, for example
 * while the WMI process provider starts or the machine is busy: it is tried {@link LIST_ATTEMPTS}
 * times, for up to {@link LIST_TIMEOUT_SECONDS} seconds each and a second apart, before the script
 * gives up.
 */

/**
 * The PowerShell function `Test-Background`, true for a `Win32_Process` that is one of Git's
 * background processes, as {@link isGitBackgroundProcess} decides with `windows` true: the
 * program from the process name, the arguments from the command line (after the program, quoted
 * or not, split on whitespace). Exported for the tests that run it on Windows.
 */
export const WINDOWS_BACKGROUND_FUNCTION: readonly string[] = [
  'function Test-Background($p) {',
  '  try {',
  '    $line = [string]$p.CommandLine',
  '    if (-not $line) { return $false }',
  // The program (quoted or not), then the arguments split on whitespace.
  `    if (-not ($line -match '^\\s*("[^"]*"|\\S+)\\s*(.*)$')) { return $false }`,
  "    $words = @($Matches[2] -split '\\s+' | Where-Object { $_ -ne '' })",
  '    $name = ([string]$p.Name).ToLowerInvariant()',
  "    if ($name -eq 'git.exe') {",
  '      $command = $words[0]',
  '      $rest = @($words | Select-Object -Skip 1)',
  "    } elseif ($name.StartsWith('git-') -and $name.EndsWith('.exe')) {",
  '      $command = $name.Substring(4, $name.Length - 8)',
  '      $rest = $words',
  '    } else { return $false }',
  "    if ($command -ceq 'fsmonitor--daemon') { return $true }",
  "    if ($command -ceq 'credential-cache--daemon') { return $true }",
  "    if ($command -cne 'maintenance' -or $rest.Count -eq 0) { return $false }",
  "    return ($rest[0] -ceq 'run' -and ($rest -ccontains '--detach'))",
  '  } catch { return $true }',
  '}',
];

/**
 * The PowerShell function `Select-Descendants`, the pids of the descendants of `$root` in `$all`
 * (`Win32_Process` objects, or objects with the same properties) that the script ends, parents
 * before children:
 * - a child of `$root` created between `$from` and `$to`, or between `$from2` and `$to2` (a
 *   second window when the wall clock was set forward between the spawn and the stop, see
 *   {@link windowsDescendantStopScript}); one created before `$spawned` (within the creation lag,
 *   see {@link CREATION_LAG_MS}) only when it is Git (`git.exe` or `git-<command>.exe`, as the
 *   `cmd\git.exe` wrapper starts): a process created then may also be a child of the previous
 *   holder of the pid;
 * - when `$deep` is true, a deeper descendant created after the parent it names (false after a
 *   change of the wall clock, which may break the order of the stamps);
 * - not Git's background processes (`Test-Background`) nor anything below them, nor the root, this
 *   PowerShell, the idle process (0) or the system process (4).
 * Exported for the tests that run it on Windows.
 */
export const WINDOWS_SELECT_FUNCTION: readonly string[] = [
  'function Get-CreationTimes($all) {',
  '  $created = @{}',
  '  foreach ($p in $all) {',
  '    if ($p.CreationDate) { $created[[uint32]$p.ProcessId] = $p.CreationDate.ToUniversalTime() }',
  '  }',
  '  return $created',
  '}',
  'function Select-Descendants($all, $root, $from, $to, $from2, $to2, $spawned, $deep) {',
  '  $created = Get-CreationTimes $all',
  '  $found = @()',
  '  $seen = @{ $root = $true; [uint32]$PID = $true; [uint32]0 = $true; [uint32]4 = $true }',
  '  $queue = @($root)',
  '  $next = 0',
  '  while ($next -lt $queue.Count) {',
  '    $parent = $queue[$next]',
  '    $next += 1',
  '    foreach ($p in $all) {',
  '      $id = [uint32]$p.ProcessId',
  '      if ([uint32]$p.ParentProcessId -ne $parent) { continue }',
  '      if ($seen.ContainsKey($id) -or -not $created.ContainsKey($id)) { continue }',
  '      $t = $created[$id]',
  '      if ($parent -eq $root) {',
  '        $ok = (($t -ge $from) -and ($t -le $to)) -or (($t -ge $from2) -and ($t -le $to2))',
  '        if ($ok -and $t -lt $spawned) {',
  '          $name = ([string]$p.Name).ToLowerInvariant()',
  "          $ok = ($name -eq 'git.exe')",
  "          if ($name.StartsWith('git-') -and $name.EndsWith('.exe')) { $ok = $true }",
  '        }',
  '      } elseif ($deep) {',
  '        $ok = $created.ContainsKey($parent) -and ($t -ge $created[$parent])',
  '      } else {',
  '        $ok = $false',
  '      }',
  '      if (-not $ok) { continue }',
  '      $seen[$id] = $true',
  '      if (Test-Background $p) { continue }',
  '      $found += $id',
  '      $queue += $id',
  '    }',
  '  }',
  '  return $found',
  '}',
];

/** How many times the script lists the processes before it gives up. */
export const LIST_ATTEMPTS = 3;

/** How long one listing may take, in seconds (`-OperationTimeoutSec`). */
export const LIST_TIMEOUT_SECONDS = 20;

/**
 * The PowerShell function `Get-ProcessList`, the `Win32_Process` objects of the running processes,
 * listed up to `$attempts` times, each for at most `$timeout` seconds and a second after the
 * previous one: a query can take longer than one timeout or fail while the WMI process provider
 * starts or the machine is busy, and a later one then succeeds. Throws the last error when every
 * attempt fails. Exported for the tests that run it on Windows.
 */
export const WINDOWS_LIST_FUNCTION: readonly string[] = [
  'function Get-ProcessList($attempts, $timeout) {',
  '  for ($i = 1; $i -le $attempts; $i += 1) {',
  '    try {',
  '      return @(Get-CimInstance -ClassName Win32_Process ' +
    '-Property ProcessId,ParentProcessId,CreationDate,Name,CommandLine ' +
    '-OperationTimeoutSec $timeout -ErrorAction Stop)',
  '    } catch {',
  '      if ($i -ge $attempts) { throw }',
  '      Start-Sleep -Seconds 1',
  '    }',
  '  }',
  '}',
];

/** Windows FILETIME (100 ns units since 1601-01-01 UTC) of a time in milliseconds since 1970. */
function fileTime(ms: number): string {
  return ((BigInt(Math.trunc(ms)) + 11_644_473_600_000n) * 10_000n).toString();
}

/**
 * How much earlier than the precise clock (`Date.now()`) Windows may stamp a process creation: the
 * stamp comes from the coarser system time, which lags by up to a timer tick (15.6 ms by default)
 * and is never ahead. The window therefore opens this much before the spawn and closes at the
 * stop, without slack after it.
 */
const CREATION_LAG_MS = 20;

/**
 * How far the wall clock may drift from the monotonic clock between a spawn and its stop before it
 * is taken as changed (see {@link windowsDescendantStopScript}).
 */
const MAX_CLOCK_DRIFT_MS = 1000;

/** When a process was spawned, by the wall clock and by the monotonic clock. */
export type SpawnMark = { readonly wall: number; readonly monotonic: number };

/** Mark the time of a spawn; read it right before the process is started. */
export function spawnMark(): SpawnMark {
  return { wall: Date.now(), monotonic: performance.now() };
}

/**
 * The PowerShell script that ends the descendants of `rootPid`, spawned at `spawnedAt` and stopped
 * at `stoppedAt` by the wall clock (milliseconds since 1970, as `Date.now()` gives) and `elapsed`
 * milliseconds later by the monotonic clock, as described above.
 *
 * When the two clocks agree (within {@link MAX_CLOCK_DRIFT_MS}), Git's children are the ones
 * stamped between the spawn and the stop. When they do not, the wall clock (and with it the
 * creation stamps, which come from the same system time) was changed at an unknown moment while Git
 * ran: a child created before the change is stamped up to `elapsed` after `spawnedAt`, one created
 * after it up to `elapsed` before `stoppedAt`.
 * - Set forward: both windows are taken. Both lie between `spawnedAt` and `stoppedAt`, where a
 *   process created before the spawn or after the stop cannot be stamped.
 * - Set back: only the stamps between `spawnedAt` and `stoppedAt` (none when the stop is stamped
 *   before the spawn). The rest of the two windows lies before the spawn's stamp or after the
 *   stop's, where children of other holders of the pid are stamped too, so the children created
 *   there are left running.
 *
 * After either, only the children of the root are taken: a clock set back (also once of
 * several changes, as back, then forward) breaks the order of the stamps, so that a process left
 * by an earlier holder of a child's pid can look younger than that child. Their own children
 * (such as the ssh of a remote helper) stay.
 *
 * Changes that cancel out (set back, then forward by about as much, or the reverse, leaving the
 * clocks within {@link MAX_CLOCK_DRIFT_MS}) do not show, however long the clock stayed changed.
 * The processes created meanwhile are stamped off by the change: a child of the root may then fall
 * outside the window and be left running, and a deeper descendant may look older than its parent
 * and be left too. The order of the stamps can also let a process left by an earlier holder of a
 * descendant's pid, created within the change of that descendant, look younger than it and be
 * ended. That takes two opposite steps of the clock during one aborted command and a pid reused
 * within them; telling it would take sampling the clocks while Git runs, which is not done.
 *
 * This holds for a clock change while Git ran; one between the spawn mark and the spawn, or
 * between the stop and the listing, is not covered.
 *
 * @throws TypeError if `rootPid` is not a positive integer, a time is not a finite number, or
 * `elapsed` is negative (by default, when `stoppedAt` is before `spawnedAt`).
 */
export function windowsDescendantStopScript(
  rootPid: number,
  spawnedAt: number,
  stoppedAt: number,
  elapsed: number = stoppedAt - spawnedAt,
): string {
  if (!(Number.isSafeInteger(rootPid) && rootPid > 0)) {
    throw new TypeError('rootPid must be a positive integer');
  }
  if (!(Number.isFinite(spawnedAt) && Number.isFinite(stoppedAt) && Number.isFinite(elapsed))) {
    throw new TypeError('spawnedAt, stoppedAt and elapsed must be finite numbers');
  }
  if (elapsed < 0) {
    throw new TypeError('elapsed must not be negative');
  }
  const drift = stoppedAt - spawnedAt - elapsed;
  let windows: [number, number, number, number];
  // Whether creation times can be taken to keep the order of creation, so that a deeper
  // descendant can be told from a process of an earlier holder of its parent's pid: only when no
  // change of the clock shows. A change that shows may have been more than one (set back, then
  // forward), so the children of the root alone are taken after any.
  let deep = true;
  if (Math.abs(drift) <= MAX_CLOCK_DRIFT_MS) {
    // The clocks agree: one window, closing at the stop (never before the spawn).
    const stopped = Math.max(stoppedAt, spawnedAt);
    windows = [spawnedAt - CREATION_LAG_MS, stopped, spawnedAt - CREATION_LAG_MS, stopped];
  } else if (drift < 0) {
    // Set back: only the stamps between the spawn and the stop.
    windows = [spawnedAt - CREATION_LAG_MS, stoppedAt, spawnedAt - CREATION_LAG_MS, stoppedAt];
    deep = false;
  } else {
    // Set forward: the stamps before the change, and those after it.
    windows = [
      spawnedAt - CREATION_LAG_MS,
      spawnedAt + elapsed,
      stoppedAt - elapsed - CREATION_LAG_MS,
      stoppedAt,
    ];
    deep = false;
  }
  const [from, to, from2, to2] = windows.map(fileTime);
  const spawned = fileTime(spawnedAt);
  // Only integers are interpolated. Windows PowerShell 5.1 syntax (no ternary, no ??), and only
  // what Constrained Language Mode allows: cmdlets, core types and property access.
  return [
    "$ErrorActionPreference = 'Stop'",
    `$root = [uint32]${rootPid}`,
    `$from = [DateTime]::FromFileTimeUtc([long]${from})`,
    `$spawned = [DateTime]::FromFileTimeUtc([long]${spawned})`,
    `$to = [DateTime]::FromFileTimeUtc([long]${to})`,
    `$from2 = [DateTime]::FromFileTimeUtc([long]${from2})`,
    `$to2 = [DateTime]::FromFileTimeUtc([long]${to2})`,
    `$deep = [bool]${deep ? 1 : 0}`,
    // Git's background processes stay (see isGitBackgroundProcess in process-tree.ts).
    ...WINDOWS_BACKGROUND_FUNCTION,
    ...WINDOWS_SELECT_FUNCTION,
    ...WINDOWS_LIST_FUNCTION,
    `$all = @(Get-ProcessList ${LIST_ATTEMPTS} ${LIST_TIMEOUT_SECONDS})`,
    '$created = Get-CreationTimes $all',
    '$found = @(Select-Descendants $all $root $from $to $from2 $to2 $spawned $deep)',
    // A listed process may exit and its pid be reused before it is ended: open it, and end it
    // through that handle only when it is still the process listed (same creation time; CIM
    // times have microseconds, process start times 100 ns).
    'foreach ($id in $found) {',
    '  try {',
    '    $pr = Get-Process -Id ([int]$id)',
    '    $null = $pr.Handle',
    '    $started = $pr.StartTime.ToUniversalTime()',
    '    if ([Math]::Abs(($started - $created[$id]).TotalMilliseconds) -lt 1) {',
    '      Stop-Process -InputObject $pr -Force',
    '    }',
    '  } catch { }',
    '}',
  ].join('\n');
}

/** Base64 of the UTF-16LE encoding of `text`, as `powershell -EncodedCommand` reads it. */
function encodeCommand(text: string): string {
  let binary = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    binary += String.fromCharCode(code & 0xff, code >> 8);
  }
  return btoa(binary);
}

/**
 * The arguments for Windows PowerShell that run {@link windowsDescendantStopScript} for a process
 * spawned at `spawned` and stopped now. When the wall clock and the monotonic clock disagree on the
 * time since the spawn (the clock was changed, as a time sync can), the script takes the windows
 * {@link windowsDescendantStopScript} describes.
 *
 * @throws TypeError if `Date` is not the built-in one (as test fake timers replace it): its times
 * are then not the system time the creation stamps come from.
 */
export function windowsDescendantStopArgs(
  rootPid: number,
  spawned: SpawnMark,
  now: SpawnMark = spawnMark(),
): string[] {
  if (!Function.prototype.toString.call(Date).includes('[native code]')) {
    throw new TypeError('Date is not the built-in Date');
  }
  const elapsed = Math.max(0, now.monotonic - spawned.monotonic);
  return [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-EncodedCommand',
    encodeCommand(windowsDescendantStopScript(rootPid, spawned.wall, now.wall, elapsed)),
  ];
}

/** An absolute drive path without characters that could break the command line. */
const DRIVE_PATH = /^[A-Za-z]:\\[^"\r\n]*$/;

/**
 * The absolute path of Windows PowerShell under `systemRoot` (the `SystemRoot` variable, such as
 * `C:\Windows`), or undefined when it is not an absolute drive path: `PATH` must not choose the
 * program that ends processes.
 */
export function windowsPowerShellPath(systemRoot: string | undefined): string | undefined {
  if (systemRoot === undefined || !DRIVE_PATH.test(systemRoot)) {
    return undefined;
  }
  const base = systemRoot.endsWith('\\') ? systemRoot.slice(0, -1) : systemRoot;
  return `${base}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
}

/**
 * The `PSModulePath` for Windows PowerShell under `systemRoot` (checked as in
 * {@link windowsPowerShellPath}): its own modules only. A `PSModulePath` inherited from
 * PowerShell 7 puts that version's modules first, which Windows PowerShell can fail to load.
 */
export function windowsPowerShellModulePath(systemRoot: string | undefined): string | undefined {
  const powershell = windowsPowerShellPath(systemRoot);
  return powershell === undefined
    ? undefined
    : `${powershell.slice(0, -'powershell.exe'.length)}Modules`;
}

/**
 * `env` with `PSModulePath` (under any case, as Windows reads names) replaced by
 * {@link windowsPowerShellModulePath}, for a runtime whose spawn takes the whole environment.
 */
export function windowsCleanerEnv(
  env: Readonly<Record<string, string | undefined>>,
  systemRoot: string | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && name.toUpperCase() !== 'PSMODULEPATH') {
      result[name] = value;
    }
  }
  const modulePath = windowsPowerShellModulePath(systemRoot);
  if (modulePath !== undefined) {
    result.PSModulePath = modulePath;
  }
  return result;
}

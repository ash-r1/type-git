# Execution adapter contract

type-git never spawns processes itself. Every Git (and companion program) invocation goes
through the `ExecAdapter` in the context's `runtime` (`{ runtime: { exec, fs } }`, or
`createContext()` of a runtime entry). This page describes what the
built-in runner asks of an adapter, so that a custom adapter (for example one that restricts
which processes may start) knows which calls to accept and how to answer them.

The built-in adapters are `NodeExecAdapter` (`type-git/node`), `BunExecAdapter`
(`type-git/bun`) and `DenoExecAdapter` (`type-git/deno`).

## Methods the runner calls

| Method | Called by the runner | Notes |
| --- | --- | --- |
| `spawn(options, handlers?)` | Yes, for every text-output command and every internal probe | Required. |
| `spawnBytes(options, handlers?)` | For `command(..., { stdout: 'bytes' })` from `type-git/strict`, and for the functions that return file names (`status`, `diff` with `nameOnly`/`nameStatus`, `lsFiles`, `lsTree`, `grep`, `stashShow`, `worktreeList`, ...) | Optional. See [Without `spawnBytes`](#without-spawnbytes). |
| `spawnStreaming(options)` | No | Optional; offered to callers of the adapter only. |
| `getCapabilities()` | No | Required by the interface; informational. |

## `SpawnOptions` as the runner sends them

- `argv`: `[gitBinary, ...]` (or a companion program path). The first element is the program;
  arguments are never passed through a shell. Do not join them into a command line. No word
  contains NUL: the runner refuses such a word with `GitArgumentError` before calling the
  adapter, because a process argument cannot hold one. When a Git
  command also gets `cwd` (see below) and `gitBinary` is a relative path such as `./tools/git`,
  the runner prefixes the host process's current directory, so the program is the same one a
  call without `cwd` would run. A bare name such as `git` is left for `PATH` lookup. On Windows,
  libuv (used by Node and Bun) would look such a name up in the child's working directory, usually
  the repository, before `PATH`, so the bundled Node and Bun adapters resolve it against the
  child's `PATH` themselves (relative entries against the host process's current directory)
  and spawn the absolute path; a name not on `PATH` fails with `ENOENT`. An adapter of your own that spawns through libuv on Windows should do the same.
- `env`: the **complete** environment for the child. The runner has already resolved the
  inherited variables (see `inheritEnv` on the context), layered `env`, `home` and
  `pathPrefix` on top, and applied any per-call overrides. When the spawn also gets `cwd`, every
  relative or empty `PATH` entry (from `pathPrefix`, `env`, a per-call override, or the inherited
  value) is anchored to the host process's current directory, so the program search does not
  look inside the repository. Rooted entries, and quoted entries on Windows, are unchanged.
- `inheritEnv`: always `false` from the runner. The adapter must not merge the parent process
  environment underneath `env`; doing so would defeat the environment allowlist.
- `stdin`: `undefined`, a UTF-8 `string`, or a `Uint8Array`. When present, write all of it and
  then close standard input. When absent, the child's standard input should be closed or
  ignored (Node and Bun use `'ignore'`, Deno uses `'null'`). Since 0.6.0 the type is
  `string | Uint8Array`; earlier releases only sent strings.
- `cwd`: see [Working directory](#working-directory).
- `signal`: see [Cancellation](#cancellation).
- `killSignal`: the signal to stop the child with when `signal` fires. The runner never sets it,
  so the built-in adapters use their default, `SIGTERM`; they send `killSignal` when an adapter
  caller sets it. The runner keeps `SIGTERM` on purpose: Git removes its lock files (such as
  `.git/index.lock`) when it receives `SIGTERM`, while `SIGKILL` leaves them behind and later
  commands in the repository fail until the lock is removed by hand.

## Per-call environment

Every command function takes `env` in its options (`ExecOpts.env`) for that call only. The
runner lays it over the context's `env` and the open options' `env`, as if the context had set
it, so it reaches each process the call starts, internal probes included, and the settings
type-git applies after the context's `env` still hold:

- `GIT_TEXTDOMAINDIR` stays pointed at a path that holds no message catalog unless the context sets
  `localizedMessages: true`, so the messages that results and error kinds are read from stay
  English.
- `home` sets `HOME` (and `USERPROFILE`), and `pathPrefix` is prepended to `PATH`, over the
  call's values.
- Variables a function sets for its own output (`GIT_LITERAL_PATHSPECS=0` where a function reads
  patterns, `GIT_LFS_SKIP_SMUDGE=1` under an LFS skip mode, `GIT_LFS_FORCE_PROGRESS=1` with
  `onLfsProgress`) win over the call's values.
- The credential bridge's variables are set last. A credential helper configured on the context
  is passed with `-c credential.helper=` (which clears the list) and then the helper, after any
  `credential.helper` the call adds through `GIT_CONFIG_PARAMETERS` or `GIT_CONFIG_COUNT`, so
  only the context's helper is asked. Without one, helpers given through the environment are
  used as Git would use them; `GIT_ASKPASS`, `SSH_ASKPASS`, `GIT_SSH_COMMAND` and
  `GIT_TERMINAL_PROMPT` work as in Git.

With `audit.onTrace`, a call's `GIT_TRACE` acts as the context's would: `0` turns tracing off
(with a console warning), and a file path sends the trace there instead of to `onTrace`. Internal
probes run without trace variables either way.

`raw()` and `command()` from `type-git/strict` apply their `env` last instead, over all of the
above. A handle that a call returns (`clone`, `init`, `worktreeAdd`) runs later commands without
the call's `env`.

Variables that select the repository are not refused and act as they do in Git:

- A worktree handle runs Git with `-C <workdir>`, so `GIT_DIR`, `GIT_WORK_TREE` and
  `GIT_COMMON_DIR` redirect the call to another repository or worktree (checked with Git 2.43:
  `GIT_DIR` pointing at another repository makes `log` read that repository). Handles opened on a
  path inside `.git` carry their own `GIT_WORK_TREE`, which the call's value replaces.
- A bare handle passes `--git-dir <gitDir>`, which wins over `GIT_DIR`; `GIT_WORK_TREE` still
  gives the call a worktree.
- `GIT_INDEX_FILE` and `GIT_OBJECT_DIRECTORY` change the index and object store the call uses.
- The open options' settings that live in the environment (`literalPathspecs` as
  `GIT_LITERAL_PATHSPECS=1`, `ignoreSystemConfig` as `GIT_CONFIG_NOSYSTEM=1`) can be replaced
  by the call's values too; the functions still build their arguments for the handle's setting.
  On a `literalPathspecs` handle, `GIT_GLOB_PATHSPECS`, `GIT_NOGLOB_PATHSPECS` or
  `GIT_ICASE_PATHSPECS` in the call make Git refuse every command that takes a pathspec.

Leave these out of `env` unless the call is meant to work on that other location.

### Inside a Git hook or another Git process

Git sets some of these variables for the programs it starts, so a script that uses type-git from
a hook, `git rebase --exec` or `git filter-branch` finds them in its own environment (checked with
Git 2.43 and 2.98):

| Started by | Variables Git sets |
| --- | --- |
| `pre-commit`, `commit-msg` (plain `git commit`) | `GIT_INDEX_FILE=.git/index`, `GIT_PREFIX` |
| the same hooks under `git commit -a` or `git commit <paths>` | `GIT_INDEX_FILE` = an absolute path to a temporary index (`index.lock`, `next-index-*.lock`) |
| `post-checkout`, `pre-rebase`, `post-rewrite`, `git rebase --exec` | no repository variables (`GIT_PREFIX` only) |
| `git filter-branch` filters | `GIT_DIR` (absolute), `GIT_WORK_TREE=.`, `GIT_INDEX_FILE` (absolute) |

With the default `inheritEnv`, none of them reaches type-git's Git processes, so every call works
on the repository it was opened on, with that repository's own index. Two consequences:

- Under `git commit -a` or `git commit <paths>`, `status()` in a `pre-commit` hook reports the
  repository's `.git/index`, not the temporary index being committed (plain `git status` in the
  same hook reports the temporary one). To see what is being committed, pass the hook's value for
  that call, as in `git.status(repo, { env: { GIT_INDEX_FILE: process.env.GIT_INDEX_FILE } })`.
- `inheritEnv: true` (or a list naming these variables) forwards them to every call, as plain
  `git -C <path>` does. A call on another repository then reads the hook's index
  (`fatal: unable to read <object>`) or, under `filter-branch`, the rewritten repository instead
  of the one it was opened on. Pass them per call, only for the repository the hook runs in.

## Working directory

Git commands select the repository with an explicit flag. Companion programs (`scalar`,
`gitk`, `gitweb`) take no such flag, so for them the runner selects the repository through
`cwd` instead:

| Context | argv | `cwd` sent to the adapter |
| --- | --- | --- |
| Repository-agnostic (`raw(ctx, …)`, `version`, `clone`, `init`, …) | `git …` | `undefined` |
| Worktree repository | `git -C <workdir> …` | `<workdir>` if absolute, else `undefined` |
| Bare repository | `git --git-dir <gitDir> …` | `<gitDir>` if absolute, else `undefined` |
| Companion program, repository-agnostic | `<program> …` | `undefined` |
| Companion program, worktree repository | `<program> …` | `<workdir>` |
| Companion program, bare repository | `<program> …` | `<gitDir>` |

When a credential helper is configured, Git argv starts with
`git -c credential.helper=<helper>` before the context flag. With `provider`, `password` or
`token` (unless `configuredHelpers: 'keep'`) it starts with `-c credential.helper=` (empty, which
clears the helpers from the configuration files), and a configuration with `url` uses
`credential.<url>.helper` and `credential.<url>.username`.

### Credential bridge

`RuntimeAdapters.credential` (optional) lets type-git answer Git's credential requests from
JavaScript for `credential.provider`, `password` and `token`. Without it, those fields throw
`GitError` kind `CapabilityMissing`; `helper` and `helperPath` work with any adapter. The
Node.js, Bun and Deno adapters use `SocketCredentialBridge`:

- `helperCommand(slot)` returns a `credential.helper` value
  `!cd / && [VAR='value' …] '<runtime>' <eval args> '<program>' '<slot>'`. Git runs it with `sh`
  (also on Windows, through Git for Windows) and appends `get`, `store` or `erase`.
- `listen(answer)` opens one endpoint per command: a Unix domain socket in a new `0700`
  temporary directory, or a loopback TCP port on Windows. Its address and a random token are
  returned as environment variables (`TYPE_GIT_CREDENTIAL_ADDRESS`, `TYPE_GIT_CREDENTIAL_TOKEN`)
  that the runner adds to the command's environment. A connection with another token is closed
  without an answer. The endpoint closes when the command ends.
- `CredentialHelperRuntime` names the program that runs the helper. The defaults are
  `process.execPath` with `-e` (Node.js; `ELECTRON_RUN_AS_NODE=1` under Electron), with `-e` and
  `BUN_BE_BUN=1` (Bun), and with `eval --no-config` (Deno). Node.js also clears `NODE_OPTIONS`
  for the helper, so a preloaded module cannot write into the answer. Variables in its `env` are
  set for the helper process only, not for Git. `unavailable` (set for a Node.js single
  executable application and a `deno compile` executable) makes `helperCommand` throw
  `CapabilityMissing`. Before Deno 2.3 (no `Deno.build.standalone`), a compiled executable is
  recognized by a main module under `<temporary directory>/deno-compile-<executable name>`, or
  by any remote (`https:`) main module, since a compiled remote entry point keeps its URL and no
  executable name tells it apart; `deno run https://…` on those versions passes its own
  `SocketCredentialBridge` with a Deno runtime.
- A connection must send its request within 30 seconds and in at most 64 KiB.
- Under Deno, listening needs `--allow-net`; without it the command fails with `SpawnFailed`
  before Git starts.

`undefined` means "do not set one"; the child then inherits the host process's current
directory. The runner passes repository paths unchanged, as the table shows. Git commands get the
path in `-C` / `--git-dir` and, when the path is absolute on the host platform, also as `cwd`
(on POSIX a path starting with `/`; on Windows also `\x`, `C:\x`, `C:/x`, and UNC paths, but not
drive-relative `C:x`). A relative path is not sent as `cwd`, because Git resolves `-C` / `--git-dir`
against the working directory and would otherwise look in `<path>/<path>`; Git then resolves it
against the host process's current directory, as the Git CLI would. Companion programs get the
path only as `cwd`, whether absolute or not. Relative path arguments of a repository command
(for example `raw(repo, ['archive', '-o', 'out.tar', 'HEAD'])`) resolve inside the worktree for
a worktree repository, whether it was opened by an absolute or a relative path, because `-C`
changes Git's directory. For a bare repository they resolve inside the repository directory
when it was opened by an absolute path, and against the host process's current directory when
it was opened by a relative path, because `--git-dir` does not change Git's directory. `clone` and `init` are repository-agnostic: the
destination is a positional argument. Use absolute repository paths so that the selected
repository does not depend on the inherited directory and the adapter always receives `cwd` for
repository calls. `clone`, `init`, repository-agnostic calls, and calls on a repository opened by
a relative path get `cwd: undefined`, so an adapter that requires a working directory must
handle `undefined` (for example by using the host's current directory) instead of rejecting
these calls. Repository-agnostic calls are different: `raw(ctx, …)`, `command(ctx, …)`
and repository-agnostic companion programs run with `cwd: undefined`, so a command that needs a
repository (for example `raw(ctx, ['status'])`) resolves it from the host process's current
directory, as the Git CLI would. Open a repository and use `raw(repo, …)` to avoid that.

## Processes started by common operations

- Building a context starts nothing. `checkVersion(ctx)` and `version(ctx)` run
  `git --version` (repository-agnostic) on every call; nothing is cached.
- `openRepo(ctx, path)` and `openAnyRepo(ctx, path)` run one process,
  `git -C <path> rev-parse --is-bare-repository --is-inside-git-dir --show-cdup
  --is-bare-repository --git-dir` with `cwd: <path>` (the second `--is-bare-repository` marks
  where `--show-cdup` ends, since both paths may hold line breaks); `openBareRepo(ctx, path)`
  runs the same with `-c safe.bareRepository=all`, so Git still applies its other checks, such as
  the owner's, and opens a bare repository that `safe.bareRepository=explicit` would refuse.
  `openAnyRepoEx(ctx, path)` and the untrusted opens (`openUntrustedRepo`, ...; they run
  `git --version` first, to require Git 2.38, and then the configuration checks) may run more:
  1. `git -C <path> rev-parse --is-bare-repository --is-inside-git-dir --show-cdup
     --is-bare-repository --git-dir` with `cwd: <path>`.
  2. Only if step 1 exits non-zero with Git's `safe.bareRepository=explicit` refusal
     (`cannot use bare repository`): step 1 again with `-c safe.bareRepository=all`, which Git
     checks before its other rules, such as the owner's.
  3. Only if step 2 succeeds: `git --git-dir <gitDir> rev-parse --is-bare-repository` with
     `cwd: <path>`. Git trusts an explicit `--git-dir`, so this opens a bare repository that
     `safe.bareRepository=explicit` refused. `<gitDir>` is `path`, or the repository step 2's
     `--git-dir` names when `path` is a directory inside it.

  Every step gets the open's `signal` (`GitOpenOptions.signal`), when one is given; the handle
  does not keep it.

  Step 1 runs with untranslated messages even with `localizedMessages`, so the refusal is
  recognized. Any other failure of step 1 (for example `detected dubious ownership` when
  `safe.directory` does not allow the repository) or a failure of step 2 throws at once.
  Every step follows the `cwd` rule above, so a relative `<path>` runs with `cwd: undefined`.
  When step 3 fails, the `GitError` (kind `NonZeroExit`) carries step 3's `exitCode` and
  `stderr`, and `context.firstProbe` carries step 1's `argv`, `exitCode` and `stderr`; step 3
  only says `not a git repository`, so the message comes from step 1's first `fatal:` line: `Not a git
  repository: <path> (<fatal: line>)` when Git said it found no repository, and otherwise Git's reason
  without `fatal: `, followed by `(opening <path>)` unless it is `cannot change to '<path>': ...` (for example
  `bad boolean config value 'x' for 'core.filemode' (opening <path>)`).
  When step 1 or step 2 fails, the top-level `exitCode` and `stderr` are that step's.
  When step 1 fails but step 3 reports a non-bare Git directory (for example `<worktree>/.git`
  under `safe.bareRepository=explicit` on some Git versions), opening throws `NonZeroExit` with the message
  `Not an openable repository: <path> (<step 1's fatal: line>)`, since commands run with
  `-C <path>` would fail the same way.

  If an absolute `<path>` does not exist, step 1 cannot start because its working directory is
  missing (the built-in adapters report this like a missing program, `spawn git ENOENT`). Opening
  then checks `fs.exists(<path>)` and throws a `GitError` with kind `NonZeroExit` and the message
  `cannot change to '<path>': No such file or directory`, as Git's `-C` words it, with
  `context.argv` and `context.workdir` but no `exitCode` or `firstProbe`, since Git never ran;
  step 2 does not run. On Linux and macOS an absolute `<path>` that is a file, or that has a
  file along it, is reported the same way with `Not a directory`. When `<path>` exists but
  the start failed anyway (Windows reports a file used as the working directory as `ENOENT`,
  and `fs.exists('<path>/.')` finds the file), opening starts no other Git process: it asks the
  adapter's `isDirectory` (which does not read `<path>`), and a file is reported with the
  same `NonZeroExit` error and `Not a directory`, with the failed step 1's `context.argv` and no
  `exitCode` or `stderr`. A directory, or an adapter without those methods, leaves the start
  failure as it was (`SpawnFailed`). An `EACCES` start failure for a directory that may not be
  entered (`fs.exists('<path>/.')` fails while `fs.exists('<path>')` succeeds) is reported the
  same way with `Permission denied` and `category` `permission`; a Git binary that may not run, or
  a missing one, stays `SpawnFailed` when `<path>` is a usable directory. A missing `<path>`, or (on Linux and macOS) one that is a file
  or has a file along it, is reported as above without checking that Git can start, since the
  working directory fails first. A relative `<path>` that does not exist runs without `cwd`, so
  step 1 starts and fails with `cannot change to '<path>'`, and opening throws that
  `NonZeroExit` error at once, with step 1's `exitCode` and `stderr`; it is not retried.
- Typed `command()` calls (`type-git/strict`) may start **internal probes** before the real command when the
  result depends on how the installed Git parses an argument (for example `git <command> -h`,
  `git --exec-path`, or a probe inside a throwaway bare repository created with
  `git init --bare --quiet <tempdir>` in a fresh temporary directory). Probes use the same
  `env` overrides and `signal` as the call, but `GIT_TRACE*` variables are removed and audit
  hooks are not notified. Most calls need no probe.
- Typed command functions (`status()`, `log()`, …) start the Git command they wrap, and
  sometimes a short query such as `rev-parse`.

## Results and errors

Resolve with `SpawnResult`:

- `exitCode`: the process exit code, or `-1` when unknown or when a signal stopped the process
  (the built-in adapters report `-1` then, not the shell's `128 + n`, wherever the runtime reports
  the signal; Deno on Windows reports none, so a killed process there has an ordinary code).
- `signal`: the terminating signal name, if any.
- `aborted`: `true` when the process was stopped because `signal` fired.
- `stdout` / `stderr`: the complete output. `stderr` is always text.

A non-zero exit is **not** an adapter error: resolve normally and let the caller decide. Reject only
when the process could not be started or driven (the runner wraps the rejection in a `GitError` with
kind `SpawnFailed`, or `Aborted` if the call's signal had fired). The Node and Deno adapters also
stop Git (with its descendants, as for an abort) and reject with a `GitError` of kind
`OutputTooLarge` when text stdout grows past the longest string V8 can hold
(`buffer.constants.MAX_STRING_LENGTH` in Node, about 536 million characters); in Node appending past
it would throw where no caller can catch it, and in Deno Git would be left blocked on the full pipe.
The runner adds the command to that error. Bytes output (`spawnBytes`) is not bound by the string
length. `spawnStreaming` keeps streaming the lines in that case, and only its `wait()` rejects.

A caller that stops iterating a `spawnStreaming` handle's `stdout` or `stderr` early (`break`)
closes that pipe in all three built-in adapters, so Git stops at its next write to it (`SIGPIPE`)
instead of running on while the adapter collects the rest for `wait()`. (Bun on macOS starts its
children with `SIGPIPE` blocked: Git then gets `EPIPE` and exits with code 141 instead.) Git is not
signalled then, so a process it started that keeps running, such as the remote helper of a `fetch`,
is left running as when Git exits on its own; call `kill()` or dispose the handle to stop them too.
(The adapters do not do this themselves: a closed `stdout` stops Git only if it writes there again,
so a `fetch` whose output is abandoned still runs to the end, and once Git has exited its
descendants can no longer be told from other processes.)

All three adapters keep a `spawnStreaming` handle's whole output for `wait()`, read or not. Bun
and Deno split each stream in two (`ReadableStream.tee()`), one for the iteration and one for
`wait()`, so output on a stream that is never iterated is also queued for the iteration until
the handle settles, about twice the memory Node needs. Iterate both streams, or stop iterating
the one you do not need, when the output can be large.

When a built-in adapter cannot start the program, the error it rejects with is the runtime's
own, and its message differs: Node `spawn <program> ENOENT`, Bun
`ENOENT: no such file or directory, posix_spawn '<program>'`, Deno
`Failed to spawn '<program>': No such file or directory (os error 2)` (a `NotFound`). Through
type-git's functions every one of them becomes a `GitError` of kind `SpawnFailed`. A spawn whose
`cwd` no longer exists (a repository directory removed after its handle was made; the runner
passes a `cwd` for an absolute `workdir` or `gitDir`, and for companion programs) fails the same
way, and Node and Bun word it as if the program were missing (`spawn git ENOENT`; Deno says
`No such cwd`); after a failure worded as not found, the runner checks the directory and reports
`The repository directory does not exist: <dir> (<the runtime's message>)`. A directory replaced by
a file gives `spawn ENOTDIR` (Node), `ENOTDIR: not a directory, posix_spawn 'git'` (Bun) or
`cwd is not a directory` (Deno), reported as `The repository directory is not a directory: <dir>
(...)`.

`handlers.onStderr` is supplied only when progress callbacks or trace hooks need incremental
stderr; call it with each chunk as it arrives. `handlers.onStdout` is not used by the runner.

### Standard input write failures

When Git closes standard input (by exiting or closing it) before the adapter has written all of
it, a pending or later write fails. The built-in adapters
ignore that early-close error (`EPIPE`, or `EOF` on Windows, in Node; `BrokenPipe` in Deno),
report Git's own exit result, and set `stdinError` on the result to the error code or name.
In Node and Deno any other stdin error rejects the spawn. Bun hands the input to `Bun.spawn`,
which reports no write error, so the Bun adapter never sets `stdinError`.

The runner copies `stdinError` to `RawResult.stdinError`. With `failOnStdinError: true` on
`raw()` or strict `command()`, a result with `stdinError` and exit code 0 (not aborted or
killed by a signal) throws a `GitError` with kind `StdinWriteFailed` instead. A non-zero exit
is reported as usual: a returned result carries `stdinError`, while the `NonZeroExit` error
thrown with `throwOnNonZero` does not. A custom adapter
that does not set `stdinError` keeps working; the option then never throws.

A write fails when Git has already closed its standard input (by exiting or by closing it)
at the time of the write, whether or not the buffer has room. Input that fits in the pipe or
socket buffer (64 KiB to several hundred KiB, depending on the OS and runtime) is usually
written in full before that happens, so a small input is usually not reported even when Git
did not read it. A caller that must know Git consumed a small input needs to check the
command's output. Empty input is never written, so it is never reported.

## Cancellation

- If the call's `AbortSignal` is already aborted, the runner returns
  `{ exitCode: -1, aborted: true }` without calling the adapter.
- Otherwise the adapter should stop the child when the signal fires and resolve with
  `aborted: true`. The built-in adapters send `killSignal` (`SIGTERM` when unset) and remove
  their abort listener when the process closes. They do not escalate to `SIGKILL`, because a
  killed Git leaves its lock files behind (see `killSignal` above): a child that ignores
  `SIGTERM` keeps running, and the call resolves when it exits. Each signalled Git process
  removes its own lock files; a descendant that is not signalled (see below) keeps its own. On
  Windows the process is ended forcefully whichever signal is sent, so an aborted Git leaves its
  lock files there (checked in CI for Bun and Deno with `git commit`; Node documents the same for
  `kill()`). A `killSignal` other than `SIGTERM` or `SIGKILL` throws `TypeError`.
  `SpawnHandle.kill()` and disposing a handle do not use `killSignal`. See
  [Lock files left by an abort](#lock-files-left-by-an-abort).
- Git does not stop every process it starts: it leaves its remote helper (`git remote-http`)
  running when it is signalled, so an aborted `clone`, `fetch` or `push` over HTTP would keep
  the helper and its connection open until the server answers or closes it. A terminal's Ctrl-C
  does not have this problem, since it signals the whole foreground process group. On Linux,
  macOS and the other POSIX systems, the built-in adapters do the same for the process they
  stop: right before they signal it, they read the process table, and then send the same signal
  to its descendants that are still in its process group. Node and Bun read `/proc` on Linux and
  run `/bin/ps` elsewhere; Deno runs `/bin/ps`, and only when it has an unscoped `--allow-run`
  (it checks with `Deno.permissions.querySync`, which never prompts). `SpawnHandle.kill()` and
  disposing a handle do the same. Besides remote helpers, this reaches every descendant in the
  group at that moment, as Ctrl-C would: hooks, credential helpers, editors, askpass programs,
  `git-lfs filter-process`, and a background process that has not left the group, with
  `SIGKILL` when `killSignal` is `SIGKILL`. Not signalled either: Git's own background processes,
  which Git starts to outlive the command, recognized by their command line (`git` or
  `git-<command>` as the program, then `fsmonitor--daemon` or `credential-cache--daemon`), and
  their descendants. Before Git 2.55, `git fsmonitor--daemon` stays in Git's group (Git 2.55 and
  later start it in a session of its own), and `git credential-cache--daemon` does too, though it
  stops being Git's descendant once the `git credential-cache` that started it exits. Automatic
  `gc` and `maintenance` (`git maintenance run --auto --detach`) start a new session of their own
  after their foreground tasks, which are part of the command and are signalled, as by Ctrl-C;
  Git removes its lock files on `SIGTERM`. Not signalled: a descendant that left the group (one
  that called `setsid()`, as the ssh ControlPersist background process does) and everything
  below it; processes the spawned process left behind when it exited before the
  abort (they are no longer its descendants); and every descendant when the table cannot be read
  (no `/bin/ps`, or Deno without that permission). `ps` gets 1 second: past it, it is killed with
  `SIGKILL` and only the spawned process is signalled. Deno does not wait for the killed `ps`, so
  its abort is delayed by at most that second; Node and Bun wait for it to exit, which takes
  longer only while a `ps` blocked in the kernel finishes its system call (no signal can cut that
  short). Node and Bun read the table synchronously in the abort listener (on Linux, a `/proc` scan
  that takes about a millisecond per hundred processes); Deno can only run `ps` asynchronously,
  so it signals the process once `ps` has answered, usually some tens of milliseconds later.
  The process itself is started as before (no new session or process group), so Ctrl-C and
  Git's terminal prompts are unchanged.
- On Windows the helper (`git-remote-http.exe`, under one or two `git.exe` wrappers) also keeps
  running after Git is ended, with its connection open (checked on the GitHub Actions Windows
  runner with Git for Windows 2.56 for `clone`, `fetch` and `push` in Node, Bun and Deno).
  Windows has no process groups to signal and does not reparent: a process keeps the pid of
  its exited parent as its parent pid, and Windows reuses pids, so a parent pid alone does not
  tell Git's helper from an unrelated process (this is why `taskkill /T` is not used). The
  built-in adapters first end the spawned process, as before, and then start Windows
  PowerShell (`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`, never looked up
  on `PATH`) without waiting for it. It lists the processes with their creation times
  (`Win32_Process`) and ends the processes that name the ended process as their parent and were
  created between its start and its end (the window opens 20 ms before the start, since Windows
  stamps creation times from a coarser clock; a process stamped in those 20 ms is taken only
  when it is Git, `git.exe` or `git-<command>.exe`, since it may also be a child of the pid's
  previous holder), and, below those, every process created after the
  parent it names. It ends each one through a handle it opens first, and only when the process
  behind that handle still has the listed creation time, so a pid freed and reused in the
  meantime is left alone. When the wall clock and the monotonic clock disagree by more than a
  second on the time since the spawn, the clock was changed while the command ran (as a time
  sync can). Set forward, it takes the processes stamped in either of the two ranges the
  change can have left (the run's length after the spawn and before the stop); set back, only
  those stamped between the spawn and the stop, since the rest of those ranges holds the
  stamps of other holders' children too. Either way it then takes only the command's own
  children, since a clock set back (also as one of several changes) breaks the order of the
  stamps, which then no longer tell a grandchild from a process of an earlier holder of its
  parent's pid (a grandchild such as a remote helper's ssh is then left running). Nothing is
  started when `Date` is not the built-in
  one (as test fake timers install). Git's background processes and their descendants are left
  running, as on POSIX, and so is `git maintenance run --detach` (the automatic maintenance after
  `fetch`, `commit`, `merge` and others): Git for Windows cannot detach it, so it runs under Git,
  and ending it would leave its lock files. They are recognized by the process name (`git.exe` or
  `git-<command>.exe`) and the command line after the program, split on whitespace. The abort
  is not delayed by it; the helper is usually gone within a second or two, the time PowerShell
  takes to start. `SpawnHandle.kill()` and disposing a handle do the same. Nothing more than
  before happens when PowerShell is missing, cannot start, fails or is slow: the call has already
  resolved (checked on the GitHub Actions runner: with the execution policy set to `Restricted`
  by group policy the script runs as usual, since it is passed with `-EncodedCommand`; in
  Constrained Language Mode it runs without an error in about half a second but ends nothing;
  with `powershell.exe` disallowed by a software restriction policy, starting it fails at
  once). It gets Windows PowerShell's own `PSModulePath`, since one inherited from PowerShell 7 can keep its modules from loading. Deno
  starts it only with an unscoped `--allow-run` and access to the `SystemRoot` variable (checked
  with `Deno.permissions.querySync`). Not ended: descendants of processes the spawned process
  left behind when it exited before the abort, processes created after PowerShell has listed
  them, and everything when the program exits right after the abort, before PowerShell is done
  (seen under Node, Bun and Deno; started detached, without a console, PowerShell does not run
  the script).
  Not ruled out, though narrow (not observed): under Bun and Deno, when the spawned process
  exits by itself and Windows hands its pid to a new process in the few milliseconds before the
  runtime reports the exit, an abort in that moment also ends the new process's children
  created by then, since they name the pid and fall in the window (Node keeps the process handle
  open until it reports the exit, so the pid cannot be reused before). Below the first level, a
  process created in the same timer tick (15.6 ms by default) as the parent it names, by an
  earlier holder of that parent's pid, is not told apart either.
- A descendant that keeps running holds the output pipes open. So that the call does not wait
  for it, the built-in adapters stop waiting for output 100 ms after the aborted process has
  exited (or, when the abort comes later, 100 ms after the abort):
  - Node closes the pipes and resolves with the output read so far, in `spawn`, `spawnBytes`
    and `spawnStreaming` (whose `stdout`/`stderr` iterations then end).
  - Bun and Deno resolve `spawn`/`spawnBytes` with empty `stdout` and `stderr` (the whole output
    when the pipes close within the 100 ms). Their readers keep running until the descendants
    close the pipes, but stream handlers are no longer called once the output has been given
    up. Their `spawnStreaming` still waits for the pipes to close.
  - Deno, in all three methods, also stops waiting for a write to standard input that a
    descendant holds open without reading it: 100 ms after the abort, or after the output wait
    when the abort came earlier, the call resolves without the write's outcome.

### Lock files left by an abort

An aborted Git can leave its lock files behind when the abort comes while it holds them and it
cannot remove them: on Windows, and elsewhere when `killSignal` is `SIGKILL`. (A descendant
that keeps running after the abort holds its own locks until it exits.) Which files depend on
the command, for example `index.lock`, `HEAD.lock`, `config.lock`, `packed-refs.lock`,
`shallow.lock` or `refs/heads/<branch>.lock`, in the repository's Git directory (for a linked
worktree, `index.lock` and `HEAD.lock` are under `worktrees/<name>/` of the common Git
directory). type-git does not remove them and does not report them with the `Aborted` error: a
lock file of the same name may belong to another Git process that is still running in the
repository, and removing that one would let two processes write the same file.

The next command that needs the same lock fails with `NonZeroExit` and Git's own message, and
`isLockConflict()` on the `GitError` returns `true` (its `category` is `permission`, whichever
command and Git release report the lock, unless `stderr` also holds a message of a category that
is checked first, such as a `CONFLICT (content)` line). `isRetryable()` is `false` for it: the lock may belong
to a Git process that is
about to release it, but a left-over one stays until someone removes it, and Git already waits
a little for some locks (such as `core.filesRefLockTimeout` for refs). For most locks the
message names the lock file:

```text
fatal: Unable to create '/path/to/repo/.git/index.lock': File exists.

Another git process seems to be running in this repository, e.g.
an editor opened by 'git commit'. Please make sure all processes
are terminated then try again. If it still fails, a git process
may have crashed in this repository earlier:
remove the file manually to continue.
```

The prefix can be `error:` as well as `fatal:`, depending on the command. A left-over
`config.lock` is reported as `error: could not lock config file <file>: File exists`, which
names the configuration file; the lock is that path with `.lock` appended. `cherry-pick`,
`revert` and `rebase` report their own files as `error: could not lock '<file>': File exists`
(for example `.git/MERGE_MSG`). The reftable backend says only `cannot lock references` (the
lock is `reftable/tables.list.lock`).

For some failures `isLockConflict()` is `false`, because their message does not show that a
lock file exists: renaming or removing a config section (`git branch -m`, `git remote rename`)
prints `error: could not lock config file <file>` without a reason, the same as when the file
cannot be written; `git stash` before Git 2.56 and `git pack-refs` on a reftable repository
fail without any message. A lock taken in a remote repository does not count when Git relays its
message as `remote: error: ...`; a push to a local path can print the other repository's lock
message without that prefix, and that one counts. Other kinds of contention, such as
`gc is already running`, are not lock files and do not count.

To recover, make sure no Git process is still running in the repository (including the
descendants of the aborted one, such as an editor started by `git commit`), then delete the
lock file and run the command again. A lock file holds only the new content Git had not yet
committed, so deleting it does not lose the file it locks. The aborted operation itself may
have stopped half way (a commit object written but the branch not moved, or a checkout that
updated part of the worktree), so check the state with `git status` before going on.

### Aborting a transfer

The following was checked with real Git (2.43 on Linux, 2.56.1 on macOS and Windows) and
git-lfs 3.8.1, with each of the Node, Bun and Deno adapters, by aborting while data was flowing
or while Git waited for a credential: `clone`, `fetch` and `push` over smart HTTP and over ssh
(with a `GIT_SSH_COMMAND` script in place of an ssh client), `lfsPull` and `lfsPush` over HTTP,
`clone` with `recurseSubmodules` and `submoduleUpdate` (both with `jobs: 3`), `clone` and `fetch`
while a credential helper or `GIT_ASKPASS` program had not answered, and `restore` and `diff` in
a partial clone (`filter: 'blob:none'`) while Git fetched the missing objects. In every case the
call rejected with kind `Aborted`, no Git process, remote helper, ssh command, credential helper
or git-lfs process of the call was left running (except as noted for Windows below), an aborted
`clone` removed its destination (on Windows with `recurseSubmodules` after retrying, see below),
and on Linux and macOS running the same command again in the
same repository succeeded (`git fsck` reported no errors afterwards).

- Git can leave a temporary pack, `objects/pack/tmp_pack_*`, when it writes what it receives
  with `git index-pack`: a fetch of at least `fetch.unpackLimit` objects (100 by default) and the
  fetch of a partial clone's missing objects. Git leaves it on a terminal's Ctrl-C as well. It
  does not get in the way of later commands; `git count-objects -v` counts it as garbage, and
  `git gc` removes it once it is older than `gc.pruneExpire` (two weeks by default), or at once
  with `--prune=now`. A smaller fetch is unpacked into loose objects and leaves nothing.
- git-lfs keeps the part of each object it had downloaded when `git lfs pull` was aborted, under
  `.git/lfs/incomplete/`. A later pull that succeeds does not remove them, nor does
  `git lfs prune`, and type-git leaves them too. They can be deleted when no git-lfs process is
  running in the repository.
- Large LFS objects, checked by hand on Linux (git-lfs 3.8.1, a 4.6 GiB object, a local LFS
  server, each of the three adapters): `lfsPush` and `lfsPull` complete, `onLfsProgress` reports
  byte counts past 4 GiB, and an abort part way rejects with kind `Aborted` and
  leaves no git-lfs process. The push, pull and abort part of this (with Node.js) can be run on
  the hosted Linux, macOS and Windows runners with the manually started `LFS large transfer`
  workflow (`.github/workflows/lfs-large.yml`, `scripts/lfs-large-check.mjs`). An aborted download is not resumed: git-lfs leaves its part in
  `.git/lfs/incomplete/` under a name the next `lfsPull` does not look for, and that call
  starts the object again from its first byte. (When the server breaks a download off, git-lfs
  keeps the part as `<oid>.part` and asks for the rest with a `Range` header next time, if the
  server supports it.) A transfer the server breaks off is
  retried by git-lfs itself (`lfs.transfer.maxretries`, eight by default, with growing delays)
  before the call fails, so it can take a minute to fail.
- The server is a separate matter. A smart HTTP server can keep its `git receive-pack` running
  after the client has gone, until it notices that the connection is closed.
- On Windows, where Git is ended without a chance to clean up, the abort also leaves what an
  interrupted Git leaves (see [Lock files left by an abort](#lock-files-left-by-an-abort)): for
  example `index.lock` after `restore` in a partial clone, and, after `submoduleUpdate`, a
  submodule whose clone was cut short, for which the next `submoduleUpdate` fails with
  `Unable to find current revision in submodule path`. Remove that submodule's Git directory
  (`.git/modules/<name>`) and its directory in the worktree, then update again. `clone` removes
  its destination as elsewhere; with `recurseSubmodules` the submodules' Git processes still
  hold files open for a moment after the abort, so the removal is retried for about three
  seconds and is given up (leaving the destination) if it still fails. A submodule's Git that has
  not been ended yet can also create files in the destination again after it was removed.
- On Windows, a program started by a shell script that Git runs (a credential helper or
  `GIT_ASKPASS` program written as a script, and likewise a hook or a `GIT_SSH_COMMAND` script)
  is left running: Git for Windows runs the script with its MSYS2 `sh`, which starts programs
  through an intermediate process that exits, so their parent process id names no running
  process and the abort cannot tell them from unrelated processes. The `sh` itself is ended. In
  the check, the `sleep` a helper script was waiting on kept running.
- With a real ssh client, checked on Linux (OpenSSH 9.6 client and `sshd` on localhost,
  Git 2.43, each of the three adapters): `clone`, `fetch` and `push` aborted while the server had
  not answered yet and while data was flowing rejected with kind `Aborted`, and no `ssh` or Git
  process of the call was left. With connection sharing, both a master started beforehand
  (`ssh -M -S <socket> -fN`) and one that the aborted call itself started
  (`ControlMaster=auto` with `ControlPersist`) kept running, and the next `fetch` through it
  succeeded: the master puts itself in a session of its own, which the abort leaves alone.
  With `ControlMaster=auto` and no `ControlPersist`, the master is the call's own `ssh` and ends
  with it, as without connection sharing.
  On the server, `sshd` does not end the command when the client goes away: `git upload-pack`
  and `git receive-pack` end when they next read or write, and an aborted `push` leaves
  `objects/tmp_objdir-incoming-*` (`git receive-pack`'s quarantine) in the server repository.
- PuTTY's `plink` (0.81, on Linux) was checked for its error output only (see the error
  categories), not for aborts.
- On macOS and Windows, only what `src/impl/ssh-real.test.ts` checks in CI with the Node adapter
  (it also runs on Linux): `clone`, `fetch`, `push`, an aborted `clone` (waiting and while data
  flows) and the error categories, plus, on macOS, a shared connection that survives an aborted
  `fetch`. The Bun and Deno adapters run the same checks (`test/bun/ssh-real.test.ts`,
  `test/deno/ssh-real.test.ts`) in CI on Linux and macOS, with aborted `fetch` and `push` too,
  and after each abort they check that no process the test started is left, other than `sshd`
  and what it runs; not on Windows. On Windows the client is Git for
  Windows' `ssh` and the server is Windows' own OpenSSH `sshd.exe` (Git for Windows ships none),
  run as the CI user with Git for Windows' `sh` as its `DefaultShell`. Connection sharing
  (`ControlMaster`) is not checked there.
- Not checked: aborts with `plink`, and transfers through a proxy.

## Without `spawnBytes`

`spawnBytes` is optional. Without it, any call that requests byte output
(`command(..., { stdout: 'bytes' })`) throws a `GitError` with kind `CapabilityMissing`
("The selected execution adapter does not support binary stdout") instead of starting the
command. Text-mode probes may still run before that error, and a call whose `AbortSignal` is
already aborted returns `aborted: true` first. Text-output calls are unaffected.

The functions that return file names read Git's output as bytes so that a name that is not valid
UTF-8 comes back in Git's quoted form (`"caf\351.txt"`). Without `spawnBytes` they read it with
`spawn`, as text, and such a name comes back with U+FFFD for each byte that does not decode.

## `FsAdapter`

The runner and command functions call these `FsAdapter` methods:

- `exists` / `deleteDirectory`: `clone` and `init` check whether the destination already
  exists, and remove a destination they created if the call is aborted. That removal is
  best-effort: a failure with `EBUSY`, `EPERM`, `EACCES`, `ENOTEMPTY`, `EMFILE` or `ENFILE`
  (or Deno's `Busy` or `PermissionDenied`) is retried for about three seconds, and a removal that
  still fails, or fails otherwise, is given up and the call rejects with `Aborted` all the same.

- `createTempFile` / `deleteFile`: `deleteFile` on a path returned by `createTempFile` should
  release everything that call allocated (the built-in adapters also remove the private
  directory holding the file).
- `createTempDirectory` (optional, since 0.6.0) / `deleteDirectory`: used for probes that
  need an empty repository. When it is missing, the runner creates a temp file with
  `createTempFile` and uses the sibling path `<file>-repo`, removing both afterward.
  `deleteDirectory` is also called when `git init` failed before creating that directory, so
  it must succeed when the path does not exist (the built-in adapters ignore a missing path).
- `readFile` / `writeFile` (optional): when missing, the probes that need them are skipped and
  the command runs without that extra validation.
- `isDirectory` (optional): when an open function cannot start Git in a rooted `<path>`, it tells
  a file (reported as `cannot change to '<path>': Not a directory`) from a directory without
  reading `<path>`; without it the spawn failure is reported unchanged. A worktree command whose
  repository directory became a file reports `The repository directory is not a directory: <dir>
  (...)`, as described above.

`tail` and `tailStreaming` are part of the interface but are not called by the runner.

## Node and Bun options

`NodeExecAdapter` and `BunExecAdapter` accept a small, vetted set of spawn options:

```ts
import { createContext, createNodeAdapters, NodeExecAdapter } from 'type-git/node';

const ctx = createContext({ windowsHide: true });
// or
const adapters = createNodeAdapters({ windowsHide: true });
// or
const exec = new NodeExecAdapter({ windowsHide: true });

// Bun: the same option on createContext(), createBunAdapters() and BunExecAdapter
import { createContext as createBunContext } from 'type-git/bun';
const bunCtx = createBunContext({ windowsHide: true });
```

`windowsHide` hides the console window Windows would otherwise open for each Git process. It
defaults to the runtime's default (`false`). The Deno adapter has no such option. Options such as
`shell` are intentionally not exposed, because they would let Git arguments be reinterpreted.

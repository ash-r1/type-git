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
| `spawnBytes(options, handlers?)` | Only for `command(..., { stdout: 'bytes' })` from `type-git/strict` | Optional. See [Without `spawnBytes`](#without-spawnbytes). |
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
- `openRepo(ctx, path)`, `openBareRepo(ctx, path)`, `openAnyRepo(ctx, path)` (with
  `untrusted: true`, `git --version` runs first, to require Git 2.38):
  1. `git -C <path> rev-parse --is-bare-repository` with `cwd: <path>`.
  2. Only if step 1 exits non-zero with Git's `safe.bareRepository=explicit` refusal
     (`cannot use bare repository`) and `probeBare` is not `false`: step 1 again with
     `-c safe.bareRepository=all`, which Git checks before its other rules, such as the owner's.
  3. Only if step 2 succeeds: `git --git-dir <path> rev-parse --is-bare-repository` with
     `cwd: <path>`. Git trusts an explicit `--git-dir`, so this opens a bare repository that
     `safe.bareRepository=explicit` refused. Pass `probeBare: false` to skip steps 2 and 3.

  Step 1 runs with untranslated messages even with `localizedMessages`, so the refusal is
  recognized. Any other failure of step 1 (for example `detected dubious ownership` when
  `safe.directory` does not allow the repository) or a failure of step 2 throws at once.
  Every step follows the `cwd` rule above, so a relative `<path>` runs with `cwd: undefined`.
  When step 3 fails, the `GitError` (kind `NonZeroExit`) carries step 3's `exitCode` and
  `stderr`, and `context.firstProbe` carries step 1's `argv`, `exitCode` and `stderr`; step 3
  only says `not a git repository`, so the message also ends with step 1's first `fatal:` line.
  When step 1 or step 2 fails, the top-level `exitCode` and `stderr` are that step's.
  When step 1 fails but step 3 reports a non-bare Git directory (for example `<worktree>/.git`
  under `safe.bareRepository=explicit` on some Git versions), opening throws `NonZeroExit` with the message
  `Not an openable repository: <path> (<step 1's fatal: line>)`, since commands run with
  `-C <path>` would fail the same way.

  If an absolute `<path>` does not exist, step 1 cannot start because its working directory is
  missing (the built-in adapters report this like a missing program, `spawn git ENOENT`). Opening
  then checks `fs.exists(<path>)` and throws a `GitError` with kind `NonZeroExit` and the message
  `Not a git repository: <path> (cannot change to '<path>': No such file or directory)`, with
  `context.argv` and `context.workdir` but no `exitCode` or `firstProbe`, since Git never ran;
  step 2 does not run. On Linux and macOS an absolute `<path>` that is a file, or that has a
  file along it, is reported the same way with `Not a directory`. When `<path>` exists but
  the start failed anyway (Windows reports a file used as the working directory as `ENOENT`,
  and `fs.exists('<path>/.')` finds the file), opening runs `git -C <path> rev-parse ...`
  once more without `cwd` (untranslated; the run is reported to `audit` like the other
  steps) and, if Git refuses with `cannot change to '<path>': ...`, throws the same
  `NonZeroExit` error with Git's reason (Git for Windows says `Invalid argument`), that run's
  `exitCode` and `stderr`, and the failed step 1's `context.argv`. Only `ENOENT` and
  `ENOTDIR` start failures are converted, and only when `<path>` is missing, has a file along
  it, or Git's own `-C` also refuses it, so a permission error (`EACCES`) stays
  `SpawnFailed`, and so does a missing Git binary when `<path>` is a usable directory. A
  missing `<path>`, or (on Linux and macOS) one that is a file or has a file along it, is
  reported as above without checking that Git can start, since the working directory fails
  first. A relative `<path>` that does not exist runs without `cwd`, so
  both steps run and fail, and opening throws the `NonZeroExit` error above with `firstProbe`
  (step 1 says `cannot change to '<path>'`).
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

- `exitCode`: the process exit code, or `-1` when unknown (for example, killed by a signal).
- `signal`: the terminating signal name, if any.
- `aborted`: `true` when the process was stopped because `signal` fired.
- `stdout` / `stderr`: the complete output. `stderr` is always text.

A non-zero exit is **not** an adapter error: resolve normally and let the caller decide.
Reject only when the process could not be started or driven (the runner wraps the rejection
in a `GitError` with kind `SpawnFailed`, or `Aborted` if the call's signal had fired).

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
  `SIGKILL` when `killSignal` is `SIGKILL`. Not signalled: a descendant that left the group (one
  that called `setsid()`, as the ssh ControlPersist background process does) and everything
  below it; processes the spawned process left behind when it exited before the
  abort (they are no longer its descendants); and every descendant when the table cannot be read
  (no `/bin/ps`, or Deno without that permission). `ps` gets 1 second: past it, it is killed with
  `SIGKILL` and only the spawned process is signalled. Deno does not wait for the killed `ps`, so
  its abort is delayed by at most that second; Node and Bun wait for it to exit, which takes
  longer only while a `ps` blocked in the kernel finishes its system call (no signal can cut that
  short). Node and Bun read the table synchronously in the abort listener (on Linux, a `/proc` scan
  that takes about a millisecond per hundred processes); Deno can only run `ps` asynchronously,
  so it signals the process once `ps` has answered, usually some tens of milliseconds later. On
  Windows only the spawned process is signalled, so the helper keeps running there. The process
  itself is started as before (no new session or process group), so Ctrl-C and Git's terminal
  prompts are unchanged.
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
`isLockConflict()` on the `GitError` returns `true` (its `category` is whatever it was before,
usually `unknown`). `isRetryable()` is `false` for it: the lock may belong to a Git process that is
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

## Without `spawnBytes`

`spawnBytes` is optional. Without it, any call that requests byte output
(`command(..., { stdout: 'bytes' })`) throws a `GitError` with kind `CapabilityMissing`
("The selected execution adapter does not support binary stdout") instead of starting the
command. Text-mode probes may still run before that error, and a call whose `AbortSignal` is
already aborted returns `aborted: true` first. Text-output calls are unaffected.

## `FsAdapter`

The runner and command functions call these `FsAdapter` methods:

- `exists` / `deleteDirectory`: `clone` and `init` check whether the destination already
  exists, and remove a destination they created if the call is aborted.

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

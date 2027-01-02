# type-git

Type-safe Git wrapper library with LFS support, progress tracking, and abort control for Node.js/Deno/Bun.

Typed inputs are checked against supported output contracts, with runtime validation for JavaScript callers.

**Upgrading:** [0.12 migration guide](docs/migrations/0.12.0.md) · [0.11](docs/migrations/0.11.0.md) · [0.8.0](docs/migrations/0.8.0.md) · [0.7.0](docs/migrations/0.7.0.md) ·
[0.4.0](docs/migrations/0.4.0.md).

**[Documentation](https://ash-r1.github.io/type-git/)** | **[API Reference](https://ash-r1.github.io/type-git/api/readme/)**

## Features

- **Type-safe API**: Full TypeScript support with proper type inference
- **Plain functions**: Every command is a tree-shakable function of a context or repository handle
- **Git LFS support**: Built-in support for Git LFS with progress tracking
- **Progress tracking**: Real-time progress events for clone, fetch, pull, push, and LFS operations
- **Audit mode**: Track all Git command executions with start/end events and optional GIT_TRACE output
- **Abort control**: Cancel operations using AbortController
- **Cross-runtime**: Works with Node.js, Deno, and Bun
- **No cwd dependency**: Uses `git -C` for clean repository context management

## Design Philosophy

This library wraps Git CLI with a focus on:

1. **Output Contract Safety**: Parsed convenience APIs expose operations with stable stdout formats; typed CLI access returns raw output
2. **Functions over plain values**: Every command is a function of a context or a repository handle
3. **Worktree vs Bare**: Type-safe distinction between worktree and bare repositories
4. **Raw Escape Hatch**: Arbitrary git commands via `raw()` when needed

## Requirements

- **Node.js 20+**, Deno 2+, or Bun
- **Git 2.30.0+** (recommended)
  - Git 2.25.0+ works for the core commands; `checkVersion(ctx, { legacy: true })` accepts it
- **TypeScript 5.9+** to type-check code that uses type-git. CI checks the packaged declarations
  with TypeScript 5.9 and 7. TypeScript 6.0 and 5.4 to 5.8 pass the same checks but are not
  checked in CI, so 5.9 is the lowest supported version; 5.0 fails with many errors.
- **`skipLibCheck: true` is recommended.** The declarations are large, and without it the
  compiler checks all of them. For a four-line application measured with TypeScript 5.9, it cut
  the type check from about 5.6 s and 640 MB to 0.7 s and 115 MB with the main entry, and from
  about 19 s and 1.3 GB to 5 s and 660 MB when the application also imports `type-git/strict`.
  Your own code is still checked against the declarations with it on. With `skipLibCheck: false`
  the declarations need `AbortSignal` and `AsyncDisposable`: put `DOM` and `ESNext.Disposable` in
  `lib`, or install a current `@types/node` (checked with 22), which declares both.
- **`strictNullChecks` (part of `strict: true`) for `type-git/strict`.** An option not given is
  `undefined` in the state `command()` checks, so without the setting most `command()` calls are
  refused. The other entry points type-check either way.

### Git Version Compatibility

| Feature | Minimum Git Version |
|---------|---------------------|
| Core functionality (status, log, etc.) | 2.25.0 |
| `--show-stash` in status | 2.35.0 |
| Partial clone (`--filter`) | 2.18.0 |
| Sparse checkout (`--sparse`) | 2.25.0 |
| `init(ctx, path, { initialBranch })` | 2.28.0 |
| SHA-256 repositories | 2.29.0 |
| `remoteGetUrl(repo, name, { allowMissing: true })` resolving `undefined` | 2.30.0 |
| Untrusted repositories (`openUntrustedRepo()` and its bare and any variants) | 2.38.0 |

### `type-git/strict` on older Git

`command(target, name, args)` from `type-git/strict` checks argv against the option grammar of the pinned Git 2.56.1. Several
Git releases changed how they parse their options. For many of those changes, the runner probes
the installed Git first and follows its behaviour. Examples include:

- an empty `--file=`
- the `ls-tree` mode conflicts
- empty pickaxe patterns
- integer callbacks that older Git reads with `atoi`/`strtol`: `apply -p`/`-C` and `diff -U`
- object-filter spellings
- the C `long` width

Where no probe exists, an older Git can differ from the grammar in two ways:

- **Older Git refuses an argv that 2.56 accepts**, for example an option that did not exist yet.
  strict passes the argv on, and the result carries Git's own nonzero exit and message.
- **Older Git accepts an argv that 2.56 refuses.** strict refuses it with `GitArgumentError`
  before Git starts. Use `raw()` when you need the older behaviour. The following cases were
  observed by running Git 2.26 to 2.55, except the `hash-object` and `update-ref` rows, which
  come from the Git sources. The list is not exhaustive.

| Argv | Git releases that accept it |
|------|-----------------------------|
| `config --no-get <key>` | before 2.46 |
| `format-patch --rfc -k` | 2.43 to 2.45 |
| `rebase --update-refs --whitespace=fix` | 2.38 and 2.39 |
| `hash-object -t <type> --literally` with a type other than `blob`, `tree`, `commit` or `tag` | before 2.50 |
| `update-ref FETCH_HEAD …` and `update-ref MERGE_HEAD …`, also with `-d` | before 2.46 |

## Installation

```bash
npm install type-git
```

## Usage

Every Git command is a plain function. A function takes a context (how to run Git) or a
repository handle as its first argument:

```typescript
import * as git from 'type-git';
import { createContext } from 'type-git/node'; // or 'type-git/bun', 'type-git/deno'

const ctx = createContext({ env: { GIT_TERMINAL_PROMPT: '0' } });

// Open an existing repository
const repo = await git.openRepo(ctx, '/path/to/repo');
const status = await git.status(repo);

// Clone a repository
const cloned = await git.clone(ctx, 'https://github.com/user/repo.git', '/path/to/clone');

// Initialize a new repository
const created = await git.init(ctx, '/path/to/new-repo');
```

Named imports work the same way and let a bundler drop every command you do not use:

```typescript
import { log, openRepo, status } from 'type-git';
```

### Contexts

A context is a plain object: the runtime adapters plus execution settings such as `env`,
`inheritEnv`, `home`, `audit` and `credential`. `createContext()` (from `type-git/node`,
`type-git/bun` or `type-git/deno`) is the recommended way to build one, but any object with a
`runtime` works:

```typescript
import type { GitContext } from 'type-git';
import { node } from 'type-git/node';

const ctx = { runtime: node, env: { GIT_TERMINAL_PROMPT: '0' } } satisfies GitContext;
```

Building a context does no I/O and starts no process. A context holds no state, so you can
create one per request or share one; copy it with a spread to change a setting.

### Repository handles

`openRepo()`, `openBareRepo()`, `openAnyRepo()`, `init()` and `clone()` return a repository
handle: a frozen plain object such as `{ kind: 'worktree', workdir: '/path/to/repo' }`. Pass it
to the command functions. Only handles that type-git created are accepted, because the handle
also carries the context it was opened with.

Functions for worktree commands (`status`, `add`, `commit`, `switch`, ...) accept only
`WorktreeRepo`; functions that work in a bare repository (`fetch`, `push`, `configGet`,
`remoteList`, `log`, `show`, the branch, tag and worktree functions, ...) accept either kind. On
a bare repository, `diff()` and `hasDiff()` compare two commits (`'A..B'`, `'A...B'`, `'R^!'`) or, with
`staged`, the index with one revision, because there is no work tree to compare with; a bare
repository usually has no index, so a staged diff shows every file of the revision as deleted. Git LFS commands live in `type-git/lfs`, plumbing
helpers such as `revParse` and `lsTree` in `type-git/plumbing`, and `checkout` in
`type-git/legacy`.

### Checking the Git version

type-git does not check the Git version at startup: commands simply run, and an older Git
fails with its own error. The one exception is the untrusted opens: `openUntrustedRepo`,
`openUntrustedBareRepo` and `openUntrustedAnyRepo` check for Git 2.38.0 or later themselves and throw a `GitError` of kind
`UnsupportedGitVersion` on an older Git. Call `checkVersion()` once at startup for a clear error elsewhere:

```typescript
import { checkVersion } from 'type-git';

await checkVersion(ctx); // throws GitError kind 'UnsupportedGitVersion' below Git 2.30.0
await checkVersion(ctx, { legacy: true }); // accepts Git 2.25.0+ (e.g. Ubuntu 20.04 LTS)
await checkVersion(ctx, { minimum: '2.38.0' });
```

### Typed CLI commands (`type-git/strict`)

For registered CLI operations without a parsed convenience function, import `command` from
`type-git/strict`. It takes a context or a repository handle and checks the arguments against
Git's option grammar:

```typescript
import { command } from 'type-git/strict';

const hash = await command(ctx, 'hash-object', [['--stdin']], { stdin: 'hello' });
await command(repo, 'remote add', [{ operand: 'origin' }, { operand: '/path/to/upstream' }]);
```

Each element of the argument list is one of these:

- an option tuple: `['--oneline']` for a flag, `['--max-count', '5']` (or `['--max-count', 5]`)
  for an option with a value. The value is always its own element: `['--max-count=5']` is
  refused as an unknown option. A bare string such as `'--oneline'` is refused too.
- an operand object, such as `{ operand: 'main' }` for a revision or `{ operand: 'src/' }` for a
  path.
- `['--']`, the separator before paths.

```typescript
await command(repo, 'log', [['--oneline'], ['--max-count', '5'], { operand: 'main' }, ['--'], { operand: 'src/' }]);
await command(repo, 'commit', [['-m', 'message'], ['--no-verify']]);
```

Only Git's canonical option names are accepted, not abbreviations such as `--max-cnt`; use
the negated spelling (`['--no-verify']`) to turn a flag off. When a literal list does not fit
the grammar, the compiler reports `No overload matches this call`, and the lines after it name
the command and the reason. A word that is not one of the command's words is named, with the
tuples to write when Git would read it as an option with its value attached:

```text
Property '[refusedArguments]' is missing in type '[["-n5"]]' but required in type
'RefusedCommandArguments<"log", "unknown option -n5 (write it as [\"-n\", \"5\"])">'.
```

An option without its value says to give the value in the same tuple, and a flag given a value
says that it takes none. When every word is the command's but the list breaks one of its rules,
the rule is named:

```text
Property '[refusedArguments]' is missing in type '[["-m", "x"], ["-F", "f"]]' but required in type
'RefusedCommandArguments<"commit", "Literal, reused, edited, and file messages are incompatible.">'.
```

Remove or change one of the arguments the rule names. Other refusals give a general reason (a
word out of place, an option without its value, a NUL, or a value Git cannot parse). The runtime check throws a
`GitArgumentError` whose message names the option or rule in the same way, such as
`log: unknown option --max-count=5 (give the value in its own element: ["--max-count", "5"])`.

With TypeScript 5.9 and 6.0, a literal written after a spread tuple, as in
`[...words, { operand: 'main' }]`, is widened to `string` and the call is refused; write the
literal `{ operand: 'main' } as const`. TypeScript 7 keeps it a literal.

Option tuples and operand objects retain ordering and repeated flags. Literal combinations are
checked against Git's option grammar at compile time; dynamic input is validated at runtime,
including probes of the selected Git executable where its parser behavior differs between
builds. The result contains raw stdout, stderr, and exit status; pass `{ throwOnNonZero: true }`
to throw the same typed `GitError` as `raw()` instead. See the
[API design and pinned baselines](docs/design/typed-command-api.md) and
[coverage ledger](docs/design/command-coverage.md) for the registered scopes and remaining audit
work.

The grammar catalogue is large, so it lives only in `type-git/strict`. The other entry points
(`type-git`, `type-git/lfs`, `type-git/plumbing`, `type-git/legacy`, `type-git/node`,
`type-git/bun`, `type-git/deno`) keep `raw()`, the command functions, and the runtime checks
against argument injection, and neither their bundles nor their type declarations include the
catalogue. For an application that only opens a repository and calls `status()`, the bundled
size is about 120 KB minified instead of about 1.6 MB, and a bundler drops every command
function the application does not import.

Nothing outside `dist/strict/` loads from it, so an application that ships its `node_modules`
(for example an Electron app) and never imports `type-git/strict` can leave that directory out,
such as with `"!**/node_modules/type-git/dist/strict/**"` in electron-builder's `files`.
The strict entry keeps its catalogue in a CommonJS file that both its ESM and CJS builds load, so
an ESM bundler needs CommonJS interop to bundle `type-git/strict` (esbuild, webpack and Vite have
it built in; Rollup needs `@rollup/plugin-commonjs`).

### Custom adapters

On Windows, pass `{ windowsHide: true }` to `createContext()`, `createNodeAdapters()` or
`createBunAdapters()` to keep Git from opening console windows. To write your own `ExecAdapter`
(for example one that only allows specific invocations), see the
[adapter contract](docs/adapters.md), and pass it as the context's `runtime`:

```typescript
import { createNodeAdapters } from 'type-git/node';

const runtime = createNodeAdapters();
const ctx = { runtime: { ...runtime, exec: myExecAdapter } };
```

### Full Example

```typescript
import * as git from 'type-git';
import * as lfs from 'type-git/lfs';
import { createContext } from 'type-git/node';

const ctx = createContext();

// Clone a repository with progress tracking
const repo = await git.clone(ctx, 'https://github.com/user/repo.git', '/path/to/clone', {
  onProgress: (progress) => {
    console.log(`${progress.phase}: ${progress.message}`);
  },
  onLfsProgress: (progress) => {
    console.log(`LFS ${progress.direction}: ${progress.filesCompleted}/${progress.filesTotal} files, ${progress.bytesSoFar} bytes`);
  },
});

// Use typed operations
const status = await git.status(repo);
const commits = await git.log(repo, { maxCount: 10 });

// LFS operations
await lfs.lfsPull(repo);
const lfsStatus = await lfs.lfsStatus(repo);

// Raw escape hatch when needed
const result = await git.raw(repo, ['rev-parse', 'HEAD']);

// Send data on stdin instead of putting it in argv
const { stdout: blobId } = await git.raw(repo, ['hash-object', '-w', '--stdin'], {
  stdin: 'hello',
});

// raw() returns a non-zero exit in exitCode; throwOnNonZero throws the typed GitError instead
const { stdout: head } = await git.raw(repo, ['rev-parse', 'HEAD'], { throwOnNonZero: true });
```

### Common workflows

Stage, commit and push:

```typescript
const status = await git.status(repo);
for (const entry of status.entries) {
  console.log(entry.path, entry.index, entry.workdir); // '?' '?' for an untracked file
}

await git.add(repo, ['notes.txt']); // a path or a list of paths
await git.commit(repo, { message: 'docs: add notes' }); // runs `git commit` once
await git.commit(repo, { all: true, message: 'fix: typo' }); // like `git commit -a`
const { hash, summary } = await git.commitEx(repo, { message: 'docs: more notes' });
await git.push(repo); // to the upstream of the current branch
```

Work on a branch:

```typescript
await git.switch(repo, 'feature/notes', { create: true }); // git switch -c
await git.commit(repo, { all: true, message: 'feat: change notes' });
await git.push(repo, { remote: 'origin', refspec: 'feature/notes', setUpstream: true });
await git.switch(repo, 'main');
```

`switch` is a reserved word, so call it as `git.switch(...)` with a namespace import, or import
it under another name: `import { switch as switchBranch } from 'type-git'`.

Set local changes aside while you update the branch:

```typescript
const before = (await git.stashList(repo)).length;
await git.stashPush(repo, { message: 'WIP' }); // add includeUntracked: true for new files
const stashed = (await git.stashList(repo)).length > before;
await git.pull(repo, { ff: 'only' });
if (stashed) {
  await git.stashPop(repo);
}
```

With no local changes, `stashPush()` resolves without creating an entry, like `git stash push`.
Popping anyway would fail with `No stash entries found`, or pop an older, unrelated entry, so
check `stashList()` as above.

If the stashed changes conflict with the new commits, `stashPop()` rejects with a `GitError`,
leaves the conflicted files in the work tree and keeps the stash entry. Git prints the
conflict report on standard output, so read `error.context.stdout`; `error.message` is only
`Git exited with code 1`.

Merge a branch and handle conflicts:

```typescript
const result = await git.mergeEx(repo, 'feature/notes');
if (!result.success) {
  console.log(result.conflicts); // ['notes.txt']
  // Edit the files to resolve the conflicts, then stage them and commit
  await git.add(repo, result.conflicts ?? []);
  await git.commit(repo, { message: 'Merge feature/notes' });
}
```

`mergeEx()` reads the outcome back (the new HEAD, whether it was a fast-forward, and on a
conflict the conflicted paths from `git status`): a merge that stops on conflicts resolves to
`{ success: false, conflicts }` instead of rejecting. The plain `merge()` runs `git merge` once,
returns what it printed as `raw`, and rejects with a `GitError` of category `conflict` (as it
does when Git refuses to start because unmerged paths are left from an earlier conflict;
`isUnresolvedConflict()` tells that apart, and `mergeEx()` throws it). Use `result.conflicts` as the list of conflicted files: `status()` shows them with
Git's unmerged codes, so `index` and `workdir` are `'U'` and `'U'` only when both sides changed
a file (an add/add conflict is `'A'` and `'A'`, a modify/delete conflict `'U'` and `'D'`, or
`'D'` and `'U'` when your side deleted the file).
The paths in `conflicts` are relative to the repository root, while `add()` reads paths
relative to `repo.workdir`, so the example assumes a handle opened at the top-level directory. To
give up instead, `git.merge(repo, 'feature/notes', { abort: true })` runs `git merge --abort`
(the branch argument is not used then).

### Plain and Ex functions

A command function runs Git once and returns what the command printed: parsed when Git prints a
stable format (`status()`, `log()`, `diff(..., { nameStatus: true })`), and otherwise as `raw`
text (`commit()`, `merge()`, `diff()`). It adds no output option and no second Git call you did
not ask for. For the frequent commands, an `Ex` (extended) function puts a richer result together
from several calls: `commitEx()` (the new commit's hash, branch, subject and counts),
`mergeEx()` (the new HEAD, fast-forward, conflicted paths), `diffEx()` (changed
files with line counts, and the patch), `branchDeleteEx()` (refuses to delete the branch a bare
repository's HEAD points to) and `mergeBaseForkPointEx()` in `type-git/plumbing` (tells "no fork
point" from history Git cannot read).

File names come back as Git stores them, decoded as UTF-8. A name whose bytes are not valid UTF-8
(written in Latin-1 or Shift_JIS, for example) comes back in Git's C-quoted form, as
`git status` prints it: `"caf\351.txt"`. Such a name cannot be passed back to another function,
since arguments are sent to Git as UTF-8; a name that is itself such text (beginning with `"`)
cannot be told apart from it.

### Errors

Command functions reject with `GitError`. Its subclass `GitArgumentError` (kind
`'InvalidArgument'`) means type-git refused the input before the requested command ran, for
example a branch name that starts with `-` (a few checks first ask Git itself, for example
whether it accepts a `clone` filter). Any other `GitError` comes from running the command: Git
could not start, failed, or was aborted, or its output or input could not be handled (with
`failOnStdinError`, `StdinWriteFailed` can follow an exit code of 0). Check for the subclass
first:

```typescript
import { GitArgumentError, GitError } from 'type-git';

try {
  await git.switch(repo, branchName);
} catch (error) {
  if (error instanceof GitArgumentError) {
    console.log('Invalid argument:', error.message);
  } else if (error instanceof GitError) {
    console.log(error.kind, error.category, error.context.exitCode); // 'NonZeroExit' 'unknown' 128
    console.log(error.context.stderr || error.context.stdout);
  } else {
    throw error;
  }
}
```

`error.isRetryable()`, `error.needsAuthentication()` and `error.isLockConflict()` cover the
usual decisions. `error.isUnresolvedConflict()` (unmerged paths left by an earlier conflict;
category `conflict`), `error.wouldOverwriteLocalChanges()` (whose `message` lists the paths Git
names), `error.isNotRepository()`,
`error.isRevisionNotFound()` (a revision, branch or ref that does not exist),
`error.isCertificateProblem()` (HTTPS: a server certificate Git could not verify) and
`error.isRemoteRepositoryNotFound()` (HTTP(S) 404, which many hosts also answer without access)
and `error.needsProxyAuthentication()` (an HTTP proxy that asks for credentials, 407)
tell the common refusals apart, and `error.lfsLockFailure()` says why `lfsLock` or `lfsUnlock` failed
(`'lock-refused'`, `'unlock-refused'`, `'no-matching-lock'`, `'uncommitted-changes'`). `category` is read from Git's English messages and is `'unknown'` when none
matches.

Many invalid literal values are refused before that, at compile time. The type in the error then
says why, such as `RefusedLiteral<"Git refuses this branch name (git check-ref-format --branch)">`
for `branchCreate(repo, 'bad name')`. Change the value; a value that is only known at runtime is
checked when the call runs.

A push that Git rejects for some refs still rejects as a whole. `error.pushRejections()` lists
the rejected refs with Git's reason. With `porcelain: true`, `error.pushRefUpdates()` and
`error.fetchRefUpdates()` list every ref line Git printed, rejected refs included, so check each
`status`. When Git rejects a ref in an `atomic` fetch, it updates none of the refs, although it
printed lines for the ones it would have updated. A call that was cancelled or killed may stop
after Git updated its refs, so read the refs themselves to know. They read the error's output and
run no Git:

```typescript
try {
  await git.push(repo, { remote: 'origin', refspec: ['main', 'topic'], porcelain: true });
} catch (error) {
  if (!(error instanceof git.GitError)) throw error;
  for (const update of error.pushRefUpdates()) {
    console.log(update.ref, update.status, update.reason); // 'refs/heads/main' 'rejected' 'fetch first'
  }
}
```

### Audit Mode

Track all Git command executions for logging, debugging, or monitoring:

```typescript
import { openRepo, status } from 'type-git';
import { createContext } from 'type-git/node';

const ctx = createContext({
  audit: {
    // Called before and after every Git command
    onAudit: (event) => {
      if (event.type === 'start') {
        console.log(`[START] ${event.argv.join(' ')}`);
      } else {
        console.log(`[END] exit ${event.exitCode}, ${event.duration}ms`);
        // event.stdout, event.stderr also available
      }
    },
    // Optional: Capture GIT_TRACE output (automatically sets GIT_TRACE=1)
    onTrace: (trace) => {
      console.log(`[TRACE] ${trace.line}`);
    },
  },
});

// All operations will now emit audit events
const repo = await openRepo(ctx, '/path/to/repo');
await status(repo);
```

**Audit Event Types:**
- `AuditEventStart`: Emitted before command execution with `argv`, `context`, `timestamp`
- `AuditEventEnd`: Emitted after completion with `stdout`, `stderr`, `exitCode`, `duration`, `aborted`
- `TraceEvent`: GIT_TRACE output lines with `timestamp` and `line`

**Redaction:** `GitError` (its message, `argv`, `stderr`, `workdir` and `gitDir`), audit events
and trace lines replace URL user information and `http.extraHeader` values with `***`, and hide
the arguments of a command that Git's trace echoes. This follows Git's usual output formats and
is not complete. It does not cover:
- the `stdout` of a command, which is returned as Git wrote it;
- `GIT_TRACE2_EVENT` and `GIT_TRACE2_PERF` output;
- the `Executing:` lines of `rebase -x`;
- git-lfs trace lines;
- the libcurl verbose output of Git before 2.28;
- a URL password that contains white space, outside trace lines.

### Credentials

Pass a `credential` configuration in the context (every command, including `clone` and
`lsRemote`) or to `openRepo()` (that repository only; it replaces the context's configuration as
a whole). Git asks credential helpers over HTTP(S) one after another until one answers; Git LFS
asks Git, so LFS transfers use the same configuration. `createContext()` does not check the
configuration: an invalid one makes the first command that uses the context reject.

```typescript
import * as git from 'type-git';
import { createContext } from 'type-git/node';

// A credential helper you ship yourself: its directory is put first on PATH and Git runs
// `git-credential-custom`.
const ctx = createContext({
  credential: { helper: 'custom', helperPath: '/opt/app/bin/git-credential-custom' },
});

// Answer from JavaScript. Return undefined to let Git ask the next helper.
const repo = await git.openRepo(ctx, '/path/to/repo', {
  credential: {
    provider: async ({ protocol, host }, { signal }) => {
      const token = await getToken(host, signal);
      return token === undefined ? undefined : { username: 'oauth2', password: token };
    },
    onAuthFailure: (error, request) => console.warn(error.message, request.host),
  },
});

// Static credentials: `token` is sent as the password.
const ci = createContext({
  // `url` keeps the token for this server: without it, type-git answers any host Git asks
  // about, including an LFS endpoint or submodule URL that a repository names itself.
  credential: { url: 'https://example.com', username: 'x-access-token', token: process.env.GIT_TOKEN },
});
await git.clone(ci, 'https://example.com/org/repo.git', '/tmp/repo');
```

- `helper` is any Git credential helper (`store`, `cache`, `manager`, `!<shell command>`, or a
  name that Git runs as `git-credential-<name>`). An empty string clears the helpers from your
  Git configuration.
- `provider`, `password` and `token` are answered by type-git itself: it passes Git a helper
  command that runs the current runtime (Node.js, Bun or Deno) with a small inline program, which
  forwards Git's request to the calling process over a private socket. The address and a random
  token travel in the environment, so neither the secret nor the token appears in the argv of
  audit events. An Electron main process runs the helper with `ELECTRON_RUN_AS_NODE=1`, and a
  `bun build --compile` executable with `BUN_BE_BUN=1` (an Electron application must keep its
  `RunAsNode` fuse enabled). A Node.js single executable application and a `deno compile`
  executable cannot run the helper and throw `CapabilityMissing`: pass your own
  `SocketCredentialBridge` with a runtime executable as the adapters' `credential`. Before
  Deno 2.3, which cannot tell a compiled remote entry point from `deno run https://…`, a remote
  main module is refused the same way.
- Under Deno, `provider`, `password` and `token` need `--allow-net` (the endpoint is a Unix
  socket, or loopback TCP on Windows) besides the permissions for running Git.
- `url` limits a configuration to the remotes that match it, the way Git matches
  `credential.<url>.*` keys (passed as `-c credential.<url>.helper=…`). Set it whenever a
  `password` or `token` belongs to one server, or check `request.host` in your `provider`.
- When `provider`, `password` or `token` is set, the helpers from your Git configuration files
  (for example Git Credential Manager from Git for Windows' system configuration) are not asked,
  so they cannot answer or prompt first. `configuredHelpers: 'keep'` asks them first again.
- Order: `provider`, then `password` / `token`, then `helper`, then the same for `fallback`.
- `onAuthFailure` is called when Git rejects a credential that `provider`, `password` or
  `token` gave (Git `erase`s it, for example after HTTP 401). A `provider` that throws is passed over
  like one that returns `undefined`; if the command then fails, it rejects with that error (a
  later helper that answers makes it succeed).
- Git sends `store` to every helper after a credential works, so a `helper` such as `store`
  also saves a user name and password that `provider` returned (in plain text for `store`).
  `store` does not save an `{ authtype, credential }` answer; `cache` keeps one unless it is
  `ephemeral`.
- A `provider` may also return `passwordExpiry` (a `Date`, sent as `password_expiry_utc`) and
  `oauthRefreshToken` (sent as `oauth_refresh_token`). Git 2.40 and later skip a password that
  has expired and ask the next helper (keeping that answer's user name and refresh token); Git
  2.41 and later pass the refresh token to the storage helpers it asks to `store` the
  credential. Older Git ignores them. `cache` honours the expiry; `store` saves the password
  without it, so it can return the password after it expires.
- `request.oauthRefreshToken` is the refresh token an earlier helper returned with a password
  that has expired (for example one `cache` kept, with `configuredHelpers: 'keep'`), so a
  `provider` can get a new access token from it (Git 2.41 and later).
- When `request.capabilities` includes `'authtype'` (Git 2.46 and later, for Git's own HTTP
  requests), a `provider` may return `{ authtype: 'Bearer', credential: accessToken }`
  (optionally with `ephemeral: true`, `passwordExpiry` and `oauthRefreshToken`), and Git sends
  `Authorization: Bearer <accessToken>`. Answer a request without the capability (older Git, or
  a Git LFS that does not offer it) with a user name and password; a scheme answer there fails
  the command with `GitArgumentError`.

```typescript
const repo = await git.openRepo(ctx, '/path/to/repo', {
  credential: {
    url: 'https://git.example.com',
    provider: async (request) => {
      const token = await getAccessToken(request.oauthRefreshToken);
      return request.capabilities?.includes('authtype')
        ? { authtype: 'Bearer', credential: token }
        : { username: 'oauth2', password: token };
    },
  },
});
```
- Git does not use credential helpers for SSH: use keys, `ssh-agent` or `GIT_SSH_COMMAND`.

### Push LFS objects through standard input

```typescript
import { lfsPush } from 'type-git/lfs';

await lfsPush(repo, {
  remote: 'origin',
  objectId: oids, // string or string[] of LFS object IDs
  stdin: true,
});
```

Runs `git lfs push --object-id origin --stdin`, sending one OID per line and
closing standard input. This avoids command-line length limits for large OID lists.
Omit `stdin` to pass object IDs as command-line arguments.

## Security model

type-git checks where an untrusted value, such as a branch name, remote URL or path typed by a
user, could otherwise turn into a Git option. It does not make every input safe. This section
lists what each API level checks and what stays the caller's responsibility.

**Command functions** (`status(repo)`, `clone(ctx, …)`, `fetch(repo)`, …)

- Remotes, URLs, refs, paths and other positional operands that start with `-` are refused
  with `GitArgumentError` before Git starts, because Git would parse them as options such as
  `--upload-pack=<command>`. Many path lists are also passed after `--`.
- Option names come from the typed option fields. A caller's string becomes an option value or
  an operand, not a new option.
- Path arguments are pathspecs: Git reads magic such as `:(exclude)x`, `:!x` and `:/` and
  wildcards such as `*` in them, so a path from an untrusted source can select other files than
  the one it names. Open the repository with `literalPathspecs: true` to have Git read every path
  literally (`GIT_LITERAL_PATHSPECS=1`); wildcards and magic then stop working for that handle,
  also in the hooks Git runs for it, which inherit the setting. The patterns of `lfsPull` and
  `lfsCheckout` are git-lfs patterns and stay patterns, and commands run through `raw()` or
  `command()` get the setting without the adjustments `checkIgnore` and `stashPush` make.
- `clone(ctx, url, path, { config })` accepts only data-only configuration keys (see
  `CloneConfigSchema`). Keys such as `protocol.ext.allow`, `include.path`, `core.sshCommand`
  or `core.fsmonitor` are refused, because `git clone -c` would apply them to the first fetch.
  Transport keys such as `http.sslVerify`, `http.proxy` and `http.extraHeader` are accepted:
  they cannot run a program, but they decide which server is trusted and what is sent to it.
- Some options exist to run a program, and they run what you give them. Treat these values
  as code: `configSet()`, `configAdd()` and `configSetRaw()` (and their `globalConfig*` forms) (for example `core.sshCommand`,
  `core.pager`, `gpg.program`), `submoduleForeach()`, `rebase(repo, { exec })`, the merge
  `strategy` (Git runs `git-merge-<strategy>`) and the `credentialHelper` open option and
  `credential.helper` / `helperPath`.

**Strict API** (`command(repo, ...)` from `type-git/strict`)

- Options are checked against Git's option grammar. Only canonical option names are accepted:
  abbreviations such as `--upload-p` and bundled short options that hide another option, such as
  `-vu`, are refused.
- An `{ operand }` that starts with `-` is refused wherever Git would read it as an option, for
  example before an explicit `['--']`.

**Raw API** (`raw(ctx, argv)`, `raw(repo, argv)`)

- `raw()` passes `argv` to Git unchanged and checks nothing. Build its argv only from trusted
  values. Send untrusted data on standard input with the `stdin` option instead of in argv, but
  only to a command that reads standard input as data, such as `hash-object --stdin` or
  `commit -F -`. Commands that read standard input as instructions, such as `fast-import` or
  `update-ref --stdin`, let that input create or move refs, so do not feed them untrusted input.

**Environment**

- Spawned Git processes inherit only an allowlist of the parent environment
  (`DEFAULT_ENV_ALLOWLIST`), so other application secrets are not passed on. No variable that
  names a program Git runs, such as `GIT_SSH_COMMAND`, `GIT_ASKPASS`, `GIT_EXTERNAL_DIFF` or
  `GIT_PAGER`, is inherited by default. Opt one in with `inheritEnv: ['GIT_SSH_COMMAND']`, or
  pass it with the `env` option, when you trust the value.
- `inheritEnv: true` passes the whole parent environment, including application secrets and the
  program-naming variables above. A predicate passed as `inheritEnv` bypasses
  `DEFAULT_ENV_ALLOWLIST` and passes exactly the variables it selects. Use these forms only when
  every variable they can select is trusted.
- The allowlist does pass `PATH` (which picks the `ssh`, `git-lfs` and `git-remote-*` programs),
  `HOME` (and so `~/.gitconfig`), the proxy variables (whose URLs may hold credentials) and the
  SSH agent variables. An HTTPS-only application can drop the agent with
  `inheritEnv: { remove: ['SSH_AUTH_SOCK', 'SSH_AGENT_PID'] }`.
- Git's own messages stay untranslated whatever `LANG` / `LC_*` say, because `GitError.category`
  (`isRetryable()`, `needsAuthentication()`) is read from them: type-git points
  `GIT_TEXTDOMAINDIR` at a path that cannot be a directory. Git then also skips `LC_TIME`, and
  Git before 2.39 skips `LC_CTYPE`. Put `localizedMessages: true` in the context or pass it to
  `openRepo()` to keep Git's translations; translated messages then leave the category
  `unknown`. git-lfs 3 picks its own translations from `LC_ALL`, `LC_MESSAGES` and `LANG` and
  ignores `GIT_TEXTDOMAINDIR`, so type-git does not stop them; git-lfs 3.8.1 ships one Spanish
  message (for `git lfs filter-process` started by hand) and no translation of the messages
  `category` is read from.

**Untrusted repositories** (`openUntrustedRepo(ctx, path)`)

- Git runs whatever a repository's own configuration and hooks name, such as `core.fsmonitor`,
  hooks, and clean, smudge or diff filters. By default, opening a repository directory that
  someone else controls is as dangerous with type-git as running `git status` in it yourself.
- Open such a directory with `openUntrustedRepo()` (or `openUntrustedBareRepo()` /
  `openUntrustedAnyRepo()`; before, `openRepo(ctx, path, { untrusted: true })`, which is now
  refused). Every command of the handle runs with `-c`
  overrides that point `core.hooksPath` at a path that cannot hold hooks, turn off
  `core.fsmonitor`, refuse the `ext::` transport and set `safe.bareRepository=explicit`.
  Opening fails with `GitError` kind `'UnsafeRepoConfig'` when the repository's own
  configuration (`local` and `worktree` scopes, including included files) sets any key outside a
  closed list of data-only keys. The list covers the usual keys that `git init`, `git clone`,
  `git sparse-checkout` and `git lfs install` write, `branch.<name>.*` and similar; driver keys
  such as `diff.<driver>.textconv` cannot be overridden by name, so they are refused instead.
  The configuration of every populated submodule, of every submodule Git directory below
  `modules` (checked out or not, also those of linked worktrees) and the `config.worktree` file
  of every worktree are checked the same way, because Git runs commands such as `status` inside
  submodules and `submodule update` checks a submodule out with its Git directory's
  configuration.
- A key that names a remote, such as `branch.<name>.remote`, must name a remote whose URL the
  repository's configuration sets, and a repository with legacy `.git/remotes/` or
  `.git/branches/` files is refused: Git reads those for remotes the configuration does not
  define, and a name without a URL is read as a path. A custom file system adapter needs
  `readDirectory` for the untrusted opens.
- Remote and submodule URLs in that configuration must be `https`, `http`, `ssh`, `git` or
  scp-style URLs. A local path or `file://` URL would make Git run `upload-pack` or
  `receive-pack` in another repository without the overrides, so its hooks and configuration
  would run unchecked. The same holds for a local path you pass yourself as a remote, so pass
  one only when you trust that repository.
- Opening is refused when the environment (set on the context or the open options, or inherited)
  sets a variable that `git rev-parse --local-env-vars` lists (such as `GIT_DIR`, `GIT_INDEX_FILE`,
  `GIT_CONFIG` or `GIT_NO_REPLACE_OBJECTS`), other than `GIT_CONFIG_PARAMETERS`,
  `GIT_CONFIG_COUNT` and `GIT_PREFIX`: Git clears them inside a
  submodule, so the checks would read other files than the commands that follow. A per-call `env`
  and later changes to `process.env` are not checked, so do not set these variables there.
- A repository is refused when its `modules` directories hold more than 256 submodule Git
  directories or 10,000 directories in all, or nest deeper than 32 levels, because they could
  not all be checked.
- A worktree whose top-level path is not valid UTF-8 is refused, and so is a submodule directory
  whose `.git` entry leads back to the Git directory of the repository that contains it.
- The check runs once, when the repository is opened, so nobody else may change the directory
  while you use it. Your own global and system configuration is still trusted. Open a worktree
  by its top-level directory, not its `.git` directory. The untrusted opens need Git 2.38 or
  later, and run several Git processes (the version, the configuration of the repository and of
  each submodule and worktree).
- The untrusted opens fall back to `git --git-dir <path>` only when `git -C <path>` refuses a
  bare repository under `safe.bareRepository=explicit` and accepts it once that rule is set aside,
  so such a repository still opens (as `openAnyRepoEx()` does). Any other refusal, such as one by
  `safe.directory` for the owner (`detected dubious ownership`), fails the open. The default
  `inheritEnv` leaves out the variables that can carry `safe.directory`, such as
  `XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL` and
  `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_<n>`/`GIT_CONFIG_VALUE_<n>` (which of them Git reads depends
  on its version), and the `SUDO_UID` that `sudo` sets; add the ones you need to `inheritEnv`.

**Not covered**
- A cloned repository does not carry the remote's configuration or hooks. Its `.gitattributes`
  can still select filters that your own configuration defines, and its `.gitmodules` and
  `.lfsconfig` still steer submodule and LFS transfers. The clone `template` option and your
  `init.templateDir` copy hooks into the new repository.

## Architecture

```
src/
├── core/           # Core types and interfaces
├── adapters/       # Runtime-specific implementations
│   ├── node/       # Node.js adapter
│   ├── bun/        # Bun adapter
│   └── deno/       # Deno adapter
├── constraints/    # Declarative Git rules, type projection, and finite-domain exploration
├── functions/      # One function per command (the public API)
├── runner/         # Command execution, progress, and errors
├── parsers/        # Machine-output parsers
├── internal/       # Repository-handle state, transport, config, and LFS helpers
├── commands/       # Generated option-grammar catalogue (type-git/strict only)
└── strict/         # type-git/strict entry: command() and the grammar-checked runner
```

## Development Status

type-git is still before 1.0, and a minor release can change the API. Since 0.11 the API is
plain functions only; the classes of 0.10 and earlier are gone (see the
[0.11 migration guide](docs/migrations/0.11.0.md)). The main entry point (`type-git`,
`type-git/node`, `type-git/bun`, `type-git/deno`) holds `raw()`, the command functions and the
checks against argument injection; the grammar-checked `command()` is opt-in through
`type-git/strict` (since 0.7.0). Since 0.8 the command functions and `command()` check the most
used commands against the pinned Git release (now 2.56.1) and refuse, before Git starts,
option combinations and values that Git refuses.

The public API is still evolving; pin an exact version for controlled upgrades.
Some flags require newer Git versions; LFS JSON queries require a compatible Git LFS installation.

### Audit status

This status is about the option grammar of the strict `command()` (`type-git/strict`). Every
strict command scope has generated option types, but a scope counts as audited only when its
constraints have been checked against the source of the pinned Git release (2.56.1) and
independent Git runs under the [completion criterion](docs/design/audit-completion.md). Having a
typed API is not the same as having an audited one, and passing a finite set of Git runs is not
proof of exhaustive coverage. The reverse holds too: several audited commands, such as
`for-each-ref`, `cat-file`, `reflog`, `notes`, `sparse-checkout`, `bisect`, `am` and `apply`, have
no command function yet and are reached through `command()` or `raw()` only (`ls-files` has
`lsFiles()` in `type-git/plumbing`). The
command functions that have a constraint table (`status()`, `commit()`, ...) check option
combinations against it, as [option constraints](docs/design/option-constraints.md) describes;
the others check only the combinations their own code refuses, so an audited command does not
make every combination of its function checked.

- **Audited (184 of 433 scopes):** `status`, `add` with its alias `stage`, `branch`, `diff`, `diff
  --no-index`, `log`, `show`, `commit`, `init` with its alias `init-db`, `switch`, `restore`,
  `checkout`, `tag`, `clone`, `fetch`, `ls-remote`, `pull`, `push`, `merge`, `rebase`, `reset`,
  `cherry-pick`, `revert`, `clean`, `rm`, `mv`, `describe`, `blame`, `grep`, `archive`, `am`,
  `apply`, `format-patch`, `remote` with its 11 subcommands `remote add`, `remote get-url`, `remote
  prune`, `remote remove`, `remote rename`, `remote rm`, `remote set-branches`, `remote set-head`,
  `remote set-url`, `remote show`, `remote update`, `worktree` and the subcommands `worktree add`,
  `worktree list`, `worktree lock`, `worktree move`, `worktree prune`, `worktree remove`, `worktree
  repair`, `worktree unlock`, `reflog` and the subcommands `reflog show`, `reflog list`, `reflog
  exists`, `reflog write`, `reflog delete`, `reflog drop`, `reflog expire`, `notes` and the
  subcommands `notes add`, `notes append`, `notes copy`, `notes edit`, `notes get-ref`, `notes
  list`, `notes merge`, `notes prune`, `notes remove`, `notes show`, `gc`, `maintenance` and the
  subcommands `maintenance run`, `maintenance is-needed`, `maintenance start`, `maintenance stop`,
  `maintenance register`, `maintenance unregister`, `sparse-checkout` and the subcommands
  `sparse-checkout add`, `sparse-checkout check-rules`, `sparse-checkout clean`, `sparse-checkout
  disable`, `sparse-checkout init`, `sparse-checkout list`, `sparse-checkout reapply`,
  `sparse-checkout set`, `bisect` and the subcommands `bisect start`, `bisect good`, `bisect bad`,
  `bisect old`, `bisect new`, `bisect skip`, `bisect next`, `bisect reset`, `bisect terms`, `bisect
  log`, `bisect replay`, `bisect run`, `bisect view`, `bisect visualize`, `stash` and the
  subcommands `stash push`, `stash save`, `stash apply`, `stash pop`, `stash branch`, `stash list`,
  `stash show`, `stash drop`, `stash clear`, `stash store`, `stash create`, `stash import`, `stash
  export`, `rev-list`, `config` with the subcommands `config edit`, `config list`, `config get`,
  `config set`, `config unset`, `config rename-section`, `config remove-section`, `check-ignore`,
  `merge-base`, `symbolic-ref`, `show-ref`, `ls-tree`, `ls-files`, `for-each-ref`, `refs list`,
  `cat-file`, `name-rev`, `diff-tree`, `shortlog`, `update-ref`, `hash-object`, `commit-tree`,
  `write-tree`, `read-tree`, `update-index`, `rev-parse` with `rev-parse --parseopt` and `rev-parse
  --sq-quote`, `submodule` and the subcommands `submodule add`, `submodule foreach`, `submodule
  init`, `submodule deinit`, `submodule set-branch`, `submodule set-url`, `submodule summary`,
  `submodule status`, `submodule update`, `submodule sync`, `submodule absorbgitdirs`, and, checked
  against git-lfs 3.8.0, `lfs track`, `lfs untrack`, `lfs status`, `lfs ls-files`, `lfs install`,
  `lfs install hooks`, `lfs uninstall`, `lfs uninstall hooks`, `lfs fetch`, `lfs pull`, `lfs push`,
  `lfs checkout`, `lfs prune`, `lfs lock`, `lfs locks`, `lfs unlock`, `lfs migrate info`, `lfs
  migrate import`, `lfs migrate export`, `lfs env` and `lfs version`.
- **Typed but not yet audited:** the other 249 scopes, including plumbing and the rest of Git LFS.
  Their strict types follow Git's option tables, but combinations and value grammars may not all be
  checked yet.

The [coverage ledger](docs/design/command-coverage.md) records the state and remaining work of
every scope, and the [constraint model](docs/design/option-constraints.md) lists Git restrictions
and typed API exceptions separately.

### Validation scope

- **Node.js**: Unit and real-Git integration tests run in CI on Linux, Windows and macOS
  with Node.js 20, 22, and 24. A separate job checks legacy Git 2.25 compatibility.
- **Bun and Deno**: Adapter smoke tests and a shared repository contract suite run on Linux,
  the smoke tests also on macOS and Windows, and platform tests (working directory errors, lock
  files left by an abort, and an aborted `clone`, `fetch` and `push` stopping Git's remote
  helper) run on Linux, macOS and Windows. Their test coverage is narrower than Node.js;
  cross-runtime behavior still needs more real-application feedback.
- **Package distribution**: CI installs the npm tarball and checks ESM, CommonJS,
  and TypeScript consumers. Repository API type assertions are also compiled in CI.
- **LFS**: Automated tests cover command construction, progress callback wiring and
  smudge-mode handling, and run real git-lfs against a local remote and a local LFS server
  (including authentication through a credential helper), and abort an `lfsPull` and an `lfsPush`
  while the server holds the transfer. Other aborted transfers were checked by hand
  (see [Aborting a transfer](docs/adapters.md#aborting-a-transfer)), and so were large
  transfers on Linux (a 4.6 GiB object pushed, pulled, aborted and retried with each adapter,
  against a local LFS server). Hosted LFS services need further validation.

### Toward 1.0

The 1.0 release will establish a public API maintained with semantic versioning.
Before then, the priorities are sustained use in real applications, broader Git/LFS
transfer and failure-path validation, and settling the contracts for errors,
cancellation, progress callbacks, and environment inheritance. Full coverage of
every Git command-line option is not a release requirement; `raw()` remains the
escape hatch.

Please report issues with your type-git, runtime, Git, and Git LFS versions,
operating system, and a minimal reproduction. Remove credentials from logs before
sharing them. Report security problems privately as described in [SECURITY.md](SECURITY.md), not
in a public issue.

## License

MIT - see [LICENSE](LICENSE)

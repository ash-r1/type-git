# type-git

## 0.12.29

### Patch Changes

- [#681](https://github.com/ash-r1/type-git/pull/681) [`53a4569`](https://github.com/ash-r1/type-git/commit/53a45695b1402f21d2ca47b2bd80a99d7fff2fda) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change:** a `GitError` message keeps more of what Git prints beside the line it is read from. A merge, pull, `stash pop` or `stash apply` that stops on conflicts names every conflicted path (one `CONFLICT (...)` line each, up to 20 and then a line that counts the rest; `error.context.stdout` holds them all), not only the first, also where ort's hint about a submodule's conflict was the message; a rebase, cherry-pick or revert that `could not apply` (or `could not revert`) a commit, and Git 2.25's rebase that `Failed to merge in the changes.`, add the `CONFLICT (...)` lines of the paths behind it (up to 20 too); a `stash pop` that fails adds Git's `The stash entry is kept in case you need it again.`; a commit refused for want of a name or email starts with `Author identity unknown: ` (or `Committer identity unknown: `); a `pull` refused over divergent branches adds the `git config pull.rebase false`, `pull.rebase true` and `pull.ff only` lines of Git's hint; and a commit (or merge) that a hook refused keeps every line the hook printed, up to 20, not only the first. A path with a line feed in it stays cut at the line feed, as Git prints it. The `category` and the refusal checks do not change.

- [#677](https://github.com/ash-r1/type-git/pull/677) [`a174faf`](https://github.com/ash-r1/type-git/commit/a174faf75df146bc8e82c3f3208afc2312072644) Thanks [@ash-r1](https://github.com/ash-r1)! - `init(ctx, path, { initialBranch })` runs one Git process (behavior change). On Git before 2.28,
  which has no `--initial-branch`, it no longer creates the repository again without the option and
  points `HEAD` with `git symbolic-ref`; Git's refusal (exit 129) throws `GitError`. When the first
  line of Git's message names the option, whatever quotes the locale puts around it, the error's
  message also names the replacement below. To migrate on
  such a Git, call `init(ctx, path)` and then `symbolicRef(repo, 'HEAD', 'refs/heads/<branch>')`.

- [#680](https://github.com/ash-r1/type-git/pull/680) [`5aea118`](https://github.com/ash-r1/type-git/commit/5aea118dc3c0614cad2d12f2e1d7c84afafdce0a) Thanks [@ash-r1](https://github.com/ash-r1)! - Return what Git already prints instead of `void`, still from one Git process:

  - `stashPush()` returns `{ saved }`: `true` when Git saved an entry, `false` when there were no
    local changes to save (Git exits with 0 then, and popping `stash@{0}` would take an older entry),
    and `undefined` when Git printed neither message (with `quiet`, for one), which does not mean
    nothing was saved. Git saves the entry before it cleans the work tree; when that fails, the call
    throws with the entry stored, and the new `GitError.stashSaved()` says so. With `quiet` Git
    prints nothing to read, so there `stashSaved()` is `false` whether or not the entry was saved.
  - `stashPop()` and `stashDrop()` return `{ dropped }`, the object ID of the stash commit Git
    dropped, which `stashStore()` can store again until it is garbage-collected.
  - `lfsPush()` with `dryRun` returns the objects Git LFS lists (`{ oid, path }`, one path per
    object), and `undefined` without it. Git LFS lists them without asking the server which it
    already has.

  The stash results are read from Git's untranslated messages, whatever the context's translation
  setting is.

- [#680](https://github.com/ash-r1/type-git/pull/680) [`5aea118`](https://github.com/ash-r1/type-git/commit/5aea118dc3c0614cad2d12f2e1d7c84afafdce0a) Thanks [@ash-r1](https://github.com/ash-r1)! - `lfsPrune` now returns what Git LFS reports instead of `void`: `localObjects`, `retained` and
  `pruned` (with `dryRun`, the objects that would go, plus their size as `prunedSize`), and with
  `verifyRemote` the `verifiedWithRemote` and `notOnRemote` counts. This lets a caller count with
  `dryRun: true, verifyRemote: true` before it deletes anything. The summary is read from both the
  Git LFS 2.x and 3.x output. A count Git LFS does not print is `undefined` rather than guessed:
  with `dryRun` and `verbose` the object list replaces the count line, and output with no summary
  leaves every count `undefined`. A run that prints nothing (no local object) counts 0.

  New options `noVerifyRemote` (`--no-verify-remote`) and `noVerifyUnreachable`
  (`--no-verify-unreachable`, Git LFS 3.5 or later) override `lfs.pruneverifyremotealways` and
  `lfs.pruneverifyunreachablealways`. `verifyRemote` with `noVerifyRemote` is refused, as Git LFS
  refuses it. The documentation now says what a prune keeps by default, that it takes "pushed"
  from the remote-tracking refs without asking the server, and which options need Git LFS 3.0 or
  3.5.

- [#677](https://github.com/ash-r1/type-git/pull/677) [`a174faf`](https://github.com/ash-r1/type-git/commit/a174faf75df146bc8e82c3f3208afc2312072644) Thanks [@ash-r1](https://github.com/ash-r1)! - `mergeBaseForkPoint()` (`type-git/plumbing`) runs one Git process and returns Git's answer as it
  is (behavior change). Git's `--fork-point` also answers "none" when it cannot read `commit` or a
  commit in its walk, so `undefined` no longer tells "no fork point" from a damaged repository. The
  new `mergeBaseForkPointEx()` keeps the earlier behavior: it asks `git merge-base <ref> <commit>`
  when Git finds no fork point, and throws for history it cannot read.

- [#677](https://github.com/ash-r1/type-git/pull/677) [`a174faf`](https://github.com/ash-r1/type-git/commit/a174faf75df146bc8e82c3f3208afc2312072644) Thanks [@ash-r1](https://github.com/ash-r1)! - `clone`, `fetch`, `submoduleUpdate`, `cherryPick` and `revert` start no Git process to learn how
  the installed Git reads numbers (behavior change). A value that some Git build refuses or reads
  differently is refused with `GitArgumentError` before Git runs, even where the installed Git
  accepts it: a `depth` or `mainline` outside 1 to 2147483647 (a 64-bit `long` narrows 4294967297
  to 1 where a 32-bit one saturates it), a filter size of 4 GiB or more (`blob:limit=4g`,
  `tree:4294967296`), which a 32-bit `long` cannot hold, and a negative size such as
  `blob:limit=-0`, which some builds read as 0 and others refuse. Pass such a value with `raw()` or
  `type-git/strict`. Before, the light API probed the installed Git (`clone --depth` into a
  temporary file, `pack-objects --max-pack-size=-0 -h`, `version --build-options`) and accepted the
  value when that build did. `type-git/strict` keeps its probes.

  `fetch({ filter })` is now checked against Git's filter grammar, as `clone` and `submoduleUpdate`
  already were; before, any text was passed on.

  The other numeric options (`deepen`, `depth` and `jobs` of `fetch` and `pull`, `jobs` of `clone`,
  `depth` and `jobs` of `submoduleUpdate`, `maxCount` and `skip` of `log`, `context`, `renameLimit`
  and `abbrev` of `diff`, `abbrev` of `lsTree`, `findRenames` of `status`, `lines` of `tagList`,
  `log` of `merge` and `pull`, `limit` of `submoduleSummary`, `short` of `revParse`, `top` of
  `lfsMigrateInfo` and `limit` of `lfsLocks`) also accept only integers from -2147483648 to
  2147483647, the range of a C `int` that every build reads alike; before, any safe integer passed,
  and Git read a larger one according to its build (`fetch({ deepen: 4294967297 })` deepened by 1
  on some and failed on others).

  The error for a filter size that a 64-bit C `long` accepts but a 32-bit one refuses (such as
  `blob:limit=4g`) says so. `init({ shared })` also refuses a mode
  outside the range of a C `int` (such as `2 ** 32 + 0o660`), which a 64-bit `long` cuts to its low
  32 bits and a 32-bit one saturates.

- [#674](https://github.com/ash-r1/type-git/pull/674) [`62c0ebb`](https://github.com/ash-r1/type-git/commit/62c0ebb4f0034ed3fac3ebd53ec5f66935f369bf) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo()`, `openBareRepo()` and `openAnyRepo()` run one Git process each (behavior change). What
  ran more moved to functions of its own:

  - `{ untrusted: true }` is replaced by `openUntrustedRepo()`, `openUntrustedBareRepo()` and
    `openUntrustedAnyRepo()`, which make the same checks and give the handle the same `-c`
    overrides. The `untrusted` option is refused, never ignored: its type names the new functions,
    and any value but `undefined` throws `GitArgumentError` before Git runs. Migrate with
    `openRepo(ctx, path, { untrusted: true })` → `openUntrustedRepo(ctx, path)` (and the same for
    the bare and any variants).
  - `probeBare` is removed; any value but `undefined` throws `GitArgumentError`. `openBareRepo()` runs
    `git -c safe.bareRepository=all -C <path> rev-parse --is-bare-repository --is-inside-git-dir
--show-cdup --is-bare-repository --git-dir`, which opens a bare repository under
    `safe.bareRepository=explicit` in one process and keeps Git's other checks, such as the owner's.
    `openAnyRepo()` no longer asks again when Git refuses a bare repository under that setting;
    `openAnyRepoEx()` keeps that retry.
    `openRepo()` does not ask again either: it throws `NonZeroExit` with Git's `cannot use bare
repository` line (before, a bare repository gave `NotWorktreeRepo`). `probeBare` defaulted to
    `true`, so a call that did not pass it also retried: an `openAnyRepo()` of a bare repository under
    `safe.bareRepository=explicit` now fails without a type error. The message of that refusal names
    `openBareRepo()` and `openAnyRepoEx()` (`openBareRepo()` for `openRepo()`).
  - A rooted path that is a file fails with the same `Not a git repository: <path> (cannot change to
'<path>': Not a directory)` message, found with the file system adapter instead of a second
    Git process; the error no longer carries that process's `exitCode` and `stderr`. The adapter
    needs the new optional `FsAdapter.isDirectory()` (the Node, Bun and Deno adapters have it),
    which tells a file from a directory without reading it; without it the spawn failure is
    reported unchanged. Worktree commands on Windows, which told a file from a directory by
    listing and reading it, use `isDirectory()` too.
  - A worktree's Git directory (`<worktree>/.git`, or a directory inside it) is refused by
    `openRepo()` and `openAnyRepo()` with `NonZeroExit` (before, they returned a worktree handle
    there, on which commands failed; `openBareRepo()` keeps `NotBareRepo`, whose message now says to
    open the worktree directory; a Git directory with `core.worktree`, such as a submodule's, still
    opens), and a directory inside a bare repository (such as `<repo>.git/refs`) gives a handle whose
    `gitDir` is the repository Git found (absolute, with `\` on Windows) instead of the path, on which
    commands failed. The one probe asks `--is-inside-git-dir`, `--show-cdup` and `--git-dir` for this.

- [#677](https://github.com/ash-r1/type-git/pull/677) [`a174faf`](https://github.com/ash-r1/type-git/commit/a174faf75df146bc8e82c3f3208afc2312072644) Thanks [@ash-r1](https://github.com/ash-r1)! - `remoteGetUrl(repo, name, { allowMissing: true })` runs one Git process (behavior change). It
  resolves `undefined` when Git exits with 2, which Git 2.30 and later do only for a remote that is
  not configured. Git before 2.30 exits with 128 for a missing remote as for any other failure, and
  the call no longer asks `git remote` to tell them apart: it throws. On such a Git, `remoteList()`
  tells whether the remote is configured (a remote defined only in global or system configuration
  is listed there, but `get-url` still fails for it).

- [#681](https://github.com/ash-r1/type-git/pull/681) [`53a4569`](https://github.com/ash-r1/type-git/commit/53a45695b1402f21d2ca47b2bd80a99d7fff2fda) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change:** when ssh cannot connect, log in or verify the server, or the hosting service refuses the repository, the `GitError` message of `clone`, `fetch`, `pull`, `push` and `lsRemote` now starts with the lines ssh printed for the reason (`<user>@<host>: Permission denied (publickey).`, `ssh: connect to host ...: Connection refused`, `ssh: Could not resolve hostname ...`, `Host key for <host> has changed ...` or `No <type> host key is known for <host> ...` with `Host key verification failed.`, plink's `FATAL ERROR: ...`) or the server's refusal (`ERROR: Repository not found.`, GitLab's `The project you were looking for could not be found ...`, Bitbucket's and Azure DevOps' own sentences, `ERROR: Permission to ... denied to ...`), followed by Git's `Could not read from remote repository.`, which was the whole message before. ssh's warnings, other `remote:` lines and a server's banner are not taken for the reason (ssh's own lines count only from the start of a line and ending with CRLF, as ssh writes them), and the `category` does not change. The error handling guide describes the ssh failures and why a host key ssh cannot verify is `unknown`.

- [#679](https://github.com/ash-r1/type-git/pull/679) [`e926c8f`](https://github.com/ash-r1/type-git/commit/e926c8f8d907fad382291dca0f36463793b35875) Thanks [@ash-r1](https://github.com/ash-r1)! - `type-git/strict`: more refused argument lists name their cause in the type error, instead of the
  general "a word out of place, …" reason. The error names an option value that the option refuses
  (with the values or range it takes), a second option that selects another mode, a bare `--contains`,
  `--merged`, `--points-at` (and their negations) of `branch` or `tag` followed by another word, an
  option word after `--end-of-options`, and, for a command such as `config` that also dispatches
  subcommands, the rule of the words it parses itself. The legacy `config` actions now say how many
  operands each takes, in the type error and in the runtime `GitArgumentError`. Which argument
  lists are accepted is unchanged.

- [#681](https://github.com/ash-r1/type-git/pull/681) [`53a4569`](https://github.com/ash-r1/type-git/commit/53a45695b1402f21d2ca47b2bd80a99d7fff2fda) Thanks [@ash-r1](https://github.com/ash-r1)! - - **Behavior change:** with tracing on (`GIT_TRACE`, an `onTrace` callback, `GIT_CURL_VERBOSE`, `GIT_TRANSFER_TRACE`, `GIT_TRACE_PERFORMANCE`, ...), a failed git-lfs command gives the same `GitError` message, `category` and `lfsLockFailure()` as without it. Before, git-lfs's own trace lines (`<time> trace git-lfs: ...`, `<time> performance <step>: <seconds> s`) were read as messages, so the message of `lfsPush`, `lfsFetch`, `lfsPull`, `lfsLock` and `lfsUnlock` was a trace line, and under `GIT_CURL_VERBOSE` the category of `lfsLock` and `lfsUnlock` could change. The request and answer lines that `GIT_CURL_VERBOSE` writes (`> POST ...`, `< HTTP/1.1 500 ...`), the request and answer bodies, and the lines of an error git-lfs traces before it prints the same error are left out too. Git's own commands (`push`, `fetch`, `pull`, `clone`, `lsRemote`) already gave the same messages. Lines that only look like trace output are still messages: a server's message that holds `> ...`, `< HTTP/1.1 ...` or timed `trace git-lfs:` lines keeps them, with or without tracing (a traced line has to come before git-lfs reports the failure or near the time of Git's own trace lines, and go forward in time; a curl-style line has to follow git-lfs's trace of the same request or status).
  - An answer body that git-lfs traces is hidden in `GitError.stderr` and audit output up to its end even when it holds text like a git-lfs trace line: in a piece, the rest of the piece; in the lines of a JSON body, up to where its brackets close; in the lines of any other body, up to the next request or status git-lfs traces or a line it writes of its own (`Locking ... failed: ...`, `batch response: ...`). Before, such text ended the hidden part. Other trace lines inside such a body are hidden with it.

## 0.12.28

### Patch Changes

- [#675](https://github.com/ash-r1/type-git/pull/675) [`9174c2e`](https://github.com/ash-r1/type-git/commit/9174c2e02bd7e31bd79c8378bdad766403bc7561) Thanks [@ash-r1](https://github.com/ash-r1)! - Redaction hides more secrets, and hides less that is not secret:

  - **Behavior change:** the body of each HTTP answer that git-lfs traces (`trace git-lfs: HTTP: <piece>`, written under `GIT_TRACE`, `onTrace`, `GIT_CURL_VERBOSE` and `GIT_TRANSFER_TRACE`) is replaced with `***` in the `stderr` of a `GitError` and of an audit `end` event. A batch answer carries the `Authorization` header and the signed `href` of each action, which reached both before. The lines a piece continues on and the copy that `GIT_CURL_VERBOSE` writes are hidden too. A JSON body ends where its brackets close; any other body runs up to the next trace line or a line git-lfs writes of its own (`batch response: ...`, `Errors logged to ...`, its progress). Requests and answer statuses stay. Text a server adds on a new line after a whole JSON body is not hidden.
  - **Behavior change:** the values of `core.sshCommand` (such as `sshpass -p <password> ssh`), `core.gitProxy`, `imap.pass`, `imap.tunnel`, `http.proxy`, `http.<url>.proxy` and `remote.<name>.proxy` are hidden like credential helpers and `extraHeader`: in the `stdout` of an audit `end` event (for example the `git config --list` that the untrusted open functions run, which lists global and system settings too), and in `-c <key>=<value>` argv. A `git config` listing without `-z` that names one of these keys, and a `git config` call that reads one of them by name (`git config core.sshCommand`, `config get`, `--get`, `--get-all`, `--get-urlmatch`), report `***` as the audit `stdout`, as for a credential helper; what the call returns is unchanged. An error of `sh` about such a command, which starts with the command line itself (`sshpass -p <password> ssh: 1: sshpass: not found`), has that command line replaced with `***`.
  - A `WWW-Authenticate:` or `Proxy-Authenticate:` line in curl tracing that lists a challenge with no token before a comma (`Basic realm="x", Negotiate , Digest realm="y"`) keeps the challenges after it. Earlier, everything after `Negotiate` was replaced with `***`. Tokens and the challenges that carry one are hidden as before.

## 0.12.27

### Patch Changes

- [#671](https://github.com/ash-r1/type-git/pull/671) [`66558d9`](https://github.com/ash-r1/type-git/commit/66558d9aabd7816dfe24364ed453e648d88f0288) Thanks [@ash-r1](https://github.com/ash-r1)! - Behavior change: `lfsLocks()` throws a `GitError` when its request to the lock server fails, instead of returning `[]`. `git lfs locks --json` prints `[]` and exits 0 whatever the failure, so unless `local` or `cached` is set the command now runs with `GIT_TRACE=1` (in place of any `GIT_TRACE` the context or `env` sets), still once, and the error is thrown when the last answer was 400 or more or the last request got none (kind `NonZeroExit`, exit code 0; category `auth` for 401, 403 and 407, `lfs` for 404, 429 and 5xx, `network` for no answer). With no request in the trace, a `fatal:` or `error:` line also throws; a `fatal:` line before an answer below 400 does not. A later page of a long listing is checked only after a page body git-lfs traced on one line (after a pretty-printed body, a failed later page still gives what came before). A remote without an HTTP lock server still gives `[]`.

  Behavior change, error categories of git-lfs failures:

  - The default message of a 404 answer (`Repository or object not found:`) after the prefix of `git lfs lock` or `unlock` is `lfs` for every lock command, no longer `permission` with `lfsLockFailure()` `'lock-refused'` or `'unlock-refused'` (or `unknown` for the lock search of an unlock by path), and `isRetryable()` is false for it, as for the same 404 from `lfsLocks()`.
  - A push whose lock verification (`lfs.locksverify`) the server refused with 401 or 403 (`error: Authentication error: ...`) is `auth`, so `needsAuthentication()` is true.
  - A 5xx or 429 answer for one object of a batch (`[<oid>] ...: [503] ...`) is `lfs` and retryable, no longer `unknown` (a 507 was already `lfs` and stays not retryable).

  `GitError.lfsLockFailure()` now documents two failures git-lfs prints like a refusal: a 5xx or 429 answer that carries the server's own message, and git-lfs 2's `Lock failed: Error` for a 429 with `Retry-After`.

  The `GitArgumentError` for an LFS `include` / `exclude` pattern made only of `/` and `\` (such as `//`) now says that it names no path and why (Git LFS 3 matches no file with it, Git LFS 2 every file), no longer that the pattern "must not be empty".

- [#673](https://github.com/ash-r1/type-git/pull/673) [`902c3fe`](https://github.com/ash-r1/type-git/commit/902c3fe5ea95827d9393b49244c41715e818bff5) Thanks [@ash-r1](https://github.com/ash-r1)! - Hide the token of every authentication challenge that can carry one in curl's trace (`GIT_CURL_VERBOSE`, `GIT_TRACE_CURL`). The `WWW-Authenticate` / `Proxy-Authenticate` token was hidden only for an NTLM or Negotiate challenge at the start of the value in the older format (`< WWW-Authenticate: ...`, Git 2.25). With newer Git (`<= Recv header: WWW-Authenticate: Negotiate <token>`, checked with 2.43, 2.56 and 2.98) the token reached the `GitError` message and `stderr`, the audit `end` event and `onTrace`. Now, in both formats, the rest of the header is hidden after the first scheme other than Basic, Digest and Bearer that something follows (NTLM, Negotiate, Kerberos, Mutual, SCRAM-SHA-256, ...), also when it follows another challenge in the same header (`Basic realm="x", Negotiate <token>`), and the continuation line of a folded header is hidden. Basic, Digest and Bearer parameters (realm, nonce, opaque, error), which the server gives anyone before authentication, are left as they are.

## 0.12.26

### Patch Changes

- [#667](https://github.com/ash-r1/type-git/pull/667) [`fff8f07`](https://github.com/ash-r1/type-git/commit/fff8f0789e9deed146c5ada170c5ea6a84f1ab5e) Thanks [@ash-r1](https://github.com/ash-r1)! - Hide the request headers that older Git prints under `GIT_CURL_VERBOSE`. Git 2.25, for example,
  prints libcurl's own verbose output: only the request line is marked (`> GET ...`), and the header
  lines after it are bare (`Authorization: Bearer ...`, `Cookie: ...`, `Proxy-Authorization: ...`).
  Their values are now replaced by `***` in the `stderr` and message of a `GitError`, the `stderr` of
  an audit `end` event, and the lines passed to `onTrace`. So are the query of the request target
  (`> GET /r?token=... HTTP/1.1`) and a cookie that libcurl reports adding (`* Added cookie ...`).
  The HTTP/2 info lines libcurl itself prints (`* [HTTP/2] [1] [authorization: ...]`,
  `* h2h3 [cookie: ...]`, a `:path` with a query), the query of a relative redirect target
  (`< Location: /r2?access_token=...`, also `<= Recv header: Location:`) and the NTLM or Negotiate
  token of a server's challenge are hidden too. Newer Git marks each header line
  (`=> Send header:`), and those lines were already hidden.

  A reason that `git lfs` prints on stdout leaves out the locking-API warning and the
  `$ git config ...` line it suggests, as on stderr, and hides the value of an `Authorization` or
  `Cookie` line.

- [#667](https://github.com/ash-r1/type-git/pull/667) [`fff8f07`](https://github.com/ash-r1/type-git/commit/fff8f0789e9deed146c5ada170c5ea6a84f1ab5e) Thanks [@ash-r1](https://github.com/ash-r1)! - Tell more git-lfs failures apart (behavior changes in `category` and `message`), checked against git-lfs 3.8.1 and 2.13.3:

  - New `GitError.lfsLockFailure()`: `'lock-refused'` and `'unlock-refused'` when the lock server refused `lfsLock` or `lfsUnlock` (the path is already locked, the lock is someone else's, the ID names no lock, or the user may not), `'no-matching-lock'` when `lfsUnlock` found no lock for the path, and `'uncommitted-changes'` when git-lfs refused to unlock a modified file. The two refusals now have `category` `'permission'` instead of `'unknown'`. Why the server refused is the server's own wording, which stays in `message`. A request that failed before the server answered (a network or TLS error, printed as `Post "<url>": ...`), a 5xx or 429 answer (`category` `'lfs'`) and a failed local `chmod` of the file are not refusals.
  - A lock server git-lfs cannot reach (`Locking <path> failed: ... connection refused`, and the same after `unable to get lock ID:` or `Unable to unlock <id>:`) now has `category` `'network'`.
  - A 401 or 403 from the LFS server, for the batch request or an upload without a message of its own (`Authorization error: <url>`) or for one object of a batch response (`[<oid>] ...: [403] ...`), now has `category` `'auth'`; a 404 without a message (`Repository or object not found: <url>`) and a batch request refused for lack of space (`batch response: Insufficient server storage: <url>`) have `category` `'lfs'` and are not retryable; git-lfs's `Fatal error: ` (a 5xx) and `Rate limit exceeded: ` (a 429) are `'lfs'` and retryable.
  - `message` no longer cuts git-lfs's `Fatal error: <reason>` and `Authorization error: <url>` lines at their inner `error:`, and skips git-lfs's warning that the server's locking API is not turned on (`Locking support detected on remote ...`).

- [#667](https://github.com/ash-r1/type-git/pull/667) [`fff8f07`](https://github.com/ash-r1/type-git/commit/fff8f0789e9deed146c5ada170c5ea6a84f1ab5e) Thanks [@ash-r1](https://github.com/ash-r1)! - An LFS `include` / `exclude` pattern made only of `/` and `\` (such as `//`) is now refused like `/` alone (behavior change). Git LFS 3 matches nothing with it and Git LFS 2 matches every file, so neither applies it as written; `//` used to be passed on.

- [#667](https://github.com/ash-r1/type-git/pull/667) [`fff8f07`](https://github.com/ash-r1/type-git/commit/fff8f0789e9deed146c5ada170c5ea6a84f1ab5e) Thanks [@ash-r1](https://github.com/ash-r1)! - Behavior change: when a `git lfs` command fails with nothing to say on stderr, the `GitError` message is now the reason git-lfs printed on stdout instead of `Git exited with code <n>`: `lfsPush` without `ref`, `all` or `objectId` (`At least one ref must be supplied without --all`), a push of objects missing locally (`Git LFS upload failed:` and the missing files), and `lfsInstall` refusing to overwrite another `filter.lfs` setting. Credentials in that text are hidden like the rest of the message. The 0.12 migration guide now has a section on `lfsPush` no longer adding `--all`.

- [#667](https://github.com/ash-r1/type-git/pull/667) [`fff8f07`](https://github.com/ash-r1/type-git/commit/fff8f0789e9deed146c5ada170c5ea6a84f1ab5e) Thanks [@ash-r1](https://github.com/ash-r1)! - Make the LFS functions behave like the `git lfs` commands they run (behavior changes):

  - `lfsPush` no longer adds `--all` on its own. Like `git lfs push <remote> <ref>`, a push of a ref now skips the objects that a remote-tracking ref of the remote already reaches; the new `all` option sends `--all` and pushes every object reachable from the ref (or from all local branches and tags without `ref`). With `objectId`, only the given objects are pushed and `all` is not sent. A call with neither `ref`, `all` nor `objectId` is now refused by git-lfs 3 (`At least one ref must be supplied without --all`), and pushes nothing under git-lfs 2, instead of pushing every local ref.
  - The `GitError` message of a failed `lfsFetch` now starts with the reasons git-lfs prints before its closing `failed to fetch some objects from '<url>'` line (one `[<oid>] ...` line per object, or the batch or transfer error), which it used to drop; `lfsPull` and `lfsPush` get the same shape, with past twenty reasons counted. git-lfs's warning that the server has no locking API is no longer taken as the message of a failed push.
  - An object the LFS server does not have (`[<oid>] ...: [404] ...` in the batch response) now has `category` `'lfs'` instead of `'unknown'`, and `isRetryable()` is `false` for it.
  - `lfsLsFiles` entries have a new `downloaded` field: whether the object is in the local LFS store, which tells a fetched but not checked-out file from a pointer with no object.

- [#668](https://github.com/ash-r1/type-git/pull/668) [`8fb4657`](https://github.com/ash-r1/type-git/commit/8fb465718368a9cabadde53d5640b8bac4c7098a) Thanks [@ash-r1](https://github.com/ash-r1)! - The functions that take `pathspecFromFile` (`add`, `checkout` with paths, `commit`, `commitEx`, `commitDryRun`, `reset`, `restore`, `rm`, `stashPush`) take `stdin`, the list Git reads with `pathspecFromFile: '-'`. Behavior change: `pathspecFromFile: '-'` without `stdin`, or with an empty one, is refused with `GitArgumentError` before Git runs (the types accept it), as is `stdin` without `'-'`; before, Git read empty input, so `reset` and `stashPush` acted on every path. The documentation (with a new guide section) explains how a returned file name that is not valid UTF-8, which comes back C-quoted, is passed back: one name per line in `pathspecFromFile`, where Git unquotes a line that starts with `"`.

- [#668](https://github.com/ash-r1/type-git/pull/668) [`8fb4657`](https://github.com/ash-r1/type-git/commit/8fb465718368a9cabadde53d5640b8bac4c7098a) Thanks [@ash-r1](https://github.com/ash-r1)! - Behavior change: `tagDelete()` runs `git tag -d -- <name>...`, so a tag whose name starts with `-` (one fetched, or made by `update-ref` or an older Git) can be deleted, as `git tag -d -- -x` deletes it; before, such a name was refused. A name that cannot name a tag (such as `''` or `'a b'`) is no longer refused before Git runs: Git reports it as not found and still deletes the other names, and the call throws a `GitError` after the deletions, as for a missing tag.

## 0.12.25

### Patch Changes

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - `CommitOpts` costs the compiler and the editor less: the states of `include`, `only`, `all`,
  `paths`, `pathspecFromFile` and `pathspecFileNul` that the rules of `commit()` allow are written out
  as one union of eight states (`CommitPathStates`), instead of expanding those five rules one by one,
  which multiplied the members of the option type to 288 (now 64). The accepted options, including
  values typed `boolean` or `string | undefined`, the result types and the run-time checks are
  unchanged. A type error from these rules now names the members of `CommitPathStates`; `paths`
  with `all`, or with a nonempty `pathspecFromFile`, is reported at the element of `paths` ("Type
  'string' is not assignable to type 'never'") instead of saying that the list must be empty.

- [#665](https://github.com/ash-r1/type-git/pull/665) [`1466e28`](https://github.com/ash-r1/type-git/commit/1466e2818e896925e16ae0d789eef2bba1f58108) Thanks [@ash-r1](https://github.com/ash-r1)! - `diffEx()` with `relative` no longer rejects with a `ParseError` during a merge conflict: Git prints the `--numstat` record of an unmerged path from the top of the working tree while `--name-status` gives it relative, and the two are now paired. `cherryPick()`, `revert()` and `merge()` refuse two control actions together (such as `{ abort: true, continue: true }`) in the types, as Git refuses them. The `commitDryRun()` documentation lists the unmerged codes, `AA` and `DD` included.

- [#665](https://github.com/ash-r1/type-git/pull/665) [`1466e28`](https://github.com/ash-r1/type-git/commit/1466e2818e896925e16ae0d789eef2bba1f58108) Thanks [@ash-r1](https://github.com/ash-r1)! - `diff()` and `diffEx()` take `relative` (`--relative[=<path>]`): `true` leaves out changes outside the handle's directory and gives paths relative to it, and a string names the directory from the top of the working tree (Git matches it as a plain prefix, so end it with `/`). Without it the paths stay from the top, whatever `diff.relative` says.

  New `commitDryRun()` runs `git commit --dry-run --porcelain -z` with the options of `commit()` that choose what would be committed (`all`, `amend`, `paths`, `include`, `only`, `pathspecFromFile`, `untrackedFiles`) and resolves with `committable` (exit 0, or exit 1 for nothing to commit) and the listed entries, in the codes of `status()`. An exit 1 that follows an `error:` line, such as a path that matches nothing, throws.

  `commitDryRun()` keeps Git's messages untranslated, so an error such as a path that matches no file throws also with `localizedMessages: true`.

  `CommitDryRunOpts` writes out the path states of `include`, `only`, `all`, `paths`, `pathspecFromFile` and `pathspecFileNul` as the same union as `CommitOpts`, so completion inside its option object stays fast.

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - `diff()` checks the options of a call without `nameOnly` or `nameStatus` once: the overloads that
  return the output as printed come first, so the common call no longer fails the `nameOnly` and
  `nameStatus` overloads before it matches. The refusals and the result types are unchanged.

  A call whose options are typed `any` now matches the overload that returns the output as printed
  (`DiffOutput`) rather than the one for `nameOnly` (`string[]`).

- [#666](https://github.com/ash-r1/type-git/pull/666) [`9f7794f`](https://github.com/ash-r1/type-git/commit/9f7794f423766a7316b4674ff508fdd8f27fcc54) Thanks [@ash-r1](https://github.com/ash-r1)! - Behavior change: the `GitError` message now carries the reason Git printed around its first line.

  - A refused `push()` adds each rejected ref to "failed to push some refs to '<url>'" (`: ! [rejected]
main -> main (fetch first)`), from stderr or, with `porcelain`, from stdout, and the remote's own
    lines when the remote refused (a hook's message, also a `remote: error:` line, which no longer
    stands in for Git's closing line), up to 20 of each. An atomic push does the same after its "atomic
    push failed for ref ..." line. With `localizedMessages: true` the ref lines, which Git does not
    translate, are added to the translated closing line too.
  - A `fatal:` line that only closes the refusal gives way to the `error:` line before it: Git 2.25's
    `branchRename()` of a missing branch says "refname refs/heads/<name> not found" rather than
    "Branch rename failed", and a transport that hung up after a refused atomic push names the refs.
  - A line that ends with `:` keeps the list after it, and a sentence Git wraps keeps its next lines,
    up to the next line Git prefixes, an empty line or progress; past 20 lines a last line counts
    the rest (`... and 30 more lines`), as for the paths of a refusal to overwrite: `add()` of an
    ignored path names the path, and `rm()` of a file with staged and unstaged changes names the file.
  - With nothing on stderr, a `commit()` with nothing to commit takes the line that says so from the
    status Git prints on stdout: "nothing to commit, working tree clean" (or "nothing added to commit but
    untracked files present ...") instead of "Git exited with code 1".
  - The message is trimmed, so a remote's padded `remote: error:` line has no trailing spaces.

- [#666](https://github.com/ash-r1/type-git/pull/666) [`9f7794f`](https://github.com/ash-r1/type-git/commit/9f7794f423766a7316b4674ff508fdd8f27fcc54) Thanks [@ash-r1](https://github.com/ash-r1)! - When a repository's directory was removed after its handle was made, the `GitError` (kind `SpawnFailed`) now says `The repository directory does not exist: <dir>` before the runtime's message. Node and Bun word that failure as if Git were missing (`spawn git ENOENT`). A directory replaced by a file is reported as `The repository directory is not a directory: <dir>` (Node said only `spawn ENOTDIR`).

- [#666](https://github.com/ash-r1/type-git/pull/666) [`9f7794f`](https://github.com/ash-r1/type-git/commit/9f7794f423766a7316b4674ff508fdd8f27fcc54) Thanks [@ash-r1](https://github.com/ash-r1)! - A refusal to overwrite local changes now keeps the paths Git lists in `GitError.message`, as Git prints them (`Your local changes to the following files would be overwritten by merge:` followed by the paths, a tab before each; merge's own check of staged changes lists them on one line after two spaces, and the per-entry forms such as `Entry 'f' not uptodate. Cannot merge.` name their path), for `switch`, `checkout`, `merge`, `pull`, `cherryPick`, `revert`, `rebase`, `stashPop`/`stashApply` and `reset` with `merge`. Before, the message held only the first line, and for `cherryPick` and `rebase` on some Git releases not even that (`cherry-pick failed`, `Could not detach HEAD`). Up to 20 paths are listed; past that, a last line counts the rest (`... and 30 more lines`), as for every list a message carries.

  A step refused because the index still holds unmerged paths, such as `continue` before every conflict is resolved, now has `category` `'conflict'` instead of `'unknown'`, and its message names the refused step (`Committing is not possible because you have unmerged files.`) instead of `Exiting because of an unresolved conflict.`. `rebase()` with `continue`, which Git refuses on standard output, now reports (when paths are unmerged) `You must edit all merge conflicts and then mark them as resolved using git add` (before: `Git exited with code 1`), and `isUnresolvedConflict()` recognizes it. `mergeEx()` still throws when Git refuses to start the merge over unmerged paths left from earlier.

- [#666](https://github.com/ash-r1/type-git/pull/666) [`9f7794f`](https://github.com/ash-r1/type-git/commit/9f7794f423766a7316b4674ff508fdd8f27fcc54) Thanks [@ash-r1](https://github.com/ash-r1)! - Hide more credentials in what type-git reports.

  - The query string of a URL (`?access_token=...`, the signature of a presigned URL) is replaced by
    `***`, like URL user information, in the `argv`, `stderr` and message of a `GitError`, the argv
    and `stderr` of audit events, and the lines passed to `onTrace`.
  - What a credential helper printed that Git cannot read and quotes back is replaced by `***`: a
    line that is not `<key>=<value>` (`warning: invalid credential line: <line>`, a helper that
    prints a bare token), and a `url=` value without a scheme or that does not parse.
  - The script of an inline `credential.helper` (`credential.helper=!...`, as `configOverrides` or
    `-c`) and a `sendemail.smtpPass` value are replaced by `***` in argv.
  - A `GIT_TRACE2_PERF` row and a `GIT_TRACE2_EVENT` line that echo a command line (`start`,
    `child_start`, `exec`, `alias`) keep only its program and command, as a `GIT_TRACE` line does;
    the `argv` of an event line becomes `[<program>, <command>, "***"]`.
  - In a quoted URL (`unable to access '<url>'`), the query runs to the closing quote, so a quote
    inside an unencoded value does not end it. A space inside an unencoded query still ends it.
  - The `stdout` of an audit `end` event has URL user information and queries replaced, and the
    values of `extraHeader`, `credential.*helper` and `sendemail.smtpPass` entries in what
    `git config` prints (`--list`, `--get-regexp`, `-z` with a value of several lines, and with
    `--show-origin` or `--show-scope`); it is `***` for a `git config` call that
    names an `extraHeader`, a credential helper or an SMTP password or that reads values by a
    pattern or URL without `--show-names` (`config get --regexp`, `--url`), and for a `git config`
    or `git var -l` listing
    without `-z` that holds such an entry (Git prints a line feed inside a value as it is, so the
    value's end cannot be told; a key whose subsection holds spaces, such as
    `credential.foo bar.helper`, counts too), and empty for `credential-store get` and `credential-cache get` (as for
    `credential fill`). So `remoteGetUrl()`, `remoteList()` and `configList()` no longer put a remote
    URL's credentials or a header value in the audit log. Other secrets Git prints on stdout are
    still reported, and so is binary stdout (`stdoutBytes`). Only the lines with a URL or an
    `extraHeader` mention are rewritten, so a large output costs a search, not a pass per line. The values the functions return,
    `GitError.context.stdout` and `raw()` results are unchanged.

- [#665](https://github.com/ash-r1/type-git/pull/665) [`1466e28`](https://github.com/ash-r1/type-git/commit/1466e2818e896925e16ae0d789eef2bba1f58108) Thanks [@ash-r1](https://github.com/ash-r1)! - `cherryPick()` and `revert()` take a control action alone: `cherryPick(repo, { continue: true })`, `revert(repo, { abort: true })` (also `skip` and `quit`), as `merge(repo, { abort: true })` does. Before this the commits argument had to be given, as an empty list, although Git takes no commits with these actions. The commits form with control options still works.

  `cherryPick()` and `revert()` with `continue` run `git -c core.editor=: … --continue`, as `merge()` and `rebase()` already do, so the resolved step is committed with the prepared message instead of waiting for an editor (Git 2.25 opens one for `cherry-pick --continue` even without a terminal, so the call hung).

  `skip` runs with the same option, so a sequence started with `edit: true` opens no editor for its later steps; `edit` edits a message only through a `GIT_EDITOR` passed in `env`.

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()`: completing the command name in an editor no longer checks the argument list
  against every command, which took several seconds for each completion (about 3.5 s to about 0.7 s
  with the package's declarations). A command name typed as the whole `GitCommandName` now gets only
  the word check of the arguments at compile time; the run-time check is unchanged.
  A command name typed `any` stays refused.

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()`: completing an option word in an editor no longer runs the grammar check and
  its refusal reason on the argument list, in which the editor types the word being completed as
  `any` (about 0.7 s to about 0.3 s per completion with the package's declarations). A list with a
  word typed `any` is refused as before.

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()`: the run-time refusal of an option word says how to write it as tuples when
  Git would accept it on the command line: a value attached to the option (`-n5`, `--format=%h`),
  several short options in one word (`-sb`, `-am`), `-` meant as an operand, and `--no-index` given
  to `diff` (run as the command `diff --no-index`). A missing value says to give it in the same
  tuple. What is refused is unchanged.

- [#663](https://github.com/ash-r1/type-git/pull/663) [`d671430`](https://github.com/ash-r1/type-git/commit/d671430453c54ebbb723997a00d5764d16fd0c7a) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` no longer refuses `rebase --empty=<value>` (for example
  `command(repo, 'rebase', [['--empty', 'drop'], { operand: 'main' }])`). Strict observes whether
  the selected Git's cherry-pick initial parser registers `--empty` (before Git 2.45 it leaves the
  option to a later parser), and it applied that older-parser profile to rebase as well, where it
  made `--empty` an unknown option. The profile now applies only to cherry-pick, so rebase no longer
  runs that observation, and whether rebase accepts `--empty` is left to the selected Git, as with
  plain `git rebase --empty=drop main`.

- [#662](https://github.com/ash-r1/type-git/pull/662) [`f881a38`](https://github.com/ash-r1/type-git/commit/f881a38a276f38d0f01a712378938ab286313866) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()`: the compile-time error of a refused literal argument list names the first word
  that is not one of the command's words (`unknown option -n5`, with the tuples to write when Git
  would read it as an option with its value attached), an option given without its value, or a flag
  given a value, instead of comparing the word with an unrelated option. A reporting overload, reached
  only after every other overload refused the call, gives this error; what is accepted is unchanged.

## 0.12.24

### Patch Changes

- [#659](https://github.com/ash-r1/type-git/pull/659) [`cc8f953`](https://github.com/ash-r1/type-git/commit/cc8f953cf04cfb1a600fb90578ea8e51771648cb) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now accepts `--end-of-options` in every command whose options Git reads with
  `parse_options`, such as `show-ref`, `for-each-ref`, `ls-tree`, `cat-file`, `merge-base`,
  `remote remove`, `fsmonitor--daemon` and the `refs`, `notes`, `reflog` and `sparse-checkout` subcommands. Git stops
  reading options there and takes the later words as operands, even when they start with a dash,
  so strict does the same. Before, strict refused the marker in these commands as an unknown
  option. A later `--` is an operand word in most of them and is spelled `{ operand: '--' }`; where
  the command reads it as its separator (`hook run`, `check-attr`, `range-diff`, `bundle create`,
  `fast-export` and other revision walkers), it is spelled `['--']`. `bundle create` also takes
  one more marker after its file (`bundle create <file> --end-of-options <rev>`), which Git's
  revision parser reads there. `submodule absorbgitdirs` accepts the marker too, since Git hands
  its words to `parse_options`. A parent that requires a subcommand, such as `bundle`, `hook`,
  `commit-graph` or `multi-pack-index`, still refuses the marker before it, since Git then has
  no subcommand to run. Commands with their own argument loop, such as the other
  `submodule` subcommands, `bisect`, `mailsplit` and `stash store`, still refuse the marker, as Git
  does.

- [#658](https://github.com/ash-r1/type-git/pull/658) [`45f0caa`](https://github.com/ash-r1/type-git/commit/45f0caab019b46ddced575eb62f16c059416eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `remotes` to `fetch`: it names several remotes or remote groups and runs `git fetch --multiple`.
  An empty list is refused (Git would fetch the default remote), and so are `remote`, `all`,
  `refspec`, `atomic` and `filter` with it, in the types and at run time. The `remote` and `remotes`
  documentation now says that a remote group is fetched like several remotes and that Git passes
  only some options (not `depth`, for example) on to the fetch of each remote.

- [#659](https://github.com/ash-r1/type-git/pull/659) [`cc8f953`](https://github.com/ash-r1/type-git/commit/cc8f953cf04cfb1a600fb90578ea8e51771648cb) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now accepts any option word after a reached `-h`, `--help` or `--help-all` (for example `command(repo, 'remote remove', [['--help'], ['--end-of-options']])` or `command(repo, 'commit', [['-h'], ['--unknown']])`), as Git does: its option parser exits there and never reads the later words. An unknown option before the help word is still refused, a known option keeps its value shape, and a first-word `--help` of a single-word command still goes to `git help`, whose own options are checked.

- [#661](https://github.com/ash-r1/type-git/pull/661) [`ee7a551`](https://github.com/ash-r1/type-git/commit/ee7a5515815ba40bc139f76d3eeb76d118b8d37a) Thanks [@ash-r1](https://github.com/ash-r1)! - `logLineRange()` takes the ref selectors `all`, `branches`, `tags`, `remotes` and `glob`, and
  `exclude`, instead of refusing them. Git digs the line ranges from one starting point: when the selectors
  (with `ref`) give two or more, Git fails with "More than one commit to dig from" (so `all`, which
  gives `HEAD` and its branch, nearly always fails), and when they match nothing, with "No commit
  specified?"; the `GitError` reports Git's reason. `exclude` narrows the selectors, and without one Git ignores it. Behavior
  change: `log()` passes `exclude` to Git also when no selector is set; Git ignores it there, so the
  result is the same.

- [#661](https://github.com/ash-r1/type-git/pull/661) [`ee7a551`](https://github.com/ash-r1/type-git/commit/ee7a5515815ba40bc139f76d3eeb76d118b8d37a) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix `mergeEx()`'s `fastForward` without a branch when the current branch has several `branch.<name>.merge` values. A `post-merge` hook that pointed a ref at the new merge commit made it `true` for a merge commit, and a value that is a commit ID rather than a ref made it `false` after Git fast-forwarded to that commit. With several values, `mergeEx()` now reads, before the merge, the commits that the refs and the values name (for an annotated tag, which a fetch refspec can map an upstream to, the commit it tags), and reports a fast-forward when the new HEAD is one of them; the merge commit a merge makes is new, so it is not among them (unless it is identical to an earlier commit that a ref names, as with fixed commit dates). Every `mergeEx()` without a branch now reads the current branch and its `branch.<name>.merge` values before the merge. With a single value nothing changes: the new HEAD is compared with `@{upstream}`.

- [#661](https://github.com/ash-r1/type-git/pull/661) [`ee7a551`](https://github.com/ash-r1/type-git/commit/ee7a5515815ba40bc139f76d3eeb76d118b8d37a) Thanks [@ash-r1](https://github.com/ash-r1)! - Behavior change: when Git prints no `fatal:` or `error:` line, the `GitError` message skips the ref
  lines a fetch prints first (`From <url>`, ` * [new branch] ... -> ...`, `   1a2b..3c4d  main ->
...`). So a `pull()` that fetched and then could not merge says why ("There is no tracking
  information for the current branch."), a `pull()` that merged into a conflict gives Git's
  `CONFLICT (...)` line from stdout (as `stashPop()` does), and a `fetch()` that refused a
  non-fast-forward update gives the `! [rejected] ... (non-fast-forward)` line, instead of
  "From <url>". The notes a fetch may print after its ref lines (a dangling `origin/HEAD`, `git gc --auto`
  starting) are skipped as well. With `localizedMessages: true` Git translates `From`, so the
  message there stays as before.

- [#658](https://github.com/ash-r1/type-git/pull/658) [`45f0caa`](https://github.com/ash-r1/type-git/commit/45f0caab019b46ddced575eb62f16c059416eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - `reset()` and `commit()` (and `commitEx()`) take `paths`, so `git reset [<commit>] -- <paths>` and `git commit [--include|--only] -- <paths>` can be written without a pathspec file. Before this, only `pathspecFromFile` named paths, and `include`/`only` could not be used with ordinary paths. type-git refuses the pairs Git refuses: paths with a `reset` mode of soft, hard, merge or keep, paths with `commit`'s `all` or a `reword:` fixup, `include` with neither paths nor a pathspec file, and paths together with a nonempty `pathspecFromFile`. `mode: 'mixed'` with paths is passed on; Git accepts it with a deprecation warning. `Commit.subject` and `Commit.body` now say what they hold: `body` keeps Git's trailing newline and is `''` for a subject-only message.

- [#658](https://github.com/ash-r1/type-git/pull/658) [`45f0caa`](https://github.com/ash-r1/type-git/commit/45f0caab019b46ddced575eb62f16c059416eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - `fetch()` and `push()` without `porcelain` cost the compiler less again: their overload without
  `porcelain` comes first, so a common call checks its options once, and the three rules that refuse
  `porcelain` with submodule recursion are one rule. The refused combinations and the result types
  are unchanged.

- [#658](https://github.com/ash-r1/type-git/pull/658) [`45f0caa`](https://github.com/ash-r1/type-git/commit/45f0caab019b46ddced575eb62f16c059416eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - `submoduleUpdate()` takes `paths`, which limits the update to the submodules at those paths
  (`git submodule update [--init] -- <path>...`); a string is refused, as it would be spread into
  one path per character. A refused `cherryPick()` or `revert()` now uses Git's `error:` line as the
  message (for example "commit … is a merge but no -m option was given.") instead of the closing
  "cherry-pick failed" / "revert failed" line. `lfsPull()` and `lfsCheckout()` document that
  git-lfs leaves the pointer files and exits 0 when Git LFS is not installed for the repository,
  and `configUnset()` that Git exits with code 5, printing nothing, for a key that is not set.

- [#658](https://github.com/ash-r1/type-git/pull/658) [`45f0caa`](https://github.com/ash-r1/type-git/commit/45f0caab019b46ddced575eb62f16c059416eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - - `remoteSetUrl()` takes `add` (`--add`), `delete` (`--delete`, `url` read as a regular
  expression) and `oldUrl` (replace only the URL that matches). `add` with `delete`, and `oldUrl`
  with either, are refused in the types and at run time, as Git refuses them.
  - `remoteGetUrl()` takes `all` and then resolves with every URL as an array (`--all`).
  - `tagDelete()` takes several names and deletes them in one `git tag -d`. When some are missing
    Git still deletes the others, and the call throws. Names are passed as given.
  - Behavior change: `submoduleList()` entries have `path` and, for a checked-out submodule,
    `describe` instead of `pathAndDescribe`. The two are split at the last ` (` of the line (exact
    unless a tag object's name holds ` (`; on Git 2.25 a submodule initialized but not checked out
    is listed as current with no name, so a path ending in ` (...)` is misread there).
  - Behavior change: `TagInfo.message` (`tagShow()`) keeps the closing line ending Git stores,
    as `Commit.body` does (`'Release 1.0\n'` instead of `'Release 1.0'`).

## 0.12.23

### Patch Changes

- [#655](https://github.com/ash-r1/type-git/pull/655) [`96d149a`](https://github.com/ash-r1/type-git/commit/96d149ae2f3b0e5888d72e07b4122ce5ffd56211) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining whitespace options and the diff algorithm to `diff()` and `show()`, the other
  diff options to `show()`, and the conflict stages to `diff()`.

  - `diff()`, `diffEx()` and `show()`: `ignoreSpaceChange` (`-b`), `ignoreBlankLines`,
    `ignoreSpaceAtEol`, `ignoreCrAtEol` and `diffAlgorithm` (`'default'`, `'myers'`, `'minimal'`,
    `'patience'` or `'histogram'`, in any letter case at run time as Git reads them; an unknown name
    is refused before Git runs, as Git refuses it).
  - `show()`: `numstat`, `ignoreWhitespace` (`-w`), `firstParent` (a merge commit's diff against
    its first parent) and `diffMerges` (`--diff-merges`: `'off'`, `'on'`, `'first-parent'`,
    `'separate'`, `'combined'`, `'dense-combined'`, `'remerge'`, or Git's short names `'none'`,
    `'1'`, `'m'`, `'c'`, `'cc'` and `'r'`; needs Git 2.31, `'on'` 2.32 and `'remerge'`/`'r'` 2.36).
    With `quiet`, `numstat` (and `stat`) print on Git 2.42 and later only, as Git does.
  - `diff()` and `diffEx()`: `stage` (`'base'`, `'ours'` or `'theirs'`, Git's `--base`, `--ours`
    and `--theirs`) compares the working tree with that stage of a conflicted path. Git refuses it
    with `staged` or a target, so those are refused: `staged` in the types too.
  - `hasDiff()`: `ignoreSpaceChange`, `ignoreSpaceAtEol`, `ignoreCrAtEol` and `stage`, as in `diff()`
    (`stage` refused with `staged` or a target). `stage` does not change the answer, since Git counts
    every unmerged path as a difference. `ignoreBlankLines` is left out: with the `--no-ext-diff` that
    `hasDiff()` always passes, Git's `--quiet` does not apply it.

- [#654](https://github.com/ash-r1/type-git/pull/654) [`6e740a0`](https://github.com/ash-r1/type-git/commit/6e740a0ac5447996823e508015fe0018e3aceb65) Thanks [@ash-r1](https://github.com/ash-r1)! - Make result types and option checks match what Git does, in cases that were loose (behavior changes):

  - `DiffEntry.status` no longer lists `'B'`, which Git never prints (a rewrite shows as `M` or `T`).
  - `StatusEntry.index` and `workdir` are the new `StatusCode` union (`'.'`, `'M'`, `'T'`, `'A'`, `'D'`, `'R'`, `'C'`, `'U'`, `'?'`, `'!'`) instead of `string`.
  - The types of `StatusPorcelain.branch`, `BranchInfo.gone` and `RemoteInfo.pushUrls` are no longer optional (the values were already always set; `gone` is `false` for a branch without an upstream).
  - `status()` no longer takes `porcelain` or `nullTerminated`, which changed nothing; an untyped caller that passes them gets a `GitArgumentError`.
  - `commitEx()` returns `branch: null` on a detached HEAD, as `branchCurrent()` does, instead of `'HEAD'`.
  - `tagShow()` returns the signature of a signed tag in the new `signature` field, and `message` no longer ends with it.

  Renames that keep the old names working:

  - `lfsPreUploadEx()` and `lfsPreDownloadEx()` are the new names of `lfsPreUpload()` and `lfsPreDownload()` in `type-git/lfs`, since they run more than one command like the other `Ex` functions. The old names stay as deprecated aliases of the same functions; their error messages now name the `Ex` functions.
  - `tagShow()` returns `object` (the object the tag points to), `objectType` (its type) and `peeled` (the first object that is not a tag; absent for a tag of a tag on Git before 2.44, which peels only once). `commit`, which held the same value as `object` though it need not be a commit, is deprecated.

  Option pairs that Git accepts but ignores part of are now passed to Git instead of refused (behavior change; the option docs say when Git ignores them): `clone` `noTags` with `mirror`; `lsFiles` `exclude`/`excludeFrom`/`excludeStandard` without `others`/`ignored`/`killed`, `directory` without `others`/`killed`, `noEmptyDirectory` without `directory`, `errorUnmatch` without `paths`, and `deduplicate` with `tags`/`stage`/`unmerged`; `log` `decorateRefs`/`decorateRefsExclude` without `decorate`; `worktreeAdd` `guessRemote` with `branch`/`forceBranch`; `grep` `onlyMatching` with `invertMatch`; `describe` `contains` with `abbrev`, `candidates`, `exactMatch`, `firstParent`, `tags`, `dirty` or `broken` (any mark value, since Git never prints it there), and with `all` and `match`/`exclude` (Git before 2.55 ignores those). Still refused: `describe` `contains` with `long` (the name-rev name has no parts to read apart), an `init` `initialBranch` Git refuses, and a `submoduleUpdate` `depth` below 1 (refused by some Git versions).

- [#655](https://github.com/ash-r1/type-git/pull/655) [`96d149a`](https://github.com/ash-r1/type-git/commit/96d149ae2f3b0e5888d72e07b4122ce5ffd56211) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `logFiles()`, which returns each commit with the files it changed (`files`, the same
  `DiffEntry` records as `diff()` with `nameStatus`) from one `git log --name-status` call. It takes
  the options of `log()` and `detectRenames` (as in `diff()`). A merge commit has no files unless
  `firstParent` is given, which lists its difference from the first parent; this is the same on Git
  2.25 and later, whatever `log.diffMerges` says. Paths are from the top of the working tree,
  whatever `diff.relative` says, and a root commit lists its files whatever `log.showRoot` says. A file name that
  is not valid UTF-8 comes back in Git's quoted form (`"caf\351.txt"`), as `diff()` returns it.

- [#655](https://github.com/ash-r1/type-git/pull/655) [`96d149a`](https://github.com/ash-r1/type-git/commit/96d149ae2f3b0e5888d72e07b4122ce5ffd56211) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the commit selection options `git log` users reach for most, `diffFilter` for `diff`, `log`
  and `show`, and branch patterns for `branchList`.

  - `log()`: `follow` (one path across renames), pickaxe (`pickaxe` for `-S`, `pickaxeGrep` for
    `-G`, `pickaxeRegex`, `pickaxeAll`), `committer`, `ignoreCase`, `allMatch`, `invertGrep`, the
    refs a walk starts from (`branches`, `tags`, `remotes`, `glob`, `exclude`) and `order`
    (`'topo'`, `'date'` or `'author-date'`). `grep` also takes several patterns.
    `logLineRange()` takes the same filters, but not the ref selectors (Git digs the line ranges
    from one commit) or `follow` (Git refuses it without a path); they are refused as `all` is.
    Git 2.54 and older do not apply `diffFilter`, `pickaxe` or `pickaxeGrep` to -L output.
  - `diff()`, `diffEx()`, `log()` and `show()`: `diffFilter` (`--diff-filter`); a letter Git does not
    know is refused before Git runs.
  - `branchList()`: `patterns` (`git branch --list <pattern>...`), passed after `--` so a pattern
    that starts with `-` stays a pattern.

  Combinations Git refuses are refused by the types and before Git runs: `follow` without exactly one
  path, and `pickaxe` with `pickaxeGrep`. `pickaxeRegex` with `pickaxeGrep` is passed to Git (Git
  2.33 and later refuse it, older Git ignores `--pickaxe-regex` there). An empty `pickaxe` or
  `pickaxeGrep` is refused before Git runs (Git 2.31 and older return nothing, Git 2.42 stops with an
  internal error, newer Git refuses it). Switches that Git ignores in some combinations (`pickaxeRegex` without `pickaxe`,
  `ignoreCase`, `allMatch` or `invertGrep` without a pattern) are passed to Git as written; their
  docs say when Git ignores them. `exclude` is passed before each selector, so without one it is not
  passed (Git would ignore it there).

  Behavior change: an empty `grep` or `author` is now passed to Git (where it matches every commit)
  instead of being dropped.

- [#655](https://github.com/ash-r1/type-git/pull/655) [`96d149a`](https://github.com/ash-r1/type-git/commit/96d149ae2f3b0e5888d72e07b4122ce5ffd56211) Thanks [@ash-r1](https://github.com/ash-r1)! - `show()` takes `bytes: true` and then returns its output as a `Uint8Array` instead of text, so a
  blob that is not UTF-8 text (an image, an archive) comes back byte for byte, as
  `git show HEAD:file > file` writes it. The output is the same as without `bytes`, only not decoded:
  Git shows a blob as stored, with no textconv and no end-of-line conversion. Without `bytes` the
  result is text as before. Because `show()` now has overloads, `ReturnType<typeof show>` reads the
  last one, `Promise<string | Uint8Array>`.

- [#657](https://github.com/ash-r1/type-git/pull/657) [`b0deffc`](https://github.com/ash-r1/type-git/commit/b0deffcf2059a29eebe938ac8efcfaafaf0f17c6) Thanks [@ash-r1](https://github.com/ash-r1)! - `fetch()` and `push()` take `porcelain: true`, which runs Git with `--porcelain` and resolves
  with the ref updates Git reports (`FetchRefUpdate[]`: status, old and new object ids, local ref;
  `PushRefUpdate[]`: push URL, status, source, remote ref, summary and reason). Without it both still
  resolve with `undefined`. `git fetch --porcelain` needs Git 2.41 or later, and Git refuses it with
  submodule recursion, so `porcelain` with `recurseSubmodules: true`, `'yes'` or `'on-demand'` is
  refused in the types and at run time. `GitError.pushRejections()` also reads the rejected refs of
  a porcelain push from stdout (with full ref names).
  When only some refs fail, the new `GitError.pushRefUpdates()` and `GitError.fetchRefUpdates()`
  list every ref line of the failed porcelain run (updated and rejected refs, with the reason Git
  gives for a push) from the error's output, without running Git.

  `fetch` and `push` as values still fit a function type that returns `Promise<void>`, and
  `ReturnType<typeof push>` is still `Promise<void>`; the result type comes from a call, so a call
  with a `PushOpts` value whose `porcelain` is not known gives `Promise<PushRefUpdate[] | undefined>`.

## 0.12.22

### Patch Changes

- [#650](https://github.com/ash-r1/type-git/pull/650) [`b31690f`](https://github.com/ash-r1/type-git/commit/b31690fdb7165b344dead8b2dc8a1142fb245e0e) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change: `lfsLock()`, `lfsUnlock()` and `lfsLocks()` now run with the `'disabled'` LFS mode too.** This revises the 0.12.20 note that `lfsLocks()` returns without running Git LFS when LFS is disabled: it now runs `git lfs locks` in that mode as well. They used to refuse (`lfsLock()` threw a plain `Error('LFS is disabled')`) or return without running Git LFS (`lfsUnlock()` did nothing and `lfsLocks()` returned `[]`, as if no file were locked), although `git lfs lock`, `unlock` and `locks` work in any repository. Locks live on the LFS server and do not depend on LFS objects or the smudge filter, so they now run as `git lfs` would, and `lfsLocks()` checks its options in that mode as well. The other LFS functions keep returning without running Git LFS in that mode; the `LfsMode` description now lists them.

- [#653](https://github.com/ash-r1/type-git/pull/653) [`870baaa`](https://github.com/ash-r1/type-git/commit/870baaaa9147212ceb25ca541461f1f95f327e45) Thanks [@ash-r1](https://github.com/ash-r1)! - Return whole names from `worktreeList()`, `submoduleList()` and `lfsStatus()` (behavior changes):

  - `worktreeList()` reads a worktree path that holds a newline whole. It used to cut the path at the newline; Git prints the path's bytes as they are (`-z` needs Git 2.36), and type-git now takes the lines before the entry's `HEAD` or `bare` line as the path, on every Git release (only a path holding a line that is `bare`, or `HEAD` and a full object name, is still cut there). `parseWorktreeList()` throws a `ParseError` for an entry whose path has no `HEAD` or `bare` line after it.
  - `submoduleList()` gives `pathAndDescribe` in Git's C-quoted form (`"s\351 (v1.0)"`) when it is not valid UTF-8, as the functions that return file names do, instead of replacing the bytes with U+FFFD.
  - `lfsStatus()` decodes the quoted names Git LFS reports: a name with a character outside ASCII, such as `café.bin`, used to come back as `"caf\303\251.bin"`, and now comes back as `café.bin`. A name that is not valid UTF-8 keeps Git's quoted form, also when `core.quotePath` is `false`. Each file of a rename or copy has the new `from` field, the path before it.

  `lfsLsFiles()` cannot do the same: Git LFS's JSON replaces the bytes of a name that is not UTF-8 with U+FFFD. Its documentation says so and points to `lsFiles()`.

- [#653](https://github.com/ash-r1/type-git/pull/653) [`870baaa`](https://github.com/ash-r1/type-git/commit/870baaaa9147212ceb25ca541461f1f95f327e45) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change: a file name that is not valid UTF-8 now comes back in Git's C-quoted form instead of with U+FFFD.** `status()`, `diff()` with `nameOnly` or `nameStatus`, `diffEx()`, `lsFiles()`, `lsTree()`, `grep()`, `grepFiles()`, `stashShow()`, `blame()`, `diffNoIndex()`, the conflicted paths of `mergeEx()` and the paths of `worktreeList()` used to replace each byte of such a name that did not decode with U+FFFD, so the name matched no file and two names that differ in such a byte came back the same. They now return it as `git status` prints it without `-z` (`"caf\351.txt"` for Latin-1 `café.txt`), as `clean()` already did. Names that are valid UTF-8, including names with spaces, tabs, newlines or quotes, come back as before. The functions read Git's output as bytes for this (`ExecAdapter.spawnBytes`); with a custom adapter that has no `spawnBytes` they read it as text, as before. Other text, such as the lines `grep()` finds and branch names in `status()`, still reads each sequence of such bytes as one U+FFFD, as before. A valid name that is literally Git's quoted text (`"caf\351.txt"`) comes back the same as the Latin-1 name it spells; Git itself would quote the literal one again. The exported parsers follow: `decodePath()` returns a quoted name that is not valid UTF-8 as it is (it gave U+FFFD), and `parsePorcelainV2()` and `parseLsTree()` quote the U+DC80 to U+DCFF code points that `-z` text read with `spawnBytes` uses for such bytes. A `GitError` from a call that read stdout as bytes (such as a cancelled call, or `command(..., { stdout: 'bytes' })` from `type-git/strict`) now always holds `stdout` as text, as its type says.

- [#651](https://github.com/ash-r1/type-git/pull/651) [`9928163`](https://github.com/ash-r1/type-git/commit/99281632c1bad2f9cc80303dceb330c369901493) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `GitError.isRevisionNotFound()`. It is `true` when the command named a revision, object, branch, remote ref or stash entry that does not exist: an unknown name or commit ID given to `log`, `diff`, `show`, `switch`, `merge`, `rebase`, `reset`, `restore` or `branchCreate`, `@{<n>}` past the end of a reflog, a branch to delete, rename or track that does not exist, a ref that `fetch` cannot find on the remote, and a source or remote branch that `push` cannot find. It reads Git's own English lines of `stderr` (Git 2.25 to 2.98) and leaves `category` unchanged. It is `false` for a path that a revision does not contain, a pathspec that matches no file, a remote that does not exist, a branch without an upstream, and an object that Git reports as damaged or that a ref names but that is gone.

## 0.12.21

### Patch Changes

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `branchCopy(repo, oldName, newName, { force })` (`git branch -c|-C`) and
  `branchUnsetUpstream(repo, branch)` (`git branch --unset-upstream`). `branchCopy` copies the branch
  with its configuration and reflog and leaves HEAD where it is; with `force` it replaces an existing
  branch, except the one checked out in this worktree (current Git also refuses one checked out in
  another worktree; Git 2.25 replaces it). `branchUnsetUpstream` refuses an empty name, which Git
  would read as the current branch; Git fails for a branch without an upstream.

  The documentation of `branchRename`'s `force` now says the same: Git 2.25 replaces a branch
  checked out in another worktree with `-M`, and in a bare repository `-M` replaces the branch HEAD
  points to.

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - `clone` accepts `local: 'no'`, which passes `--no-local`, as `prune: 'no'` and the other `'no'`
  values do. Git then fetches the objects of a local path over the transport and writes them into a
  pack, without hard links, as for a `file://` URL: `depth` and the other shallow options apply,
  `filter` is sent to the source (which needs `uploadpack.allowFilter`), and `noHardlinks` and
  `shared` have no effect (Git accepts them and ignores them). `local: false`
  and leaving `local` out still pass nothing and keep Git's default copy of the object directory.

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - `commit` now refuses a `--date` whose last `never` is followed only by month names (for example `never jan`), before running Git. A month name only sets the month, so the date stays in 1970 and Git always refuses it.

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - A literal `''` is now a type error for arguments that Git refuses when they are empty. These
  calls already threw `GitArgumentError` at runtime:

  - the revision of `show`, the branch of `merge(repo, branch)`, the commit of `stashStore`, and the
    `ref` option of `log` and `logLineRange`;
  - the branch of `branchDelete`, `branchDeleteEx` and `branchUnsetUpstream`, the upstream of
    `branchSetUpstream` (its branch may stay `''`, which Git reads as the current branch), and the
    old name of `branchRename` and `branchCopy`;
  - the `fixup` option of `commit`, and the path of `init`.

  A union that includes `''` is refused too. A plain `string` variable, or a type parameter, still
  compiles and is checked when the function runs.

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now accepts `--end-of-options` for `help` and after a first `--help` of a single-word command that Git dispatches to `git help` (for example `command(repo, 'stash', [['--help'], ['--end-of-options']])`), as Git's help parser does; later words are taken as topics.

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `logLineRange(repo, ranges, opts)`, which runs one `git log -L` and returns the commits that changed the given line ranges, following the file across renames (with `--find-renames`, so `diff.renames=false` does not turn that off). A range is in Git's form (`10,20:file`, `/regex/,+5:file`, `^/regex/,+5:file`, `:funcname:file`), and several ranges can be passed as an array. A literal range Git refuses before reading the repository (no file name, line 0, a zero relative length, an unterminated regular expression) is a type error, and the same check runs at runtime for other strings. The options are those of `log()` except `all` and `paths`: Git refuses `--all` next to `-L` whenever it lists more than one ref, and Git 2.30 and later refuse a pathspec (older Git limits the output to it). `log()` itself is unchanged.

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - `NonEmptyOperand<T>` (the `diff` and `reset` target) now uses the same check as the other
  arguments that refuse a literal `''`. A literal `''`, or a union of literals holding it, is still a
  type error; `reset` and `diff` with options now name the reason ("Git rejects an empty revision").
  A caller generic over the target (`<S extends string>(s: S) => reset(repo, s)`) compiles without
  naming the type argument for `reset`, `hasDiff` and a worktree `diff`, and relies on the runtime
  check, as a plain `string` does.

  As a type, `NonEmptyOperand<''>` is now `RefusedLiteral<...>` instead of `never`, and
  `NonEmptyOperand<'a' | ''>` no longer narrows to `'a'`.

- [#647](https://github.com/ash-r1/type-git/pull/647) [`fe3d757`](https://github.com/ash-r1/type-git/commit/fe3d75762d9f8cd2cf5b9a40a2381c71a2f1a8f6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add a `progress` option to `clone`, `fetch`, `pull` and `push`, as `switch()` and `merge` have.
  `true` passes `--progress` and `false` passes `--no-progress`; left out, `--progress` is still
  passed when `onProgress` is given (or `onLfsProgress`, except for `fetch`), so existing calls
  build the same arguments. Git 2.25, 2.30, 2.56 and 2.98 accept `--no-progress` for all four. It
  turns off transfer progress only: updating files after a clone or a fast-forward pull is reported
  either way, and Git LFS progress for `onLfsProgress` is asked for separately. The `quiet` JSDoc of
  `clone`, `fetch` and `push` no longer says it suppresses progress: with `progress: true`, Git still
  reports the remote's progress under `quiet` (and, for `push`, all of it).

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` accepts `['--end-of-options']` in `rev-list` and `rev-parse`, as Git does
  (for example `git rev-list --end-of-options HEAD`), at compile time and at runtime. Later words are
  revisions, as in `log`:

  - An operand that starts with `-` is accepted there unless no ref can have that name.
  - A later path separator is spelled `['--']`; `{ operand: '--' }` after the marker is refused.
  - An option after the marker is refused, because Git reads it as a revision word.
  - In `rev-list`, a word spelled `-z`, `--exclude-promisor-objects`, `--missing=<action>` or
    `--missing-only` is refused after the marker, because rev-list scans every word for these
    options before it reads the revisions.

  `rev-parse` prints the marker, as it prints `--`, unless `--verify`, `--short` or `--revs-only`
  hides it.

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now refuses the `rev-list` revision words that Git always refuses, as it already did for `log`. With a `--`, every earlier word is a revision, so a word starting with `~` or `.`, a lone `:` or `^`, a range with such a side, or a bad `^-<n>` parent number is refused; `--ignore-missing` before the word allows all of these except the bad parent number. Without `--`, only the first word is checked this way, because Git may try a later one as a path. An option word after a word that never resolves, or after a bare `..`, is refused too (for example `rev-list ~1 --all`).

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now refuses a `rev-list` `--default` that never resolves (such as `~1`, `:`, any name starting with `^`, a range such as `HEAD..HEAD`, or a `^!`, `^@` or `^-` suffix, which Git does not read in `--default`) when no revision operand, `--merge`, ref selector or `--stdin` is given, because Git then falls back to it and dies.

- [#649](https://github.com/ash-r1/type-git/pull/649) [`bc8b185`](https://github.com/ash-r1/type-git/commit/bc8b18525f888c51aa6dd2a0b5c41d1a57d3535e) Thanks [@ash-r1](https://github.com/ash-r1)! - strict `command()` now accepts a `rev-parse` ref selector (`--all`, `--tags`, `--branches`, `--remotes`, `--glob`, `--disambiguate`, `--bisect`) after `--default` under `--verify`, as Git does. Whether Git then succeeds depends on which refs exist (for example `--verify --default HEAD --tags` succeeds in a repository without tags), so the outcome is left to Git.

## 0.12.20

### Patch Changes

- [#645](https://github.com/ash-r1/type-git/pull/645) [`0dcded8`](https://github.com/ash-r1/type-git/commit/0dcded870afd345d1e60332d814ffb4c355c2d82) Thanks [@ash-r1](https://github.com/ash-r1)! - The descriptions of `branchList()`, `branchCreate()` and `branchDelete()` options say where Git ignores them: `quiet` changes nothing in a listing, `createReflog` changes nothing where `core.logAllRefUpdates` already creates the reflog (the default in a repository with a working tree), and `force` changes nothing with `remote`. They also say that Git before 2.29 refuses `noMerged` with `merged`, and that Git before 2.36 does not know `recurseSubmodules`.

- [#645](https://github.com/ash-r1/type-git/pull/645) [`0dcded8`](https://github.com/ash-r1/type-git/commit/0dcded870afd345d1e60332d814ffb4c355c2d82) Thanks [@ash-r1](https://github.com/ash-r1)! - Ship the declaration files without indentation. The unpacked package is about 10% smaller (the
  `type-git/strict` declarations shrink by about a fifth, to about 3.8 MB); types, error messages and
  hover documentation are unchanged.

- [#643](https://github.com/ash-r1/type-git/pull/643) [`c97ebf6`](https://github.com/ash-r1/type-git/commit/c97ebf640ee0038ee13626c96a09e79aa1fd4e13) Thanks [@ash-r1](https://github.com/ash-r1)! - A convenience function that refuses options which cannot be used together now names the options
  it found in its error message (for example `(given: message, file)`), so the caller can see which
  of the listed modes clashed.

- [#645](https://github.com/ash-r1/type-git/pull/645) [`0dcded8`](https://github.com/ash-r1/type-git/commit/0dcded870afd345d1e60332d814ffb4c355c2d82) Thanks [@ash-r1](https://github.com/ash-r1)! - Document the option combinations Git accepts but ignores without an error: `checkout`'s `createReflog` when no branch is created, `guess` with branch creation or `track` in `checkout` and `switch`, options that `cherryPick`/`revert` ignore with `abort`/`quit` (and apply to the remaining commits with `continue`/`skip` except where the starting call saved a value (`edit`, `cleanup`, `strategy`, a `gpgSign` key, and `allowEmpty`/`allowEmptyMessage` when `true`), which wins; Git before 2.48 refuses `strategy` with all four), `revert`'s `edit` with `noCommit`, `tagCreate`'s `cleanup` on a lightweight tag, and `push`'s `setUpstream` when no branch is pushed or with deletions (an up-to-date branch still gets its upstream).

- [#643](https://github.com/ash-r1/type-git/pull/643) [`c97ebf6`](https://github.com/ash-r1/type-git/commit/c97ebf640ee0038ee13626c96a09e79aa1fd4e13) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse LFS filters and diff detection values that Git or Git LFS read differently from what was written, and check the LFS options with Git LFS disabled too.

  - The `include` / `exclude` options of `lfsPull`, `lfsFetch`, `lfsLsFiles` and the `lfsMigrate*` functions refuse an empty list, an empty or blank string, a string with an empty pattern between commas, a blank list item or one of `/` or `\` alone (Git LFS strips one trailing separator, leaving an empty pattern that matches nothing), a list item with a comma and a list item that starts or ends with whitespace. Git LFS reads a blank filter as no filter (for pull and fetch it also overrides `lfs.fetchinclude` / `lfs.fetchexclude`; for `migrate import` it converts every file), so an empty list selected every object; it splits values at commas and trims each pattern. Whitespace here is what Go's `strings.TrimSpace` trims, so U+0085 counts and U+FEFF does not. `lfsFetch` and `lfsLsFiles` used to drop an empty string silently. Other strings are still passed as written, commas included; `lfsPull` still takes a list only.
  - `diff` accepts `detectRenames: 'no'`, which passes `--no-renames` and turns off the rename detection that `diff.renames` enables by default (`false` passes nothing). `'no'` is refused with `detectCopies` and `findCopiesHarder`, which turn the detection back on. An empty `detectRenames`, `detectCopies` or `detectRewrites` string, which sent a bare `-M`, `-C` or `-B`, is refused.
  - The LFS functions refuse invalid option values before they return without running Git when Git LFS is disabled, as they do when it is enabled. `lfsLocks` used to return an empty list without checking its options, and `lfsPreUpload` an empty result. Likewise `lfsPush` with `stdin` and neither `objectId` nor `ref` now throws, and `lfsLock` refuses an invalid path before it reports that Git LFS is disabled.
  - The `worktreeAdd` `track` documentation says when Git reads it: only when the command creates a branch. Otherwise Git fails with "--[no-]track can only be used if a new branch is created" and adds no worktree; in a repository without commits Git 2.42 and later refuse it with the orphan branch they make.
  - `commit` `gpgSign` takes a key ID and `'no'`, as `merge`, `pull`, `rebase`, `cherryPick` and `revert` do: a key ID passes `-S<keyid>` and `'no'` passes `--no-gpg-sign`, the same as `noGpgSign`. It took a boolean only, and any other truthy value, such as `'no'` or `'false'` from JavaScript, signed with the default key, while `''`, `null` and `0` were dropped. Values outside the type are now refused, an empty key ID included (Git would sign with the default key); a string is read as a key ID, so `'false'` now names a key. With `noGpgSign` as well, `noGpgSign` still wins.

- [#643](https://github.com/ash-r1/type-git/pull/643) [`c97ebf6`](https://github.com/ash-r1/type-git/commit/c97ebf640ee0038ee13626c96a09e79aa1fd4e13) Thanks [@ash-r1](https://github.com/ash-r1)! - `lsFiles()` refuses `directory` without `others` or `killed`, and `noEmptyDirectory` without `directory`, in the types too, as it already did at runtime: Git ignores them there.

- [#645](https://github.com/ash-r1/type-git/pull/645) [`0dcded8`](https://github.com/ash-r1/type-git/commit/0dcded870afd345d1e60332d814ffb4c355c2d82) Thanks [@ash-r1](https://github.com/ash-r1)! - Note the Git release each lightweight option needs when it is newer than Git 2.25, the oldest supported release (for example `fetch`'s `atomic` needs Git 2.31, `push`'s `branches` Git 2.41, `revert`'s `reference` Git 2.37 and `cherryPick`'s `empty` Git 2.45), and correct `clone`/`init`'s `refFormat` to Git 2.44 (`reftable` from 2.45). Also note that the `zdiff3` conflict style needs Git 2.35, the `ort` strategy Git 2.31 (Git 2.30 knows the name but cannot merge with it), `init`'s `sha256` object format Git 2.29, and `rebase`'s `empty: 'stop'` Git 2.45.

- [#643](https://github.com/ash-r1/type-git/pull/643) [`c97ebf6`](https://github.com/ash-r1/type-git/commit/c97ebf640ee0038ee13626c96a09e79aa1fd4e13) Thanks [@ash-r1](https://github.com/ash-r1)! - `revParse()` list queries with an empty pattern now run and return the list, as Git reads them. An empty `branches`, `tags` or `remotes` pattern was dropped together with the query, so the call ran a bare `git rev-parse` and returned `''` instead of the refs; Git reads `--branches=` (and the same for tags and remotes) as the option without a pattern. An empty `glob` was passed to Git, which reads it as every ref, but the result came back as one string instead of a list. An empty `exclude` is now passed as `--exclude=` instead of being dropped; Git excludes nothing with it, so the result is the same.

- [#645](https://github.com/ash-r1/type-git/pull/645) [`0dcded8`](https://github.com/ash-r1/type-git/commit/0dcded870afd345d1e60332d814ffb4c355c2d82) Thanks [@ash-r1](https://github.com/ash-r1)! - The published `type-git/strict` directory is about 8% smaller (about 6.2 MB to 5.6 MB unpacked).
  Its declarations type the Git source references of the catalogue, and the reasons and ids outside
  a command's final rules and parser exit, as `string` instead of string literals; no type reads
  them, so every check and error message is unchanged. The runtime copy of the catalogue leaves the
  source references of its constraints out.

## 0.12.19

### Patch Changes

- [#642](https://github.com/ash-r1/type-git/pull/642) [`7bb473e`](https://github.com/ash-r1/type-git/commit/7bb473eb220ee37c8d85630cfc311745a4737a53) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify `fatal: unable to get password from user` as `auth` instead of `unknown`: Git prints it
  when a server asks for credentials, no credential helper has them and none can be read from the
  user, for example when `credential.interactive` (Git 2.47 and later) is `false` or `never`, also
  when a partial clone fetches a missing object later.

- [#642](https://github.com/ash-r1/type-git/pull/642) [`7bb473e`](https://github.com/ash-r1/type-git/commit/7bb473eb220ee37c8d85630cfc311745a4737a53) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify more of Git's messages for a damaged or missing object as `corruption` instead of
  `unknown`, from real Git 2.25, 2.43 and 2.56 output:

  - A damaged loose object (`error: unable to unpack <oid> header` before Git 2.38,
    `error: header for <oid> too long, exceeds 32 bytes` since), also when the command then ends
    with a message of its own such as `fatal: not a valid branch point` or
    `fatal: Could not parse object`.
  - An object that a tree or ref of the repository names but that is not there:
    `fatal: unable to read <oid>`, `error: unable to read sha1 file of <path> (<oid>)`,
    `fatal: missing blob object '<oid>'` (and tree, commit or tag), and `git fsck`'s
    `error: <ref>: invalid sha1 pointer <oid>`.

  The failures of a full object ID that does not exist are unchanged (`fatal: bad object <oid>`
  stays `corruption`, `Not a valid object name` and the like stay `unknown`): Git prints the same
  for an ID that was never in the repository and for one that a ref names but that was lost.

- [#642](https://github.com/ash-r1/type-git/pull/642) [`7bb473e`](https://github.com/ash-r1/type-git/commit/7bb473eb220ee37c8d85630cfc311745a4737a53) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify ssh and Git LFS failures that real OpenSSH, PuTTY plink, Git and git-lfs runs showed in the wrong
  category.

  - An ssh host key that OpenSSH cannot verify (`Host key verification failed.`: unknown with no
    terminal to ask, which is the default, or changed) is now `unknown` instead of a retryable
    `network` error, as retrying cannot help until someone checks the key.
  - An ssh connection that breaks off after the transfer started is now `network` instead of
    `unknown`, matching an HTTP transfer that breaks off: OpenSSH's `Connection to <host> closed by
remote host.`, `Read from remote host <host>: ...`, keepalive timeout and failed-write lines, and
    Git's `unexpected disconnect while reading sideband packet` (an HTTP push that the server
    answers with a status such as 413 or 500 stays `unknown`, although Git prints that line too).
  - An ssh `ControlPath` too long for a socket name (`ControlPath too long`, 104 bytes on macOS) is
    now `unknown` instead of `network`, as retrying cannot help.
  - PuTTY's plink: a host key or weak cryptography it refuses in batch mode is now `unknown`
    instead of `network`, as for OpenSSH; a server that accepts none of its keys, or a password
    prompt it cannot answer in batch mode, is now `auth` instead of `network`; and a connection the
    server closes during a transfer is now `network`.
  - Git LFS transfers: a transfer that git-lfs reports as broken off or a server it cannot reach
    (`LFS: Put ...: connection reset by peer`, `LFS: unexpected EOF`,
    `batch response: ... connection refused`, and Windows' wording of a reset) is now `network`
    instead of `unknown`. A full server (`LFS: Insufficient server storage`, or a 507 error for one
    object of a batch) and a downloaded object whose content does not match its ID are now `lfs`
    instead of `unknown`; `isRetryable()` stays `false` for them, as a retry transfers the whole
    object again and fails the same way.
  - Git LFS's smudge filter, which downloads objects during `clone`, `checkout`, `switch` and
    similar commands, now gets the same category as `lfsPull` and `lfsFetch` for the same failure.
    Two results change from earlier releases:

    - A downloaded object whose content does not match its ID is still `lfs`, but `isRetryable()`
      is now `false` instead of `true`.
    - A download that breaks off, or an LFS server that refuses the connection, is now `network`
      instead of `lfs`. `isRetryable()` stays `true`.

    Other smudge failures (`smudge filter lfs failed` with no recognized cause, or an error answer
    from the batch API) stay `lfs` and retryable.

  - A pack from the server with a damaged object in it (`fatal: pack has bad object at offset`) is
    now `corruption` instead of `unknown`.

- [#642](https://github.com/ash-r1/type-git/pull/642) [`7bb473e`](https://github.com/ash-r1/type-git/commit/7bb473eb220ee37c8d85630cfc311745a4737a53) Thanks [@ash-r1](https://github.com/ash-r1)! - On Windows, a change of the wall clock while a command ran (more than a second, as a time sync can make) no longer stops the adapters from ending the descendants of that command when it is aborted or killed; they used to start nothing then. Set forward, they take the processes created in either of the two time ranges the change can have left; set back, those created between the start and the stop by the clock, so that the children of another process that held the same pid are still left running. Either way they take only the command's own children, as a clock set back (also as one of several changes) breaks the order of the creation times, which then can no longer tell its grandchildren from processes of another holder of their parent's pid.

- [#642](https://github.com/ash-r1/type-git/pull/642) [`7bb473e`](https://github.com/ash-r1/type-git/commit/7bb473eb220ee37c8d85630cfc311745a4737a53) Thanks [@ash-r1](https://github.com/ash-r1)! - On Windows, the adapters end the descendants of a stopped command (such as Git's remote helper after an aborted fetch) more reliably: the process listing they use now tries up to three times, for up to 20 seconds each, a second apart, instead of giving up after one 10-second attempt. The listing can be slow or fail, for example while the WMI process provider starts or the machine is busy, and the descendants were then left running.

## 0.12.18

### Patch Changes

- [#640](https://github.com/ash-r1/type-git/pull/640) [`08342e5`](https://github.com/ash-r1/type-git/commit/08342e5e64f313abd67c4c762e3d03b06d280e61) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change: `branchDelete()` now deletes the branch HEAD points to in a bare repository, as `git branch -d` does.** It runs `git branch -d|-D` once and no longer reads HEAD first in a bare repository, where it used to throw a `GitArgumentError` instead of deleting that branch. Git deletes it there, usually even without `force` (unless the branch has an upstream it is not merged into), and leaves HEAD unborn: `log()` then fails because the branch has no commits, and a clone gets an empty work tree. A bare repository keeps no reflog by default; read the branch's commit first if you may want it back, and restore the branch with `git update-ref refs/heads/<name> <commit>` before `git gc` prunes the commit (see the `branchDelete()` description).

  To keep the previous protection, call the new `branchDeleteEx()` instead: it takes the same arguments, refuses to delete the branch HEAD points to in a bare repository with the same checks as before, and otherwise runs `branchDelete()`.

- [#640](https://github.com/ash-r1/type-git/pull/640) [`08342e5`](https://github.com/ash-r1/type-git/commit/08342e5e64f313abd67c4c762e3d03b06d280e61) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change: some empty strings that were silently dropped now reach Git.** An empty
  `shallowSince` (`fetch`, `pull`, `clone`), an empty `refspec` string (`fetch`, `pull`), an empty
  `pushOption` string (`push`) and an empty `strategyOption` string (`merge`, `pull`, `rebase`,
  `cherryPick`, `revert`) are now passed to Git as `git` would receive them from the command line.
  Git reads an empty `--shallow-since=` as now (so it usually fails with "no commits selected for
  shallow requests"), `git fetch <remote> ''` fetches only the remote's HEAD into `FETCH_HEAD`, an
  empty push option is sent (a remote without push options refuses it), and `merge` and `pull` fail
  on `-X ''` when they run a merge strategy (a fast-forward still succeeds); `rebase`, `cherryPick`
  and `revert` accept it. These values also count in option combination checks now, in the types
  and at runtime: in `fetch` and `pull` an empty `shallowSince` cannot go with `depth` and an empty
  `refspec` needs `remote`, and an empty `strategyOption` is refused with a control operation
  (`abort`, `continue`, `quit`, and `skip` where it exists, of `merge`, `cherryPick`, `revert` and
  `rebase`) and with `rebase`'s `apply`, as Git refuses it. Leave an option out instead of passing
  `''` to keep the previous behavior.

  Calls that Git accepts are no longer refused:

  - `merge(repo)` and `merge(repo, opts)` run `git merge` without a branch, which merges the
    current branch's upstream; `mergeEx` accepts the same calls. Options whose `abort`, `continue`
    and `quit` are all false or missing now start such a merge instead of being refused.
    With several `branch.<name>.merge` values, which Git merges together, `mergeEx` reports
    `fastForward` when HEAD moved to the tip of another ref rather than to the merge commit it
    made, not only when it moved to the first value.
  - `log` passes an empty `decorateRefs` or `decorateRefsExclude` pattern to Git (which reads it as
    `refs/`), as `show` already did.
  - `stashCreate` passes an empty `message`; Git then uses its default message.

  `clone` with an empty `revision` or `bundleUri`, and `fetch` with an empty `remote`, are still
  refused, with messages that say what Git would do instead (detach HEAD at the remote's default
  branch, ignore the value, and, from Git 2.56, fetch nothing while exiting 0). `clone`, `fetch` and
  `submoduleUpdate` no longer run extra Git commands to check an object filter with an empty
  combined component or a raw non-ASCII byte: Git refuses such a filter itself while parsing its
  options, before any transfer, so the call now fails with Git's `NonZeroExit` error instead of a
  `GitArgumentError`.

- [#640](https://github.com/ash-r1/type-git/pull/640) [`08342e5`](https://github.com/ash-r1/type-git/commit/08342e5e64f313abd67c4c762e3d03b06d280e61) Thanks [@ash-r1](https://github.com/ash-r1)! - `nameRev()` and `describe()` pass an empty pattern to Git instead of refusing it with a message that said Git rejects it. Git accepts them: an empty `refs` pattern (nameRev) matches no ref, so the commit is not named and `nameRev()` returns `undefined`; an empty `match` pattern (describe) matches no tag (with `all`, no ref); an empty `exclude` pattern excludes nothing in either. An empty `match` or `exclude` also counts in `describe()`'s check that refuses them with `contains` and `all` (in the types and at runtime), since Git before 2.55 ignores them there. `worktreeLock()` passes an empty `reason` to Git (`--reason ''`) instead of dropping it, as `worktreeAdd()` passes an empty `lockReason`; Git records an empty reason, as for a lock without one. `submoduleSetBranch()` with `default` names the likely causes when Git fails without a message, which `git submodule set-branch --default` does when the submodule has no branch set (and, on some Git versions, in a few other cases), instead of reporting only the exit code.

- [#637](https://github.com/ash-r1/type-git/pull/637) [`5cf62be`](https://github.com/ash-r1/type-git/commit/5cf62be13f9423c3e426396221a9e1fbaa639944) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo`, `openBareRepo` and `openAnyRepo` take a `signal` option. It applies only while the
  repository is opened: every Git process the open starts gets it, and an aborted signal stops the
  open with `GitError` kind `Aborted` (before any process starts when it is already aborted). The
  handle does not keep it, unlike `env`; pass `signal` to each later call to stop that call.

- [#639](https://github.com/ash-r1/type-git/pull/639) [`20e4e21`](https://github.com/ash-r1/type-git/commit/20e4e2141cdd245662ade8acbaf051b17bd1ad21) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `lsFiles()` to `type-git/plumbing`. It runs `git ls-files -z` once and returns one entry per record, with the path relative to the handle's directory. `tags`, `stage`/`unmerged` and `eol` add the status tag, the mode, object name and stage, and the line endings; the return type follows those options. The selectors, exclude patterns, `directory`, `errorUnmatch`, `withTree`, `recurseSubmodules`, `deduplicate`, `sparse` and `paths` map to Git's options. Combinations Git refuses are refused by the types and at runtime (except `recurseSubmodules` with `stage`, which Git refuses before 2.36), as is `stage` with `others` or `killed`, whose entries Git prints without index fields. Options that would change nothing in the combination given, such as exclude patterns without `others`, `ignored` or `killed`, are refused at runtime. An empty path is refused too (Git refuses it), an empty exclude pattern is passed on (Git reads it as excluding nothing), and `env` reaches Git like the other functions' common options.

- [#637](https://github.com/ash-r1/type-git/pull/637) [`5cf62be`](https://github.com/ash-r1/type-git/commit/5cf62be13f9423c3e426396221a9e1fbaa639944) Thanks [@ash-r1](https://github.com/ash-r1)! - `submoduleUpdate`, `submoduleAdd` and `restore` call the progress callbacks they dropped. Git
  reports the progress of cloning and fetching submodules, and that of files a filter such as Git
  LFS delays while `restore` writes them ("Filtering content"), to a pipe only with `--progress`;
  with `onProgress` (and for `restore` also `onLfsProgress`) they now pass it, as `clone`, `fetch`,
  `pull` and `push` do. `restore` keeps `progress: false` when it is given, and its `progress`
  option now says which progress Git reports: none for files no filter delays.

- [#637](https://github.com/ash-r1/type-git/pull/637) [`5cf62be`](https://github.com/ash-r1/type-git/commit/5cf62be13f9423c3e426396221a9e1fbaa639944) Thanks [@ash-r1](https://github.com/ash-r1)! - `switch()`, `checkout()` and `merge()` take a `progress` option (`--progress`, or `--no-progress`
  with `false`), and call `onProgress` and `onLfsProgress`. They accepted the callbacks with the other
  execution options but never called them: Git reports this progress to a pipe only with
  `--progress`, which is now passed when a callback is given and `progress` is left out.

  - `switch()` and `checkout()` report updating files, and files a filter such as Git LFS delays
    (`checkout` by path reports only the latter). `quiet` does not suppress an explicit
    `--progress`. A delayed filter's progress goes to `onLfsProgress` when it is given, otherwise
    to `onProgress`.
  - `merge()` reports rename detection with `--progress`. A fast-forward reports updating files
    whatever it says, and a true merge reports none. `progress` is refused with `abort`,
    `continue` and `quit`, as Git refuses any other option with them.

  Git reports progress only once an operation has run for two seconds (`GIT_PROGRESS_DELAY`).

## 0.12.17

### Patch Changes

- [#636](https://github.com/ash-r1/type-git/pull/636) [`fc19759`](https://github.com/ash-r1/type-git/commit/fc1975929c51ae28e8f47d0c60e4e391be1dad77) Thanks [@ash-r1](https://github.com/ash-r1)! - `command()` in `type-git/strict` refuses more argument lists that Git 2.56.1 refuses:

  - `commit` and `tag` refuse a `--trailer` value that is empty or starts with `=`, unless a later
    `--no-trailer` clears it, as Git 2.54 and later refuse it when they write the commit or the tag
    object. `command()` refuses it whatever the Git release; older Git writes the object anyway. For `commit`, `--dry-run` and the status formats, which return before the
    trailers are read, still accept it.
  - The revision commands (`log`, `show`, `rev-list` and the others) refuse `--reflog` with
    `--graph` while `--no-walk` holds (as in `show`) and no `--not` appears anywhere.
  - They also refuse, at run time only, a `--exclude-hidden` given again before `--all` or `--glob`
    consumes it, or followed by `--branches`, `--tags` or `--remotes`. Git refuses these only when it
    reads at least one configuration entry, which every repository `git init` or `git clone` made
    has; in a repository without any (no repository, global or system entry at all) Git accepts
    them, and `command()` still refuses them.
  - `pull` refuses a final `--no-ipv4` or `--no-ipv6`, which it passes to fetch, where Git 2.42 and
    later have no negative form. `command()` refuses these whatever the Git release.

- [#636](https://github.com/ash-r1/type-git/pull/636) [`fc19759`](https://github.com/ash-r1/type-git/commit/fc1975929c51ae28e8f47d0c60e4e391be1dad77) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` types now refuse an operand object that starts with a dash before `["--"]` in the priority and audited mid-frequency commands, which the runtime already refuses. The types refuse only the plainest lists: exactly one literal operand starts with a dash, it is not a short option cluster with `h`, no option value starts with a dash or is the next word, and no help or other parser exit appears. Every other list, including a non-literal or template word, is still left to the runtime check.

- [#636](https://github.com/ash-r1/type-git/pull/636) [`fc19759`](https://github.com/ash-r1/type-git/commit/fc1975929c51ae28e8f47d0c60e4e391be1dad77) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept `['--end-of-options']` in strict `command(repo, 'diff', ...)` and `'diff --no-index'`, as Git does. In `diff` a later `--` is the path separator, spelled `['--']`; in `diff --no-index` it is a path, spelled `{ operand: '--' }`. An operand `--no-index` before `--` after the marker is refused: Git's scan for `--no-index` reads past the marker, so the operand would switch to the no-index mode. Strict calls also type-check faster: a rule that needs an option no call state has set is no longer evaluated. `stash list` now accepts an operand starting with `-` after `['--end-of-options']`, which Git reads as a revision, as log does.

## 0.12.16

### Patch Changes

- [#633](https://github.com/ash-r1/type-git/pull/633) [`08ed566`](https://github.com/ash-r1/type-git/commit/08ed56612b9b599370821dbd7254e2e2d41cee65) Thanks [@ash-r1](https://github.com/ash-r1)! - `diffEx()`, `mergeEx()` and `commitEx()` read their options once, when called. They run several
  Git processes and await between them; a caller that changed the options object (or its `paths`
  array or `env` object) while the call ran could give the later processes other options than the
  first. Options read through a getter, as from a class instance, are still read.

- [#633](https://github.com/ash-r1/type-git/pull/633) [`08ed566`](https://github.com/ash-r1/type-git/commit/08ed56612b9b599370821dbd7254e2e2d41cee65) Thanks [@ash-r1](https://github.com/ash-r1)! - Every command function now takes `env` in its options (`ExecOpts.env`) for that call only, such as
  `git.commit(repo, { message, env: { GIT_COMMITTER_DATE: '...' } })` or
  `git.fetch(repo, { env: { GIT_SSH_COMMAND: '...' } })`. Until now only `raw()` and `command()`
  accepted it. An `env` passed to most other functions from JavaScript was ignored without a word;
  a few (`branchCurrent`, `lfsStatus`, `merge({ quit })`, `stashList`, `configGet*`, `configList`
  and the global config functions) applied it as `raw()` does, over type-git's own settings, and now
  apply it as described below, so a `HOME`, `PATH` or `GIT_TEXTDOMAINDIR` passed to them no longer
  overrides those settings.

  The variables are laid over the context's `env` and reach every Git process the call starts,
  including each process of the functions that run several (`commitEx`, `mergeEx`, ...). A handle
  that the call returns (`clone`, `init`, `worktreeAdd`) does not keep them. The settings type-git
  applies for reading Git's output still hold: messages stay untranslated unless the context sets
  `localizedMessages` (a `GIT_TEXTDOMAINDIR` in `env` gives way), a handle's `home` replaces a
  `HOME` in `env`, `pathPrefix` goes before a `PATH` in `env`, and the variables a function sets
  itself (`GIT_LITERAL_PATHSPECS`, `GIT_LFS_SKIP_SMUDGE`, `GIT_LFS_FORCE_PROGRESS`) win. `raw()` and
  `command()` keep applying their `env` over all of these. Variables that select another repository
  (`GIT_DIR`, `GIT_WORK_TREE`, ...) are not refused; the adapters guide describes what they do.

  On Windows, a variable in the context's `env` or the call's `env` now replaces an inherited
  variable whose name differs only in case (such as `PATH` and `Path`) instead of reaching Git
  next to it, so `pathPrefix` applies to the value Git uses. `openRepo()`'s `env` replaces the
  context's variable the same way, and when one `env` object holds several case variants of a
  name, the last one wins. A `__proto__` name in a context's or `openRepo()`'s `env` stays an
  ordinary variable.

## 0.12.15

### Patch Changes

- [#631](https://github.com/ash-r1/type-git/pull/631) [`c99744d`](https://github.com/ash-r1/type-git/commit/c99744dbbb8c339d66f8a47163d623a1139290d1) Thanks [@ash-r1](https://github.com/ash-r1)! - Add three checks to `GitError`, in the form of `isLockConflict()`, for refusals that keep
  `category` `unknown`:

  - `isUnresolvedConflict()`: Git refused because unmerged paths from an earlier conflict remain
    (`error: Committing is not possible because you have unmerged files.`, the same for merging,
    pulling, cherry-picking, reverting and rebasing, `fatal: Exiting because of an unresolved
conflict.`, and checkout's `error: you need to resolve your current index first`).
  - `wouldOverwriteLocalChanges()`: the command would overwrite or remove local changes or
    untracked files (`error: Your local changes to the following files would be overwritten by
...:`, `The following untracked working tree files would be overwritten by ...:` and the
    per-entry and sequencer forms, also when the path in a per-entry form holds a line feed).
  - `isNotRepository()`: Git found no repository (`fatal: not a git repository ...`), as for
    `openRepo()` on a directory outside any repository.

  They read Git's own English lines of `stderr` (checked with Git 2.30, 2.33, 2.34, 2.37, 2.38, 2.41, 2.42, 2.56.1 and 2.98.0), so
  they are `false` for messages Git translated with `localizedMessages: true`. `rebase`, `pull
--rebase` and `stash`, which refuse with `<path>: needs merge` or `cannot rebase: You have
unstaged changes.`, and `openRepo()` on a path that does not exist are not recognized. `category`
  is unchanged.

- [#631](https://github.com/ash-r1/type-git/pull/631) [`c99744d`](https://github.com/ash-r1/type-git/commit/c99744dbbb8c339d66f8a47163d623a1139290d1) Thanks [@ash-r1](https://github.com/ash-r1)! - `GitError.category` of a failure caused by a lock file that already exists no longer depends on
  the command or the Git release. Every error for which `isLockConflict()` is `true` (a left-over
  `index.lock`, a ref, `packed-refs`, config or sequencer lock, or the reftable `cannot lock
references`) now has category `permission`, as the `GitErrorCategory` documentation describes for
  file locks, unless `stderr` also holds a message of a category that is checked first (such as a
  `CONFLICT (content)` line, which stays `conflict`). Before, only lines that began with `error: cannot lock ref` were `permission`, so
  `branchDelete()` on a locked ref was `permission` with Git before 2.44 and `unknown` from it
  (`error: could not delete reference ...`), and `branchCreate()`, `commit()` and the index lock were
  `unknown`. Other `cannot lock ref` failures (such as `is at <oid> but expected <oid>`) keep their
  category as before.

  A failure to write a file because of `Permission denied` is `permission` on Git's own `error:`
  lines as well as `fatal:` lines, in Git's lowercase wording too (`unable to create '<path>'`), and
  for `could not lock config file <file>: Permission denied` and `could not lock '<file>':
Permission denied`. Lines that Git relays from the remote (`remote: error: cannot lock ref ...`,
  `remote: error: unable to unlink ...`) are no longer `permission`: they are the remote's messages,
  and the remote's `color.ui` setting could already color them out of the pattern.
  `isRetryable()` stays `false` for all of these.

- [#631](https://github.com/ash-r1/type-git/pull/631) [`c99744d`](https://github.com/ash-r1/type-git/commit/c99744dbbb8c339d66f8a47163d623a1139290d1) Thanks [@ash-r1](https://github.com/ash-r1)! - `remoteList()` now lists a remote that has no `url`, with empty URLs, as `git remote -v` does, and
  leaves `fetchUrl` empty for a remote that has only a `pushurl` instead of reporting the push URL as
  its fetch URL. The descriptions of the returned fields now say what Git returns in the other
  states:

  - `commitEx()` returns `'HEAD'` as the branch on a detached HEAD.
  - `status()` returns `'(detached)'` as the branch on a detached HEAD, and leaves out
    `ahead`/`behind` when the upstream is gone, or with `aheadBehind: false` when the branch
    differs from its upstream.
  - A stash entry made on a detached HEAD has the branch `'(no branch)'`.
  - `tagShow()` returns the object the tag points to without peeling it.
  - `branchList()` returns abbreviated commit names.

  `diff()` with `nameStatus` (and `diffEx()`) now returns the score Git prints for a rewritten file
  (`M100`, `T100` with `detectRewrites`) as `dissimilarity`, and `status()` sets
  `aheadBehindUnknown: true` when, with `aheadBehind: false`, Git prints `# branch.ab +? -?`
  because the branch differs from its upstream.

## 0.12.14

### Patch Changes

- [#626](https://github.com/ash-r1/type-git/pull/626) [`97a2b0d`](https://github.com/ash-r1/type-git/commit/97a2b0dcd92015a2f9fbcdb30e4c7edaa58b4275) Thanks [@ash-r1](https://github.com/ash-r1)! - A value outside an option's type, as JavaScript callers or untyped input pass it, is now refused with a `GitArgumentError` instead of being dropped, which left Git's default or configured behavior in place. Calls that passed such values ran in the previous release and now throw:

  - `pull()`: `rebase`, `recurseSubmodules`, `log`, `gpgSign`
  - `merge()`: `log`, `gpgSign`
  - `cherryPick()`, `revert()`, `rebase()`: `gpgSign` (a boolean, a key ID or `'no'`)
  - `merge()`, `pull()`, `rebase()`, `revert()`, `cherryPick()`: an empty `gpgSign`, which used to become a bare `-S` and sign with the default key
  - `fetch()`: `recurseSubmodules`
  - `push()`: `recurseSubmodules` (an empty string included), `signed` (`'yes'` included; use `true`)
  - `diff()`: `detectRenames`, `detectCopies`, `detectRewrites` (a boolean or a string such as `'50%'`)
  - `lfsPull()`: an empty or `null` `remote`, which used to be dropped so that the default remote was used, and an `include` or `exclude` that is not an array (this used to fail with a `TypeError`)
  - `lfsFetch()`, `lfsLock()`, `lfsUnlock()`, `lfsLocks()`: an empty `remote`, which used to be dropped so that the default remote was used; a `remote` that is not a string (such as `null`) is refused too
  - An empty string where Git refuses one, or where no value of the type is empty, used to be dropped so that the command ran without the option. It is now refused in `status()` `ignoreSubmodules`, `diff()` `wordDiff`, `show()` `decorate`, `commit()` `trailer`, `cleanup` and `untrackedFiles`, `switch()` and `restore()` `conflict`, `merge()` and `pull()` `cleanup`, `fetch()` `filter`, `fetch()`, `pull()` and `clone()` `shallowExclude`, `cherryPick()`, `revert()` and `tagCreate()` `cleanup`, `tagCreate()` `trailer`, `checkout()` `conflict`, `rebase()` `whitespace`, and `configGetRaw()` and `globalConfigGetRaw()` `type`. `null` or another value that is not a string is refused in these options as well, except that `commit()` and `tagCreate()` `trailer` and `shallowExclude` also accept an array of strings. An empty `filter` used to fetch every object instead of failing, and an empty `shallowExclude` used to fetch the full history. An empty entry of an array (`commit()` and `tagCreate()` `trailer`, `shallowExclude`) was already passed to Git, which refused it; it is now refused before Git runs.
  - `merge()` and `pull()` `ff`, and `remoteAdd()` `mirror`: a value outside the type whose text JSON cannot hold, such as a BigInt, is reported by its type in the `GitArgumentError`; it used to fail with a `TypeError` while the message was built.

- [#626](https://github.com/ash-r1/type-git/pull/626) [`97a2b0d`](https://github.com/ash-r1/type-git/commit/97a2b0dcd92015a2f9fbcdb30e4c7edaa58b4275) Thanks [@ash-r1](https://github.com/ash-r1)! - Options whose default Git's configuration can turn on accept `'no'`, which passes their
  `--no-<option>` form and overrides that configuration. `false` keeps its meaning: it passes nothing
  (or, where it did before, the `--no-` form), so existing code behaves as before.

  - `pull()`: `rebase: 'no'` (`--no-rebase`) merges whatever `pull.rebase` says; without a choice,
    Git 2.33.1 and later refuse to reconcile divergent branches. Also `prune`, `autostash`,
    `verifySignatures` and `log`.
  - `fetch()`: `prune`, `pruneTags`, `writeCommitGraph`.
  - `merge()`: `autostash`, `verifySignatures`, `log`. Unlike `rebase()`, where `autostash: false`
    passes `--no-autostash`, `false` passes nothing here.
  - `push()`: `followTags`, `forceIfIncludes`, `signed`.
  - `branchCreate()`, `switch()`, `checkout()` and `worktreeAdd()`: `track` (`branch.autoSetupMerge`).
  - `switch()` and `reset()`: `recurseSubmodules` (`submodule.recurse`).
  - `rebase()`: `rebaseMerges` (`rebase.rebaseMerges`); `'no'` is accepted with `apply`, as Git does.
  - `commit()`: `verbose` (`commit.verbose`); `status()`: `showStash` (`status.showStash`);
    `show()`: `useMailmap` (`log.mailmap`); `add()`: `ignoreErrors` (`add.ignoreErrors`).
  - `merge()`, `pull()`, `cherryPick()`, `revert()` and `rebase()`: `gpgSign: 'no'` (`--no-gpg-sign`,
    overriding `commit.gpgSign`; `rebase()` before Git 2.27 still signs). The string `'no'` was passed as a key ID (`-Sno`) before.
    `commit()` already has `noGpgSign`.
  - The options that accept `'no'` now refuse a value outside their types, such as `'false'` (which used to turn the option on), with a `GitArgumentError` before running Git. The other values of each type are accepted as before, such as `pull()` `rebase: 'merges'`, a `log` count, or a `gpgSign` key ID. Before this release, a `'no'` from JavaScript was treated like any other string: it turned `prune`, `pruneTags`, `writeCommitGraph`, `autostash`, `verifySignatures`, `followTags`, `forceIfIncludes`, `track`, `recurseSubmodules`, `rebaseMerges`, `verbose`, `showStash`, `useMailmap` and `ignoreErrors` on, `gpgSign` passed it as the key ID `-Sno`, and `pull()` `rebase` and `log`, `merge()` `log` and `push()` `signed` dropped it. It now passes the `--no-` form.

- [#627](https://github.com/ash-r1/type-git/pull/627) [`4a9a5ae`](https://github.com/ash-r1/type-git/commit/4a9a5aec42e5c060f042038823ffd47d2aec154b) Thanks [@ash-r1](https://github.com/ash-r1)! - **`checkout()` (`type-git/legacy`) no longer throws away local changes to a file whose name was passed as the branch.** Calling `checkout(repo, 'x')` to switch to a branch `x` used to restore the file `x` from the index instead, silently discarding its uncommitted changes, when no branch, tag or commit was named `x` (also with `guess: false` when only a remote-tracking branch had that name). The call now fails with Git's "invalid reference" error and leaves the file untouched.

  A revision argument is now always read as a revision, even when a file or directory of the same name exists in the work tree. `log()` with `ref` and no `paths`, `diff()` with a target and no `paths`, `show()`, `revListCount()` (`type-git/plumbing`, also without a ref, for `HEAD`) and `checkout()` with a branch or commit (`type-git/legacy`) now end the revisions with `--`, and `revParse(repo, ref)` (`type-git/plumbing`) passes `--revs-only <ref> --`. Calls whose result changes:

  - A name that only a tracked file or a directory has (no branch, tag or commit): `log()` listed the commits that changed it, `diff()` diffed it, `show()` showed `HEAD` limited to it, `revParse()` returned the name itself, and `checkout()` restored the file from the index, dropping its local changes. They now fail with Git's "bad revision" (`checkout()`: "invalid reference") error. For an untracked file, `log()`, `diff()` and `show()` returned empty output and `checkout()` failed with "pathspec did not match". `revListCount()` failed with Git's usage text and now fails with "bad revision".
  - A name that is both a branch (or tag) and a file: `log()`, `diff()`, `show()` and `revListCount()` failed with "ambiguous argument … both revision and filename" and now use the revision. `revListCount()` without a ref did the same when a file is named `HEAD`.
  - A name that is neither: the error is now "bad revision" instead of "ambiguous argument … unknown revision or path not in the working tree", and for `checkout()` "invalid reference" instead of "pathspec did not match".
  - `checkout()` with `startPoint` that is not a commit: the error is now "invalid reference" instead of "is not a commit and a branch cannot be created from it".
  - `checkout()` with a name that only a remote-tracking branch has and that is also a file: Git refused it as ambiguous and now switches to a new local tracking branch, as it does when no such file exists. With `guess: false` (or `checkout.guess=false`), `checkout()` restored the file from the index, dropping its local changes (or failed with "pathspec did not match" for an untracked file), and now fails with "invalid reference".
  - `GitError.context.exitCode` of these refusals is now 128: `checkout()` exited 1 for "pathspec did not match", and `revListCount()` 129 for its usage text.

## 0.12.13

### Patch Changes

- [#622](https://github.com/ash-r1/type-git/pull/622) [`b72abd8`](https://github.com/ash-r1/type-git/commit/b72abd883f9d1487c0a8bddd4ca1f82060b387e1) Thanks [@ash-r1](https://github.com/ash-r1)! - An abort, `SpawnHandle.kill()` and disposing a handle leave Git's own background processes
  running: `git fsmonitor--daemon` and `git credential-cache--daemon`, which can stay in Git's
  process group on POSIX (the fsmonitor daemon before Git 2.55) and were signalled with it, as a
  terminal's Ctrl-C would, and on Windows also the automatic `git maintenance run --detach`, which
  Git for Windows runs under Git and which would leave its lock files if ended. They are recognized
  also when Git is installed at a path with spaces.

- [#622](https://github.com/ash-r1/type-git/pull/622) [`b72abd8`](https://github.com/ash-r1/type-git/commit/b72abd883f9d1487c0a8bddd4ca1f82060b387e1) Thanks [@ash-r1](https://github.com/ash-r1)! - On Windows, aborting a command (and `SpawnHandle.kill()` or disposing a handle) also ends the
  processes Git started that would keep running, such as the remote helper of an aborted `clone`,
  `fetch` or `push` over HTTP, which kept its connection open. After ending Git as before, the
  built-in Node, Bun and Deno adapters start Windows PowerShell without waiting for it; it ends
  only the descendants created while the aborted process ran, checked by their creation times,
  so a process that merely names a reused pid as its parent is left alone (within the 20 ms before
  the spawn that Windows' coarser creation times need, only Git's own processes are taken). Deno does this only
  with an unscoped `--allow-run` and access to the `SystemRoot` variable.

- [#622](https://github.com/ash-r1/type-git/pull/622) [`b72abd8`](https://github.com/ash-r1/type-git/commit/b72abd883f9d1487c0a8bddd4ca1f82060b387e1) Thanks [@ash-r1](https://github.com/ash-r1)! - An aborted `clone` or `init` rejects with the `Aborted` error even when the directory it created
  cannot be removed right away. On Windows, aborting `clone` with `recurseSubmodules` failed with
  `EBUSY` (Node and Bun) or a sharing violation (Deno) instead, and left the half-cloned directory
  behind, because the submodules' `git clone` processes, which are ended a moment after Git itself,
  still held files in it open. The removal is now retried for about three seconds, on every
  platform, when it fails with an error that can pass (busy, permission denied, not empty or too
  many open files); if it still fails, the destination is left in place and the call rejects with
  `Aborted` all the same.

- [#622](https://github.com/ash-r1/type-git/pull/622) [`b72abd8`](https://github.com/ash-r1/type-git/commit/b72abd883f9d1487c0a8bddd4ca1f82060b387e1) Thanks [@ash-r1](https://github.com/ash-r1)! - The Node, Bun and Deno adapters now behave alike in three more places:

  - Stopping the iteration of a `spawnStreaming` handle's `stdout` or `stderr` early closes that pipe under Bun and Deno too, as under Node, instead of collecting the rest of the output for `wait()`. Git is not signalled: its next write to that pipe fails (`SIGPIPE`; under Bun on macOS, which starts its children with `SIGPIPE` blocked, a write error, after which Git exits with code 141). A Git that does not write there again keeps running; call `kill()` to stop it.
  - A process stopped by a signal reports `exitCode: -1` under Bun and Deno too, as the adapter contract says (they reported `128 + n`).
  - Under Deno, `openRepo()` of a missing directory rejects with `NonZeroExit` and `Not a git repository: <path> (cannot change to '<path>': No such file or directory)`, as under Node and Bun, instead of `SpawnFailed`.

  In every runtime, the error for a Git run that a signal stopped without a message on stderr now says `Git was stopped by SIGKILL` (for example) instead of `Git exited with code -1` (or `137` under Bun and Deno).

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - `clone()` refuses `noTags` together with `mirror`, at compile time and at runtime (`clone.mirror-noTags`). Git accepts the pair but still copies every tag, because a mirror fetches `+refs/*:refs/*`, and later fetches of the mirror keep copying them. Since Git 2.49 every mirror already records `tagOpt=--no-tags`, so `noTags` changed nothing; before 2.49 it only stopped tag auto-following on later fetches with an explicit refspec.

  A `boolean` variable for `noTags` or `mirror` (`{ mirror: flag, noTags: true }`) no longer compiles, because the types cannot tell whether it turns the option on; narrow it first. So does spreading a variable annotated with the option type (`const base: CloneOpts = ...`) and adding the other key, such as `{ ...base, noTags: true }`, since `mirror` may then be set.

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - `fetch()` and `pull()` refuse `depth`, a nonzero `deepen` or `unshallow` together with `shallowSince` or `shallowExclude`, at compile time and at runtime (`fetch.depth-shallow-since-exclude`, `pull.depth-shallow-since-exclude`). Git sends both to the server, and `git upload-pack` has refused the pair with "deepen and deepen-since (or deepen-not) cannot be used together" since Git 2.11, which added `--shallow-since`. `clone()` still accepts the pair: a clone from a local path ignores both with a warning, while a clone through a transport (including `file://`) is refused by `git upload-pack` as above. An empty `shallowSince`, which type-git does not send, does not count.

  A variable of a wide type for one of these options, such as `boolean`, `number`, `string`, `string | Date` or `string[]` (`{ depth: n, shallowSince: since }` with `n: number | undefined`), no longer compiles, because the types cannot tell whether it sends the option; narrow it first.

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - Option combinations that `grep()`, `grepFiles()`, `describe()`, `stashShow()` and `submoduleSummary()` refused only at runtime are now refused at compile time as well, by the same rules: `cached` with `untracked`, `revs` with `cached` or `untracked`, `recurseSubmodules` with `untracked`, `excludeStandard` without `untracked`, `onlyMatching` with `invertMatch` (grep); `contains` with `long`, `dirty`, `broken`, `abbrev`, `candidates`, `exactMatch`, `firstParent` or `tags`, `contains` with `all` and `match` or `exclude` (describe); `includeUntracked` with `onlyUntracked` (stashShow); `cached` with `files` (submoduleSummary). The runtime errors now name the rule, such as `grep.cached-untracked`. `describe()` still refuses `dirty` or `broken` together with a commit only at runtime, because the commit is a separate argument, and `abbrev: 0` with `long` only at runtime, because a number type cannot leave out 0.

  A variable of a wide type for one of these options, such as `boolean`, `string`, `string[]` or `number | undefined` (`{ cached: flag, untracked: true }`, `{ contains: true, abbrev: n }`), no longer compiles, because the types cannot tell whether it turns the option on; narrow it first.

  The same holds for spreading a variable annotated with the option type (such as `const base: GrepOpts = ...`) and adding a key that a rule pairs with one of its options, such as `{ ...base, untracked: true }`: every option of `base` may then be set, so the call no longer compiles. This applies to `grep()`, `grepFiles()`, `describe()`, `stashShow()` and `submoduleSummary()`.

- [#625](https://github.com/ash-r1/type-git/pull/625) [`cab0bb0`](https://github.com/ash-r1/type-git/commit/cab0bb07a5e8a8e60fb7b0db88a7ba8669392cb6) Thanks [@ash-r1](https://github.com/ash-r1)! - Corrected option descriptions that said something other than what the call does. `push()` `prune` deletes branches on the remote, not only remote-tracking refs. `rebase()` `noFf` replays every commit (Git's `--no-ff`, a synonym of `--force-rebase`) and does not create a merge commit. `clone()` `shared` borrows objects from the source repository, not from a reference repository. `status()` `porcelain` and `nullTerminated` change nothing, because `status()` always reads `--porcelain=v2 -z`; as before, a `porcelain` other than `2` and a `nullTerminated` other than `true` are refused. The descriptions of `push()` `forceWithLease: true`, `fetch()` `setUpstream`, `rebase()` `keepBase`, `reset()` `intentToAdd` and `branchCreate()` `recurseSubmodules` now say what Git does with them. `remoteAdd()` `fetch` fetches right after adding the remote, and `track` limits the fetch refspec to one branch; neither does what their descriptions said. `checkout()` `overlay`, `cherryPick()` `empty`, `lfsFetch()` `recent`, `lfsPrune()` `force` and `recent` (which also remove objects that the current checkout or the recent-files settings would keep), `lfsTrack()` `noExcluded`, `merge()` `noVerify`, `commit()` `verbose` and `restore()` `ours` and `theirs` are described as Git and Git LFS treat them. `status()` `porcelain` and `nullTerminated` are marked `@deprecated`.

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - `rebase()` now refuses at compile time, as it already did at runtime, an apply option (`apply` or `whitespace`) together with an option that makes Git choose the merge backend: `root` without `onto`, `reapplyCherryPicks` without `keepBase`, or `ignoreWhitespace` without `apply` next to `whitespace`. Git refuses these with "requires the merge backend" or "apply options and merge options cannot be used together". The runtime error now names the specific rule (for example `rebase.apply-root-without-onto`, formerly `rebase.apply-implied-merge`).

  A variable of a wide type for one of these options, such as `boolean`, `string` or `boolean | undefined` (`{ apply: flag, root: true }`, `{ reapplyCherryPicks: r, apply: true }`), no longer compiles, because the types cannot tell whether it turns the option on; narrow it first. So does spreading a variable annotated with the option type (`const base: RebaseOpts = ...`) and adding a key that a rule pairs with one of its options, such as `{ ...base, apply: true }`, since every option of `base` may then be set.

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - `submoduleSetBranch()` refuses `default: true` with a non-empty branch, at compile time for a literal branch and at runtime otherwise. It used to drop the branch and run `--default`, which removes the branch setting the call asked to write; Git refuses `--default` with `--branch`. Pass an empty branch with `default: true`. The option type is stricter: with a non-empty literal branch, `default` accepts only `false` or `undefined`, so a `boolean` variable there no longer compiles. An empty branch without `default: true` is refused at runtime only, before running Git, which refuses an empty `--branch`.

- [#622](https://github.com/ash-r1/type-git/pull/622) [`b72abd8`](https://github.com/ash-r1/type-git/commit/b72abd883f9d1487c0a8bddd4ca1f82060b387e1) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix: a command whose text output grows past the longest string V8 can hold (about 536 million characters, for example `show` of a commit with very large files) no longer crashes the process with an uncaught "RangeError: Invalid string length" under Node.js, and no longer leaves Git blocked on a full pipe (keeping the process alive) under Deno, where the call failed as `SpawnFailed`. The adapter stops Git (with its descendants) and the call rejects with a `GitError` of the new kind `OutputTooLarge` that names the command. A `spawnStreaming()` handle keeps streaming the lines instead, and only its `wait()` rejects with `OutputTooLarge`; Git is not stopped then. Read such output as bytes with strict `command()` and `{ stdout: 'bytes' }`, or narrow the command.

  `GitErrorKind` gains the member `'OutputTooLarge'`, so code that switches over every kind with an exhaustive `never` check needs a case for it.

- [#623](https://github.com/ash-r1/type-git/pull/623) [`138ac2b`](https://github.com/ash-r1/type-git/commit/138ac2b674808be8024a60e74ada1fda227c05d5) Thanks [@ash-r1](https://github.com/ash-r1)! - `worktreeAdd()` refuses `guessRemote: true` together with `branch` or `forceBranch`, at compile time and at runtime (`worktreeAdd.guessRemote-branch`). Git reads `--guess-remote` only for the branch it names after the path; with `-b` or `-B` it ignores the option and starts the new branch at HEAD instead of at the same-named remote-tracking branch, without an upstream. To start a named branch there, leave `guessRemote` out and pass the remote-tracking branch as `commitish`. `guessRemote: false` is still accepted with them.

  A variable typed `boolean` for `guessRemote`, such as `{ guessRemote: flag, branch: 'x' }`, no longer compiles with `branch` or `forceBranch`, because the types cannot tell whether it turns the option on; narrow it first.

## 0.12.12

### Patch Changes

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - New compile-time refusal of a value Git refuses: strict `command()` refuses literal clone `--config` parameters that Git cannot use. Each key
  must be a valid configuration key, `clone.defaultRemoteName` needs a value,
  `clone.rejectShallow` and `clone.filterSubmodules` need Git booleans, and without `--origin` the
  last `clone.defaultRemoteName` must be a valid remote name. Git refuses these parameters, for
  example with "error: invalid key: a.1b" or "fatal: 'a b' is not a valid remote name"; the runtime
  check already refused them. A template is checked only by the key before its first `=` when that key is literal (`noDot=${string}` is refused); other wide strings stay runtime inputs.

- [#619](https://github.com/ash-r1/type-git/pull/619) [`f5f5913`](https://github.com/ash-r1/type-git/commit/f5f5913dc22ba7e362c272769cc8c103a4efa4ff) Thanks [@ash-r1](https://github.com/ash-r1)! - `commitEx()` now counts a merge commit's `filesChanged`, `insertions` and `deletions` against its
  first parent (what the merge brought into the branch, as `git merge` prints in its summary)
  instead of returning 0. It runs as many Git commands as before: `git rev-parse` also lists the
  parents, and `git diff-tree` compares the first parent with the new commit.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix for a valid call refused at compile time: strict `command()` no longer fails to compile with "Type instantiation is excessively deep and possibly infinite" on long literal argument lists that Git accepts. Before, eight literal operands (for example eight `push` refspecs or eight `add` paths) or about forty options were enough. The types now check lists of up to 64 elements for `status`, `add`, `commit`, `switch`, `restore`, `branch`, `clone`, `fetch`, `pull`, `push`, `merge`, `reset` and `stash` (20 for `stash show`, which walks the diff option parser inside the dispatcher), and up to 32 elements for other commands, whose revision and diff option parsers reach the limit at about 40 repeated options. An option with many effects, such as `--no-patch`, now updates the parser state once rather than once per effect. A longer list is accepted by the types and checked at runtime, as a list typed as `string[]` already was; in a union each list is measured on its own.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - New compile-time refusal of a value Git refuses: strict `command()` for `fetch`, `pull` and `push` refuses, at compile time, a literal refspec word that `parse_refspec` refuses in every repository and the runtime already refused before Git runs ("fatal: invalid refspec"), for example a name with a space or `..`, an empty `push` word, a `push` destination left empty (`main:`), or a bare `^`. A pattern (with `*`), a negative refspec without a `:`, and a word typed as `string` or a template are left to the runtime check; a negative refspec with a `:` (`^a:b`) is refused.

- [#619](https://github.com/ash-r1/type-git/pull/619) [`f5f5913`](https://github.com/ash-r1/type-git/commit/f5f5913dc22ba7e362c272769cc8c103a4efa4ff) Thanks [@ash-r1](https://github.com/ash-r1)! - Optional result fields and an option, with every existing field and default result unchanged:

  - `remoteList()` sets `pushUrls`, every URL `git push` pushes to (each `pushurl`, or each `url` when the remote has none), in Git's order. `pushUrl` still holds the last one.
  - `branchList()` sets `ref`, the full ref name (`refs/heads/...` or `refs/remotes/...`), so that with `all` a local branch and a remote-tracking branch of the same `name` can be told apart. The detached-HEAD record has none.
  - `worktreeList()` takes `includeBare`: with it, the bare repository itself, which Git lists with no HEAD, is returned too, as `{ path, bare: true }` (`BareWorktree`). Without it the result is unchanged, and so is its type when the options are left out or written without `includeBare` (as `{}`); a `WorktreeListOpts` variable, or an `includeBare` that is only known to be a `boolean`, types the result as `(Worktree | BareWorktree)[]`.

- [#619](https://github.com/ash-r1/type-git/pull/619) [`f5f5913`](https://github.com/ash-r1/type-git/commit/f5f5913dc22ba7e362c272769cc8c103a4efa4ff) Thanks [@ash-r1](https://github.com/ash-r1)! - `stashCreate()` documents that Git 2.98 answers nothing to stash (`undefined`) when only file timestamps changed, where earlier Git exits 1 without a message and the function throws.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix for a valid call refused at compile time: strict `command(repo, 'stash', ...)` accepts `--end-of-options` in the implicit push, as Git 2.56.1 does: `stash --end-of-options` and `stash -q --end-of-options -- <path>` were refused. Paths after the marker still need a leading `["--"]` unless patch mode is active, as without it.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - New compile-time refusal of a value Git refuses: strict `command()` now checks a union of argument lists for a command that dispatches on a subcommand word (`stash`, `remote`, `notes`, `scalar`, ...) one list at a time. A list that named a subcommand accepted the whole union, so a union that also held a list Git refuses on its own compiled, as in `[{ operand: 'list' }] | [['-k'], ['-S'], { operand: 'tracked' }]` for `git stash` ("subcommand wasn't specified; 'push' can't be assumed").

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Type-check strict `command()` calls faster: the argument check now runs once the command name and the argument list are inferred, instead of also against every command while TypeScript infers them. The calls it accepts and refuses do not change. A file with one `command()` call checked about 1.4 million type instantiations before and about 0.2 million now.

  Editors now complete the option words of an unfinished `command()` argument list: the overloads for every command come first, so the editor reads the named command's argument words instead of those of the overload for usage-only commands. The order does not change which calls are accepted.

  A refused call still names the rule that its arguments break, also under TypeScript 7, which reports only the last overload: the text overload for every command is repeated last for that.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix five TS2344 errors in the `type-git/strict` declarations that a project saw with `exactOptionalPropertyTypes` and `skipLibCheck: false`: the optional keys of the command specification and grammar context types now accept `undefined`, which those keys hold after `Omit` and intersections under that setting. Nothing changes without the setting. The npm integration test now also type-checks the packaged declarations themselves under the strictest settings.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Type-check each strict `command()` call faster again, as fast with `exactOptionalPropertyTypes` as without it. Since 0.12.10 every optional key of every rule requirement was rewritten on each call to also accept `undefined`, which made each call about half again as expensive. Every optional key now accepts `undefined` where it is written, so nothing is rewritten per call. The calls accepted and refused do not change under either setting; a new test compares the rule kinds and predicates with and without the setting.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - When strict `command()` refuses a literal argument list, the compile error now names the command and, when one of the command's final rules refuses the list, that rule's reason, instead of saying only that the arguments are not assignable to `never`. For example, `command(repo, 'push', [['--all'], { operand: 'origin' }, { operand: 'main' }])` reports `RefusedCommandArguments<"push", "Bulk pushes cannot specify explicit refspecs.">`. Accepted and refused calls are the same as before; only the message changes. A refusal that no final rule explains (a word out of place, an option without its value, a NUL, or a value Git cannot parse) gives a general reason, and so does a command written as a subcommand operand (`command(repo, 'worktree', [{ operand: 'add' }, ...])`); write the subcommand in the name (`'worktree add'`) to get the rule's reason.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix a strict `command('stash', ...)` call whose argument lists are a union of a `stash show` list and a `stash push` list of 21 to 64 elements. The types reported "Type instantiation is excessively deep and possibly infinite"; each list is now checked within its own length limit.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - New compile-time refusal of a value Git refuses: `switch()` with `track: true` and none of `create`, `forceCreate` or `orphan` refuses, at compile time, a literal target that Git refuses in every repository. With `--track` alone, Git names the new branch after the target's first `/` (after `refs/` and `remotes/`), so `'main'` and `'origin/'` (`missing branch name; try -c`) and `'origin/x.lock'` (an invalid branch name) are type errors; the runtime already refused them before Git runs. The other three flags count as unset when they are left out, `false` or `undefined`. A target typed as `string`, a flag typed as `boolean`, and type arguments given explicitly (`git.switch<string>(repo, target, opts)`) are not checked by the types. A flag typed `true | undefined` (as in `track: cond || undefined`, and likewise `create`, `forceCreate` and `orphan` since 0.12.8) is read as `true`, because TypeScript drops `undefined` when it infers from an optional property, so a target valid only without the flag (`switch(repo, '@{-1}', { create: cond || undefined })`) is a type error; pass the flag as a `boolean` (`create: cond`) or give the type argument (`git.switch<string>(...)`). `SwitchTarget` takes the `track` flag as an optional fifth type argument, and `switch()` a fifth type parameter for it.

- [#620](https://github.com/ash-r1/type-git/pull/620) [`daf0fc8`](https://github.com/ash-r1/type-git/commit/daf0fc847da546cd58f79aa3cf4bcb26fb1eb99b) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix `switch()` for projects without `strictNullChecks`: a target such as `'-'` or `'HEAD~1'` with `detach` (or with `create: undefined`) was checked as a new branch name and refused, because a flag left out is `undefined` and `undefined` is assignable to `true` without the setting. The calls accepted and refused with the setting do not change. The README and the installation guide now say that `type-git/strict` needs `strictNullChecks` (part of `strict: true`): without it most `command()` calls are refused.

## 0.12.11

### Patch Changes

- [#615](https://github.com/ash-r1/type-git/pull/615) [`5b9e9e9`](https://github.com/ash-r1/type-git/commit/5b9e9e9fd3350c8373fcffdb6118f96811ae4dd1) Thanks [@ash-r1](https://github.com/ash-r1)! - An aborted command no longer leaves Git's remote helper running. Git does not stop `git remote-http` when it is signalled, so after an aborted `clone`, `fetch` or `push` the helper kept its connection open, without a deadline when the server did not answer. On Linux, macOS and the other POSIX systems, the Node, Bun and Deno adapters now send the abort signal also to Git's descendants that are still in Git's process group, as a terminal's Ctrl-C does; the streaming handle's `kill()` and dispose do the same. A descendant that left the group (a daemon such as a `git maintenance` or ssh ControlPersist process) is left running, and Git is started as before, so Ctrl-C and terminal prompts are unchanged. Hooks, credential helpers and other descendants still in the group at that moment receive the signal too, as with Ctrl-C. The Deno adapter does this only with an unscoped `--allow-run` and a `/bin/ps` (also on Linux), and otherwise signals only Git as before. Windows is unchanged: only Git is stopped there.

- [#617](https://github.com/ash-r1/type-git/pull/617) [`973d3bf`](https://github.com/ash-r1/type-git/commit/973d3bf7ded3d8476f438aaa1491260058fcd68f) Thanks [@ash-r1](https://github.com/ash-r1)! - Values outside the light option types, as JavaScript callers or untyped input pass them, are no longer dropped or split into other words. Some calls that the previous release accepted now throw:

  - `clean()`, `stashPush()`, `log()`, `diff()`, `submoduleInit()`, `submoduleStatus()`, `submoduleSync()` and `submoduleAbsorbGitDirs()` throw a `GitArgumentError` for a `paths` that is not an array, such as a string or `null`. A string used to be spread into one path per character, so `'a.txt'` also named `.`, which matches every file: `clean({ force: true, paths: 'a.txt' })` removed every untracked file. Pass `['a.txt']`.
  - `push({ remote: '' })` now runs `git push ''`, which Git refuses. The empty remote used to be dropped, so the push went to the default remote. `push()` throws a `GitArgumentError` for an empty or non-string `repo`, which also used to be dropped. (An empty `refspec` was already refused.)
  - `fetch({ remote: '' })` throws a `GitArgumentError`. It used to fetch the default remote. `pull()` already refused an empty remote.
  - `merge()` and `pull()` throw for an `ff` other than `'only'`, `'no'`, `true` or `false`, and `remoteAdd()` for a `mirror` other than `'fetch'` or `'push'`, including `null`. Such values used to be dropped.
  - `clone()` throws for `branch`, `revision`, `template`, `referenceIfAble`, `bundleUri` or another string option that is not a string, such as an array or `null`. It used to be dropped.

  The documentation of `ff` now says that `ff: true` adds no flag, so it does not override `merge.ff=false`.

## 0.12.10

### Patch Changes

- [#612](https://github.com/ash-r1/type-git/pull/612) [`0de7f6e`](https://github.com/ash-r1/type-git/commit/0de7f6e55ed169ea816ee82ffa42c8b759892d5b) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` accepts `['--end-of-options']` in the audited mid-frequency commands, as Git 2.56.1 does: am, apply, cherry-pick, revert, clean, config and its subcommands, describe, format-patch, grep, ls-files, ls-remote, mv, notes and notes add, rm, tag, remote and its subcommands, and the worktree subcommands. A later `--` is spelled the way the command reads it: `{ operand: '--' }` where it is an ordinary word, `['--']` where grep (right after the marker, or after a `--` it skips before a positional pattern) or format-patch take it as the separator; cherry-pick and revert refuse `['--']` (a revision word to Git), and remote update keeps refusing both spellings because it forwards its words to fetch.

- [#614](https://github.com/ash-r1/type-git/pull/614) [`f76e625`](https://github.com/ash-r1/type-git/commit/f76e6250c45dabfd1bc5f5e0e1bb215963b44352) Thanks [@ash-r1](https://github.com/ash-r1)! - The option types of the light API now accept an explicit `undefined` for their optional options,
  so projects that enable `exactOptionalPropertyTypes` can pass `{ author: maybeAuthor }` or
  `{ signal: undefined }`. This covers the option types, the keys that constraint rules narrow,
  the keys that select an overload (an explicit `undefined` picks the same overload and return
  type as a key left out), and the context and adapter options. At run time an option given as
  `undefined` was already treated as an option not given; tests now check this for the option
  samples of the priority commands and for the context, `openRepo` and execution options, and a
  type test checks every exported option type under the setting. Keys that exclude each other
  still refuse a value, and projects without the setting see no change.

- [#612](https://github.com/ash-r1/type-git/pull/612) [`0de7f6e`](https://github.com/ash-r1/type-git/commit/0de7f6e55ed169ea816ee82ffa42c8b759892d5b) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now accepts `--end-of-options` in stash apply, drop, pop, branch, clear and save, as Git does. A later `--` is a stash revision or message word there, spelled `{ operand: '--' }`. The implicit push `stash --end-of-options`, stash store and stash create still refuse the marker, as before.

- [#614](https://github.com/ash-r1/type-git/pull/614) [`f76e625`](https://github.com/ash-r1/type-git/commit/f76e6250c45dabfd1bc5f5e0e1bb215963b44352) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `command()` types work under `exactOptionalPropertyTypes`. With that setting every call was a type error, even `command(repo, 'status', [])`: an option that was not given is `undefined` in the checked state, and a rule's requirement on an optional key did not accept `undefined` there. An optional option value may also be given as `undefined` (`['--signed', undefined]`), as without the setting. The npm integration test now also type-checks its file with `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` and the other stricter settings.

## 0.12.9

### Patch Changes

- [#608](https://github.com/ash-r1/type-git/pull/608) [`425de02`](https://github.com/ash-r1/type-git/commit/425de028c142bd676f5a4e88bb39a4046c2a5c67) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `command()` types now check literal values the runtime already refuses: config keys
  (`config get`, `config set`, `config unset` and the implicit `config` forms), section names of
  `config rename-section`, values given with `--type=bool`, `--type=bool-or-int` or `--type=int`,
  `--comment` text, `--expire` dates of `worktree prune` and `worktree list`, and the `--format`
  strings that `branch`, `tag`, `for-each-ref` and `refs list` parse as ref-filter formats (unknown
  atoms, `%(rest)` and an unclosed `%(`). Nonliteral strings are still checked at runtime.

- [#608](https://github.com/ash-r1/type-git/pull/608) [`425de02`](https://github.com/ash-r1/type-git/commit/425de028c142bd676f5a4e88bb39a4046c2a5c67) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `command()` types now check more literal arguments that the runtime already refuses:
  the `git grep` pattern expression (an unmatched `(` or `)`, and `--and` or `--not` without a pattern
  on each side) and empty words after the pattern, `--type=color` values of `config set` and the
  implicit `config` form, and the scheme and host of `config get --url` and `config --get-urlmatch`
  URLs. Nonliteral strings, and the escapes, port and path of a URL, are still checked at runtime.

- [#607](https://github.com/ash-r1/type-git/pull/607) [`79e8456`](https://github.com/ash-r1/type-git/commit/79e8456d36fcac23f25431d0852a0e3ac6d9c0c9) Thanks [@ash-r1](https://github.com/ash-r1)! - `tagShow()` keeps the whitespace a tag message starts and ends with, and removes only the closing newline. It trimmed the message, so a message written with leading spaces (or with `--cleanup=verbatim`) read back changed.

## 0.12.8

### Patch Changes

- [#605](https://github.com/ash-r1/type-git/pull/605) [`b699869`](https://github.com/ash-r1/type-git/commit/b699869d5dbc8a0a680ae6413341ac9c9e1628c2) Thanks [@ash-r1](https://github.com/ash-r1)! - The convenience API now refuses, at compile time, literal values that Git refuses in every repository and that the runtime already refused before Git runs:

  - `commit()` and `commitEx()`: an `author` that contains `>` but is not `Name <email>` with a nonempty name, a `date` Git cannot read (no digit and no date word, as in `'main'`), and a `fixup` with a suboption other than `amend:` or `reword:`.
  - `branchCreate()` `name`, `branchRename()` `newName` and `stashBranch()` `branch`: a literal that is not a valid branch name (`git check-ref-format --branch`, `HEAD`, or a leading `-`).
  - `switch()`: an empty target, and with `create`, `forceCreate` or `orphan` set to `true`, an invalid branch name.
  - `branchList()` `sort`: a key whose field name Git does not know (as in `'date'`).

  The error names the reason through the `RefusedLiteral<Reason>` parameter type; it and the checking types (`NewBranchName`, `SwitchTarget`, `CommitLiterals`, `RefSortKey`, ...) are exported. Values typed as `string`, a template literal type with a hole, or a union with such a member (`` 'HEAD' | `feature/${string}`  ``) still compile, and the runtime check refuses them only when the value is invalid. Code that is generic over the value no longer compiles as written (`<S extends string>(name: S) => branchCreate(repo, name)` is a type error, because TypeScript cannot check a type parameter); it passes the type arguments explicitly, as with `reset()`: `branchCreate<string>(repo, name)`, `git.switch<string>(repo, name, opts)`, `branchList<string>(repo, { sort })`, and `commit<string, string, string>(repo, opts)` for a generic `author`, `date` and `fixup`.

- [#606](https://github.com/ash-r1/type-git/pull/606) [`305c918`](https://github.com/ash-r1/type-git/commit/305c918b5d792cce70a42142c946bef0682a18b6) Thanks [@ash-r1](https://github.com/ash-r1)! - `show()` passes `-c diff.relative=false`, like `diff()` and `hasDiff()`: from a subdirectory handle, `diff.relative=true` in the user's configuration left the changes outside the directory out of a commit's diff (`nameOnly`, `nameStatus`, `stat` or the patch) and shortened the paths.

## 0.12.7

### Patch Changes

- [#601](https://github.com/ash-r1/type-git/pull/601) [`2b56f05`](https://github.com/ash-r1/type-git/commit/2b56f05b49663662d24270caaab7822089a3f7f6) Thanks [@ash-r1](https://github.com/ash-r1)! - The types now refuse a literal `commit --date` value that Git cannot read as a date (no digit and no date word, as in `'main'`), and a literal `branch --sort` key in list mode whose atom name Git does not know (as in `'x'`). The runtime already refused both, and so does Git 2.56.1 ("invalid date format", "unknown field name"). Values typed as `string` are still checked at runtime only, and so are the arguments of a known sort atom.

- [#602](https://github.com/ash-r1/type-git/pull/602) [`1d8d324`](https://github.com/ash-r1/type-git/commit/1d8d324e359b54e11cb5b08cb2a07d96497226cc) Thanks [@ash-r1](https://github.com/ash-r1)! - `show()` `object`, `merge()` `branch`, `branchDelete()` `name`, `branchRename()` `oldName` and `branchSetUpstream()` `upstream` refuse an empty string with `GitArgumentError` before Git runs. Git refuses each of them in every repository (`git show ''`: ambiguous argument; `git merge ''`: not something we can merge; `git branch -d ''` and `git branch -m '' <new>`: no such branch; `git branch --set-upstream-to= <branch>`: no such upstream), so these calls failed before as a `GitError` from Git. The empty `branch` of `branchSetUpstream()` is still forwarded: `git branch --set-upstream-to=<upstream> ''` sets the upstream of the current branch.

- [#601](https://github.com/ash-r1/type-git/pull/601) [`2b56f05`](https://github.com/ash-r1/type-git/commit/2b56f05b49663662d24270caaab7822089a3f7f6) Thanks [@ash-r1](https://github.com/ash-r1)! - The internal option-rule types expand an exclusive rule whose keys are an open list (such as `readonly ('a' | 'b')[]` or a tuple with a rest element) on its own, with every key it names. The combined expansion used for fixed key lists had dropped the keys after a rest element and refused valid options for open lists. The command catalogue uses fixed key lists, so the option types of the public functions do not change.

- [#604](https://github.com/ash-r1/type-git/pull/604) [`fb271dc`](https://github.com/ash-r1/type-git/commit/fb271dc322e8bfc7944feeeef041fc82ff64d11e) Thanks [@ash-r1](https://github.com/ash-r1)! - Read branch names, diff paths and the `commitEx()` subject the same way whatever the configuration and the handle's directory:

  - `branchList()` returns each branch's own name and upstream: a branch `foo` no longer reads `heads/foo` when a tag `foo` exists, a local branch named like a remote-tracking branch no longer reads `heads/...` (nor its upstream `remotes/...`), and `refs/remotes/origin/HEAD` reads `origin/HEAD` instead of `origin`. An upstream outside `refs/heads/` and `refs/remotes/` is returned as its full ref name (`refs/foo/bar`, not `foo/bar`).
  - `branchCurrent()` (and the `branch` of `commitEx()`) returns `foo` instead of `heads/foo` when a tag or another ref has the same short name. A HEAD that points outside `refs/heads/` is returned as its full ref name.
  - `diff()` and `hasDiff()` pass `-c diff.relative=false`: from a subdirectory handle, `diff.relative=true` in the user's configuration left out every change outside the directory (so `hasDiff()` could answer `false` for a modified file) and shortened the paths.
  - `commitEx()` reads the subject with `--encoding=UTF-8` and keeps its leading whitespace: `i18n.logOutputEncoding` turned a non-ASCII subject into replacement characters.

- [#600](https://github.com/ash-r1/type-git/pull/600) [`67c10f7`](https://github.com/ash-r1/type-git/commit/67c10f7a294e8b81194a31e921163d8f0d8a8544) Thanks [@ash-r1](https://github.com/ash-r1)! - `worktreeList()` now returns `lockReason` (the reason given to `worktree lock --reason`) and `prunableReason` (Git's reason, such as `gitdir file points to non-existent location`) when Git lists one (Git 2.31 and later). Previously both were dropped. The documentation of `head` now says that Git prints all zeros for a branch with no commit yet.

  Strict `command('branch' | 'tag', ...)`: when a bare `--contains`, `--merged`, `--points-at` (and the other LASTARG_DEFAULT options) is followed by another token, a problem in an earlier word, such as an unknown option or an invalid integer, is now reported first, as Git reports it. The call is refused either way.

  Documentation: `GitError.pushRejections()` also works with `localizedMessages: true`, because Git does not translate the ` ! [rejected]` lines; the previous text said otherwise. `clean()` now states in its public documentation that a valid name that is itself C-quoted text reads the same as a name that is not valid UTF-8.

## 0.12.6

### Patch Changes

- [#598](https://github.com/ash-r1/type-git/pull/598) [`37121ce`](https://github.com/ash-r1/type-git/commit/37121ce38a44337ec393ad5e3451286701fec718) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` for `tag` now refuses a bare `--contains`, `--no-contains`, `--with`, `--without`, `--merged`, `--no-merged` or `--points-at` followed by another argument, in the types and at runtime. Git takes the next word as the option's value in that position. Spell the value in the tuple, as in `['--contains', 'v1']`. A bare option remains accepted as the last argument, where Git uses `HEAD`.

## 0.12.5

### Patch Changes

- [#596](https://github.com/ash-r1/type-git/pull/596) [`66560c4`](https://github.com/ash-r1/type-git/commit/66560c408dc407d01950f9e102c847f545775a98) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `command()` types now refuse what the builder already refuses after a typed `['--end-of-options']` in `log`, `show`, `whatchanged`, `reflog` (and `reflog show`), `stash show` and `stash list`: an option tuple after the marker, even after `['--']`, and an operand `--` before the separator. These calls type-checked and then failed at run time. Help before the marker still exits, as before.

## 0.12.4

### Patch Changes

- [#594](https://github.com/ash-r1/type-git/pull/594) [`e62d66a`](https://github.com/ash-r1/type-git/commit/e62d66ad7d70806cbaff7e5a435a5154782e6f26) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now refuses, in `branch`, a bare `['--contains']`, `['--no-contains']`, `['--with']`, `['--without']`, `['--merged']` or `['--no-merged']` that another token follows. These options are `PARSE_OPT_LASTARG_DEFAULT`: Git takes the next word as their value whenever one follows, even an option such as `-a` or a pattern operand, and defaults to `HEAD` only when the option is the last word. So `[['--contains'], ['-a']]` failed in Git ("malformed object name -a"), and `[['--merged'], { operand: 'main' }]` listed the branches merged into `main` instead of filtering by the pattern. Spell the value in the tuple, as in `['--contains', 'main']`, or put the bare option last. A tuple whose value is `undefined`, such as `['--contains', options.commit]` with no commit, is the bare option too, so the same rule applies. `tag`, `for-each-ref` and `refs list` read these options the same way and are not changed yet.

## 0.12.3

### Patch Changes

- [#592](https://github.com/ash-r1/type-git/pull/592) [`7dd5342`](https://github.com/ash-r1/type-git/commit/7dd5342ada34c5dc1c4829abd783a61abdedb6be) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now accepts `['--end-of-options']` in `status`, `add` (and `stage`), `commit`, `switch`, `restore`, `branch`, `checkout`, `clone`, `fetch`, `pull`, `push`, `merge`, `rebase`, `reset` and `stash push`, which Git accepts and which were refused as an unknown option. Their option pass consumes the marker and leaves a later `--` to the command's operand phase, so the spelling follows Git's reading of it: `checkout` (the first `--`), `reset` (at operand index 0 or 1) and `stash push` (as the first word) read it as the boundary, written `['--']`; elsewhere Git reads it as an ordinary path, branch, revision or repository word, written `{ operand: '--' }`, and a typed `['--']` there is refused because it would separate nothing. `pull` refuses both, because it forwards the word to `fetch`. An operand starting with `-` may follow the marker; an option tuple may not. `diff` still refuses the marker, because Git's `--no-index` scan reads past it.

## 0.12.2

### Patch Changes

- [#586](https://github.com/ash-r1/type-git/pull/586) [`55712d4`](https://github.com/ash-r1/type-git/commit/55712d43a40fed4475cd4de58684c610a4042d96) Thanks [@ash-r1](https://github.com/ash-r1)! - The `worktree` functions (`worktreeAdd`, `worktreeList`, `worktreeLock`, `worktreeUnlock`, `worktreeMove`, `worktreeRemove`, `worktreePrune`, `worktreeRepair`) accept a bare repository handle in their types, as `git worktree` does and as they already did at run time. `worktreeList()` leaves out the entry Git prints for the bare repository itself, which has no HEAD; its documentation now says so.

## 0.12.1

### Patch Changes

- [#577](https://github.com/ash-r1/type-git/pull/577) [`ad962ad`](https://github.com/ash-r1/type-git/commit/ad962ad0c69b4df8b6f961b9c17ea25c491c8114) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `archive` command now accepts a help word (such as `-h`) after `--remote`, as Git 2.56 does: the help word is sent to the server, which answers with its usage and exits 0. (A `--help` written first, before `--remote`, never reaches the server: Git turns it into `git help`.) Git 2.55 and earlier made the archiver die on that argv, and the strict grammar, pinned to Git 2.56.1, no longer refuses it there.

- [#579](https://github.com/ash-r1/type-git/pull/579) [`0a7f07b`](https://github.com/ash-r1/type-git/commit/0a7f07b25be92f1984caf85ee928427e9eecfba4) Thanks [@ash-r1](https://github.com/ash-r1)! - A bare repository handle opened with `literalPathspecs: true` or an `lfs` mode keeps them, as a
  worktree handle does, so a worktree that `worktreeAdd` creates from it at run time (its type
  takes a worktree handle) reads pathspecs literally and uses that LFS mode.

- [#583](https://github.com/ash-r1/type-git/pull/583) [`e5a6321`](https://github.com/ash-r1/type-git/commit/e5a63210913ea939a093c7d43709d279b170e0b4) Thanks [@ash-r1](https://github.com/ash-r1)! - `GitError.pushRejections()` reads a ref Git itself rejected (`[rejected]`) by the last `->` of the line, so a source revision that holds ` -> <word> (` (for example `:/a -> b (c)`) no longer splits early. Git's own reasons never hold `->`. For a ref the remote rejected, whose reason may hold `->`, the first arrow is still used, and the documentation now says so.

- [#577](https://github.com/ash-r1/type-git/pull/577) [`ad962ad`](https://github.com/ash-r1/type-git/commit/ad962ad0c69b4df8b6f961b9c17ea25c491c8114) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict grammar now records that `stash list` exits with the status of its `log` child, as Git 2.56 does, instead of a boolean status.

- [#575](https://github.com/ash-r1/type-git/pull/575) [`4268558`](https://github.com/ash-r1/type-git/commit/4268558b2d9761d9bc34c48745f99788406903d2) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo(ctx, path, { untrusted: true })` checks the configuration each worktree reads: the
  shared repository configuration with that worktree's own `config.worktree`, not with the
  `config.worktree` of the worktree that was opened. A key such as `branch.<name>.remote`, in the
  shared configuration or in a worktree's file, is refused when it names a remote that worktree
  does not define, even if the opened worktree defines it. Any `remote.<name>.*` key is refused
  when the repository's own configuration does not set `remote.<name>.url`, unless `<name>` is
  itself a network URL (as a filtered fetch from a URL records), and so is any key of
  `[remote ""]`. A directory below `worktrees` that has no `commondir` and is not a Git directory
  is not read as a worktree.

## 0.12.0

### Minor Changes

- [#568](https://github.com/ash-r1/type-git/pull/568) [`cc400c6`](https://github.com/ash-r1/type-git/commit/cc400c664bf76bedc5925026853f97ab45841228) Thanks [@ash-r1](https://github.com/ash-r1)! - `GitArgumentError` now extends `GitError`, with the new kind `InvalidArgument`, so a `catch` that checks `instanceof GitError` also sees arguments refused before the requested command runs. Code that checked `instanceof GitError` first to mean "Git ran and failed" should check `instanceof GitArgumentError` (or `kind === 'InvalidArgument'`) before it, and an exhaustive `switch` on `GitErrorKind` needs the new case.

- [#581](https://github.com/ash-r1/type-git/pull/581) [`7eb2d14`](https://github.com/ash-r1/type-git/commit/7eb2d148a2b321295d6340909df33f671f3ebd40) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `diffEx(repo, target, opts)`, the first of the `Ex` functions: they may run Git more than once and put a result together, while the plain function (`diff()`) runs Git once and returns what it printed. `diffEx()` returns each changed path with its status (renames and copies with the old path and similarity) and its added and deleted line counts (`binary: true` instead for a binary file), from `git diff --name-status -z` and `git diff --numstat -z` with the same selection; `withPatch: true` adds the patch from a third call. The output-format options of `diff()` are refused, since `diffEx()` sets them itself.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - `diff()` returns what the options ask for and nothing else. Without `nameOnly` or `nameStatus` the result is `{ raw }`, Git's output as printed for the options (the patch by default, or the `stat`, `numstat`, ... text); it no longer carries an empty `files` array that looked like "no changes". `nameStatus` gives `{ files }`, and `nameOnly` gives the paths as before. The new types `DiffOutput` and `DiffNameStatus` name the two object forms, and `DiffResult` is now their union. The `additions` and `deletions` fields of `DiffEntry`, which were never set, are removed. For a combined diff (a merge commit against all its parents, such as `<merge>^!`), `nameStatus` throws a `ParseError` that says so only when Git prints a path with one status per parent (`MM`); when no path differs from every parent, Git prints nothing and `files` is empty.

- [#561](https://github.com/ash-r1/type-git/pull/561) [`7d9fd47`](https://github.com/ash-r1/type-git/commit/7d9fd473690e86d85a544b341004530eee70b558) Thanks [@ash-r1](https://github.com/ash-r1)! - Add four more read-only function APIs. `diffNoIndex(ctx, a, b, opts)` compares two files or directories outside any repository (`git diff --no-index`) and returns whether they differ, the files that differ (status, path below the compared directories, modes, renames with `findRenames`) and, with `patch`, the unified patch; a path Git cannot read throws although Git exits 1 there too, and line-ending conversion (`core.autocrlf`) is off. `shortlog(repo, opts)` counts commits per author or committer (`--summary`, with `email`, `numbered`, `committer`, `noMerges`, `since`, `until`, `revs` and `paths`), reading names as UTF-8. `nameRev(repo, commitish, opts)` names a commit by a ref that reaches it (`tags`, `refs`, `exclude`) and returns `undefined` when none does. `cherry(repo, upstream, opts)` lists the commits on `head` and whether the upstream already has an equivalent change.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - `lfsEnv()` leaves `lfsVersion`, `gitVersion` and `endpoint` out when `git lfs env` prints no such line (a repository with no remote prints no endpoint), instead of returning `''`. The three fields are now optional in `LfsEnvInfo`.

- [#581](https://github.com/ash-r1/type-git/pull/581) [`7eb2d14`](https://github.com/ash-r1/type-git/commit/7eb2d148a2b321295d6340909df33f671f3ebd40) Thanks [@ash-r1](https://github.com/ash-r1)! - `mergeEx()` reports the paths left conflicted when a merge succeeds but re-applying its autostash (`autostash: true` or `merge.autostash`) does not. Git exits 0 and keeps the stash entry in that case, so the result used to be a plain success; it now carries the paths in `autostashConflicts`, read with `git diff --name-only --diff-filter=U` after the merge or after `continue`.

- [#574](https://github.com/ash-r1/type-git/pull/574) [`f2a8eb6`](https://github.com/ash-r1/type-git/commit/f2a8eb674206db7765003ddd52c0687a1d52097a) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo`, `openAnyRepo` and `openBareRepo` fall back to `git --git-dir <path>` only when
  `git -C <path>` refuses a bare repository under `safe.bareRepository=explicit` and accepts it once
  that rule is set aside. Any other refusal of the first probe, such as `detected dubious ownership`
  (see `safe.directory`), now fails the open with `Not a git repository: <path> (<fatal: line>)`
  instead of being bypassed by the explicit `--git-dir`. So does a `GIT_DIR` in the environment
  that does not lead to a repository, which `git -C <path>` refuses too. The first probe runs with untranslated
  messages, so the refusal is recognized with `localizedMessages` too. Under `sudo`, Git trusts
  repositories owned by `SUDO_UID`; pass `inheritEnv: { add: ['SUDO_UID'] }` to keep that.
  A `safe.directory` that reaches Git through a variable such as `XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL` or
  `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_<n>`/`GIT_CONFIG_VALUE_<n>` also needs those variables in
  `inheritEnv`, since the default list leaves them out.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - `commit()` and `merge()` run Git once and return what it printed (`{ raw }`, standard output), instead of running more commands to put a result together. `commitEx()` and `mergeEx()` keep the former results: `commitEx()` reads the new commit back (hash, branch, subject, files changed, insertions, deletions), and `mergeEx()` returns `success`, the new `hash`, `fastForward` and, when the merge stops on conflicts, the conflicted paths instead of throwing. `mergeEx()` now tells a fast-forward by whether HEAD moved to the merged commit, so `quiet: true` and a file named `Fast-forward` in the output no longer give the wrong answer.

  A merge that stops on conflicts makes `merge()` throw `GitError` with category `conflict`; a failed command whose stdout says `Automatic merge failed; fix conflicts` (the `resolve` and `octopus` strategies print no `CONFLICT` line) is now classified `conflict` too. `mergeEx()` returns `{ success: false, conflicts }` only for such a conflict: a merge Git refuses to start because the index already holds unresolved entries throws, and the merged commit is read before the merge, so `HEAD@{1}` or `ORIG_HEAD` gives the right `fastForward`. `merge(repo, { continue: true })` runs only `git -c core.editor=: merge --continue`: with `commit.cleanup` set to `whitespace` or `verbatim` the prepared message keeps its comment lines (`mergeEx()` still commits it with `strip`).

  `branchCreate()` no longer takes `setUpstreamTo`, which ran `git branch --set-upstream-to` as a second command; call the new `branchSetUpstream(repo, branch, upstream)` after it. Passing `setUpstreamTo` is refused with `GitArgumentError`.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - The option keys that every call refused are removed from the option types, so they no longer show up in completion: `getUrl` and `symref` (`lsRemote`), `verbose` (`status`), `stat`, `shortstat`, `nameOnly` and `nameStatus` (`log`), `multiple` (`fetch`), `interactive` and `patch` (`add`), `dryRun` and `reeditMessage` (`commit`), `noIndex` (`diff`), `noVerify` (`cherryPick`, `revert`), `interactive` (`rebase`), `porcelain` (`lfsStatus`), `debug` and `nameOnly` (`lfsLsFiles`) and `nameOnly` (`configList`), as well as `include` and `exclude` (`lfsCheckout`), `object`, `top`, `unit` and `pointers` (`lfsMigrateImport`) and `above`, `top`, `unit`, `pointers` and `fixup` (`lfsMigrateExport`), which only other modes support. A caller that still passes one gets `GitArgumentError` as before: an object literal is refused when it compiles, and an option object held in a variable, or one from untyped code, is refused when the call runs (`lfsCheckout` now refuses them also with Git LFS disabled, where it used to ignore them). Use `raw()` for these outputs.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - `submoduleList()` runs `git submodule status` once and returns its lines, and no longer reads `.gitmodules` or the index. Each entry has `state` (`current`, `modified`, `uninitialized` or `conflict`, from the line's first character), `commit` (absent for `conflict`, which Git prints with the null object ID) and `pathAndDescribe`, the rest of the line as Git printed it: the path, followed for a checked-out submodule by ` (<describe>)`. Git prints the path unquoted and a describe name can hold spaces and ` (`, so the two are not split. `path`, `name`, `url` and `branch` are removed from `SubmoduleInfo`. When `git submodule status` fails (for example for a gitlink that `.gitmodules` does not map) it throws instead of returning `[]`.

- [#576](https://github.com/ash-r1/type-git/pull/576) [`4d1aa45`](https://github.com/ash-r1/type-git/commit/4d1aa45500743e74599189585cb280833006b4df) Thanks [@ash-r1](https://github.com/ash-r1)! - `tagShow()` runs Git once (`git for-each-ref` on `refs/tags/<name>`) instead of two calls (`cat-file -t`, then `cat-file tag` or `rev-parse`). It now resolves to `undefined` when the tag does not exist, where it used to throw, and it only reads tags: a name that is not under `refs/tags/` (a branch, `HEAD`, an object ID) resolves to `undefined` instead of being reported as a lightweight tag. A name that cannot be a tag name is refused with `GitArgumentError` before Git runs.

### Patch Changes

- [#561](https://github.com/ash-r1/type-git/pull/561) [`7d9fd47`](https://github.com/ash-r1/type-git/commit/7d9fd473690e86d85a544b341004530eee70b558) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `blame(repo, path, opts)` for `git blame`. It reads `--porcelain` output and returns every line with its commit (author, committer, summary, boundary), its original and final line numbers, the path in that commit (quoted paths are decoded), the previous commit and path Git followed it into, whether it was passed over by an ignored revision or could not be blamed (reported by Git 2.50 and later), and its text, plus the commits in the order they first appear. Options: `rev`, `lines` (`-L`), `ignoreRev`, `ignoreRevsFile` (`false` for `--no-ignore-revs-file`), `detectMoves`, `detectCopies`, `firstParent`, `ignoreWhitespace`, `since`, `root` (`false` for `--no-root`) and `contents`. The path is passed after `--`, so a path starting with `-` is blamed as a path. Names and summaries are read as UTF-8 (`--encoding=UTF-8`) whatever `i18n.logOutputEncoding` says.

- [#565](https://github.com/ash-r1/type-git/pull/565) [`ff21c67`](https://github.com/ash-r1/type-git/commit/ff21c673a5ebc66cfbfed7362987642180ab4bd9) Thanks [@ash-r1](https://github.com/ash-r1)! - `inheritEnv` (context, runner and open options) and the LFS mode (`openRepo(..., { lfs })` and
  `setLfsMode`) are checked when they are given: a value of another shape, such as
  `{ remove: 'NAME' }` or `{ skipSmudge: 'true' }`, is refused with `GitArgumentError` before any
  process starts instead of being read as a default. `pathPrefix` (and the runner's `configOverrides`) must
  be an array of strings and `localizedMessages` a boolean (`null` is still read as unset), so a single string is no longer split into characters. An
  `inheritEnv` object is read for `add` and `remove` whatever its prototype. The arrays and objects are copied, so a later
  change to them has no effect. An `inheritEnv`
  predicate that returns something other than a boolean (such as an async function's Promise, which
  was read as true for every variable) makes the command fail with `GitArgumentError`.

- [#570](https://github.com/ash-r1/type-git/pull/570) [`da7869d`](https://github.com/ash-r1/type-git/commit/da7869d1d966a8335daaef0297ec9b453bd7e40a) Thanks [@ash-r1](https://github.com/ash-r1)! - Display settings no longer change what some functions return:

  - `tagList()` and `branchList()` pass `--no-column`, so `column.ui`, `column.tag` or
    `column.branch` set to `always` no longer joins the names into rows (`branchList()` returned no
    branches then).
  - `commitEx()` (in the `git log` it runs after the commit) and the Git LFS listing pass
    `--no-show-signature`, so `log.showSignature` no longer puts signature check lines into the
    commit `summary` or the listed paths. `commit()` returns Git's output as `{ raw }` and runs no
    `git log`.
  - The listing that checks paths for Git LFS before 3.2 also passes `--root` and
    `log.diffMerges=separate`, so `log.showRoot=false` or `log.diffMerges=off` no longer leaves out
    the paths of the root commit or of a merge.

  `clean()` returns the paths Git C-quotes in its messages, such as a name with a tab, a double quote
  or non-ASCII characters, decoded, whatever `core.quotePath` says. A name that is not valid UTF-8
  is returned as Git's C-quoted text (starting with `"`), so two such names stay apart; a valid name
  that is literally that quoted text cannot be told apart from it. Decoding a C-quoted path (also in
  `status()`) keeps a leading U+FEFF in the name.

- [#561](https://github.com/ash-r1/type-git/pull/561) [`7d9fd47`](https://github.com/ash-r1/type-git/commit/7d9fd473690e86d85a544b341004530eee70b558) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `describe(repo, commitish?, opts)` for `git describe`. It runs Git once with the options given and returns the description as Git prints it (and, for a blob, the path after the first `:`). With `long`, the description is also read apart into the tag (or ref with `all`), the distance, the abbreviated object name and the `dirty` / `broken` state, even when a tag name itself contains `-<n>-g`. Options: `all`, `tags`, `contains`, `abbrev`, `candidates`, `exactMatch`, `long`, `match`, `exclude`, `always`, `firstParent`, `dirty` and `broken`. Combinations Git rejects (a commit with `dirty` or `broken`, `abbrev: 0` with `long`) or ignores (`contains` with `long`, `dirty`, `broken`, `abbrev`, `candidates`, `exactMatch`, `firstParent` or `tags`, and `all` with `match` or `exclude`, which Git before 2.56 ignores there), and marks that could not be read apart from a blob path (or, with `long`, from the object name), are refused before Git runs.

- [#561](https://github.com/ash-r1/type-git/pull/561) [`7d9fd47`](https://github.com/ash-r1/type-git/commit/7d9fd473690e86d85a544b341004530eee70b558) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `grep(repo, patterns, opts)` and `grepFiles(repo, patterns, opts)` for `git grep`. `grep` returns each matching line with its path, line, column and text (or each match with `onlyMatching`), plus the binary files that matched; `grepFiles` lists the files with a match (`-l`) or, with `withoutMatch`, without one (`-L`). With `revs`, each result names its revision and the path in that tree. Options: `revs`, `paths`, `ignoreCase`, `wordRegexp`, `invertMatch`, `patternType`, `allMatch`, `cached`, `untracked`, `excludeStandard`, `recurseSubmodules`, `maxDepth`, `binary`, and for `grep` also `maxCount` and `onlyMatching`. Output is read with `--null`, paths are always from the top of the tree, and the pattern type is always sent, and submodule recursion is always stated, so `grep.fullName`, `grep.patternType`, `submodule.recurse` and color settings do not change the result. Finding nothing returns empty lists. When Git reports that it could not read an object or file, `grep` and `grepFiles` throw instead of returning a partial result or no match.

- [#566](https://github.com/ash-r1/type-git/pull/566) [`60a93b9`](https://github.com/ash-r1/type-git/commit/60a93b92ca58854b7b8f3556ea3ccb0dbcb58d47) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo`, `openBareRepo` and `openAnyRepo` accept `literalPathspecs: true`, which has Git read
  every path argument of the repository's commands literally (`GIT_LITERAL_PATHSPECS=1`), so that
  pathspec magic and wildcards in a path are not interpreted. The README's security model notes that
  path arguments are pathspecs. `checkIgnore`, `stashPush`,
  `lfsPull` and `lfsCheckout` work on such a handle (`stashPush` refuses `pathspecFromFile` there;
  LFS patterns stay git-lfs patterns).

- [#571](https://github.com/ash-r1/type-git/pull/571) [`968f529`](https://github.com/ash-r1/type-git/commit/968f5297e4e9f003f226f0a92e3544afd59bd06f) Thanks [@ash-r1](https://github.com/ash-r1)! - The message, `context.stderr`, `context.workdir`, `context.gitDir` and `context.firstProbe.stderr`
  of a `GitError`, the `stderr` of audit `end` events and the lines passed to `onTrace` replace URL
  user information with `***`, and the value after an `extraHeader` key or a header that curl
  tracing prints; a trace line that echoes a command line keeps only its program and command and
  replaces the rest with `***`. The paths of audit events
  are redacted too, and `isLockConflict()` and `pushRejections()` still read the stderr Git wrote. The message
  taken from standard error skips trace lines and the lines of a value they echo. In the reported argv, every word after
  `bisect run` and `for-each-repo` is replaced, as after `submodule foreach`. `stdout` and the
  results of `raw()` and other commands are unchanged.

- [#561](https://github.com/ash-r1/type-git/pull/561) [`7d9fd47`](https://github.com/ash-r1/type-git/commit/7d9fd473690e86d85a544b341004530eee70b558) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining `git stash` subcommands as functions.

  - `stashShow(repo, opts)` lists the files a stash entry changes, each with its status, paths (old path and similarity for a rename), modes, blobs and added/deleted line counts (`binary` for a binary file). Options: `index`, `includeUntracked`, `onlyUntracked` (Git 2.32+) and `findRenames`. `stash.showIncludeUntracked`, `diff.relative`, `diff.renames`, `diff.ignoreSubmodules` and `submodule.<name>.ignore` do not change the listed files.
  - `stashCreate(repo, opts)` makes a stash commit without storing it or touching the working tree and returns its object name, or `undefined` when Git prints nothing and exits 0. Any other exit throws `GitError` with Git's exit code; a silent exit 1 means only file timestamps changed or, before Git 2.56, that the index could not be locked.
  - `stashStore(repo, commit, opts)` stores such a commit as the newest entry, with an optional `message`.
  - `stashBranch(repo, branch, opts)` creates and checks out a branch at the commit an entry was made on, applies the entry and drops it, with the handle's LFS mode.

- [#567](https://github.com/ash-r1/type-git/pull/567) [`35b581a`](https://github.com/ash-r1/type-git/commit/35b581a58f7cd4dc25d8bbb7d92b95a849c0592e) Thanks [@ash-r1](https://github.com/ash-r1)! - The Node.js adapter reports a child that closes its standard input early as `stdinError: 'ENOTCONN'`
  on macOS, where the write fails with that code, instead of failing the command with `SpawnFailed`.

- [#551](https://github.com/ash-r1/type-git/pull/551) [`41777b0`](https://github.com/ash-r1/type-git/commit/41777b0a57fe6e2f3d5a5a24c313b0dc707ae272) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` checks a value typed as a union of literals member by member in more rules: two terms that may be equal (`bisect start --term-good`/`--term-bad`), and the revision and operand word checks, now refuse the call when any member would be refused. For these word checks, a list with one union word is checked member by member, and unions of whole argument tokens or lists with more than one union word stay runtime checks.

  `merge` now refuses a second `-s` strategy outside the built-in table in the types as well: Git resolves only the first custom strategy (checked on Git 2.56.1), so a second one, even the same name again or one after `--no-strategy`, is not found. A value typed as a union is refused when any member would be that second custom strategy, whichever `-s` comes first. Broad strings stay runtime checks.

  The types treat each union value on its own, as TypeScript does: two values chosen together by one condition (such as `fix ? 'a' : 'b'` and `fix ? 'b' : 'a'`) are checked as if any member of one could meet any member of the other, so such a call can be refused although no actual pair clashes. Widen those values to `string` to leave them to the runtime check. A union word with many thousands of members can reach the compiler's instantiation limit.

- [#573](https://github.com/ash-r1/type-git/pull/573) [`b88de46`](https://github.com/ash-r1/type-git/commit/b88de46222bb5bb1cd45f16df4c16872b7ec50c4) Thanks [@ash-r1](https://github.com/ash-r1)! - `clean()` and `branchList()` read Git's messages untranslated also in a context with
  `localizedMessages: true`. `clean()` read Git's `Removing` / `Would remove` lines, which a
  translation changes, and returned an empty list; `branchList()` reported `gone: false` for a
  branch whose upstream is gone, because `git branch` translates `[gone]`. `stashCreate()` and
  type-git's own Git probes (such as the one behind `depth` validation) also keep Git's messages
  untranslated in such a context. Errors from these calls are therefore reported in English. The
  `localizedMessages` documentation now also names `isLockConflict()` and `pushRejections()` among
  the results read from Git's English messages.

- [#572](https://github.com/ash-r1/type-git/pull/572) [`66efbdc`](https://github.com/ash-r1/type-git/commit/66efbdcc1910877332d9b0ea73bfd5755e4313a4) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo()`, `openBareRepo()` and `openAnyRepo()` with `untrusted: true` are stricter about the
  environment and the submodules they check. They refuse an environment (set on the context or
  the open options, or inherited) that sets a variable `git rev-parse --local-env-vars` lists, such
  as `GIT_DIR`, `GIT_INDEX_FILE` or `GIT_NO_REPLACE_OBJECTS`, other than `GIT_CONFIG_PARAMETERS`,
  `GIT_CONFIG_COUNT` and `GIT_PREFIX`; refuse a worktree path that is not valid UTF-8; and refuse
  a submodule directory whose `.git` entry leads to the Git directory of the repository that
  contains it.

- [#564](https://github.com/ash-r1/type-git/pull/564) [`a0f157e`](https://github.com/ash-r1/type-git/commit/a0f157e3a5c33dc122a2a647aae8815a3f791a25) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo(..., { untrusted: true })` also checks the `config.worktree` file of every worktree and
  the Git directories below `modules` (submodules, checked out or not, also those of linked
  worktrees, with a limit on how many directories the walk lists), refuses a linked worktree whose
  `commondir` names another repository and a submodule path that is not valid UTF-8, and lists submodules the same way when `GIT_LITERAL_PATHSPECS` is set. A file directly below `.git/worktrees` is skipped as Git skips it.

## 0.11.13

### Patch Changes

- [#557](https://github.com/ash-r1/type-git/pull/557) [`9210d0d`](https://github.com/ash-r1/type-git/commit/9210d0d69009abb167e07792503d5ed4cb8b0f72) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now treats the built-in aliases `stage` and `init-db` exactly like `add` and
  `init`, which Git runs with the same functions: they gain the parser exit, `--help-all`, the
  completion helpers and the rules they lacked. `stash show` now accepts `--end-of-options`, which
  Git passes to the revision parser as log does. Note that Git then skips the `stash.showStat` and
  `stash.showPatch` defaults, because any word it passes to the revision parser counts as an
  explicit diff option, so `stash show --end-of-options` prints the patch.

  `stage` and `init-db` are now audited against Git 2.56.1 with the closures of `add` and `init`.

- [#557](https://github.com/ash-r1/type-git/pull/557) [`9210d0d`](https://github.com/ash-r1/type-git/commit/9210d0d69009abb167e07792503d5ed4cb8b0f72) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now refuses, in `log` and `stash show`, a dash word after `--end-of-options` and before `--` that no ref can hold: a word without revision syntax (`:`, `{`, `^`, `~`, `..`) whose name `check_refname_format` refuses (a control character, a space, `\`, `*`, `?`, `[`, `//`, a component starting with `.`, or an end in `/` or `.lock`; a final `.` stays with Git, because `refs/remotes/<word>/HEAD` may hold it). Git 2.56.1 dies on such a word with "option must come before non-option arguments" (or "bad revision" before `--`), even when a hand-written packed-refs entry has that name. `--ignore-missing` still skips it, and dash words a ref may hold stay with Git. Describe-shaped words such as `-x y-1-g<abbrev>` are refused too, as Git 2.56.1 does; an older Git can differ, as the README section on `type-git/strict` on older Git describes.

- [#559](https://github.com/ash-r1/type-git/pull/559) [`5d06ff8`](https://github.com/ash-r1/type-git/commit/5d06ff877a9714c55871b4eef4fce971bf17accf) Thanks [@ash-r1](https://github.com/ash-r1)! - Usability fixes for the function API.

  - `merge(repo, { abort: true })`, `merge(repo, { continue: true })` and `merge(repo, { quit: true })` conclude a merge in progress without a branch argument. The form with a branch keeps working.
  - `log(repo, { paths: [...] })` shows only the commits that change those paths.
  - `status()` refuses an `untracked` or `ignored` value other than the documented ones with a `GitArgumentError`; it used to ignore it.
  - When Git reports a failure only on standard output, as `stashPop` and `stashApply` do for a conflict, the `GitError` message is the `CONFLICT (...)` line instead of `Git exited with code 1`.
  - The strict API explains a string passed where an option tuple or an operand object is expected (`['--max-count', '5']`, `{ operand: 'main' }`) instead of reporting `Expected a string operand without NUL`.
  - `GitError.pushRejections()` lists the refs a failed `push` reports as rejected, with Git's reason (`non-fast-forward`, `fetch first`, `stale info`, `pre-receive hook declined`, ...), and `isPushRejected()` says whether there is one. `category` is unchanged.
  - `pull(repo, { remote, refspec })` takes refspecs as `fetch` and `push` do. `branch` keeps working and cannot be combined with `refspec`.
  - The paths of `MergeResult.conflicts` and `StatusEntry` are documented as relative to the top of the working tree, with `:(top,literal)` to pass them to `add()` from a handle opened in a subdirectory.

- [#557](https://github.com/ash-r1/type-git/pull/557) [`9210d0d`](https://github.com/ash-r1/type-git/commit/9210d0d69009abb167e07792503d5ed4cb8b0f72) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now accepts parse-options' internal `--help-all` in `add`, `rm`, `mv`, `clean`,
  `commit`, `status`, `checkout`, `switch`, `restore`, `reset`, `merge`, `rebase` and `stash` with its
  subcommands. Git prints the full usage for it at its position, also as the first word, and ignores
  the words after it, as it does for `-h`; these scopes refused it as an unknown option.

- [#549](https://github.com/ash-r1/type-git/pull/549) [`c01d915`](https://github.com/ash-r1/type-git/commit/c01d9155e2d9fd00eaed2e6e67c61812b02edf9b) Thanks [@ash-r1](https://github.com/ash-r1)! - Type-checking code that uses the option types is lighter. Mutually exclusive options and
  forbidden combinations are now expanded together instead of one rule at a time, so option types
  such as `PushOpts` and `LfsMigrateImportOpts` produce far fewer intermediate types (about a third
  of the types and half of the memory for a small program on TypeScript 5.9). The accepted and
  refused option objects are unchanged.

- [#560](https://github.com/ash-r1/type-git/pull/560) [`0547061`](https://github.com/ash-r1/type-git/commit/0547061c6c3653c96e42bb8dd8397ff8b75fa7e3) Thanks [@ash-r1](https://github.com/ash-r1)! - `remotePrune()` with `dryRun` now returns the remote-tracking branches that would be pruned; it
  used to return an empty list, because Git words those lines differently. It also reads Git's
  untranslated output, so a translated locale no longer hides the pruned branches.
  `submoduleList()` now reads each submodule's `.gitmodules` entry by its name, so the `url` and
  `branch` of a submodule whose name differs from its path are no longer empty, and `name` is the
  submodule's name instead of its path. An aborted `submoduleList()` now reports the abort instead of
  returning an empty list.
  `submoduleList()` also reads a submodule path that contains ` (...)`, or whose commit is described
  by a tag name with spaces, and `remoteList()` reads the
  fetch URL of a promisor remote, whose fetch line ends in its filter (such as ` [blob:none]`).
  When `.gitmodules` names one path in two sections, the section that sets it last is used, as in
  Git.
  Like Git, it ignores a `.gitmodules` section whose name has a `..` component and a path or URL
  that starts with `-`.
  `submoduleList()` throws a `ParseError` instead of dropping entries when the index changes while
  it reads the list.

- [#546](https://github.com/ash-r1/type-git/pull/546) [`a46e9a6`](https://github.com/ash-r1/type-git/commit/a46e9a675cc2a71f09d1369505d8d74511da0d6a) Thanks [@ash-r1](https://github.com/ash-r1)! - `GitError.context.argv`, `GitError.context.firstProbe.argv` and the `argv` of audit events replace credentials with `***`; the argv passed to Git is unchanged. A URL hides everything from `://` to the last `@` of the word (`https://user:token@host/...` becomes `https://***@host/...`), which can be more than the credentials. An `http.extraHeader` or `http.<url>.extraHeader` assignment hides its value, whatever option precedes it, and a word that holds white space before its last `extraheader` (a shell command passed as one word, as `submodule foreach` takes it) is replaced as a whole. In a `git config` call, every word after its first operand (the key, a name pattern, or an option argument such as a `--file` path) is replaced, as are `--value` and `--default` values. Every word after `git submodule foreach` is replaced. A `credential.<url>.<name>=` word with an `@` after the URL is replaced after `credential.`. The message of a `GitArgumentError` has URL user information replaced, and a refused config key quoted in it has its header value replaced. Git's own output (`stderr`, `stdout`, `onTrace` lines), secrets in a URL query string with no `@` after them, proxy credentials written without a scheme, inline `credential.helper` scripts and a password given to `send-email --smtp-pass` are reported as they are.

## 0.11.12

### Patch Changes

- [#554](https://github.com/ash-r1/type-git/pull/554) [`fd407f3`](https://github.com/ash-r1/type-git/commit/fd407f379a7780bb6586f21973854c46fe281dd5) Thanks [@ash-r1](https://github.com/ash-r1)! - On a `BareRepo`, `diff()` and `hasDiff()` accept `M^@`, a merge's two parents, as a two-commit
  target. `branchDelete()` on a `BareRepo` reports an aborted run as the abort instead of refusing
  the name, and reports a failed branch listing as a `GitError` instead of guessing.
  It also compares branch names exactly as Git prints them, so a name that ends in Unicode
  whitespace (such as U+3000) is no longer mistaken for another branch when it checks whether HEAD
  points to the branch.

- [#556](https://github.com/ash-r1/type-git/pull/556) [`a01345e`](https://github.com/ash-r1/type-git/commit/a01345e840675bb7eef0aafaf8e2fd7da5bf0b26) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix function API defects found in a review.

  - `merge(repo, '', { continue: true })` and `rebase(repo, { continue: true })` no longer stop at an editor that cannot start without a terminal: Git commits the message it prepared, as if saved unchanged (the rebase apply backend commits it unchanged). For a merge with `commit.cleanup` set to `whitespace` or `verbatim`, the commit uses `strip` so that Git's comment lines are not kept. A `GIT_EDITOR` passed in the context's `env` still runs; `core.editor`, `VISUAL` and `EDITOR` are not used.
  - A conflict reported by `rebase` (and `cherryPick` and `revert`), which Git prints on standard output, now gives `GitError.category` `conflict` instead of `unknown`.
  - `show()` passes `--no-color`, so `color.ui=always` in the user's configuration no longer puts escape codes in the result.
  - `branchList` with both `all` and `remotes` lists local and remote branches; it used to list only the remote ones.
  - Error messages name the functions (`branchList: ...`, `lfsPush: ...`) instead of method names from before the function API (`branch.list: ...`).

- [#554](https://github.com/ash-r1/type-git/pull/554) [`fd407f3`](https://github.com/ash-r1/type-git/commit/fd407f379a7780bb6586f21973854c46fe281dd5) Thanks [@ash-r1](https://github.com/ash-r1)! - `showRef()` no longer throws in a repository whose alternates entry points at a directory that is
  gone (as left by a `--reference` clone whose reference was removed). Git lists the refs and only
  warns about the entry; the warning is now ignored, as `mergeBase()` already did.

- [#552](https://github.com/ash-r1/type-git/pull/552) [`a45e687`](https://github.com/ash-r1/type-git/commit/a45e6870c5e42d3498cf1cf57a9d3909a3118e38) Thanks [@ash-r1](https://github.com/ash-r1)! - Type-checking a project that imports `type-git/strict` is lighter when `skipLibCheck` is off. The
  declaration check no longer has to prove that every derived option spec satisfies the option spec
  type (about 12.6 s and 1.5 GB down to 8.5 s and 1.1 GB for a small program on TypeScript 5.9).
  What `command()` accepts and refuses is unchanged.

- [#554](https://github.com/ash-r1/type-git/pull/554) [`fd407f3`](https://github.com/ash-r1/type-git/commit/fd407f379a7780bb6586f21973854c46fe281dd5) Thanks [@ash-r1](https://github.com/ash-r1)! - Functions that return a ref name, path or URL from Git's output no longer trim whitespace that
  belongs to the value; only the line end is removed. A branch or tag name may end (or begin) in
  Unicode whitespace such as U+3000, and a path or URL may end in spaces. This affects
  `branchCurrent()`, `symbolicRef()`, `revParse()`, `remoteGetUrl()`, `remoteList()`,
  `remotePrune()`, `tagList()`, `clean()`, `submoduleList()` and the path fields of `lfsEnv()`.
  `lfsEnv()` now also reads the indented `SSH=` line under the default endpoint into `sshEndpoint`,
  which it always left unset. Names that hold U+2028 or U+2029 are no longer cut or dropped either.

## 0.11.11

### Patch Changes

- [#541](https://github.com/ash-r1/type-git/pull/541) [`f67a2b6`](https://github.com/ash-r1/type-git/commit/f67a2b64b67e941146b1ed9a45d4b6ee13a9f019) Thanks [@ash-r1](https://github.com/ash-r1)! - Documentation: the README and the documentation site now show the common add, commit, switch,
  push, pull, stash and merge workflows (including merge and `stash pop` conflicts), the rules for
  writing `type-git/strict` argument lists, that `GitArgumentError` does not extend `GitError`, and
  the effect of `skipLibCheck` on type-check time. Stale statements are corrected: a credential
  example used the removed `git.open()`, the `switch` JSDoc example used `git.switchBranch`, the
  README named 0.8 as the current release line and said macOS was not in CI, and the installation
  page asked for Deno 1.40.

- [#545](https://github.com/ash-r1/type-git/pull/545) [`2265b87`](https://github.com/ash-r1/type-git/commit/2265b87dbcecd1c82d03176b8c3db54ef51ce2c5) Thanks [@ash-r1](https://github.com/ash-r1)! - `openRepo`, `openBareRepo` and `openAnyRepo` refuse an `untrusted` value that is not a boolean with `GitArgumentError`, before any process starts, instead of opening the repository without the untrusted checks. With `untrusted: true` they also refuse (`UnsafeRepoConfig`) a repository, or a populated submodule, when the `rebase-merge`, `rebase-apply` or `sequencer` directory of it or of one of its linked worktrees is not empty. Remove that directory to open it again. A Git directory path or linked worktree name that contains U+FFFD (as one that is not valid UTF-8 reads), and a Git directory that the file system adapter cannot read, are refused too.

## 0.11.10

### Patch Changes

- [#542](https://github.com/ash-r1/type-git/pull/542) [`d77d466`](https://github.com/ash-r1/type-git/commit/d77d4669e009cd2ea9b17ed93e17edce68717237) Thanks [@ash-r1](https://github.com/ash-r1)! - On Windows, the Node and Bun adapters resolve a program given by name only (such as the default `git`) against the `PATH` of the child environment before spawning it, and pass the absolute path to the spawn. The working directory, which is the repository directory for most repository commands, is no longer searched: relative `PATH` entries, quoted ones included, resolve against the host process's current directory. A name not found on `PATH` fails with `ENOENT` (`SpawnFailed`). `PATH` entries are split and unquoted as libuv does, except that an entry left empty by its quotes is skipped. The Bun adapter also passes one key of each case-insensitive group of environment variables on Windows (the one Node passes), and the Node adapter's `spawnStreaming` reports a program it cannot find through `wait()`. The Deno adapter already looked names up on `PATH` only and is unchanged, as are other platforms and program paths that contain a directory.

## 0.11.9

### Patch Changes

- [#530](https://github.com/ash-r1/type-git/pull/530) [`4bb7ad5`](https://github.com/ash-r1/type-git/commit/4bb7ad585d0de7147db2e81764723960c8907d48) Thanks [@ash-r1](https://github.com/ash-r1)! - `log()`, `show()`, `branchList()`, `branchCurrent()`, `branchCreate()`, `branchDelete()`,
  `branchRename()`, `tagList()`, `tagCreate()`, `tagDelete()`, `tagShow()`, `revListCount()`,
  `symbolicRef()`, `refExists()` and `isAncestor()` now accept a `BareRepo` as well as a
  `WorktreeRepo`, since Git runs them without a work tree. `diff()` and `hasDiff()` accept a
  `BareRepo` for two commits (`'A..B'`, `'A...B'`, `'R^!'`, `'R^-<n>'`) or with `staged` and one
  revision; a single revision without `staged`, no target, or `mergeBase` without `staged` is a type
  error there (and a `GitArgumentError` for a target that is not a literal), because Git would
  compare with the missing work tree. A `Repo` handle of either kind takes the same forms. With `staged`, two commits are a type error (and a
  `GitArgumentError` for a target that is not a literal), as Git refuses them with its usage.
  On a `BareRepo`, `branchDelete()` refuses the branch that `HEAD` points to, also through any link of
  HEAD's symbolic-ref chain or a name such as `topic@{u}` that expands to it, which Git would delete there (even with `-d`) and leave
  `HEAD` unborn.

- [#534](https://github.com/ash-r1/type-git/pull/534) [`ce67bbb`](https://github.com/ash-r1/type-git/commit/ce67bbb9540293294b0239aa3f5c43172169293f) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `branch` grammar now refuses `--forked`, `--delete-merged` and `--set-upstream-to` values that no ref can name, such as an empty value, `a..b` or `x.lock` (and, for `--set-upstream-to`, revisions such as `main~1`); Git 2.56 refuses them whatever the repository holds, `--forked` while parsing and the others after it, so a help word still wins where Git lets it. With this check `branch` is fully audited against Git 2.56.1. The strict `worktree add` grammar likewise refuses an empty commit-ish, which never resolves. Refusals and behavior that the audit leaves to Git for `mv`, `apply`, `config edit`, `worktree add` and `maintenance run` now have Git 2.56.1 witnesses that run the same argv in two prepared states and reach different outcomes.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - Record the `commit-tree` audit against Git 2.56.1: every refusal site of `builtin/commit-tree.c`
  is classified, and a native corpus of 557 outcomes confirms that the strict grammar accepts
  exactly what Git accepts from argv. Object names, message files and signing are left to Git.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - `command(repo, 'hash-object', ...)` now refuses a `-t` value other than `blob`, `tree`, `commit`
  or `tag` when a file or `--stdin` is hashed, as Git does. The `hash-object` audit against Git
  2.56.1 classifies every refusal site of `builtin/hash-object.c`, and a native corpus of 730
  outcomes confirms the strict grammar; missing files and content that fails the type's format
  check are left to Git.

- [#535](https://github.com/ash-r1/type-git/pull/535) [`702dc2d`](https://github.com/ash-r1/type-git/commit/702dc2d52ab83c125805aecdb6166db55ae38b6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `GitError.isLockConflict()`. It returns `true` when Git failed because a lock file it needs already exists: `Unable to create '<path>.lock': File exists.` (the index, refs, `packed-refs`, `shallow` and the other files Git locks the same way, also after `cannot lock ref '<ref>': `), `could not lock config file <file>: File exists`, `could not lock '<file>': File exists` (cherry-pick, revert and rebase), and the reftable backend's `cannot lock references`. Only lines that start with Git's own `fatal:` / `error:` count, so a lock in the remote repository that Git relays as `remote: error: ...` does not. `category` is unchanged.

  `isRetryable()` stays `false` for these errors. The lock may belong to a Git process that will release it, but it may also have been left by an aborted or crashed Git (on Windows an abort always force-terminates Git), and then no retry succeeds until it is removed; Git already waits a little for some locks itself. docs/adapters.md now has a "Lock files left by an abort" section on which locks an abort can leave and how to recover.

- [#533](https://github.com/ash-r1/type-git/pull/533) [`edaa821`](https://github.com/ash-r1/type-git/commit/edaa821f3b040edcfce2795a702b1ddceb579667) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the merge-base modes to `type-git/plumbing`. `mergeBase` returns the best common ancestor of two or more commits, or all of them with `all` (`--all`). `mergeBaseOctopus` (`--octopus`), `mergeBaseIndependent` (`--independent`) and `mergeBaseForkPoint` (`--fork-point`) cover the other modes. The list modes return an empty array when there is no answer, and `mergeBaseForkPoint` returns `undefined` when Git finds no fork point.

- [#540](https://github.com/ash-r1/type-git/pull/540) [`a0da027`](https://github.com/ash-r1/type-git/commit/a0da02794cda1fa4d6a78f8c7f0c272c3ba25286) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject values that are not strings where a string is expected. The operand checks of the convenience APIs (remotes, URLs, refs, revisions, refspecs, tag and branch names, LFS object IDs and the like) and every argv word passed to the Git process, including `raw()`, now throw `GitArgumentError` for an array, a number, `null`, a `String` object or any other non-string value, instead of converting it to text. A list option given as a single string is also refused instead of being read character by character.

  List checks (`checkedOperands`, LFS object IDs and path lists) now check and return one copy of the caller's array, so the strings passed to Git are the strings that were checked. `lfs.push` with `stdin` checks the same ref it writes to stdin.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - `command(repo, 'read-tree', ...)` now checks the `--recurse-submodules` value as a Git boolean, as
  Git does while it parses the options, and refuses a nonempty `--prefix` together with
  `--debug-unpack`, which makes Git 2.55.0 through 2.56.1 crash and leave `index.lock` behind. The
  `read-tree` audit against Git 2.56.1 classifies every refusal site of `builtin/read-tree.c`, and a
  native corpus of 960 outcomes confirms the strict grammar; tree objects and the index state are
  left to Git.

- [#533](https://github.com/ash-r1/type-git/pull/533) [`edaa821`](https://github.com/ash-r1/type-git/commit/edaa821f3b040edcfce2795a702b1ddceb579667) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining ref plumbing operations to `type-git/plumbing`. `symbolicRef` accepts `short` (`--short`) and `recurse` (`false` sends `--no-recurse`, Git 2.39+) when reading, and `reason` (`-m`, an empty reason is refused as Git refuses it) when setting. The new `symbolicRefDelete` deletes a symbolic ref (`--delete`). The new `showRef` lists refs as `{ name, hash, peeled? }`, with `branches`, `tags`, `head`, `dereference` and `patterns`, and returns an empty array when nothing matches. When setting, `symbolicRef` now refuses a name that Git 2.56 refuses to write (anything but a `HEAD`-like name of capitals and `_` other than `FETCH_HEAD`, `MERGE_HEAD` and Git state files such as `CONFIG` or `BISECT_LOG`, or a valid ref name below `refs/`), because older Git writes such names as files, even outside the repository, and a target that is not a valid ref name, which Git before 2.43 writes as is. The merge-base list modes throw when Git reports an error on stderr (`mergeBaseIndependent` also when Git before 2.56 still exits 0); `mergeBaseForkPoint` skips reflog entries whose commit is gone, as Git does. On Git before 2.43, which reports every broken ref on stderr, also ones the options leave out, `showRef` throws only for a broken ref the options select, as newer Git does.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - `command(repo, 'update-index', ...)` now checks `--cacheinfo` as Git reads it: one
  `<mode>,<object>,<path>` word, or else three words (a mode, an object ID and a path, the last two
  written as operands, which Git reads raw, so they may start with a dash), and refuses the entry
  paths that Git refuses whatever the settings (empty, `.`, `..` and `.git` components, and
  `.gitmodules` for a symbolic link); a malformed form is refused before Git runs. `--help-all` and
  the completion helpers are accepted, and `-h` after other words exits at its position as in Git,
  so later checks no longer refuse it. The `update-index` audit against Git 2.56.1 classifies every
  refusal site of `builtin/update-index.c`, and a native corpus of 1,030 outcomes confirms the
  strict grammar; paths, index entries, stdin input and the NTFS and HFS path checks are left to
  Git.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - `command(repo, 'update-ref', ...)` now refuses the ref names that Git refuses before it touches a
  ref: the pseudorefs `FETCH_HEAD` and `MERGE_HEAD`, a name that fails `check_refname_format` for
  an update, and, for a delete or an update to the null object ID, a name that is not safe (such as
  a lower-case one-level name). An empty new value is refused too. The `update-ref` audit against
  Git 2.56.1 classifies every refusal site of `builtin/update-ref.c`, and a native corpus of 819
  outcomes confirms the strict grammar; object names, ref locks and the `--stdin` protocol are left
  to Git.

- [#531](https://github.com/ash-r1/type-git/pull/531) [`4d266fd`](https://github.com/ash-r1/type-git/commit/4d266fd095b8768dc1be1f6ae5b7528db1dc5a5d) Thanks [@ash-r1](https://github.com/ash-r1)! - Record the `write-tree` audit against Git 2.56.1: every refusal site of `builtin/write-tree.c` is
  classified, and a native corpus of 229 outcomes confirms that the strict grammar accepts exactly
  what Git accepts from argv. A `--prefix` that names no directory of the index is left to Git.

## 0.11.8

### Patch Changes

- [#527](https://github.com/ash-r1/type-git/pull/527) [`15a0763`](https://github.com/ash-r1/type-git/commit/15a0763c96d37d73f3cbe8f3b4171b59de413f5b) Thanks [@ash-r1](https://github.com/ash-r1)! - `clone`, `fetch`, `cherryPick`, `revert`, `branchCreate`, `lfsLsFiles`, `init` and `openRepo` (with `openBareRepo` and `openAnyRepo`) read their options once, copying array and `Date` values too and keeping options inherited from a prototype (such as getters of a class instance). Before, they validated the options and read them again after an `await`, so a caller that changed the options object (or one of its arrays) before the returned promise settled could:

  - pass an unchecked value to Git, such as `mainline: 0`, a negative `depth` or a `serverOption` with a line feed;
  - change the kind of repository that `clone` or `init` returned;
  - make `branchCreate` run `--set-upstream-to` without its checks;
  - turn off the `untrusted` checks of `openRepo` after the call.

- [#528](https://github.com/ash-r1/type-git/pull/528) [`9df0fea`](https://github.com/ash-r1/type-git/commit/9df0fea202cbd89d3396edb047b4fdefa0f6773c) Thanks [@ash-r1](https://github.com/ash-r1)! - `push()` now refuses a `forceWithLease` whose `refname` is not a valid ref name (for example `''`, `a..b` or `main~1`) with `GitArgumentError`, before running Git. Git 2.98 refuses such a lease itself; earlier releases silently ignore it, so the push is not forced and fails as non-fast-forward instead of reporting the bad name.

## 0.11.7

### Patch Changes

- [#524](https://github.com/ash-r1/type-git/pull/524) [`7872c4a`](https://github.com/ash-r1/type-git/commit/7872c4a52978c5fa2b4973c66c84d9953c0c4c78) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining submodule options. `submoduleUpdate` accepts `requireInit` (`--require-init`, implies `init`, and also satisfies the `init` requirement of `filter`), `depth` (`--depth`, at least 1), `jobs` (`--jobs`, at least 1, as Git aborts on 0), `dissociate` (`--dissociate`) and `refFormat` (`--ref-format`, Git 2.47+). `submoduleAdd` accepts `dissociate` and `refFormat` (other values are refused before Git runs). `submoduleStatus` accepts `cached` (`--cached`). `submoduleSummary` accepts `cached` (`--cached`; combining it with `files` is refused before Git runs, as Git refuses it) and `forStatus` (`--for-status`). `submoduleAbsorbGitDirs` accepts `paths` to absorb only the named submodules.

## 0.11.6

### Patch Changes

- [#522](https://github.com/ash-r1/type-git/pull/522) [`6fc43b0`](https://github.com/ash-r1/type-git/commit/6fc43b0d91bd97f9c1d319f6adbab4537e42125a) Thanks [@ash-r1](https://github.com/ash-r1)! - `bisect start` no longer refuses a `--reset-when-found` value that follows an operand when no `--`
  is given. Git then parses that word as an option only when every earlier operand names a commit;
  otherwise it is a pathspec, so the typed API leaves the value to Git. Before the first operand, or
  anywhere when a `--` follows, the value is still checked to be `original` or `found`. The value type
  of `--reset-when-found` in `GitCommandArgument` widens from `'original' | 'found'` to `string`; the
  checked argument types still refuse other values where Git always does.

- [#522](https://github.com/ash-r1/type-git/pull/522) [`6fc43b0`](https://github.com/ash-r1/type-git/commit/6fc43b0d91bd97f9c1d319f6adbab4537e42125a) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit the parent scopes of `notes`, `maintenance`, `sparse-checkout` and `bisect` against Git
  2.56.1. These roots now dispatch a registered subcommand to its own grammar, like `worktree` and
  `remote`, so every word after the subcommand (for example after `maintenance run`,
  `maintenance start`, `sparse-checkout set`, `notes add` or `bisect start`) is checked by that
  subcommand: options are typed tuples, and a literal operand that Git would read as an option
  (such as `{ operand: '--task=gc' }`) is now refused. A help word after the subcommand is accepted,
  `--git-completion-helper` is accepted as a single word, and `notes --ref <ref>` may precede a
  subcommand. A word after `--` is never dispatched, as in Git: it is refused as an unknown
  subcommand (this also fixes `remote -- <subcommand>`, which was accepted). `maintenance` and
  `sparse-checkout` require a subcommand, `notes` without one accepts no operand, and `bisect`
  refuses `help` and any first word that `bisect start` could never record as a term (an invalid
  term name, or a subcommand name after `--`); other `bisect` words stay accepted as terms.

- [#522](https://github.com/ash-r1/type-git/pull/522) [`6fc43b0`](https://github.com/ash-r1/type-git/commit/6fc43b0d91bd97f9c1d319f6adbab4537e42125a) Thanks [@ash-r1](https://github.com/ash-r1)! - `command(repo, 'reflog show', …)` and `command(repo, 'reflog', …)` without a subcommand now check
  the same argument rules as `git log`, which Git runs for them with the reflog walk in effect.
  `--follow` without exactly one path, `--quiet` or `-q` with `--name-only`, `--name-status` or
  `--check`, `--find-object` with `--pickaxe-regex` or `-i`, an empty revision word, a bare `^`, an
  option after `..`, an empty path and a negative final `--max-count-oldest` (which crashes the
  reflog walk) are refused before Git runs. As for `git log`, a `--` operand after
  `--end-of-options` is refused in favor of the `['--']` separator token. `-L`, `--no-patch`, `-s`,
  `--quiet`, `--no-quiet` and `--ignore-missing` now carry the same effects as for `git log`. Both
  scopes are now audited against Git 2.56.1.

  With a reflog walk (`reflog show`, `reflog`, or `-g`/`--walk-reflogs`), `--merge` is now refused
  for these scopes and for `log`, `show`, `whatchanged` and `rev-list`, and `-L` with `--parents` for
  all but `rev-list`: both always limit the walk, which Git cannot combine with the reflog walk.

## 0.11.5

### Patch Changes

- [#515](https://github.com/ash-r1/type-git/pull/515) [`eeba964`](https://github.com/ash-r1/type-git/commit/eeba96440ee7ba018eb7f033d026f6152ac7bb4f) Thanks [@ash-r1](https://github.com/ash-r1)! - Model the Git 2.56 mode rules of `add` and `branch` in the strict grammar. `add` refuses any two of
  `-u`/`--update`, a final explicit `-A`/`--all` and `--resolved`, as Git 2.56 does. `branch` counts
  `--delete-merged` as an action of its own and treats `--forked` as a listing filter, so either
  combined with another action is refused and neither is mistaken for branch creation;
  `--delete-merged` takes any number of name patterns, `--forked` repeats, and `--dry-run` requires
  `--delete-merged`; an empty list for `--forked` or `--delete-merged` counts as not given. `add` is audited against Git 2.56.1 again; `branch` is audited except for an
  empty `--delete-merged` value, which Git refuses after parsing and the strict grammar does not
  refuse yet.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `apply` against Git 2.56.1 again. Its option table is unchanged; the one new refusal, a
  binary hunk too large to apply, depends on the patch text and is left to Git. The native apply
  corpus runs on Git 2.56.1 and counts a usage printed with exit 0 as a help exit, as Git 2.56
  does.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `config` and `config edit` against Git 2.56.1 again. Their option tables are unchanged.
  From Git 2.56 a failing editor makes `config edit` and `config --edit` exit 255 instead of 0;
  the editor comes from the environment, so this is left to Git. The native config corpus runs on
  Git 2.56.1.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `diff` against Git 2.56.1 again. Its native corpora now run on Git 2.56.1 and record that
  `--graph-indent` and `--no-graph-indent` require `--graph`, which the strict grammar already
  refuses. The new refusal for a commit whose tree cannot be read is left to Git, like the other
  object-kind refusals.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `gc`, `maintenance run` and `maintenance is-needed` against Git 2.56.1 again. Their option
  tables and task names are unchanged. Git 2.56 runs the repack and prune of `gc` through the
  object database, and under `maintenance run --auto` runs the pre-auto-gc hook once before the
  first task that needs work; both depend on the repository and are left to Git. The native gc
  and maintenance corpora run on Git 2.56.1 and count a usage printed with exit 0 as a help exit.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Record the `log`/`show` option corpus and the `worktree` parser corpus on the baseline Git
  (2.56.1). The `log`/`show` corpus now covers `--graph-indent` and `--no-graph-indent`, which
  require `--graph`; the `worktree` corpus picks up the help probes that Git 2.56 answers with exit
  status 0. The strict grammar already matched both.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `mv` against Git 2.56.1 again. Git 2.56 refuses a destination below a symbolic link, or
  one whose parent directory is missing or not a directory, before it moves anything. These
  refusals depend on the work tree, so they are left to Git; the native path-command corpus now
  covers the missing and non-directory parents and runs on Git 2.56.1.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `push` against Git 2.56.1 again. Git 2.56 refuses a repository word such as `origin/main`
  that looks like `<remote>/<ref>` for a configured remote, unless it is an existing path or the
  `pushRepoLooksLikeRef` advice is off. That refusal depends on configuration and the file system,
  so it is left to Git; the native push corpus now covers it and runs on Git 2.56.1.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `submodule update` against Git 2.56.1 again. Git 2.56 lets the helper accept `-i`, so
  `git submodule update -i` now works like `--init`. The strict runner already probes the
  installed helper and accepts `-i` when it does; the native submodule corpus now runs on Git
  2.56.1 with that helper.

- [#520](https://github.com/ash-r1/type-git/pull/520) [`b7098fa`](https://github.com/ash-r1/type-git/commit/b7098fadafa303cdb63ff9917d266705c2dfea6e) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `worktree add` against Git 2.56.1 again. Git 2.56 no longer replaces a `-b` or `-B` name
  with a guessed remote-tracking branch when the commit-ish does not resolve; it refuses the
  commit-ish instead. The strict grammar already refused an invalid `-b`/`-B` name together with
  a commit-ish, and that rule is now Git's own rather than a type-git restriction. Git 2.56 also
  refuses a commit-ish or path-derived name that matches remote-tracking branches of several
  remotes, and a path whose last component is empty; both depend on the repository or the file
  system and are left to Git. The native worktree corpus runs on Git 2.56.1.

## 0.11.4

### Patch Changes

- [#513](https://github.com/ash-r1/type-git/pull/513) [`76fe201`](https://github.com/ash-r1/type-git/commit/76fe2014a5dcea25cef7667b8f9957dd923a27b2) Thanks [@ash-r1](https://github.com/ash-r1)! - Re-audit `stash` and its subcommands, `rev-list` and the bisect subcommands against Git 2.56.1.
  `rev-list --missing-only` is typed: it requires `--missing=print` or `--missing=print-info`, it
  cannot be combined with `--count` or `--disk-usage`, and a detached option value spelled
  `--missing-only` (which Git's raw pre-scan reads as the option) is refused. `bisect start` types
  `--reset-when-found[=original|found]` and refuses it with `--no-checkout`; `bisect run` refuses a
  leading `--reset-when-found=<where>` with another value, and a leading `--reset-when-found` with no
  command after it. The stash changes of Git 2.56 only change exit statuses (a failed named
  subcommand exits 128 and 1 means only an apply conflict, while the implicit push without a
  subcommand word still exits 1 on failure; `-h` exits 0), so its argv rules are unchanged.

- [#518](https://github.com/ash-r1/type-git/pull/518) [`fae79ad`](https://github.com/ash-r1/type-git/commit/fae79ad459ed91c07a6122bdc6d572fcccc50dfa) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining worktree and init options. `worktreeAdd` takes `forceBranch` (`-B`, create or reset the branch; refused with `branch` or `detach`), `lockReason` (`--reason`, Git 2.33+, requires `lock: true`), `guessRemote` (`--[no-]guess-remote`) and `relativePaths` (`--[no-]relative-paths`, Git 2.48+); `worktreeMove` and `worktreeRepair` take `relativePaths`; and `init` takes `refFormat` (`--ref-format`, `files` or `reftable`, Git 2.45+).

## 0.11.3

### Patch Changes

- [#508](https://github.com/ash-r1/type-git/pull/508) [`3020145`](https://github.com/ash-r1/type-git/commit/302014579c60a5f2b27822e4ede5f1f44605e3bd) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining sequencer and merge options. `cherryPick`, `revert` and `rebase` take `quit: true` (`--quit`), which is refused together with another control mode or an option Git rejects with it; `cherryPick` takes `keepRedundantCommits`; `rebase` takes `trailer` (one or more `--trailer`, Git 2.54+, merge backend only; empty or multi-line trailers are refused); `merge` takes `file` (`--file`, message from a file); and `stashApply` takes `labelOurs`, `labelTheirs` and `labelBase` for the conflict markers (Git 2.55+), refusing labels with a line break.

- [#516](https://github.com/ash-r1/type-git/pull/516) [`7d87208`](https://github.com/ash-r1/type-git/commit/7d87208da9dfd395cd70701c818be1031bff5cf9) Thanks [@ash-r1](https://github.com/ash-r1)! - Build type-git with TypeScript 7. The published JavaScript is unchanged, and the declaration files
  differ only in quote style (some string literal types are printed with single quotes), so consumers
  on earlier TypeScript versions keep the same types.

- [#514](https://github.com/ash-r1/type-git/pull/514) [`fb41e9a`](https://github.com/ash-r1/type-git/commit/fb41e9a24bb7f8c32fae0ae0b723ebe68d3b871d) Thanks [@ash-r1](https://github.com/ash-r1)! - Report an absolute path that is a file as `NonZeroExit` (`Not a git repository: <path> (cannot change to '<path>': ...)`) on Windows too, where opening used to throw `SpawnFailed`. When the working directory fails to start but the path exists, `openRepo`, `openBareRepo` and `openAnyRepo` now let Git's own `-C` decide. Document why aborts keep `SIGTERM` and never escalate to `SIGKILL` (Git removes its lock files on `SIGTERM` only).

## 0.11.2

### Patch Changes

- [#509](https://github.com/ash-r1/type-git/pull/509) [`7d36ce4`](https://github.com/ash-r1/type-git/commit/7d36ce44086fe9318c3e4972ddcd9ac8809000dc) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse empty file names that Git can never use. The shared diff option `--output` opens its file while options are parsed, so `command()` now refuses an empty `--output` in every command that reaches it (diff, the plumbing diffs, log, show, format-patch, rev-list, shortlog, range-diff, blame, cherry-pick, revert, difftool and others), following each command's `-h` ordering. `clone` refuses an empty `--reference` (unless a later `--no-reference` clears it) and an empty `--separate-git-dir`, and `git.clone()` refuses an empty `reference` or `separateGitDir`.

- [#499](https://github.com/ash-r1/type-git/pull/499) [`4e90f3f`](https://github.com/ash-r1/type-git/commit/4e90f3f958d3692548d6f8843ad051daa714cc42) Thanks [@ash-r1](https://github.com/ash-r1)! - Move the audit baseline from Git 2.55.0 to Git 2.56.1. The strict option grammar now follows the
  Git 2.56.1 option tables: `add --resolved`, `branch --delete-merged`, `--dry-run` and `--forked`,
  `repack --drop-filtered` and `--dry-run`, `replay --linearize`, `imap-send --draft`, the short
  `-i` of `submodule--helper update` and the new `refs create`, `refs delete`, `refs update`,
  `refs rename` and `history drop` subcommands are typed (`history drop` also through the
  `history` root; the `refs` operations check their operand count and refuse an empty final
  `--message`), the revision options `--graph-indent` and `--no-graph-indent` are typed and
  require `--graph` as in Git, and abbreviated long options that Git 2.56 finds ambiguous (for
  example `branch --del`) are refused. A `rev-list` path after `--` spelled `--missing-only`, which
  the Git 2.56 raw pre-scan reads as the option, is refused like the other pre-scan words.

  Scopes whose audited Git code did not change, or changed only by refactoring, keep their audit;
  33 scopes that Git 2.56 changed (`add`, `diff`, `branch`, `push`, `mv`, `apply`, `config`,
  `config edit`, `worktree add`, `stash` and five of its subcommands, `submodule update`, `gc`,
  `maintenance run`, `maintenance is-needed`, `rev-list` and the bisect subcommands) are listed as
  being re-audited. Until then the new `branch` modes and `add --resolved` follow only the option
  table (an empty `--forked` value is refused): their mode and conflict rules are not modeled yet.

## 0.11.1

### Patch Changes

- [#507](https://github.com/ash-r1/type-git/pull/507) [`ff3f1a8`](https://github.com/ash-r1/type-git/commit/ff3f1a803c6f99612de7411a36020d6cc8408fd0) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the merge-format words of `diff`, `diff-files` and `diff-index` against Git 2.55.0. The strict API now refuses `--combined-all-paths` after `-m` (except in `diff-index`, where `-m` is its own flag), `--diff-merges=on` or `--diff-merges=m`, which Git refuses because these commands keep the separate merge format. For these commands and `diff-tree` the refusal now also applies when a later `-h` is present, as Git checks the merge format before it prints usage. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted by `diff-files` and `diff-index`, as Git accepts it.

- [#503](https://github.com/ash-r1/type-git/pull/503) [`e6f0d5a`](https://github.com/ash-r1/type-git/commit/e6f0d5a86f940d70c6ac0863111279871ad73058) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `diff-tree` against Git 2.55.0 and record its audit. The strict API now refuses argument lists that Git always refuses: `--merge-base` with fewer than two revisions, with more than two plain revisions before `--`, or with a revision that starts with `^` when that word is known to be a revision (before `--`, or the first word; without `--` a later word can be a path); `--ignore-missing` when every revision word is empty (even with `--default`); and `--combined-all-paths` with `-m` or `--diff-merges=on`/`m`, which `diff-tree` does not take from `log.diffMerges`. It also refuses `--not` together with `--merge-base` in any order, although Git accepts a `--not` that no revision follows (a restriction). A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it.

  The dynamic argument type `GitCommandArgument<C>` keeps the allowed-value lists of commands whose only parser exits are sole completion words (such as `diff`, `diff-tree` and `check-ref-format`): such an exit cannot skip a value check, so those values are no longer widened to plain strings.

- [#502](https://github.com/ash-r1/type-git/pull/502) [`0efc9a8`](https://github.com/ash-r1/type-git/commit/0efc9a8508bbd7286ede725b6a49cc8ae80b9a18) Thanks [@ash-r1](https://github.com/ash-r1)! - `log()` can now return decorations and the source ref of each commit. `decorate: true` fills `Commit.decorations` with the refs that point at each commit, parsed from `git log --decorate=full` into `head` (with the attached branch as `target`, or none while detached), `ref` (full ref names such as `refs/heads/main` and `refs/tags/v1`), `grafted` and `replaced` entries. `decorateRefs` and `decorateRefsExclude` take one pattern or a list, require `decorate: true` and refuse empty patterns (Git reads them as `refs`, which matches every ref but HEAD). `source: true` fills `Commit.source` with the ref that reached the commit (`%S`). These options were refused at runtime before; `decorate` is now a boolean instead of the unused `'short' | 'full' | 'auto' | 'no'` union, because type-git always asks Git for full ref names.

- [#503](https://github.com/ash-r1/type-git/pull/503) [`e6f0d5a`](https://github.com/ash-r1/type-git/commit/e6f0d5a86f940d70c6ac0863111279871ad73058) Thanks [@ash-r1](https://github.com/ash-r1)! - Record the `name-rev` audit against Git 2.55.0: every refusal site of `builtin/name-rev.c` is
  classified, and a native corpus of 1,071 outcomes confirms that the strict grammar accepts exactly
  what Git accepts from argv. A name that `--no-undefined` cannot describe is left to Git.

- [#503](https://github.com/ash-r1/type-git/pull/503) [`e6f0d5a`](https://github.com/ash-r1/type-git/commit/e6f0d5a86f940d70c6ac0863111279871ad73058) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `refs list` against Git 2.55.0. It runs the same option parser as `for-each-ref`, so it already had the same checks (including the refusal of a final `--no-format`, which crashes Git 2.55.0); independent `git refs list` runs now witness them and the scope is recorded as audited.

- [#503](https://github.com/ash-r1/type-git/pull/503) [`e6f0d5a`](https://github.com/ash-r1/type-git/commit/e6f0d5a86f940d70c6ac0863111279871ad73058) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `shortlog` against Git 2.55.0 and record its audit. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it. Outside a repository the strict API now also refuses `--` and the ref-selection pseudo-options (`--all`, `--not`, `--glob` and the like), which Git leaves over there, and, because Git then always reads the log from stdin, a trailer or format group or more than one group, following the groups in argument order (`-c` adds the committer group, `--no-committer` removes it and `--no-group` removes every group). Inside a repository the refusals that depend on whether stdin is a terminal are left to Git.

- [#505](https://github.com/ash-r1/type-git/pull/505) [`f19d333`](https://github.com/ash-r1/type-git/commit/f19d3334322035cf07919e51bedda9328992874c) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the remaining transport options of `fetch`, `pull` and `clone`. `fetch` gains `serverOption`, `negotiationTip` and `autoMaintenance`; `pull` gains `refmap`, `showForcedUpdates`, `serverOption` and `negotiationTip` (the last two from Git 2.27); `clone` gains `revision` (Git 2.49+), `refFormat`, `serverOption` and `bundleUri`. Server options need protocol v2 (Git exits with an error otherwise); server options with a line feed, empty negotiation tips and an empty `revision` or `bundleUri` are refused, `refmap` requires a refspec (`fetch`) or branch (`pull`) as Git does, `revision` cannot be combined with `branch` or `mirror`, and `bundleUri` cannot be combined with `depth`, `shallowSince` or `shallowExclude`. `fetch({ refmap: '' })` now passes `--refmap=` (keep remote-tracking refs unchanged) instead of dropping it, and `showForcedUpdates: true` now passes `--show-forced-updates`.

- [#504](https://github.com/ash-r1/type-git/pull/504) [`9a88142`](https://github.com/ash-r1/type-git/commit/9a88142c5c6c73927ab2748912ec90fb7b161bf9) Thanks [@ash-r1](https://github.com/ash-r1)! - The functions that take only a worktree handle (`status`, `add`, `commit`, `lfsPull`, ...) now
  name a worktree handle and its factories (`openRepo`, `openAnyRepo`, `clone`, `init`,
  `worktreeAdd`) when they are given a value type-git did not create (or a context), instead of
  listing `openBareRepo`, whose handle they do not accept. Functions that also accept a bare repository (`fetch`, `push`,
  `remoteList`, ...) keep the repository-handle message.

## 0.11.0

### Minor Changes

- [#486](https://github.com/ash-r1/type-git/pull/486) [`b25344d`](https://github.com/ash-r1/type-git/commit/b25344d74eae124a2d18baa90b76d785c3db9b7c) Thanks [@ash-r1](https://github.com/ash-r1)! - Remove the classes; only the plain functions that 0.10 added remain (breaking). Every command is a function that takes a context or a repository handle: `status(repo)`, `branchCreate(repo, name)`, `clone(ctx, url, path)`. A context is a plain object holding the runtime adapters and execution settings; `createContext()` from `type-git/node`, `type-git/bun` or `type-git/deno` builds one without I/O. `openRepo()`, `init()` and `clone()` return frozen `{ kind, workdir }` / `{ kind, gitDir }` handles; a hand-written value of that shape is refused by the type checker and when a command runs.

  - `TypeGit`, `createGit()`, `createGitSync()` and the method interfaces are removed. The Git version is no longer checked implicitly; call `checkVersion(ctx)` (with `legacy` or `minimum`) where you want the check.
  - Repository methods such as `repo.lfs.pull()`, `repo.revParse()` and `repo.checkout()` become the functions in `type-git/lfs`, `type-git/plumbing` (`revParse`, `lsTree`, ...) and `type-git/legacy` (`checkout()`).
  - `strict()` is removed from `type-git/strict`; use `command(target, name, args)`.
  - The main entry no longer re-exports the Node.js adapter; import it from `type-git/node`.

  See the [0.11 migration guide](https://github.com/ash-r1/type-git/blob/main/docs/migrations/0.11.0.md) for the full method-to-function table.

### Patch Changes

- [#466](https://github.com/ash-r1/type-git/pull/466) [`dd0b357`](https://github.com/ash-r1/type-git/commit/dd0b357c72eed5c570e1c0f3aedf158da85bb8ae) Thanks [@ash-r1](https://github.com/ash-r1)! - The Bun and Deno execution adapters now also stop waiting for output when the abort comes after the process has exited while a descendant still holds the output pipes: `spawn` and `spawnBytes` resolve with `aborted: true` and empty output 100 ms after the abort, as the Node adapter already stopped waiting (it keeps the output read so far). They used to apply the 100 ms limit only when the abort came before the exit, and otherwise waited until the descendants closed the pipes. Their `spawnStreaming` still waits for the pipes to close.

- [#498](https://github.com/ash-r1/type-git/pull/498) [`f9cae1b`](https://github.com/ash-r1/type-git/commit/f9cae1bc53b5226278a97cc904452290d1459bac) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `cat-file` against Git 2.55.0. The strict `command()` now refuses, before Git starts, a batch format with an unknown or unclosed `%(...)` placeholder, a `--filter` that cat-file does not support (`tree:`, `sparse:oid=`, `combine:` or two `--filter` options), a type other than `commit`, `tree`, `blob` or `tag` in `<type> <object>` mode, an empty object name, an index name that can never exist (`:`, `:0:` or `:/text`, which cat-file reads as an index path rather than a commit search), and, with `--textconv` or `--filters` and no `--path`, an object name that cannot name a path (no `:` outside `@{...}` and `^{...}`). `-h` and `--help-all` now exit at their position as Git does, so options after them are no longer checked, and `--help-all` and the completion helpers are recognised.

- [#497](https://github.com/ash-r1/type-git/pull/497) [`97883f2`](https://github.com/ash-r1/type-git/commit/97883f21919f5d031d1000bed10d4462fc07527e) Thanks [@ash-r1](https://github.com/ash-r1)! - Make argument errors name the function and the target it expects. The open functions now prefix their option errors with `openRepo:`, `openBareRepo:` or `openAnyRepo:` instead of `open:` (for example `openRepo: probeBare must be a boolean`). Passing a context where a repository handle is expected, or the reverse, now says which one was passed, and `raw`, `lsRemote` and `command` name both accepted targets, and `lfsVersion` names a context or a worktree handle. Only the messages change; the error class (`GitArgumentError`) is the same.

- [#469](https://github.com/ash-r1/type-git/pull/469) [`955a879`](https://github.com/ash-r1/type-git/commit/955a8798b655972cc233dcff5a9613ea22a0e852) Thanks [@ash-r1](https://github.com/ash-r1)! - Repository config calls (`config.get`, `getAll`, `getRaw`, `list`, `set`, `add`, `unset`, `setRaw`, `unsetRaw`, `renameSection`, `removeSection`) can now select one configuration file: `location: 'local' | 'worktree' | 'global' | 'system'` or `file`, and, for reads, `blob` (`--blob`). Before, they always read the merged configuration and wrote `.git/config`. Giving more than one, an empty `file` or `blob`, or a blob to a write is refused before Git runs, as Git refuses it. A `file` or `blob` that Git cannot read throws instead of reading as an unset key, as does a source Git reports it could not read even when Git exits 0 (a `default` after an unreadable file, or the values before a syntax error in a blob). Reads from `file` or `blob` keep Git's messages untranslated even with `localizedMessages: true`, so that such a failure is still recognised.

- [#498](https://github.com/ash-r1/type-git/pull/498) [`f9cae1b`](https://github.com/ash-r1/type-git/commit/f9cae1bc53b5226278a97cc904452290d1459bac) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `for-each-ref` against Git 2.55.0. The strict `command()` now refuses, before Git starts, a final `--no-format` (Git 2.55.0 crashes with a segmentation fault on it, in `git refs list` too), a `--format` that `verify_ref_format` refuses (an unknown or malformed atom, or `%(rest)`), a bare `%(raw)` with `--python`, `--shell` or `--tcl`, and a `--sort` key that is not a ref-filter atom. `git refs list` gets the same checks, since it shares the parser; its audit is still open.

- [#498](https://github.com/ash-r1/type-git/pull/498) [`f9cae1b`](https://github.com/ash-r1/type-git/commit/f9cae1bc53b5226278a97cc904452290d1459bac) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `ls-files` against Git 2.55.0. The strict `command()` now refuses an empty path and an empty `--with-tree`, which Git refuses in every repository.

- [#498](https://github.com/ash-r1/type-git/pull/498) [`f9cae1b`](https://github.com/ash-r1/type-git/commit/f9cae1bc53b5226278a97cc904452290d1459bac) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse an empty `ls-files -X` / `--exclude-from` value in the strict API: Git reads the exclude file while it parses options and always fails for an empty name, even before a later `-h`.

- [#496](https://github.com/ash-r1/type-git/pull/496) [`44aee2e`](https://github.com/ash-r1/type-git/commit/44aee2e21c59263c4b370c57ab554d3df3bdf642) Thanks [@ash-r1](https://github.com/ash-r1)! - Releases are now tagged only as `type-git@<version>`, the tag that changesets creates and that each GitHub Release uses. The release workflow no longer adds a second `v<version>` tag at the same commit. Tags of earlier releases, including the `v<version>` ones, stay as they are.

- [#493](https://github.com/ash-r1/type-git/pull/493) [`f3de682`](https://github.com/ash-r1/type-git/commit/f3de6822c10a746072f5dae8205badfcbbcdfd42) Thanks [@ash-r1](https://github.com/ash-r1)! - `strict(repo).command()` follows Git more closely for revision words in `log`, `show`, `whatchanged`, `diff-tree`, `diff-index`, `diff-files` and `shortlog`:

  - `log`, `show`, `whatchanged` and `shortlog` accept `["--end-of-options"]`. Git keeps the marker for `setup_revisions`, which reads every later word as a revision. An operand `"--"` or an option token after the marker is refused (Git would read either as a revision; use `["--"]` for the separator), and so is the marker after a revision word that never resolves. For `shortlog`, an operand that starts with `-` after the marker is refused, because Git 2.55 reads it as an option again.
  - A word whose `^-` parent number no supported Git reads (such as `HEAD^-0` or `HEAD^-1x`) is refused even after `--ignore-missing`. Git checks that number before it looks the name up. A range word escapes that check only when both of its sides can resolve (a side with `@{` reads the branch configuration, so it can), and a side can hold `^-` only after a `:`, inside an open `{...}` or between a `{` and a later `}` (a `^{...}` peel such as `^{/<regex>}` or an `@{...}` date), or before an `@{` that may replace the name through the configuration (`HEAD:f^-0..HEAD` and `.x@{u}..HEAD^{/a|^-0}` are left to Git; `.x..HEAD:f^-0`, `HEAD^-0..HEAD:f` and `HEAD..HEAD^{/x}^-0` are refused). After `-h` for `diff-index`, `diff-files` and `diff-tree`, and before a later option for `shortlog`, the check still applies. Words ending in `^@` or `^!`, whose base Git looks up first, are left to Git when that base can resolve (`^-1^@`: a ref may be named `-1`); a base with a `^-` suffix never resolves, so `HEAD^-0^@` and `HEAD^-1^!` are refused.
  - A revision name that starts with `.` (such as `./`, `.x` or `.~1`) is refused where a lone `.` was, since no ref name component or object name starts with `.`.
  - A range word is left to Git only when a `:` or `{` comes before its first `..`. Words such as `HEAD..^{tree}` or `~1..HEAD:f` are now refused like other ranges with a side that never resolves.
  - `diff-tree` without `--`, `--stdin`, `--ignore-missing` or a ref-listing option refuses a first word that never resolves (such as `diff-tree --stat ~1`). Git reads that word and every later word as a path, so no tree is left.
  - Words with `@{` (such as `.x@{u}` or `~y@{push}`) are left to Git, because `@{upstream}` and `@{push}` read the branch configuration whatever the branch name is.
  - After `--end-of-options`, a word that starts with `-` is refused once an earlier word never resolves (such as `diff-index --end-of-options HEAD ~1 -p`): Git then reads the words as paths and refuses the dash word. A bare `..` (a path without `--`) and, even after `--ignore-missing`, a malformed `^-` word count as such earlier words. After words that may resolve it is left to Git, since a ref may be named `-p`.
  - `diff-index` and `diff-tree` without `--` refuse a second word that is a lone `^` or starts with `^` and never resolves (such as `HEAD ^` or `HEAD ^^`). Git either refuses it as a bad revision or, when the first word does not resolve either, reads both as paths, which leaves no tree. A later such word may be an existing path after a tree, so it is left to Git.
  - The rule descriptions of `diff-index` and `diff-files` now cover the `.` prefix, the range exemption, `@{` and `^-` words.
  - At the type level, a union operand is refused when any member is a word that starts with `-` that the literal would be refused for (such as `'origin' | '--upload-pack=x'` for `remote update`, or `'main' | '--all'` for `lfs fetch`). Such unions were accepted by the types and refused only at runtime.

## 0.10.6

### Patch Changes

- [#484](https://github.com/ash-r1/type-git/pull/484) [`3263b53`](https://github.com/ash-r1/type-git/commit/3263b53d1c9a443308766c7699df3166172b6270) Thanks [@ash-r1](https://github.com/ash-r1)! - A credential `provider` now gets `request.oauthRefreshToken`, the refresh token that an earlier helper returned with an expired password (Git 2.41 and later), and `request.capabilities`, what Git can accept in the answer (Git 2.46 and later). When the capabilities include `'authtype'`, the provider may return `{ authtype, credential }`, such as `{ authtype: 'Bearer', credential: accessToken }`, with an optional `ephemeral` flag, `passwordExpiry` and `oauthRefreshToken`, and Git sends `Authorization: <authtype> <credential>`. A scheme answer for a request without that capability (older Git, or a Git LFS that does not offer it) or with an invalid scheme name or credential fails the command with `GitArgumentError`. `onAuthFailure` is also called when Git rejects a scheme credential. The new answer shape is exported as `SchemeCredential`, and the user name and password shape as `PasswordCredential`.

- [#492](https://github.com/ash-r1/type-git/pull/492) [`2f32b25`](https://github.com/ash-r1/type-git/commit/2f32b2517e307d9c1784337adb575d7843f7105c) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `lfs env` and `lfs version` against git-lfs 3.8.0. Neither command reaches a refusal site in git-lfs: both accept and ignore any operands, `lfs env` registers only the help flag, and `lfs version` also takes `-c`/`--comics`. The strict grammar already matched this, and independent git-lfs runs now witness it, so both scopes are recorded as audited. `lfs version -h` prints a line saying git-lfs has no usage text for the command, and the native corpus now records that output as help.

## 0.10.5

### Patch Changes

- [#482](https://github.com/ash-r1/type-git/pull/482) [`4b80f16`](https://github.com/ash-r1/type-git/commit/4b80f16b17b416fbccbd8e367a0076eff3deeb46) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `diff-index` and `diff-files` now follow where `--ignore-missing` and `-g` are given. Git applies them only to the words after them, so a path word before either option still makes Git die on that option word, and type-git now refuses it. Only words that come after one of these options are left to Git. A lone `-` operand before `--` is now treated like an option word too: Git reads it as one, so `diff-files <path> -` and `diff-index <tree-ish> <path> -` are refused. The record of the words before the last option word is now kept only for commands whose rules read it.

- [#490](https://github.com/ash-r1/type-git/pull/490) [`d733f07`](https://github.com/ash-r1/type-git/commit/d733f076f3f43b1b79916f4a1c1911bca624d086) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `command()` now refuses, for `diff-index` and `diff-files`, an option word that follows a revision word that never resolves (`~1`, `:`, `^^`, a range with such a side) or a bare `..` without `--`, as `log`, `show` and `diff-tree` already do. Both commands hand every word, their own options included, to `setup_revisions` first, so Git dies there: with `--` as a bad revision, and without it because the word starts the paths and a later option must come before them. An `--ignore-missing` before the word still skips it.

- [#478](https://github.com/ash-r1/type-git/pull/478) [`c7b5cfa`](https://github.com/ash-r1/type-git/commit/c7b5cfa4bc085486fd1596f02222c0ace3623a73) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse `lfs checkout` path patterns that make git-lfs 3.8.0 panic in every directory. git-lfs hands each operand, unsplit and untrimmed, to wildmatch, which panics on an unknown or unclosed character class (`[[:bogus:]]`, `[[:alpha`) or on a range dash at the end of a path component (`x[a-`). `repo.lfs.checkout()` and the strict `lfs checkout` grammar now refuse such an operand before running Git when no nonempty `--to` is given. Operands whose outcome depends on the directory or the platform (a `..` after the bad component, a `..` that climbs above where the operand starts, a backslash, a leading slash or a volume name such as `C:`) are still left to git-lfs. Only an ASCII character before the colon makes a volume name, as in Go, so `é:[[:bogus:]]` is refused.

- [#472](https://github.com/ash-r1/type-git/pull/472) [`b930b4d`](https://github.com/ash-r1/type-git/commit/b930b4db5b35cba1cbcc7a2206116a8ab4111141) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse `--include`/`--exclude` pattern lists that make git-lfs 3.8.0 panic in `lfs fetch`, `lfs pull` and `lfs ls-files`, as `lfs migrate` already did. git-lfs hands each comma-separated pattern to wildmatch, which panics on an unknown or unclosed character class (`[[:bogus:]]`, `[[:alpha`) or on a range or escape that ends a path component (`x[a-`). `repo.lfs.fetch()`, `repo.lfs.pull()`, `repo.lfs.lsFiles()` and the strict `lfs fetch`, `lfs pull` and `lfs ls-files` grammars now refuse such a pattern before running Git. The audit records for these commands no longer say that any pattern is accepted.

- [#488](https://github.com/ash-r1/type-git/pull/488) [`9f2490c`](https://github.com/ash-r1/type-git/commit/9f2490cf0fb2cdb626f36520454e20216cf0e33c) Thanks [@ash-r1](https://github.com/ash-r1)! - Follow-ups for older Git and Git LFS releases:

  - `lfs.fetch({ json })` is deprecated. `lfs.fetch()` returns nothing, so the JSON that `--json` prints is discarded, and the option only makes the call need Git LFS 3.7.0 (older releases refuse `--json` as an unknown flag). Omit it, or use `raw()` to read the JSON. The option still sends `--json`.
  - `jobs` of `clone`, `fetch` and `pull` now documents that Git 2.39 aborts with `BUG()` on `0` (fixed in 2.40). Observed with `fetch` and `pull` unless they fetch one remote with submodule fetching off (`all: true` with several remotes aborts too), and with `clone` when it recurses into submodules; pass a positive number when the installed Git can be 2.39.
  - On Git LFS before 3.2, `lfs.lsFiles()` and `lfsExtra.preDownload()` read the `--debug` listing; they now refuse a size with a leading zero, such as `size: 01`, as a ParseError. Git LFS prints the size with `%d`, so such a line is not its output.
  - The 0.10.2 changelog entry for `strict(...).command('ls-tree', ...)` now states that strict refuses the mode conflicts before running the command only when it recognizes the wording that its `ls-tree -h` probe gets from Git, and otherwise passes the command on to Git.

- [#445](https://github.com/ash-r1/type-git/pull/445) [`b26e2f2`](https://github.com/ash-r1/type-git/commit/b26e2f2f6ec38a9a1a08edb60fd13b85a62f0519) Thanks [@ash-r1](https://github.com/ash-r1)! - `strict(repo).command('shortlog', ...)` now refuses `--single-worktree`, `--stdin`, `--filter` and `--no-filter`, as Git does. shortlog reads its options with `parse_revision_opt`, which passes only the pseudo revision arguments (such as `--all` and `--not`) on to `setup_revisions`, so Git rejects these setup_revisions-only options as unknown.

## 0.10.4

### Patch Changes

- [#444](https://github.com/ash-r1/type-git/pull/444) [`10ca9a6`](https://github.com/ash-r1/type-git/commit/10ca9a67471b9d0dc7f04e821b8d1efd31462aa0) Thanks [@ash-r1](https://github.com/ash-r1)! - `strict(repo).command()` now refuses an option word that follows a revision word that never resolves (such as `^^`, `^:`, `:`, `~1`, or a range such as `HEAD..~1` with a side that never resolves), as Git does. In `log`, `show`, `whatchanged` and `diff-tree` this covers every option that `setup_revisions` reads, including `--ignore-missing`, `--stat` and `-5` (and, in `diff-tree`, a later `-h`, which Git reads only after the revision words). In `shortlog` it covers the pseudo revision arguments, such as `--all` and `--not`.

  The same holds for a bare `^`, and for a bare `..` when the arguments hold no `--` (Git then reads `..` as a path, even after `--ignore-missing`).

  A lone `.` (or `^.`) never resolves either, because no ref or object name is `.`. For example, `log HEAD . --oneline` and `log HEAD . --` are now refused, while `log HEAD -- .` is still accepted.

  A word whose first `^-` is followed by anything other than a positive parent number, such as `HEAD^-0` or `HEAD^-1x`, also never resolves. It is now refused wherever such words are refused (before an option word, with `--`, and after a leading `^`), in `diff-files` and `diff-index` too. Git refuses it even after `--ignore-missing`; type-git still leaves that case to Git.

  Git reads these words in order. With `--` it refuses such a word with "bad revision" as soon as it reaches it. Without `--` it reads the word and everything after it as paths, so a later option is refused as an option after a non-option argument.

  The following are still accepted:

  - options that come before the word;
  - words that come after an earlier `--ignore-missing` (or after any `--ignore-missing` in `shortlog`, which reads it first);
  - the options that the first option pass of `log`, `show` and `whatchanged` reads, such as `--decorate`.

## 0.10.3

### Patch Changes

- [#463](https://github.com/ash-r1/type-git/pull/463) [`73a6a9e`](https://github.com/ash-r1/type-git/commit/73a6a9eea94ab3762ad46872cab3051a9d709640) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.lfs.unlock(pathOrId, { id })` now sends the lock ID attached to its flag (`--id=<id>`) and no path operand. It used to send a bare `--id` before `--force` or `--remote`, so git-lfs read the next flag as the ID and refused the call with "Exactly one of --id or a set of paths must be provided". With `id` set, `pathOrId` must be the same ID or empty; a different value throws `GitArgumentError`, since git-lfs unlocks either one ID or a set of paths. `repo.lfs.lock()` now reads the array that `git lfs lock --json` prints in git-lfs 3 (it used to parse the output as one lock and failed on it), and still reads the single object older releases print. `repo.lfs.lock()` and `repo.lfs.locks()` now attach their `--remote`, `--path` and `--id` values as well. `repo.lfs.unlock()` and `repo.lfs.locks()` read each option once, so an option a getter provides is sent with the value that was checked.

  A negative `limit` for `lfs locks` is now refused where git-lfs 3.8.0 refuses it: a server search and a `--verify` search panic on it (`--verify --local` is refused before that), and a plain `--cached` search exits 2 with "can't search cached locks when filter or limit is set". `--local` accepts it, and so does `--cached --json`, which git-lfs answers with exit 0 and an empty list, hiding that refusal. `repo.lfs.locks()` always sends `--json` and checks its options with it, so it accepts a negative limit with `local`, or with `cached` (and no `verify`), which resolves to no locks.

  `lfs lock`, `lfs locks` and `lfs unlock` are now audited against git-lfs 3.8.0 with a closure over every refusal site and an independent native corpus.

- [#475](https://github.com/ash-r1/type-git/pull/475) [`f8f6e3d`](https://github.com/ash-r1/type-git/commit/f8f6e3d18b43be19d94e12ae191d59a2efc78dc2) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.lfs.lsFiles()` and `repo.lfsExtra.preDownload({ ref })` now work with Git LFS releases before 3.2. Those releases reject `git lfs ls-files --json` as an unknown flag. When that happens, type-git reads the same fields (path, object ID, exact size, checkout and download state) from `git lfs ls-files --debug`. Any other failure is reported as before.

  The fallback differs from `--json` in two ways:

  - **It runs from the top-level directory.** Before 3.2, Git LFS checked the checkout state relative to the current directory.
  - **It refuses some repositories with a ParseError.** The `--debug` listing does not quote paths, so a path that contains a line feed could spell out made-up records. If the selected scope (the index and `HEAD`, a ref, `deleted`, or `all`) holds such a path, type-git raises a ParseError that asks for Git LFS 3.2 or later.

  Results were checked against git-lfs 2.13.3, 3.0.2, 3.1.4 and 3.8.0. They matched in every scope, including when the repository is opened from a subdirectory.

- [#476](https://github.com/ash-r1/type-git/pull/476) [`36b04bd`](https://github.com/ash-r1/type-git/commit/36b04bdf9016f692f17c0f4d0a72d20662002c3b) Thanks [@ash-r1](https://github.com/ash-r1)! - The README now describes how `type-git/strict` behaves on Git releases older than its pinned Git 2.55.0 grammar:

  - For many parser changes, strict probes the installed Git and follows its behaviour.
  - Where no probe exists and an older Git refuses an argv that 2.55 accepts, the result carries
    Git's own refusal.
  - Where no probe exists and an older Git accepts an argv that 2.55 refuses, strict refuses it before running Git. The README lists the cases observed on Git 2.26 to 2.55 and suggests `raw()` for them.

## 0.10.2

### Patch Changes

- [#474](https://github.com/ash-r1/type-git/pull/474) [`59e3481`](https://github.com/ash-r1/type-git/commit/59e34814e42fd912f304f70a7572fbd88c9f7ab5) Thanks [@ash-r1](https://github.com/ash-r1)! - `strict(...).command('ls-tree', ...)` now recognizes the command-mode conflict wording of Git
  2.36 to 2.43 (`` error: option `name-only' is incompatible with --long `` on 2.36 to 2.42,
  `error: --name-only is incompatible with --long` on 2.43). It reads that wording from a probe that
  runs `git ls-tree ... -h` first. When the probe's wording is recognized, strict refuses
  conflicting `--long`/`--name-only`/`--name-status`/`--object-only` combinations before running
  the command, as it already did on Git 2.44 and later. When the wording is not recognized (for
  example, a localized message), strict passes the command on to Git unchanged. The Git LFS options
  `lfs.fetch({ refetch, dryRun, json })` (Git LFS 3.7.0+) and `lfs.prune({ verifyUnreachable })` (Git
  LFS 3.5.0+) now document the Git LFS release they need.

## 0.10.1

### Patch Changes

- [#470](https://github.com/ash-r1/type-git/pull/470) [`0481575`](https://github.com/ash-r1/type-git/commit/0481575bc430db070549b5a6a7726adb8f2f05ed) Thanks [@ash-r1](https://github.com/ash-r1)! - A credential `provider` can return `passwordExpiry` and `oauthRefreshToken`, sent to Git as `password_expiry_utc` and `oauth_refresh_token`. Git 2.40 and later skip an expired password and ask the next helper; Git 2.41 and later pass the refresh token to storage helpers. An expiry at or before 1970 is sent as 1, because Git reads 0 as "never expires".

  The provider's answer is read once, so a getter cannot pass validation and then return another value, and a `Date` from another realm is accepted as `passwordExpiry`.

- [#462](https://github.com/ash-r1/type-git/pull/462) [`48383c0`](https://github.com/ash-r1/type-git/commit/48383c02947099cd66087d47b9b3873e703f3b5f) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict commands that read revision options (`log`, `show`, `rev-list`, `diff-index`, `diff-files`, `diff-tree` and the others in the revision group) now refuse `--no-walk` with `--graph` even when revision or path words are given. Git dies on that pair unless an uninteresting revision clears `--no-walk`, so the check now looks only at whether a word can be uninteresting: words that start with `^` or hold `..`, `^!` or `^-`, and any word with `--not` in the arguments, are still left to Git. This also covers `show --graph <rev>`, which Git refuses because `show` starts with `--no-walk`.

  The same check now follows Git more closely in three places. `cherry-pick` and `revert` start with `--no-walk`, like `show`, so `cherry-pick --graph <rev>` is refused. An even number of `--not` words cancels out, so `--not --not <rev>` keeps the conflict. `shortlog`, `blame`, `annotate` and `pickaxe` apply count options before `--no-walk`, so in those commands a count no longer clears it.

## 0.10.0

### Minor Changes

- [#458](https://github.com/ash-r1/type-git/pull/458) [`131e78e`](https://github.com/ash-r1/type-git/commit/131e78ed007679efcc89dc1f5059c1b992a2ed39) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the function API alongside the classes. Every command is now also a function that takes a repository or a context as its first argument: `status(repo)`, `branchCreate(repo, name)`, `clone(ctx, url, path)`.

  - A context is a plain object holding the runtime adapters and the execution settings (`{ runtime: node, env }`). `createContext()` from `type-git/node`, `type-git/bun` or `type-git/deno` builds one without running anything, and `node` / `bun` / `deno` are the runtimes themselves.
  - `openRepo()`, `openBareRepo()`, `openAnyRepo()`, `init()` and `clone()` take a context. `checkVersion(ctx)` checks the Git version only when you call it (`legacy` or `minimum` change the required version).
  - Repository-independent global configuration and Git LFS installation are `globalConfigGet()`, `globalConfigSet()`, ... and `globalLfsInstall()` / `globalLfsUninstall()`.
  - New entry points: `type-git/lfs` (Git LFS), `type-git/plumbing` (`revParse`, `lsTree`, ...) and `type-git/legacy` (`checkout`).
  - `type-git/strict` adds `command(target, name, args)`, which takes a repository or a context.

  The classes (`createGit()`, `TypeGit`, `strict()`) keep working and now run the same functions. A repository the functions open is still a class instance for now, so it can be passed to both APIs.

### Patch Changes

- [#467](https://github.com/ash-r1/type-git/pull/467) [`8ee378c`](https://github.com/ash-r1/type-git/commit/8ee378c5fe24d83464222fb76c2b2c5aa47a66e4) Thanks [@ash-r1](https://github.com/ash-r1)! - `lfs migrate info`, `lfs migrate import` and `lfs migrate export` are now audited against git-lfs 3.8.0, with a closure over every refusal site and an independent native corpus. The audit adds these checks to both the light API (`repo.lfs.migrateInfo()`, `migrateImport()`, `migrateExport()`) and the strict API:

  - `above` (and `--above`) must be a byte size that git-lfs's `humanize.ParseBytes` reads: an optional number with commas and one dot, then an optional unit (`b`, `kb`, `mb`, `gb`, `tb`, `pb`, `kib`, `mib`, `gib`, `tib`, `pib`, any case, surrounding spaces allowed), below 2^64 bytes. git-lfs exits with "cannot parse --above=<n>" for anything else. `migrateImport()` with `noRewrite` does not check it, because git-lfs never reads `--above` then.
  - `unit` (`--unit`) must be one of those units.
  - A reference to migrate must not be empty, which makes git-lfs 3.8.0 panic (`includeExcludeRefs` checks the `^` prefix with its arguments swapped), and must not consist only of carets, which never resolves. type-git also refuses a reference that starts with a dash, even after `--`: git-lfs hands it to `git rev-parse` and `git rev-list --stdin`, which read it as an option. The light API used to pass such references through.
  - `migrateExport()` (and `lfs migrate export`) refuses an `include` pattern that is blank after the trimming git-lfs applies, which covers the Unicode spaces Go's `strings.TrimSpace` removes (for example U+0085 and U+3000), not only ASCII whitespace.
  - In `migrateImport()`, a positive `above` together with `include`, `exclude` or `fixup` is now one conflict rule (git-lfs refuses each pair with the same message), which keeps the option type small enough for TypeScript to check.
  - `includeRef` and `excludeRef` (`--include-ref`, `--exclude-ref`) are read by git-lfs as one CSV record per value, so a value with a stray double quote or an unclosed quoted field is now refused. A comma separates references and double quotes quote a field, as before. type-git also refuses a field that starts with a dash and a value that holds a line end, because git-lfs writes these fields to `git rev-list --stdin` without resolving them, where `--all` or `--not` would be read as options.
  - A byte unit is lowered the way Go does, so U+0130 (İ) becomes a plain `i` and `1kİb` is read as `1kib`.
  - `include` and `exclude` (`--include`, `--exclude`) refuse a pattern that git-lfs's wildmatch library panics on while it builds the path filter: an unknown character class such as `[[:bogus:]]`, a `[:` without `:]`, or a range dash at the end of a path component such as `[a-`. `migrateImport()` with `noRewrite` builds no filter and is not checked.

## 0.9.0

### Minor Changes

- [#438](https://github.com/ash-r1/type-git/pull/438) [`2024a50`](https://github.com/ash-r1/type-git/commit/2024a50c670fbdcb1b92add8aefc687f659b9826) Thanks [@ash-r1](https://github.com/ash-r1)! - Credential configuration is supported in full, on `createGit` (every command, including `clone` and `lsRemote`) and on `open()` / `openRaw()` / `openBare()`, with the same `CredentialConfig` type. Every field used to be ignored except `helper` and `helperPath`.

  - `provider`, `password` and `token` are answered by type-git itself: it passes Git a credential helper that runs the current runtime (Node.js, Bun or Deno) and forwards Git's request to the calling process over a private per-command socket (a Unix socket in a `0700` directory, or loopback TCP on Windows, with a random token). Secrets are not put on the command line or in audit events. Git LFS asks Git for credentials, so its transfers use them too. Electron main processes run the helper with `ELECTRON_RUN_AS_NODE=1`, and `bun build --compile` executables with `BUN_BE_BUN=1`; `SocketCredentialBridge` is exported from the runtime entries to run it with another program.
  - `url` limits a configuration to the remotes that match it, as Git matches `credential.<url>.*` keys. Without it, `provider`, `password` and `token` answer every HTTP(S) host Git asks about, including hosts a repository names itself (a committed `.lfsconfig`, submodule URLs, redirects), so set it whenever a secret belongs to one server.
  - A Node.js single executable application or a `deno compile` executable cannot run the helper; `provider`, `password` and `token` then throw `GitError` kind `CapabilityMissing` (pass a `SocketCredentialBridge` with a runtime executable instead). The Node.js helper runs with `NODE_OPTIONS` cleared. Under Deno, these fields need `--allow-net`.
  - `provider` receives `{ protocol, host, path?, username?, wwwAuth? }` and an `AbortSignal` that aborts with the command. It may return `undefined` to let Git ask the next helper; a provider that throws is passed over the same way, and if the command then fails it rejects with that error (a later helper that answers makes it succeed). `CredentialRequest.protocol` is now the string Git sends (Git never asks credential helpers for SSH).
  - Helpers are asked in the order `provider`, `password` / `token`, `helper`, then the same for `fallback`. `onAuthFailure` is called when Git rejects (`erase`s) a credential that type-git gave.
  - When `provider`, `password` or `token` is set, the helpers from your Git configuration files are not asked (`-c credential.helper=` comes first), so a system helper such as Git Credential Manager cannot answer or prompt first. `configuredHelpers: 'keep'` asks them first again.
  - `helper` and `helperPath` keep working as before for a helper you provide yourself; several `helperPath` directories (through `fallback`) are all put on `PATH`. An empty `helper` is now passed as `credential.helper=`, which clears the configured helpers; it used to be dropped.
  - `username` is passed as `-c credential.username=<name>`, the default user name Git sends.
  - `credentialHelper` on `open()` now sets the credential helper, the same as `credential.helper`; two different values throw `GitArgumentError`.
  - `ignoreSystemConfig: true` now sets `GIT_CONFIG_NOSYSTEM=1` for the repository's commands. A value other than a boolean throws `GitArgumentError`.
  - A `credential` (or `credentialHelper`) given to `open()` replaces the `createGit` configuration as a whole, so a secret meant for one remote is not sent to another repository's remotes. Without one, the repository keeps the `createGit` configuration.
  - Values that are not strings, hold NUL (or, for user names, secrets and `url`, line breaks), an empty `password` or `token`, a `url` with `=`, or a provider without a runtime that supports it are refused before any process starts (`GitArgumentError`, or `GitError` kind `CapabilityMissing` for an adapter without `credential`).
  - `fatal: could not read Password for '…': terminal prompts disabled` is now categorized as an authentication error, like the user name variant.
  - If removing a command's credential endpoint fails, the command's result or error stands and the audit `end` event carries the failure as `cleanupError`.

  `CredentialHelperConfig` (the runner's type) is now an alias of `CredentialConfig`.

### Patch Changes

- [#456](https://github.com/ash-r1/type-git/pull/456) [`c29fac3`](https://github.com/ash-r1/type-git/commit/c29fac3ffeba4c80749cd7e90e3021c3f35c570f) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `lfs fetch`, `lfs pull`, `lfs push`, `lfs checkout` and `lfs prune` against git-lfs 3.8.0, and fix the convenience API for `lfs push`, `lfs fetch` and `lfs prune`.

  - `repo.lfs.push({ objectId })` and `repo.lfsExtra.preUpload({ oids })` now refuse an object ID that is not 64 lowercase hexadecimal digits. `git lfs push --object-id` joins the ID into a path below `.git/lfs/objects` without checking its form. An ID such as `../../../file` therefore named a file outside the object store, which lfs push uploaded; to a `file://` remote it also wrote the file outside that remote's object store. The strict `lfs push` command refuses the same operands under `--object-id`.
  - `repo.lfs.push({ ref, stdin: true })` now refuses a dash-prefixed ref or one with a line feed. It already did so without `stdin`.
  - `repo.lfs.fetch()` now refuses `json` together with `prune`, which git-lfs rejects.
  - `repo.lfs.prune()` sent `--verify-unreferenced` and `--when-unverified=panic|ignore`, which git-lfs refuses. It now sends `--verify-unreachable` for the new `verifyUnreachable` option and accepts `whenUnverified: 'halt' | 'continue'`. The old `verifyUnreferenced`, `'panic'` and `'ignore'` are deprecated aliases that send `--verify-unreachable`, `halt` and `continue`, and any other `whenUnverified` value is refused before git-lfs runs.
  - The strict `lfs fetch` and `lfs push` commands refuse a dash-prefixed remote or reference operand, even after `--`. git-lfs resolves a reference with `git rev-parse <ref>`, which reads `--all` or `--branches` as an option and runs the command for every ref.
  - The audit ledger closes these five scopes. The evidence is a corpus of git-lfs runs, each against a local bare remote.

- [#460](https://github.com/ash-r1/type-git/pull/460) [`466d43d`](https://github.com/ash-r1/type-git/commit/466d43da66d386bd3781cf1c16d5421cd8f3f25f) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `pathspecFileNul` to `add`, `commit`, `reset`, `restore`, `rm`, `stash.push` and path `checkout`, so `pathspecFromFile` can list NUL-separated, literal pathspecs (`--pathspec-file-nul`). It is refused before Git runs unless `pathspecFromFile` is a nonempty string, as Git requires. Add `force` to `branch.rename` (`git branch -M`) to replace an existing branch.

- [#443](https://github.com/ash-r1/type-git/pull/443) [`7502c5c`](https://github.com/ash-r1/type-git/commit/7502c5c256bb82534d89f20fbc9cb5dc60a5ba3b) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `log`, `show`, `whatchanged`, `diff-tree` and `shortlog` now refuse a revision range with a side that can never resolve, as Git 2.55.0 does (`bad revision`). Such a side is `:` or starts with `^`, `~` or `.`: `^..`, `..^`, `^..HEAD`, `HEAD...^`, `HEAD..~1`, `^HEAD~1..HEAD`, `....` (split into an empty side and `.`). An empty side still means `HEAD` (`HEAD^..`, `..HEAD`, `..`, `...`). The same rules as for other unresolvable names apply: the first word is checked when it starts with `^`, and every word before a `--` is checked; `--ignore-missing` skips them. A range word that contains `:` or `{` is left to Git, because the whole word may still name one object (an index path or a `^{/<text>}` search can hold `..`).

## 0.8.18

### Patch Changes

- [#436](https://github.com/ash-r1/type-git/pull/436) [`890a0cc`](https://github.com/ash-r1/type-git/commit/890a0cc2e499ae8814a2e81bd09352df11d92e76) Thanks [@ash-r1](https://github.com/ash-r1)! - The built-in Node, Bun and Deno execution adapters now honor `SpawnOptions.killSignal`: when the call's `AbortSignal` fires, they stop the child with that signal (`SIGTERM` when unset, as before). They used to ignore it and always send `SIGTERM`, although `getCapabilities()` reports `supportsKillSignal: true`. A `killSignal` other than `SIGTERM` or `SIGKILL` throws `TypeError` when the process would be spawned. The runner still does not set `killSignal`, so calls through `TypeGit` behave as before; it matters to callers that drive an adapter directly.

  The Bun adapter accepts `windowsHide`, like the Node adapter: `new BunExecAdapter({ windowsHide: true })`, `createBunAdapters({ windowsHide: true })` and `TypeGit.create({ windowsHide: true })` from `type-git/bun` pass Bun's `windowsHide` to every spawned process. A value that is not a boolean throws `TypeError`. New exported types: `BunExecAdapterOptions`, `BunAdaptersOptions`.

  An aborted call no longer waits for descendants of the Git process. Aborting a fetch, pull, clone or push over HTTP while Git waited on the server stopped `git` itself, but `git-remote-http` and `fetch-pack` kept running and held the output pipes, so the call did not settle until the server answered or closed the connection. The built-in adapters now stop waiting for output 100 ms after the aborted process has exited and resolve with `aborted: true`; in the Node adapter, when the abort comes after the exit, the 100 ms count from the abort. The Node adapter keeps the output read so far (also in `spawnStreaming`, whose line iterations now end instead of waiting). The Bun and Deno `spawn` and `spawnBytes` return the output read so far when the pipes close within those 100 ms, and empty output when they stop waiting; they no longer call the stream handlers once the call has settled. In the Bun and Deno adapters the limit applies only when the abort comes before the process exits: an abort that comes after the exit still waits until descendants close the pipes, and so does their `spawnStreaming`. The Deno adapter likewise stops waiting for a write to standard input that a descendant holds open without reading it: it gives the write up to 100 ms counted from the abort, or from the end of the output wait when the abort came earlier. When the abort comes before the exit, such a call takes up to about 200 ms after the process exits; when it comes after the exit, the call waits for the abort and returns up to 100 ms later. The descendants themselves are still not stopped. See the Cancellation section of docs/adapters.md for the details.

- [#461](https://github.com/ash-r1/type-git/pull/461) [`47e28d4`](https://github.com/ash-r1/type-git/commit/47e28d4df8949ea64f1ef030a016eee95efbce3a) Thanks [@ash-r1](https://github.com/ash-r1)! - Strict `diff-index` and `diff-files` now refuse an option word after the words Git always refuses there. Without `--`, Git's revision parser takes every word after the first word that is not a revision as a path and dies on a later option word ("must come before non-option arguments"). A word before an option in `diff-files`, or two words before an option in `diff-index`, is therefore always refused: either it is a revision count the command rejects, or a path makes the option die. `<rev>^@`, `--ignore-missing` and `--walk-reflogs` (`-g`) are still left to Git, and so is a help word anywhere in the words (after revisions Git prints the usage, which type-git treats as help). The revision counts now also count a lone `^@` (which is `^HEAD`) as one revision.

## 0.8.17

### Patch Changes

- [#434](https://github.com/ash-r1/type-git/pull/434) [`c51f762`](https://github.com/ash-r1/type-git/commit/c51f762faa2e9ed598dc298254d0628c3eac9a9a) Thanks [@ash-r1](https://github.com/ash-r1)! - An argument that contains a NUL character now throws `GitArgumentError` before any process starts, for the convenience methods and `raw()`. A process argument cannot hold NUL, so Node, Bun and Deno refused to start Git and the call used to throw a `GitError` with kind `SpawnFailed`, the kind that also reports a missing Git binary; a custom adapter that passed the word on would have cut it at the NUL. No audit events are emitted for such a call, and the refusal comes before an already-aborted signal is reported. This covers config keys whose subsection holds NUL (`repo.config.getRaw('a.b\0c.d')`), which the key check lets through because Git's subsection rules refuse only a newline, as well as config values, paths and revisions. The strict `command()` already refused NUL in its own arguments; the runner check now also covers the words it adds itself, such as the repository path. Audit events now receive a copy of `argv`, so an `onAudit` callback that edits the start event no longer changes the arguments that are spawned (or remove the overrides of an untrusted repository).

- [#435](https://github.com/ash-r1/type-git/pull/435) [`78aac80`](https://github.com/ash-r1/type-git/commit/78aac801504bc22813a0e520e5674589b2a4fb53) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.branch.list()` now honors `verbose` and `abbrev`, which it used to accept and ignore: its fixed `--format` replaces the columns that `-v` and `--abbrev` control in `git branch`. With `verbose: true` each `BranchInfo` carries `subject`, the subject of the tip commit that `git branch -v` shows, with its whitespace kept (the upstream is already returned as `upstream` and `gone`). `abbrev` now sets the length of `BranchInfo.commit`, with or without `verbose`, the way `git branch -v --abbrev=<n>` does: `0` returns the full object name, a value below 4 (negative included) means 4, a value longer than the object name returns all of it, and the name is longer when a shorter prefix would be ambiguous. An `abbrev` that is not a 32-bit integer throws `GitArgumentError`; Git would refuse a fraction and wrap a larger value.

- [#450](https://github.com/ash-r1/type-git/pull/450) [`92c7a63`](https://github.com/ash-r1/type-git/commit/92c7a63854dae6876aa2a09986b4a467b73d27e3) Thanks [@ash-r1](https://github.com/ash-r1)! - strict: check diff-tree, diff-index and diff-files before a later `-h`, and accept their `--end-of-options`

  - These commands run `setup_revisions` (with `diff_setup_done`) before they look at a leftover
    `-h`, so the diff and revision option conflicts are now checked even when `-h` is present
    (`git diff-index --name-only --name-status -h`, `git diff-tree --graph --reverse HEAD -h`). A
    scope can list the option groups whose rules Git checks before help (`beforeHelpGroups`).
  - diff-index and diff-files now refuse the revision words diff-tree already refused: an empty
    revision or pathspec, a lone `^`, a malformed `^`-prefixed revision, a word read before
    `--ignore-missing`, and a detached `--` as the value of `-O`, `--default`, `-S`, `-G` or `-I`. These checks run
    before a later `-h` too.
  - `--end-of-options` is now accepted by diff-tree, diff-index and diff-files. As in
    `setup_revisions`, no option may follow it, the first `--` after it is still the separator,
    and a raw `--` operand before it is refused because Git would take it as the separator. Other
    words that start with `-` are left to Git, since they can name refs (`refs/heads/-x`).
  - blame keeps refusing `--end-of-options`, now with a reason: Git's blame stops its option pass
    there but passes the next word to `setup_revisions`, which reads it as an option
    (`git blame --end-of-options --output=<file> <path>` writes the file), and a later `--help-all`
    is not a help request there. It is refused where it is reached; help given before it still
    exits. Use `["--"]` instead.

- [#459](https://github.com/ash-r1/type-git/pull/459) [`11b6a4c`](https://github.com/ash-r1/type-git/commit/11b6a4c7498364c1cd01883a7969be5ed74fd0bd) Thanks [@ash-r1](https://github.com/ash-r1)! - strict: refuse diff-index and diff-files revision counts that Git refuses in any repository

  - diff-index needs exactly one tree-ish after `setup_revisions`. It now refuses a command with
    no word before `--` and no ref-listing option, `--stdin` or `--default` (`git diff-index
--cached`, `git diff-index -- f`). It also refuses two revisions before `--`
    (`git diff-index HEAD HEAD~1 -- f`) and `--merge`, which always adds two or more.
  - diff-files takes no revision. It now refuses a word before `--` (`git diff-files HEAD -- f`),
    `--merge`, and `--default` when nothing else marks revision input as seen (no word, no
    `--stdin`, and no `--all`, `--branches`, `--tags`, `--remotes`, `--glob` or `--bisect`).
  - With `--walk-reflogs` (`-g`), a revision goes to the reflog walk instead, so those counts are
    left to Git. `<rev>^@` adds no revision for a root commit, and `--ignore-missing` drops a missing
    revision, so words like these are not counted. Words without `--` can be paths, so they are
    left to Git.
  - New rule predicate `countWithoutSuffix`: true when an array holds at least `atLeast` words
    that do not end with `suffix`.

- [#440](https://github.com/ash-r1/type-git/pull/440) [`eb3a2c1`](https://github.com/ash-r1/type-git/commit/eb3a2c199133da5d5e50d28de12506941d49063b) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify more ssh server refusals that retrying cannot fix. The refusals of older GitLab releases, whose gitlab-shell printed them after a `GitLab: ` prefix (`GitLab: The project you were looking for could not be found.`, `GitLab: You are not allowed to push code to this project.` and the rest), now get the same category as the current wording. Azure DevOps' `TF401019: The Git repository with name or identifier … does not exist or you do not have permissions …` is now `unknown`, like the other hosts' missing-repository messages. Both were classified as `network` before, so `isRetryable()` returned `true`.

## 0.8.16

### Patch Changes

- [#453](https://github.com/ash-r1/type-git/pull/453) [`7c3b4e7`](https://github.com/ash-r1/type-git/commit/7c3b4e7fd6deec755a30edbbd8c8f03b805ca47d) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `lfs status`, `lfs ls-files`, `lfs install`, `lfs install hooks`, `lfs uninstall` and `lfs uninstall hooks` against git-lfs 3.8.0. A native corpus of 3169 git-lfs 3.8.0 runs covers the option and operand grammar of the six commands.

  The strict grammar of `lfs ls-files` now refuses:

  - `--all` as the reference operand, which git-lfs refuses.
  - An empty single reference without `--deleted`, which git-lfs refuses.
  - A reference that starts with a dash, even after `--`.
  - A reference that holds a line feed.

  git-lfs passes the references to `git ls-tree` and, as lines, to `git rev-list --stdin`, where such words are read as an option or a pseudo-option such as `--branches` instead of a revision. `repo.lfs.lsFiles({ ref })` now also refuses a reference with a line feed.

  The strict grammar of `lfs install` and `lfs uninstall`, at runtime and at the type level, refuses `hooks` as any operand, before or after `--`, with or without `--help`. Before cobra parses any flag, it looks for a subcommand among the words of the command line. It skips empty words and a lone `-`, and it takes the word after a flag it does not know to be boolean, such as `--help`, as that flag's value, even when the word is `--`. So a `hooks` word can make git-lfs run the `hooks` subcommand instead, or reject the parent command's flags. The same check refuses a subcommand name as an operand or an option value for the other git-lfs commands with subcommands (`lfs ext`, `lfs logs` and `lfs migrate`).

## 0.8.15

### Patch Changes

- [#452](https://github.com/ash-r1/type-git/pull/452) [`8ac59f3`](https://github.com/ash-r1/type-git/commit/8ac59f3019e771ee24fb7f12dcf6bab40f41465f) Thanks [@ash-r1](https://github.com/ash-r1)! - Audit `lfs track` and `lfs untrack` against git-lfs 3.8.0. The strict types now refuse an operand that starts with a dash before `--` for Git LFS commands, as git-lfs (cobra) reads it as a flag and the runtime builder already refused it. A native corpus of 1017 git-lfs 3.8.0 runs covers the option and operand grammar of both commands.

## 0.8.14

### Patch Changes

- [#446](https://github.com/ash-r1/type-git/pull/446) [`32a018f`](https://github.com/ash-r1/type-git/commit/32a018fa784fdc3205aabd7f909d5b642682fc26) Thanks [@ash-r1](https://github.com/ash-r1)! - Let Git LFS audit scopes reach `complete` on the same criterion as Git's: the refusal sites of the `commands` package in the pinned git-lfs 3.8.0 source (the calls that end a command or report a fatal or logged error, such as `Exit`, `ExitWithError`, `ExitWithCode`, `LoggedError`, `Panic` and `os.Exit`, and the cobra argument validators) are extracted into a snapshot that CI compares with every LFS closure. Package methods that reach a refusal count as references through any selector, so a closure cannot leave them out silently. Audit tooling only; no runtime or type change.

## 0.8.13

### Patch Changes

- [#439](https://github.com/ash-r1/type-git/pull/439) [`c017f33`](https://github.com/ash-r1/type-git/commit/c017f337a666687544fa61434e375f0d31e7dbac) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `am` against Git 2.55.0 and close its audit. The strict API now accepts `--help-all` and the completion helpers (only as the sole word) as Git does, and treats `-h`, `--help` (when not first) and `--help-all` as help exits at their position, so a later bad value or conflicting mode is not refused after them. Negated `--whitespace` and `--directory`, which Git refuses only when a patch is applied, stay refused unless `--abort`, `--quit` or `--show-current-patch` returns first.

- [#439](https://github.com/ash-r1/type-git/pull/439) [`c017f33`](https://github.com/ash-r1/type-git/commit/c017f337a666687544fa61434e375f0d31e7dbac) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `apply` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a `--directory` value whose `..` climbs above its start (such as `..` or `a/../..`), which Git refuses at that position, and an empty patch file name. A value containing a backslash, which Git for Windows also treats as a separator, and template literal types whose text is not fixed are left to Git and the runtime check. `--no-whitespace` and `--no-directory`, which make Git abort, are refused only where Git reaches them, so internal help given earlier still exits; `--help-all` and the completion helpers (as the sole word) are accepted as Git does.

- [#442](https://github.com/ash-r1/type-git/pull/442) [`11d13c9`](https://github.com/ash-r1/type-git/commit/11d13c9a9d9c2733064b3d847ff23afa06d35125) Thanks [@ash-r1](https://github.com/ash-r1)! - strict: check diff-tree and blame empty words against Git 2.55.0

  - `diff-tree` reads `-h` only after `setup_revisions`, so an empty revision, a lone `^`, a malformed
    `^`-prefixed revision or an empty pathspec is now refused even when `-h` follows or precedes it
    (`git diff-tree '' -h`, `git diff-tree -h ''`). A `-h` on its own, or after valid words, is still a
    help request. Rules can now mark themselves as checked before the help word (`beforeHelp`), at runtime
    and at the type level.
  - `diff-tree` without `--stdin` needs a tree: `git diff-tree`, `git diff-tree -p` and
    `git diff-tree -r -- f` are refused (Git prints its usage and exits 129). The ref-listing options
    (`--all`, `--branches`, `--tags`, `--remotes`, `--glob`, `--reflog`, `--alternate-refs`,
    `--indexed-objects`, `--bisect`, `--merge`, `--default`) can supply a tree, so they are left to Git.
  - `blame --ignore-missing` skips an empty revision wherever the option appears, so
    `git blame --ignore-missing '' f` is no longer refused. An empty path stays refused: the last word
    without `--`, the first word after `--` when nothing precedes it, or the word after `--` after
    revisions. A new `operandLast` state key holds the last operand.
  - `stash list ''` stays accepted: `git stash list` reads its words only when a stash exists, and
    returns before that otherwise.

  Left to Git: `blame --ignore-missing '' <rev>` (the empty word is the path only when the final word
  names a revision), and `diff-tree --ignore-missing ''` or `diff-tree <path>`, which leave no tree.

- [#439](https://github.com/ash-r1/type-git/pull/439) [`c017f33`](https://github.com/ash-r1/type-git/commit/c017f337a666687544fa61434e375f0d31e7dbac) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `format-patch` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a final `--from` value that is not an ident line (it needs a `<` with a `>` after it, so `--from=` and `--from=name` are refused), which Git refuses before reading any revision. Template literal types whose text is not fixed are left to the runtime check. The checks Git runs between its option pass and the revision parser (`--from`, `--cover-from-description`, `-n` or `--subject-prefix`/`--rfc` with `-k`) now also refuse when the remaining words end in `--git-completion-helper`, where they were accepted before.

## 0.8.12

### Patch Changes

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `archive` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an empty tree-ish or path, an empty `--add-file`, an `--add-virtual-file` value without `<path>:` (an unquoted path must be nonempty; quoted paths are checked at runtime only), and a compression level such as `-9` when the format can only be tar (`--format=tar`, no `--format` and no `-o`, or an `-o` name ending in `.tar` or with no `.` after its first character, such as `out` or `dir/out`). `-4294967295`, which Git stores as the unset level, is accepted. It also refuses `--remote` with `--no-exec`, which makes Git crash, and, at runtime, `--remote` with a help word, which makes the server's archiver die. Internal help, `--help-all` and the completion helpers now exit at their position.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the 14 `bisect` subcommands against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, a `bisect start` term whose `refs/bisect/<term>` is not a valid refname (for example `a..b`, `x.lock` or a term with a space), an empty word before `--` in `bisect start`, an empty commit for `bisect reset`, an empty log file name for `bisect replay`, and an empty revision for `bisect good`, `bad`, `old`, `new` and `skip`, which Git refuses in every repository. As before, `bisect start` reads its option words as options wherever they appear; Git reads an option word as a pathspec once an earlier word is not a commit.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `blame` now matches Git 2.55.0 in more places. In types and at runtime, it refuses an empty operand (as the path or a revision), an empty `--ignore-rev`, an empty `-S` file name, `--reverse` with only a path and no ref option (Git has no commit to start from), and the `-- <path> <rev>` form together with a revision pseudo-option such as `--all` or `--not` (Git prints usage). At runtime, it checks the whole `-L` syntax that Git checks before reading the file (for example `-L x`, `-L 1,x` or an unterminated `/regex`); the compiler still checks only its numeric part. The blame audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `check-ignore` against Git 2.55.0 and close its audit. The strict `command('check-ignore', …)` now refuses an empty path operand, which Git rejects as an empty pathspec. A native corpus of 1,595 Git outcomes checks each option word with twelve path shapes, and ordered pairs of option words with no path, one path and two paths.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `describe` now matches Git 2.55.0 in two more places, in types and at runtime. It refuses an empty operand outside `--contains`, which Git never resolves. While `--contains` is in effect, it refuses an operand that starts with `-` (other than a lone `-`), even after `--`: Git passes the operands to `git name-rev` without a separator, which would read such a word as an option such as `--annotate-stdin`. The describe audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `gc` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a final `--prune` value that Git cannot parse as an expiry date (for example `--prune=` or `--prune=bogus`); a bare `--prune` and `--no-prune` are still accepted.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict `grep` now matches Git 2.55.0 in more places. In types and at runtime, `(`, `)`, `--and` or `--not` alone now count as a pattern list, as in Git, so the first operand is not required to be the pattern. At runtime, it also checks the pattern expression that Git compiles from `-e`, `(`, `)`, `--and` and `--not` (for example an unmatched `(` or a trailing `--and`), refuses an empty word after the pattern and an empty `-f` file name (at its position, as Git does), and refuses a revision before `--` with `--no-index` or `--untracked` (a separator token counts as that `--`, as Git sees it). The grep audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `ls-tree` against Git 2.55.0 and close its audit. The strict `command('ls-tree', …)` now refuses an empty tree-ish or path, which Git rejects in every repository. A native corpus of 1,336 Git outcomes checks each option word with thirteen operand shapes, ordered pairs of known option words with no operand and with HEAD, and five fixed sequences.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the `maintenance` subcommands `run`, `start`, `stop`, `register`, `unregister` and `is-needed` against Git 2.55.0 and close their audits. The strict API now refuses `--no-schedule`, `--no-task` and `--no-scheduler` where Git reaches them, so internal help given earlier still exits, and accepts `--help-all` and the completion helpers (as the sole word) as Git does. Internal help now exits at its position in every one of these subcommands.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `merge-base` against Git 2.55.0 and close its audit. The strict `command('merge-base', …)` now refuses an empty revision in every mode, which Git can never resolve. A native corpus of 556 Git outcomes checks each option word with nine revision shapes, ordered pairs of known option words with zero to three revisions, each mode with four revisions, and ten fixed sequences.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the 10 `notes` subcommands against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an empty object name, an empty `-F`/`--file` path, an empty `-C`/`-c` object, and an empty `notes merge` ref. As a type-git restriction, the subcommands that write a notes ref (`add`, `append`, `edit`, `copy`, `remove`, `prune`, and `merge` without `--commit` or `--abort`) also refuse a `--ref` whose expansion under `refs/notes/` is not a valid ref name (for example `''` or `a..b`), because Git cannot write it; `notes list`, `notes show` and `notes get-ref` still accept any value, so revision syntax such as `commits@{1}` keeps working for reading. Internal help, `--help-all` and the completion helpers now exit at their position.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the `reflog` subcommands `list`, `exists`, `write`, `delete`, `drop` and `expire` against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an invalid ref name for `reflog exists` and `reflog write`, `reflog write` object IDs whose first 40 characters are not hex digits, `reflog delete` operands without a name before `@{`, empty `reflog drop` and `reflog expire` operands, and `--expire`/`--expire-unreachable` values that Git cannot parse as a date. Template literal types with holes, such as `` `HEAD${string}` ``, are left to the runtime check. Internal help, `--help-all` and the completion helpers now exit at their position for these subcommands.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `rev-list` against Git 2.55.0 and close its audit. The strict builder now refuses an empty revision (unless an earlier `--ignore-missing` skips it) or path, an empty `--default` without another revision source, and a detached `-I`, `-O`, `-S`, `-G` or `--default` value of `--` (Git takes it as the path separator). Because `rev-list` scans every raw argument for `-z`, `--exclude-promisor-objects` and `--missing=<action>` before parsing, those words are refused as paths after `--` and as detached option values, so they cannot silently switch an option on. A `-h` beside other words stays a help request, but the checks Git still makes before its usage exit (the raw scan and revision parsing) now apply to it.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `rev-parse` against Git 2.55.0 and close its audit. The strict builder now refuses `--verify` or `--short` with no revision and no usable `--default`, with more than one plain revision, with only range or parent shorthands (which Git shows instead of counting; a shorthand that fails can still count as one object, as `^@` does by naming HEAD after its leading `^`, or a word with `:` or `{`, so those are left to Git), with a lone `^`, or when the first of them follows a revision (which Git prints unverified); an empty revision where Git refuses it, including after an empty `--prefix`, and a lone `^` when a `--` separator or `--` option value is in the arguments; a second `--exclude-hidden`, or `--branches`, `--tags` or `--remotes`, while an earlier `--exclude-hidden` is still pending; and, as type-git restrictions, an empty file argument without a nonempty `--prefix` (Git accepts it only in a subdirectory, where it names that directory; `--prefix sub/` supplies one, so it stays accepted), `--prefix`, `--revs-only` or `--flags` after an empty word (Git takes them as file arguments), `--default` with a `--` separator under `--verify` without `--no-revs` (the separator shows the default unverified, so Git fails or prints two objects; `--verify --no-revs --default <rev> --` stays accepted), `--default` with `--no-revs` and a file argument after `--` under `--verify` (the file clears the default unshown), a range or parent shorthand that clears `--default` under `--verify` wherever `--default` and `--no-revs` stand (Git checks only a shorthand read after `--default` and before `--no-revs`), a ref selector after `--default` under `--verify` without `--no-revs` (`--verify --no-revs --default HEAD --all` stays accepted), and repeating `--default`, `--prefix`, `--git-path`, `--resolve-git-dir` or `-n` after a `--` value.

- [#432](https://github.com/ash-r1/type-git/pull/432) [`e7fc4da`](https://github.com/ash-r1/type-git/commit/e7fc4da7a0420bc43a4f9e7780a587b3bdb3d01e) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `rev-parse --parseopt` and `rev-parse --sq-quote` against Git 2.55.0 and close their audits. The strict `command('rev-parse --parseopt', …)` still requires `--` as the first word after the options, except for help: it now accepts `--help-all` beside `-h` and `--help`, and `--git-completion-helper` and `--git-completion-helper-all` when either is the only word (before the first `--`, beside other words, `--` included, Git reports an unknown option unless an earlier help word has already exited; after the first `--` it is one of the words Git parses against the option specification read from stdin). Words after `--` are passed through as operands, because Git parses them against the option specification read from stdin. `command('rev-parse --sq-quote', …)` accepts any words, including an empty word, `--` and `-h`, as Git quotes them all. A native corpus of 724 Git outcomes checks each option word with twenty-four tails, and ordered pairs of option words with the separator alone and with one argument after it.

- [#427](https://github.com/ash-r1/type-git/pull/427) [`f6007ce`](https://github.com/ash-r1/type-git/commit/f6007ce9f4637d05250d11e4f803ba47e5afe15d) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse empty revisions and empty pathspecs in strict `log`, `show`, `whatchanged`, `diff-tree` and `shortlog`, and a detached `--` option value in strict `diff-tree`, as Git 2.55.0 does.

  - An empty word before `--` is refused (Git: `ambiguous argument ''`, or `bad revision ''` when a `--` follows), unless `--ignore-missing` skips it. In `log`, `show`, `whatchanged` and `diff-tree` only an `--ignore-missing` that comes before the empty word skips it, because `setup_revisions` reads the words in order (`git log '' --ignore-missing` fails, `git log --ignore-missing ''` succeeds). `shortlog` parses every option first, so `--ignore-missing` anywhere skips it. The type-level check follows the same order for literal operands; once an operand typed as a plain `string` comes before `--ignore-missing`, the order check for that `--ignore-missing` is left to run time, even if a literal `''` also precedes it.
  - A lone `^` is refused as the first word, or anywhere before a `--` (Git: `bad revision '^'`), with the same `--ignore-missing` exception; after `--` it stays an ordinary pathspec. Without `--`, Git reads every word after the first one that is neither a revision nor a failed `^` word as a path (`git log f ^` succeeds when `f` and `^` are files), so a later word is left to Git.
  - A revision that cannot name any object is refused, because no ref name may contain `^`, `~` or `:`: the first word when it starts with `^` and its object name is `:` or starts with `^` or `~` (`^^`, `^^HEAD`, `^~`, `^:`; Git: `bad revision`), and, when a `--` follows, any word before it that starts with `^` this way or a word whose object name is `:` or starts with `~` (`~1 --`). Without `--` Git tries such a word as a path, so it stays accepted. `--ignore-missing` skips these words; in `log`, `show`, `whatchanged` and `diff-tree` Git honors only an earlier `--ignore-missing`, but type-git also accepts these words before a later one. `^!`, `^-` and `^@` stay accepted, because refs named `!` or `-` (or `HEAD`, for `^@`) make them valid.
  - Restriction: ranges with an empty or unresolvable side (`^..`, `..^`) are still left to Git.
  - An empty word after `--` is refused in all five commands (Git: `empty string is not a valid pathspec`), with or without `--ignore-missing`.
  - Strict `diff-tree` refuses a detached `--` as an option value (`['-O', '--']`, `['--default', '--']`): `setup_revisions` takes the first `--` as the path separator before the option reads its value. `log`, `show` and `whatchanged` already refused it. `shortlog` and `blame` keep accepting it, because Git 2.55.0 gives them the `--` as the value.
  - New scalar parsers `revision-base` and `revision-base-separated` check these words at run time and for literal operands at the type level. An option effect may now test the operands read before its option (`operandsBeforeSeparator`); the type-level effect check reads the compared key of an `includes` test.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `show-ref` against Git 2.55.0 and close its audit. Without `-q`, the strict `command('show-ref', …)` now refuses a `--verify` name that Git cannot read in any repository: a name outside `refs/` other than capitals and underscores (such as `main`), or a name that is not a valid reference name. A native corpus of 2,287 Git outcomes checks each option word with seventeen operand shapes, ordered pairs of known option words with no operand and one reference, and eleven fixed sequences.

- [#422](https://github.com/ash-r1/type-git/pull/422) [`b7ff501`](https://github.com/ash-r1/type-git/commit/b7ff5016ebcdc5a94bd30248c9a08bdebfdfa2b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Check the `sparse-checkout` subcommands `list`, `init`, `set`, `add`, `reapply`, `clean`, `disable` and `check-rules` against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, a `set` pattern word containing any of `*?[]` when `--cone` is the last cone word and `--skip-checks` is not given, as Git does in every working directory; a word with a `..` component (separated by `/`, or by `\` as Git for Windows also does) is left to Git, which normalizes it first when run from a subdirectory, and template literal types with holes are left to the runtime check. Checks that depend on the working directory, the index or the configured mode (a leading `/` or `!`, `..`, tracked files, `add` in cone mode) stay with Git. `set --no-stdin`, `set --no-skip-checks` and `add --no-skip-checks` are refused only where Git reaches them, so internal help given earlier still exits, and `--help-all` and the completion helpers (as the sole word) are accepted as Git does.

- [#428](https://github.com/ash-r1/type-git/pull/428) [`9e6ab6b`](https://github.com/ash-r1/type-git/commit/9e6ab6baee43958000956b4d30e24590188c16ba) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `submodule` and its 11 subcommands against Git 2.55.0 and close their audits. The strict
  `command()` API now refuses what Git refuses before it touches a submodule:

  - an empty path for `submodule init`, `deinit`, `update`, `status`, `sync` and `absorbgitdirs`,
    and for `submodule summary` unless its summary limit is 0;
  - for `submodule add`: an empty repository, or one that is not a relative URL (`./` or `../`),
    an absolute path or a URL with a colon; a repository with no guessable name and no path; a
    `--name` that is empty or has a `..` component; and, with a relative repository URL (which
    Git accepts only from the top level of the work tree), a path that normalizes to nothing
    (`.`, `a/..`) or leaves the work tree (`../x`), or a normalized path (or without one the
    guessed name) that starts with `-` without `--force`;
  - for `submodule update`: a negative `--jobs`, and `--jobs=0`, which makes Git abort with an
    internal error.

  With a relative repository URL, a `submodule add` path starting with `-` without `--force` is
  refused even where Git's internal `git add --dry-run` happens to read it as one of its own
  options (such as `-v`), a type-git restriction.

  A path, given or guessed, passes only if one platform's reading passes every check that applies
  (the path itself, the submodule name without `--name`, and the leading `-` without `--force`):
  a repository such as `./a\..\.` guesses `a\..\.` with `/` separators (a usable path but not a
  valid name) and `.` with `\` separators (a valid name but not a usable path), and a path such
  as `./a\..\-x` reads as `a\..\-x` (not a valid name) or `-x` (a leading `-`), so both are
  refused.

- [#426](https://github.com/ash-r1/type-git/pull/426) [`5e35a3b`](https://github.com/ash-r1/type-git/commit/5e35a3ba33ebcece7e65a04b8de650df3f63cf97) Thanks [@ash-r1](https://github.com/ash-r1)! - Check `symbolic-ref` against Git 2.55.0 and close its audit. The strict `command('symbolic-ref', …)` now refuses what Git refuses in every repository: a name that is not a valid reference name when reading or deleting, a name that Git will not update when setting (the pseudorefs `FETCH_HEAD` and `MERGE_HEAD`, while other `*_HEAD` names such as `ORIG_HEAD` are accepted; a name outside `refs/` with any character other than ASCII capital letters and `_`, such as `FOO.BAR`; or a name under `refs/` with an empty, `.` or `..` path component, such as `refs/heads//x`), a target that is not a valid reference name (one level allowed), and a HEAD target outside `refs/` (a union type is checked member by member, so one that includes a target outside `refs/` is rejected; a target typed as a template such as `` `${string}/main` `` is left to the runtime check). A native corpus of 1,115 Git outcomes checks each option word with thirty-three operand shapes, ordered pairs of known option words with a name and with a name and a target, and five fixed sequences.

- [#420](https://github.com/ash-r1/type-git/pull/420) [`6e20956`](https://github.com/ash-r1/type-git/commit/6e20956dab004b703ac23f061cb9229d7e36fd28) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix error classification under a non-English locale. Git translates its messages under `LANG` / `LC_*`, and `GitError.category` is read from Git's English messages. Before this fix, a translated message left the category `unknown`. In that case, `isRetryable()` was false for network failures and `needsAuthentication()` was false for authentication failures.

  type-git now sets `GIT_TEXTDOMAINDIR` to a path that cannot be a directory, so Git prints its messages untranslated. This also replaces any `GIT_TEXTDOMAINDIR` passed in the `env` of `createGit()` or `git.open()`; one passed in the `env` of a single call is still used. Git sets up translation only when that variable names a directory, and it skips the rest of that setup too:

  - Git's messages are untranslated.
  - `LC_TIME` is not applied, so dates formatted with `%c`, `%a` or `%b` are in English.
  - With Git before 2.39, `LC_CTYPE` is not applied either, so case-insensitive matching of non-ASCII text (`grep -i`, `log -i --grep`) follows the C locale. Git 2.39 and later apply `LC_CTYPE` separately.

  To keep Git's translations, along with any `GIT_TEXTDOMAINDIR` passed in `env`, pass the new option `localizedMessages: true` to `createGit()`, `TypeGit` or `git.open()`.

## 0.8.11

### Patch Changes

- [#429](https://github.com/ash-r1/type-git/pull/429) [`c99dceb`](https://github.com/ash-r1/type-git/commit/c99dceb44d5eef9b2c716cd4c02b834837ab9fb4) Thanks [@ash-r1](https://github.com/ash-r1)! - Keep the typed object-filter and integer-width checks working with Git 2.56. Git 2.56 exits 0 instead of 129 when `-h` is requested directly, so the readonly probes that end in `-h` (`clone --filter=blob:limit=0b1`, `clone --filter=combine:...`, the `pack-objects --max-pack-size=-0` sign check and the decimal-callback family checks) no longer recognized the usage and silently left those values to Git. They now accept the usage with either exit status.

- [#421](https://github.com/ash-r1/type-git/pull/421) [`3e7e10d`](https://github.com/ash-r1/type-git/commit/3e7e10d807712c1dce1f816a55bafe51fc7ed668) Thanks [@ash-r1](https://github.com/ash-r1)! - Close the `init` audit against Git 2.55.0. `git.init()` and strict `init` now refuse `--shared`
  values that Git refuses while it parses options (an octal mode without owner read and write
  other than 0, 1 and 2, or text that is neither a sharing name nor a Git boolean; numbers are
  still written in octal), an empty directory or `--separate-git-dir`, and an initial branch name
  whose `refs/heads/<name>` is not a valid ref name. Git refuses such a branch name only after it
  has created the repository files, and ignores it with a warning when it reinitializes; type-git
  refuses it in both cases. Strict `init` also exits at `-h`, `--help-all` and a lone
  `--git-completion-helper` like Git, without checking later words. The strict runner now also observes Git's boolean grammar for `init --shared`, so a value such as `--shared=0b1` is checked against the binary-integer support of the Git that will run it.

- [#423](https://github.com/ash-r1/type-git/pull/423) [`9af782e`](https://github.com/ash-r1/type-git/commit/9af782e629943012d21885ee965cfe683f403b05) Thanks [@ash-r1](https://github.com/ash-r1)! - Close the `ls-remote` audit against Git 2.55.0. Strict `ls-remote` now refuses, unless
  `--get-url` is given, a `--sort` key that ref-filter cannot parse. `git.lsRemote()` and
  `repo.lsRemote()`, on worktree and bare repositories, check the sort key before running Git too.

## 0.8.10

### Patch Changes

- [#399](https://github.com/ash-r1/type-git/pull/399) [`5c406c0`](https://github.com/ash-r1/type-git/commit/5c406c017ad879bd5fbb538cf8004bd8e1cf7355) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve bundle subcommand help and sole completion exits before file and format checks, including ignored trailing arguments.

- [#405](https://github.com/ash-r1/type-git/pull/405) [`7502eb4`](https://github.com/ash-r1/type-git/commit/7502eb45f8e52bc4ede2146d416199b25c097d39) Thanks [@ash-r1](https://github.com/ash-r1)! - Align `git config` and its seven subcommands with Git 2.55.0 and close their audit scopes.

  Behavior change: `repo.config.getRaw` and `git.config.getRaw` with a key that Git cannot parse now throw a `GitArgumentError` instead of returning `undefined` (or `[]` with `{ all: true }`). Callers that look up keys built from user input should validate them or catch the error.

  - `repo.config` (`getRaw`, `setRaw`, `unsetRaw`, `set`, `add`, `unset`) and `git.config` refuse a key that Git's `git_config_parse_key` rejects: no variable name, no section name when there is no subsection (`.y`; Git accepts `.x.y`, whose section is empty and whose subsection is `x`), characters other than ASCII alphanumerics and `-` in the section or variable name, or a variable name that does not start with a letter. A subsection between the first and last dot may hold any character but a newline, so `A.Sub Section.K-1` is valid; a NUL there passes this check but cannot be passed to Git as an argument, so the Node adapter fails to start the process and the call throws a `GitError` with kind `SpawnFailed`. Git reports such a key with exit 1, the status of a missing key, so `getRaw('bad key')` used to return `undefined`; it now throws a `GitArgumentError`. `renameSection` refuses a new section name that Git rejects (empty, or characters other than alphanumerics and `-` before the first dot).
  - Strict `config get`, `set` and `unset` and the legacy `config` actions check keys at run time; `--url` and `--get-urlmatch` check the URL with Git's `url_normalize` rules; `rename-section` checks the new section name; `set`, `--add`, `--replace-all` and the implicit set with `--type=int`, `bool`, `bool-or-int` or `color` check the value as Git's `normalize_value` converts it (including the C23 `0b` prefix of the recorded libc); `config set` and the legacy write actions refuse a multi-line `--comment`. `config get --type=color --default=<color> ""` stays accepted, as Git prints the default without parsing the empty name; the default must then be a color, and so must the default operand of `--get-color ""`. The second operand of `--get-colorbool` must be a boolean or a 32-bit integer, which Git checks before reading any configuration.
  - Strict `config` and its subcommands accept the parse-options help words and the completion helpers as Git does.
  - Restriction: Git's root parser drops a leading `--` before the legacy action options and keeps reading options up to the first operand that is not one (`git config -- --get k` runs `--get`, `git config -- -l` lists). Strict `config` keeps `--` as the end of options: it refuses a typed option after it, and after a leading `--` it refuses a first operand that starts with `-` (other than a lone `-`).
  - `config` and its seven subcommands are complete under docs/design/audit-completion.md, checked against independent Git 2.55.0 outcomes (scripts/config-closure-corpus.mjs).

## 0.8.9

### Patch Changes

- [#395](https://github.com/ash-r1/type-git/pull/395) [`5b18713`](https://github.com/ash-r1/type-git/commit/5b18713778ab17a656bbca4e853a3e0cf82ec172) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.diff()` now refuses `mergeBase: true` without a target revision unless `staged: true` is also set: `GitArgumentError` before Git runs, and a type error when the call writes `mergeBase: true` and the target can be `undefined`. Git accepts `--merge-base` only with a revision or `--cached` (`git diff --merge-base` alone, or with only paths, prints usage and exits 129), so such a call always failed with `NonZeroExit` before. Options typed `DiffOpts` (where `mergeBase` is a `boolean`) still compile and are checked at run time. `repo.diff(undefined, { mergeBase: true, staged: true })` and `repo.diff('main', { mergeBase: true })` are unchanged. The new `DiffOptsWithoutTarget` type names the options accepted without a target.

- [#392](https://github.com/ash-r1/type-git/pull/392) [`14cf791`](https://github.com/ash-r1/type-git/commit/14cf791382564059be9c554618b642c9ba8572b9) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix `repo.lfsExtra.preDownload()`, which never downloaded anything: it passed object IDs to `git lfs fetch`, which takes refs and rejects an object ID with `Invalid ref argument`, so every object was reported in `skippedCount`. It now resolves `ref` to a commit once, lists that commit's objects with `git lfs ls-files --json`, and runs `git lfs fetch --include= --exclude= <remote> <commit>`; with `oids` only those objects are fetched, through `--include` patterns anchored at their paths. The empty `--include` / `--exclude` keep `lfs.fetchinclude` / `lfs.fetchexclude` from leaving requested objects out, and `-c lfs.fetchrecentalways=false` keeps recent refs from being fetched along with them. The listing is read again afterwards, so `downloadedCount` and `downloadedBytes` count the requested objects that became stored locally during the call (`downloadedBytes` is their exact size, no longer the rounded progress-meter figure), and `skippedCount` counts the other requested objects: already local, not in `ref`, or still not local after the fetch. Objects that are already local are not fetched again.

  `oids` now needs `ref` (a type error, and `GitArgumentError` at run time), because Git LFS cannot fetch an object by ID alone; an empty `oids` list downloads nothing; a `ref` that `git lfs ls-files` cannot read, and a failed `git lfs fetch` (unknown remote, unreachable LFS server), throw `GitError` instead of returning zero counts or counting the objects as skipped; and the arguments are checked before the LFS mode, so `{ oids }` without `ref` throws even with `lfs: 'disabled'`. `batchSize` now sets the most objects per `git lfs fetch --include` call, and a batch is also split when its patterns would pass 24,000 characters (counting the escaping of `"` and `\` on a Windows command line) (paths have no fixed length, and the Windows command line is limited to 32,767); a requested object whose path alone is longer throws `GitArgumentError`. Git LFS has no escape for a comma in `--include`, so a requested object whose only path contains a comma is matched with `?` in that position and another object whose path differs only there is fetched too.

  `git.lfs.version()` now returns the version number (`"3.4.1"`), as `repo.lfs.version()` does, instead of the whole `git lfs version` line (`"git-lfs/3.4.1 (GitHub; linux amd64; go 1.22.2)"`).

- [#401](https://github.com/ash-r1/type-git/pull/401) [`04351ee`](https://github.com/ash-r1/type-git/commit/04351eeba177f4cf38bdeab9ea96e095c5015b4d) Thanks [@ash-r1](https://github.com/ash-r1)! - Document that `repo.lfsExtra.preDownload()` lists and fetches nothing when LFS is disabled for the repository (`lfs: 'disabled'`): every count in the result is 0, even with `oids`, so `downloadedCount + skippedCount` is not the number of requested objects in that mode. The arguments are still checked first. Behavior is unchanged.

- [#398](https://github.com/ash-r1/type-git/pull/398) [`b4bcd7c`](https://github.com/ash-r1/type-git/commit/b4bcd7c745b894cc522df015acd35c0eb442893c) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.clean()` now refuses an empty path before running Git, since Git refuses an empty pathspec.

  The strict `clean` and `rm` refuse an empty path operand, also after `--`, as Git 2.55.0 does. The strict `rm` no longer requires a path operand: below the top level of the work tree Git takes the current directory as the pathspec, so `rm -r` without paths succeeds there, and only Git can tell whether "No pathspec was given" applies. The clean, rm and mv audits now record closures over their Git 2.55.0 source, checked against independent Git runs, including pathspec magic and paths outside the repository. `clean` without `-f`, `-n` or `-i` is still left to Git, since `clean.requireForce` comes from configuration.

- [#391](https://github.com/ash-r1/type-git/pull/391) [`bd491f4`](https://github.com/ash-r1/type-git/commit/bd491f49da0b59ac8a20ab0e062d48bde8f1c130) Thanks [@ash-r1](https://github.com/ash-r1)! - Update the README audit status: `checkout` and `tag` are now audited against Git 2.55.0, so 33 of 428 strict command scopes are audited.

- [#400](https://github.com/ash-r1/type-git/pull/400) [`76d696d`](https://github.com/ash-r1/type-git/commit/76d696d129d321b15f89c5f17a21aeb3ecee3c09) Thanks [@ash-r1](https://github.com/ash-r1)! - Align the `remote` subcommands with Git 2.55.0 and close their audit scopes.

  - `repo.remote.add()` and strict `remote add` refuse a name that Git's `valid_remote_name` rejects (for example `''`, `'a b'` or `'n/'`), and `remote rename` refuses such a new name unless it equals the old one. With `-f`, strict `remote add` refuses a `-t` branch that makes the written fetch refspec unparsable (for example an empty branch).
  - `repo.remote.setHead()` and strict `remote set-head` refuse a remote and branch whose `refs/remotes/<remote>/<branch>` cannot be a valid ref name, a remote whose name fails `valid_remote_name` with `auto`, and a `delete` of a remote with an empty, `.` or `..` path component. Strict `remote set-url --delete` without `--push` refuses a pattern that its conservative POSIX extended regex reader can show matches every URL (such as `''`, `'^'`, `'.*'`, `'x*'`, `'[[:alpha:]]*'`, `'^.*$'` or `'^$|^.+$'`), which Git always refuses; patterns the reader does not model (such as collating elements like `'[[.a.]]*'`) or whose reading differs between regex libraries (such as `'(^.*$){2,}'`) are passed to Git, which decides.
  - Strict `remote update` now refuses dash-prefixed operands even after `--`, because Git passes them to `git fetch` without a separator, where they are read as options such as `--upload-pack`. Strict `remote add` and `remote rename` refuse a (new) name starting with `-` (other than a lone `-`) for the same reason: `git remote add -f`, `git fetch --all` and `git remote update` later pass remote names to `git fetch` the same way.
  - Strict `remote` dispatches a known subcommand word (after an optional `-v`, `--verbose` or `--no-verbose`) to that subcommand's grammar and refuses any other operand as an unknown subcommand, and the subcommands accept Git's help words and completion helpers where Git's option parser exits on them.
  - `remote` and its eleven subcommands are complete under docs/design/audit-completion.md, checked against 4,393 independent Git 2.55.0 outcomes (scripts/remote-closure-corpus.mjs).

- [#394](https://github.com/ash-r1/type-git/pull/394) [`a5d84a1`](https://github.com/ash-r1/type-git/commit/a5d84a1bbdc2dad6c9fad090c7e85dcd18436016) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.cherryPick()` and `repo.revert()` now refuse, before running Git and outside `abort`, `continue` and `skip` (which do not pass the commit list to Git), an empty commit list (Git prints usage) and an empty commit (Git reads it as a bad revision). They no longer refuse `strategy` together with `abort`, `continue` or `skip`, since Git 2.55.0 applies `--strategy` after checking the control options and accepts the combination; `continue` and `skip` resume the remaining commits with that strategy, so an empty one is still refused there, and only `abort` leaves it unchecked. Older Git releases, such as 2.25, refuse the combination themselves.

  The strict `cherry-pick` and `revert` commands now refuse, in types and at runtime, as Git 2.55.0 does: an empty revision anywhere (also after `--`) without `--ignore-missing`; `-<n>` with `--quit`, `--continue`, `--abort` or `--skip`; and a replay whose only revision options (such as `--no-walk`, `--reverse` or `-1`) add no commit. Two cases are still left to Git, which refuses them as an empty commit set: a commit set whose only inputs are negated (`--not`, `^<rev>`), and empty revisions given with `--ignore-missing` and no other revision. `--ignore-missing` makes Git skip revisions that do not resolve, so the strict commands accept an empty revision next to a valid one. `repo.cherryPick()` and `repo.revert()` have no `--ignore-missing` option, so outside `abort`, `continue` and `skip` they refuse every empty commit. The cherry-pick and revert audits now record a closure over their Git 2.55.0 source, checked against independent Git runs.

- [#408](https://github.com/ash-r1/type-git/pull/408) [`bb5e1b9`](https://github.com/ash-r1/type-git/commit/bb5e1b9901153784cd87224cfcb4fe55e650a426) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify more ssh server refusals. `GitError.isRetryable()` no longer reports them as retryable network failures, because Git's trailing `fatal: Could not read from remote repository.` line no longer decides their category.

  These refusals are now `auth`, so `needsAuthentication()` is true:

  - GitHub's read-only deploy key (`ERROR: The key you are authenticating with has been marked as read only.`)
  - GitLab's `You are not allowed to push code to this project.`, the matching download and upload messages, and its read-only deploy key (`This deploy key does not have write access to this project.`)
  - Bitbucket Cloud's `repository access denied.`, with or without the older `conq: ` prefix

  These missing or hidden repositories are now `unknown`:

  - GitLab's `A repository for this project does not exist yet.` and `You can't push code to an archived project.`
  - Bitbucket Cloud's `The requested repository either does not exist or you do not have access.`
  - Bitbucket Data Center's `The requested repository does not exist, or you do not have permission to access it.`

  A GitLab pre-receive rejection for protected branches is unchanged.

- [#407](https://github.com/ash-r1/type-git/pull/407) [`1d79ada`](https://github.com/ash-r1/type-git/commit/1d79adafb64f9721db5ce283b3fd3825917481ab) Thanks [@ash-r1](https://github.com/ash-r1)! - Make intermittent Windows CI failures in the test suite less likely: the native `git svn` availability probe gets a 45-second budget, and the native help tests retry removing their copied executable while Windows still holds it (test-only; no runtime or type change).

- [#396](https://github.com/ash-r1/type-git/pull/396) [`c7cc350`](https://github.com/ash-r1/type-git/commit/c7cc35027bfd283e8959f76fbce7c3bdc00ed927) Thanks [@ash-r1](https://github.com/ash-r1)! - Make the sharded `test:types` check skip `test/types/*.test.ts` and `*.spec.ts` files, matching the `exclude` of `tsconfig.contracts.json` (development tooling only; no runtime or type change).

- [#406](https://github.com/ash-r1/type-git/pull/406) [`17ceba4`](https://github.com/ash-r1/type-git/commit/17ceba443dd157fafff944318c3db1866ee34853) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify more transport failures from the messages Git and its transports print.

  - A repository that an ssh server reports as missing (GitHub `ERROR: Repository not found.`, GitLab `The project you were looking for could not be found…`, Bitbucket `conq: repository does not exist.`) is no longer `network`, so it is not reported as retryable. Git prints `Could not read from remote repository` after these messages, which used to make them `network`.
  - GitHub's ssh refusal `ERROR: Permission to <repo> denied to <user>.` is `auth`.
  - TLS connections closed or reset by the peer are `network`: `SSL_ERROR_SYSCALL` (OpenSSL, LibreSSL), `unexpected eof while reading` (OpenSSL 3), GnuTLS (`The TLS connection was non-properly terminated`, `GnuTLS recv error (-9)` / `(-54)`, `Error in the pull/push function`) and Windows Schannel (`failed to receive handshake`, `server closed abruptly`, `failed to read data from server`, `failed to send initial handshake data`). These can also persist, for example behind a TLS-intercepting firewall, so retry a bounded number of times. Certificate problems and other TLS errors stay `unknown`.
  - HTTP/2 streams the server closed or reset (`HTTP/2 stream <n> was not closed cleanly`, `HTTP/2 stream <n> reset by …`, `… was closed cleanly, but before getting all response header fields`, `Error in the HTTP2 framing layer`) are `network`.
  - HTTP 408 and 429 are `network`, like 502, 503 and 504. A server that answers 429 expects the client to wait, so retry with a backoff.

- [#403](https://github.com/ash-r1/type-git/pull/403) [`18f3c2a`](https://github.com/ash-r1/type-git/commit/18f3c2a76e9c252062ac6c6d618064057d96e9ad) Thanks [@ash-r1](https://github.com/ash-r1)! - Classify transport failures from the messages real Git prints, so that `GitError.category`, `isRetryable()` and `needsAuthentication()` give the right answer for them.

  - HTTP(S) failures are now `network` when Git reports a curl error that means the server could not be reached or the transfer broke off: an unresolvable host, a refused, reset or timed-out connection (`Failed to connect to …`, `Couldn't connect to server`, `Recv failure`, `Connection was reset`), an empty or truncated reply (`transfer closed with …`, or `end of response with … bytes missing` from curl 8.6 and later), a transfer stopped by `http.lowSpeedLimit` / `http.lowSpeedTime`, and HTTP 502, 503 and 504. This covers both forms Git prints, `fatal: unable to access '<url>': …` and `error: RPC failed; … curl <code> …` (during the pack transfer). Before, only messages that start with `fatal: Could not resolve host` or carry `Connection timed out` / `Connection refused` after `fatal: unable to access` were matched, which current Git and curl rarely print, so most of these failures were `unknown`. The curl errors are read only on those Git lines, so hook output or `remote:` lines that mention a connection are not taken for a network failure.
  - A refused `git://` connection (`fatal: unable to connect to <host>:`) is `network`.
  - HTTP 403 is `auth`, like 401.
  - A missing repository (`… does not appear to be a git repository`, printed for a missing local path, a `file://` URL or an unknown remote name, followed by `Could not read from remote repository`) is no longer `network`, so it is not reported as retryable. When that message appears, the error is `unknown` even if another remote of the same `fetch --all` failed with a network error.

- [#402](https://github.com/ash-r1/type-git/pull/402) [`de9aef4`](https://github.com/ash-r1/type-git/commit/de9aef4ec287fe00c7f21a6351122f380a49415a) Thanks [@ash-r1](https://github.com/ash-r1)! - Align the `worktree` subcommands with Git 2.55.0 and close their audit scopes.

  - `repo.worktree.add()` and strict `worktree add` refuse a `-b`/`-B` name that Git's branch-name check rejects (for example `''`, `'a b'`, `'HEAD'` or `'-D'`). Git hands that name to a `git branch` child without `--`, so a dash-prefixed name was read as a `git branch` option: `git worktree add -b -D <path> <branch>` deleted `<branch>`. `repo.worktree.add()` now refuses an empty `branch` instead of dropping it, and passes `branch` together with `orphan` as `--orphan -b <branch>` instead of ignoring it.
  - Without `-b`, `-B`, `--detach` or a commit-ish, Git names the branch after the path's last component. `repo.worktree.add()` and strict `worktree add` refuse a path whose last component Git rejects as a branch name, such as `../-D` or `../HEAD/`. Leading and trailing separators are left to Git: Git 2.55 keeps a leading one and a trailing one after an inner separator in the name, so it refuses `/dir` or `../dir/` but accepts `dir/`, while Git 2.56 drops them. A backslash is read as a separator on every platform, so on POSIX, where Git keeps `foo\bar` whole and refuses it as a branch name, that refusal is also left to Git.
  - With a commit-ish, Git silently replaces the `-b`/`-B` name with the commit-ish when the commit-ish does not resolve but names a unique remote-tracking branch; `repo.worktree.add()` and strict `worktree add` still refuse an invalid `-b`/`-B` name there.
  - Strict `worktree add` refuses a commit-ish starting with `-` (other than `-`) even after `--`, because Git passes it to the same `git branch` child, and refuses `--track`/`--no-track` with `--detach`, which Git always rejects (also in `repo.worktree.add()`).
  - `repo.worktree.prune()` and strict `worktree prune`/`worktree list` refuse, at run time, an `--expire` value that Git reports as a malformed expiration date.
  - Strict `worktree` requires a registered subcommand, and the subcommands accept Git's help words and completion helpers where Git's option parser exits on them.
  - `worktree` and its eight subcommands are complete under docs/design/audit-completion.md, checked against independent Git 2.55.0 outcomes (scripts/worktree-closure-corpus.mjs).

## 0.8.8

### Patch Changes

- [#388](https://github.com/ash-r1/type-git/pull/388) [`a799121`](https://github.com/ash-r1/type-git/commit/a7991216b5d911c1bd2c0e685fbb3c30e488137e) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `probeBare: false` to the `open` / `openRaw` / `openBare` options. Opening first runs `git -C <path> rev-parse --is-bare-repository`, where Git applies `safe.directory` and `safe.bareRepository`, and on failure falls back to `git --git-dir <path> rev-parse --is-bare-repository`. Git trusts an explicit `--git-dir`, so that fallback can find a bare repository the first probe refused (for example one owned by another user, or one refused by `safe.bareRepository=explicit`); `openRaw` and `openBare` then return it, and `open` throws `NotWorktreeRepo` as for any bare repository. With `probeBare: false` the fallback is skipped and such a path fails with `NonZeroExit` (`Not a git repository: <path> (<first probe's fatal: line>)`, with that probe's `exitCode` and `stderr`). Without the option the fallback still runs. A non-boolean `probeBare` throws `GitArgumentError`.

  By default (without `probeBare: false` or `untrusted: true`), opening a non-bare Git directory (such as `<worktree>/.git`) that the `git -C <path>` probe refuses, for example for dubious ownership, now fails with `NonZeroExit` (`Not an openable repository: <path> (<first probe's fatal: line>)`) instead of `open` / `openRaw` returning a `WorktreeRepo` whose commands all failed the same way, and instead of `openBare` failing with `NotBareRepo`. With `probeBare: false` such a path fails with `Not a git repository` as above, and with `untrusted: true` (and `probeBare` unset) it still fails with `Not a worktree or bare repository`.

## 0.8.7

### Patch Changes

- [#381](https://github.com/ash-r1/type-git/pull/381) [`29a1d10`](https://github.com/ash-r1/type-git/commit/29a1d10041e0d2ccd2722055840b397d2e9bee0c) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed worktree APIs for Git commands that answer through their exit code. Each one returns the answer for the "yes" and "no" exit codes and still throws `GitError` for any other exit (such as 128 for an unknown revision), a cancelled call, or a native signal:

  - `repo.isAncestor(ancestor, descendant)` runs `git merge-base --is-ancestor` and returns `true` on exit 0, `false` on exit 1.
  - `repo.refExists(ref)` runs `git show-ref --verify --quiet` and returns `false` on exit 1. `ref` is a full ref name or `HEAD`; short names are not expanded.
  - `repo.checkIgnore(paths, { noIndex? })` runs `git check-ignore -v -z --stdin`, sending the paths on standard input, and returns the ignored paths in input order, or `[]` on exit 1. A path that a negated pattern re-includes is left out, also on Git 2.25, which reports it without `-v`. A leading `:` in a path is matched literally, not as pathspec magic.
  - `repo.hasDiff(target?, { staged?, ignoreWhitespace?, paths? })` runs `git diff --quiet --no-ext-diff --no-textconv --no-renames` and returns `true` on exit 1, `false` on exit 0. `target` is always read as a revision (`--` follows it), never as a path. A renamed file counts as a difference, also with `ignoreWhitespace`.

  Revisions and refs that are empty or start with `-` (other than a lone `-`), and `checkIgnore`/`hasDiff` paths that are not an array of strings or contain a NUL character, are refused with `GitArgumentError` before Git runs. New option types: `CheckIgnoreOpts`, `HasDiffOpts`.

- [#385](https://github.com/ash-r1/type-git/pull/385) [`54c7b90`](https://github.com/ash-r1/type-git/commit/54c7b90ee0bb057ae433b06671758bce402f1852) Thanks [@ash-r1](https://github.com/ash-r1)! - Report when Git closes standard input before reading all of it. `RawResult` (from `raw()` and strict `command()`) and the adapter `SpawnResult` get an optional `stdinError`: the error code or name of the failed write (`EPIPE`, or `EOF` on Windows, from the Node adapter; `BrokenPipe` from the Deno adapter). Git's own exit result is unchanged. The new `failOnStdinError: true` option on `raw()` and strict `command()` throws a `GitError` with the new kind `StdinWriteFailed` for such a result when Git exited with 0 and the call was neither aborted nor ended by a signal (a non-zero exit is reported as before: a returned result carries `stdinError`, while the `NonZeroExit` error thrown with `throwOnNonZero` does not); a non-boolean value throws `GitArgumentError`. The default still ignores the failure, because many commands legitimately stop reading early. `repo.lfs.push({ objectId: oids, stdin: true })` turns it on, because `git lfs push --stdin` reads every line it is sent: if it exits with 0 without reading the OID list and a write fails (see the limits below), the call now throws `StdinWriteFailed` instead of reporting success.

  Limits: a write fails only when Git has already closed its standard input (by exiting or closing it) when the write is made. Input that fits in the pipe or socket buffer (64 KiB to several hundred KiB depending on the OS and runtime) is usually written in full before that, so a small unread input is usually not reported, by `failOnStdinError` or by `lfs.push` (empty input is never written), and the Bun adapter cannot observe write failures, so it never sets `stdinError`. Custom adapters may set `stdinError` in their `SpawnResult`; one that does not keeps working, and `failOnStdinError` then never throws.

## 0.8.6

### Patch Changes

- [#375](https://github.com/ash-r1/type-git/pull/375) [`d84a144`](https://github.com/ash-r1/type-git/commit/d84a14469988a77724b2cf61fd5f4f920118314c) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix Git LFS results that only mocked output had covered, found by new tests against a real `git-lfs`:

  - `onLfsProgress` now fires for `repo.lfs.pull()`, `fetch()`, `push()`, `checkout()` and `lfsExtra.preUpload()`. These `git lfs` commands print their progress meter to stdout, which was never read, and `checkout()` did not pass the callback on.
  - LFS progress sizes and rates use decimal units as Git LFS prints them (`1.5 MB` is 1,500,000 bytes, not 1,572,864), up to `PB` and `PB/s`.
  - `LfsProgress.bytesTotal` is no longer estimated from `percent`, which Git LFS computes from finished files, not bytes (1 MB done of a 1 MB + 999 MB transfer gave a 2 MB total). Git LFS does not print the total, so `bytesTotal` is 0 until every file has finished and then equals `bytesSoFar`.
  - `lfsExtra.preUpload()` now reports `uploadedBytes` (it was always 0), taken from the Git LFS progress meter.
  - `repo.lfs.trackList()` now returns the tracked patterns (it always returned an empty list). It reads `git lfs track --json` (Git LFS 3.2+), which keeps a pattern and its lockable flag apart, and falls back to the text listing on older Git LFS, where it handles `[lockable]` patterns, directories whose names contain spaces or parentheses, and translated headers.

## 0.8.5

### Patch Changes

- [#377](https://github.com/ash-r1/type-git/pull/377) [`8279afa`](https://github.com/ash-r1/type-git/commit/8279afadaf32f9cd555d56036eb9b22dd0621cf6) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.checkout()` with `createBranch`, `forceCreateBranch` or `orphan` now puts the target directly after `-b`, `-B` or `--orphan`. Before, other options such as `track`, `createReflog` or `force` came in between, so Git read the first of them (for example `--track`) as the new branch name and refused it. `repo.checkout()` also now refuses, before running Git:

  - an empty target, an invalid new branch name, and, with `track` but no creation mode, a target from which Git cannot derive a branch name (such as `main`);
  - `force` with `merge` or `conflict`, `track` with `detach` or `orphan`, and, when checking out paths, `force` with `ours` or `theirs`;
  - a `startPoint` without `createBranch`, `forceCreateBranch` or `orphan`, which Git reads as a path to check out of the target (use `checkout(paths, { source })` for that);
  - a path checkout with an empty path list and no (or an empty) `pathspecFromFile`, which Git ran as a branch switch: `checkout([], { source })` moved HEAD to the source, and `force` discarded local changes.

  The strict `checkout` now matches Git 2.55.0 for every argument refusal that does not depend on the repository, in types and at runtime:

  - an empty operand, an empty or invalid `-b`, `-B` or `--orphan` name, and `--track` or `--no-track` without a creation mode when the first word cannot name a new branch (it is missing, follows `--`, or has no `/` part);
  - path-only options (`--overlay`, `--no-overlay`, `--ours`, `--theirs`) when checkout is certain to switch branches, branch-only options (`-b`, `-B`, `--orphan`, `-l`, `--detach`, `--track`) when it is certain to update paths, which includes any second operand, and any path-only option together with any branch-only option, which Git refuses in either mode;
  - `--ours` or `--theirs` with `--force` or a merge, and `--merge`, `--conflict`, `--ours` or `--theirs` when a reference before `--` names the tree to check paths out of.

  Refusals that depend on whether a single operand resolves, or on what a pathspec file contains, are still left to Git. The checkout audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.

- [#374](https://github.com/ash-r1/type-git/pull/374) [`56cdfa6`](https://github.com/ash-r1/type-git/commit/56cdfa69338a3f2fbe64ae8a360d121a98ed6a93) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.symbolicRef(name)` (read mode) now returns `undefined`, as its return type already said, when `name` is not a symbolic ref or does not exist, for example a detached `HEAD`. It runs `git symbolic-ref --quiet <name>` and maps Git's exit 1 to `undefined`; other failures, such as an invalid ref name or a symbolic ref loop (exit 128) or a cancelled call, still throw `GitError`. Before, every read of a non-symbolic ref threw. The read and write forms now have separate overloads: `symbolicRef(name)` returns `Promise<string | undefined>` and `symbolicRef(name, newRef)` returns `Promise<undefined>`.

  `repo.remote.getUrl(name, { allowMissing: true })` (worktree and bare repositories) returns `undefined` instead of throwing when the remote is not configured in the repository's own configuration (Git exits with 2, `No such remote`; a remote defined only in global or system configuration counts as missing, as it does for `git remote get-url`); its return type is then `Promise<string | undefined>`. Git before 2.30 exits with 128 for a missing remote; with those versions the name counts as missing when `git remote` does not list it. Without `allowMissing`, a missing remote still throws `GitError` and the return type stays `Promise<string>`. The new options type is `RemoteGetUrlOpts`.

- [#373](https://github.com/ash-r1/type-git/pull/373) [`ede6bf8`](https://github.com/ash-r1/type-git/commit/ede6bf8c403980b45c8f394512632257b03f0691) Thanks [@ash-r1](https://github.com/ash-r1)! - Update the README for the 0.8 release line: the development status now describes the light main entry point and the opt-in `type-git/strict` entry, and lists which command scopes are audited against Git 2.55.0 (31 of 428) and which are typed but not yet audited. Add a migration guide for 0.8 (`docs/migrations/0.8.0.md`, also on the documentation site in English and Japanese) that covers the calls whose meaning changed (`status` `findRenames`, `reset` with a path, `branch.create` with `setUpstreamTo`, `switch` with `create`, empty strings), the calls now refused before Git runs, and the `open()` error changes of 0.8.3 and 0.8.4.

- [#378](https://github.com/ash-r1/type-git/pull/378) [`af3f1a7`](https://github.com/ash-r1/type-git/commit/af3f1a712f2617bdcf577f6f3d38271d428b8a18) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.tag.create()` now refuses a tag name that Git refuses in every repository (empty, starting with `-`, `HEAD`, or an invalid `refs/tags/<name>` such as `a..b`) and a `cleanup` mode other than `strip`, `verbatim` and `whitespace`. `repo.tag.delete()` refuses a name that can never name a tag, and `repo.tag.list()` checks `sort` as a ref-filter sort key, as `repo.branch.list()` already does.

  The strict `tag` now matches Git 2.55.0 in more places. In types and at runtime, it checks the new tag name (also after `-n-1`, which does not select list mode), every name given to `-d` or `-v`, an empty operand outside list mode, and the same tag named twice with `-d`. At runtime, it also checks `--sort` keys in every mode and `--format` in list and verify modes. The tag audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.

## 0.8.4

### Patch Changes

- [#370](https://github.com/ash-r1/type-git/pull/370) [`8d14dfe`](https://github.com/ash-r1/type-git/commit/8d14dfee85d7a14275025290ca1dd7ca13595f0f) Thanks [@ash-r1](https://github.com/ash-r1)! - Report an absolute path that does not exist (or, on Linux and macOS, is a file or has a file along it) passed to `git.open()`, `openBare()`, or `openRaw()` as `NonZeroExit` (`Not a git repository: <path> (cannot change to '<path>': <reason>)`, where `<reason>` is `No such file or directory` for a missing path and `Not a directory` for a file or a path with a file along it), the same as a relative path, instead of `SpawnFailed` with `spawn git ENOENT`, which looked like a missing Git binary. A start failure while the path is a usable directory (such as a missing Git binary) or for another reason (such as a permission error) is still `SpawnFailed`. The Bun adapter's `fs.exists()` now returns `true` for directories, as the Node and Deno adapters do; this also keeps `clone` cleanup on abort from deleting a destination directory that already existed.

  Add `throwOnNonZero` to strict `command()` options. With `{ throwOnNonZero: true }`, a non-zero exit, abort, or native signal throws the same `GitError` as `raw()` for the executed argv; the default still returns the result.

## 0.8.3

### Patch Changes

- [#367](https://github.com/ash-r1/type-git/pull/367) [`48b2197`](https://github.com/ash-r1/type-git/commit/48b2197bf908ddf2bcc1326a38f91bd61be58004) Thanks [@ash-r1](https://github.com/ash-r1)! - `open` / `openRaw` / `openBare` keep the cause of a failed open. When both probes fail, the
  `GitError` message ends with the first probe's `fatal:` line (for example
  `detected dubious ownership`), and `context.firstProbe` holds that probe's `argv`, `exitCode`,
  and `stderr`. Git commands on a bare repository opened by an absolute path now run with
  `cwd: <gitDir>`, as worktree commands already ran in `<workdir>`, so an `ExecAdapter` always
  receives `cwd` for an absolute repository path. As with worktrees, relative path arguments of
  such a bare repository (for example `repo.raw(['archive', '-o', 'out.tar', 'HEAD'])`) now resolve
  inside the repository instead of the host process's current directory. A relative repository path
  no longer gets `cwd`, which fixes opening a repository by a relative path (Git was pointed at
  `<path>/<path>`). A relative
  `gitBinary` path (for example `./tools/git`) is now anchored to the host process's current
  directory when Git runs with a repository `cwd`, instead of being looked up inside the repository,
  and relative or empty `PATH` entries (from `pathPrefix`, `env`, a per-call override, or the
  inherited environment) are anchored the same way.

- [#368](https://github.com/ash-r1/type-git/pull/368) [`2d96f73`](https://github.com/ash-r1/type-git/commit/2d96f7378f776bafc8ea4661c63784084657b316) Thanks [@ash-r1](https://github.com/ash-r1)! - `git.raw()`, `TypeGit#raw()`, `repo.raw()` and `bareRepo.raw()` accept `throwOnNonZero: true` (new `RawExecOpts`
  type). With it, a non-zero exit, a cancelled call, or a call killed by a signal throws the same
  `GitError` a typed operation would (`kind`, `category`, and `context.argv` / `exitCode` /
  `stdout` / `stderr` / `workdir` / `gitDir`) instead of returning the result. Without it, `raw()`
  still returns every result. A non-boolean value throws `GitArgumentError`.

## 0.8.2

### Patch Changes

- [#364](https://github.com/ash-r1/type-git/pull/364) [`6d7fe58`](https://github.com/ash-r1/type-git/commit/6d7fe58a95ac0c5377ac008838d828eff178eb85) Thanks [@ash-r1](https://github.com/ash-r1)! - The convenience-API fields listed below no longer treat an empty string as an omitted value. Previously truthiness checks dropped `''`, so a different Git command ran: `repo.reset('')` ran `git reset` and unstaged changes, `repo.rebase({ upstream: '' })` rebased onto the configured upstream, `repo.tag.create(name, { commit: '' })` tagged HEAD, and `repo.branch.list({ contains: '' })` listed every branch. Each value now behaves as Git treats the same word:

  - Refused with `GitArgumentError` before Git runs, because Git rejects the empty word in every repository: `reset`/`diff` target, `log` `ref`, `rebase` `upstream`/`onto`, `restore` and path `checkout` `source`, `checkout`/`switch`/`branch.create` `startPoint`, `commit` `fixup`/`squash`/`reuseMessage`/`file`/`date`, `tag.create` `commit`, `worktree.add` `commitish`, `worktree.prune` `expire`, `pull` `remote`, `lfs.lsFiles` `ref`, `revListCount` `ref`, `remote.setHead` `branch` (when neither `auto` nor `delete` is set; those ignore `branch`), `submodule.add` `branch`/`name`/`reference`, `submodule.update` `filter`, `merge`/`pull`/`rebase`/`cherryPick`/`revert` `strategy`, `branch.list`/`tag.list` `contains`/`noContains`/`merged`/`noMerged`/`pointsAt`, `tag.list` and `lsRemote` `sort`, and `git.init` `initialBranch`/`separateGitDir`.
  - Forwarded to Git, which decides: these words differ from omitting the option, and Git accepts them with a meaning of its own unless noted: `commit` `message` (`-m ''`; with `allowEmptyMessage: true` this creates a commit with an empty message instead of opening an editor, and without it, including with `amend: true`, Git aborts on the empty message), `merge` `message` (Git aborts with "Empty commit message" when the merge needs a commit, such as with `ff: false`), `merge` `intoName`, `commit` `author` (Git matches it against existing authors, so it fails in a repository without commits), `pull` `branch` (the remote's HEAD), `log` `since`/`after`/`until`/`before`, `show` `format`, `tag.list` `pattern`, `remote.add` `track` (Git writes a refspec that later commands refuse), `tag.create` `localUser` (`-u ''` still signs), `show` `decorateRefs`/`decorateRefsExclude`, `submodule.update` `reference`, `git.init` `template`, `pathspecFromFile` (Git 2.43 cannot open an empty file name, newer Git ignores it), and `diff` `pickaxe` (as `-S ''`; how Git handles it depends on the version).

  `repo.reset()` and `repo.diff()` also reject the literal `''` as `target` at compile time through the new `NonEmptyOperand<T>` type; a value typed as plain `string` still compiles and is refused at runtime. To run `git reset` or `git diff` without a revision, leave `target` out or pass `undefined`. Code that is generic over the target type (`<S extends string>(s: S) => repo.reset(s)`) passes the type argument explicitly (`repo.reset<string>(s)`).

## 0.8.1

### Patch Changes

- [#363](https://github.com/ash-r1/type-git/pull/363) [`6def1c9`](https://github.com/ash-r1/type-git/commit/6def1c9b82147df2ba7cbb84dcc93b53c0f90975) Thanks [@ash-r1](https://github.com/ash-r1)! - Shrink the published `type-git/strict` files from about 8.6 MB to about 5.4 MB without changing its API or types.

  - `dist/strict/index.d.cts` goes from 5.4 MB to 3.6 MB. The generated command catalogue already shares repeated option, effect, predicate and parser definitions in source, but declaration emit expanded each shared definition at every use; the declarations now refer to the shared definition with `typeof` instead. The resulting types are the same.
  - The compact command catalogue (1.5 MB of text) was embedded in both `dist/strict/index.js` and `dist/strict/index.cjs`. It now lives once in `dist/strict/command-data.cjs`, which the CommonJS entry loads with `require()` and the ESM entry with a default import. The file holds only a string, so loading it from both module systems does not duplicate any class or state. ESM bundlers need CommonJS interop for this file (esbuild, webpack, Vite and Rollup with `@rollup/plugin-commonjs` provide it).

  The main, `node`, `bun` and `deno` entry points are unchanged and still do not load anything from `dist/strict`. Applications that never import `type-git/strict` can leave `node_modules/type-git/dist/strict/` out of what they ship.

## 0.8.0

### Minor Changes

- [#353](https://github.com/ash-r1/type-git/pull/353) [`11161b4`](https://github.com/ash-r1/type-git/commit/11161b49d41aa6e9326bfc2b99cab9f8d19fd6af) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change:** `repo.branch.create(name, { setUpstreamTo })` now creates the branch and then sets its upstream with a second `git branch --set-upstream-to` command. Before, it passed `--set-upstream-to` to the create command, which Git treats as a separate action: it refused a new name (or a start point) and, for an existing name, only changed its upstream without creating anything. If the second command fails, the branch has already been created (or, with `force`, reset). `setUpstreamTo` together with `recurseSubmodules` is now refused before Git runs.

  The strict API now refuses `git branch` with `--verbose` and a final `--column` that explicitly enables columns (for example `--column`, `--column=always`, `--column=row` or `--column=dense`), which Git rejects; `--column=auto` stays with native Git because it depends on the terminal. The branch audit now records a closure over `builtin/branch.c`, checked against independent Git 2.55.0 runs, with the `--format`/`--sort` grammar and branch name syntax left as explicit open items.

- [#356](https://github.com/ash-r1/type-git/pull/356) [`012f8ef`](https://github.com/ash-r1/type-git/commit/012f8ef9035e44439e87358fc357f5554bce4857) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change (strict API):** `strict(repo).command()` now checks more of `git diff`, `git log` and `git show` against Git 2.55.0, and the four audit scopes `diff`, `diff --no-index`, `log` and `show` are recorded as complete.

  - `log -L` and `show -L` check the `<range>:<file>` syntax as Git does before it reads the repository: a `:` and a file name must follow the range, absolute line numbers must be positive, a relative `+0`/`-0` is refused, and a `/regex/` that ends in a backslash is refused. Matches against the file stay with Git.
  - `log` and `show` refuse a negative final count while `--max-count-oldest` is in effect. Git 2.55.0 crashes on it whenever the walk yields a commit and exits normally when the walk is empty; the strict API refuses it either way.
  - `diff --cached` (or `--staged`) without revisions refuses a final `--since`/`--after` or `--until`/`--before` date, as it already refused a final `--max-age` or `--min-age` other than `-1`; a later `--max-age=-1` or `--min-age=-1` resets the filter and is accepted. Git prints usage for these, except for a date text that resolves to exactly its default in the local time zone, which the strict API still refuses.
  - `diff` refuses a bare `-` before `--`. Git refuses it too, except in implicit no-index mode (outside a repository, or with exactly two words of which one is a path outside the worktree), where it reads standard input; the strict API offers that through the `diff --no-index` scope.
  - `diff --git-completion-helper` and `--git-completion-helper-all` are accepted when the option is the only argument, with no other option, `--` or path.

- [#343](https://github.com/ash-r1/type-git/pull/343) [`5c12262`](https://github.com/ash-r1/type-git/commit/5c122621dc407c76c73b90141ea1c82ea077c792) Thanks [@ash-r1](https://github.com/ash-r1)! - `raw()` on `Git`, `WorktreeRepo` and `BareRepo` accepts a `stdin` option (string or bytes), so data
  such as commit messages, object contents or path lists can be sent to Git on standard input instead
  of through argv, where a value starting with `-` could be read as an option. Git's stdin is still
  closed (empty) when `stdin` is omitted.

- [#358](https://github.com/ash-r1/type-git/pull/358) [`964b443`](https://github.com/ash-r1/type-git/commit/964b4434b2a59053f1af6921fd6f969a0bcd2531) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.rebase` now refuses, before Git runs, option combinations that Git always refuses:

  - `abort`, `continue` or `skip` together with any other option (Git prints usage);
  - `apply` or `whitespace` together with an option that selects or requires the merge backend (`strategy`, `strategyOption`, `exec`, `rebaseMerges`, `updateRefs: true`, `autosquash: true`, `empty`, `rescheduleFailedExec: true`), with `root` without `onto`, with `reapplyCherryPicks` without `keepBase`, and `whitespace` with `ignoreWhitespace` unless `apply` is set;
  - a `whitespace` value other than `nowarn`, `warn`, `error`, `error-all`, `fix` or `strip`;
  - an `exec` command that contains a newline or is blank.

  `empty` now also accepts `'stop'`, the current name of the deprecated `'ask'`.

  The strict API (`type-git/strict`) now also checks `git rebase` values the way Git 2.55.0 does: `--trailer` must not be empty or start with `=`, `--exec` must not be blank or span lines, `-C` takes digits, `--whitespace` takes one of apply's actions (or an empty value), and an empty `--onto` or operand is refused. The rebase audit is now complete: its closure over `builtin/rebase.c` names every refusal site of the Git 2.55.0 source and is checked against 7,857 independent Git 2.55.0 rebases.

- [#358](https://github.com/ash-r1/type-git/pull/358) [`964b443`](https://github.com/ash-r1/type-git/commit/964b4434b2a59053f1af6921fd6f969a0bcd2531) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.reset(target)` now passes `--` after the target, so Git always takes the target as a revision. Before, a file or directory with the same name as the target made Git refuse the reset as ambiguous, and a target that did not name a commit was taken as a path. Callers that passed a path to unstage it must now use `repo.raw(['reset', '--', path])` or `git restore --staged`; `repo.reset('a.txt')` fails because `a.txt` is not a revision.

  The strict API now refuses an empty operand for `git reset`, which Git refuses wherever it appears: as an ambiguous first word, as an empty pathspec, or as a revision. The reset audit is now complete: its closure over `builtin/reset.c` names every refusal site of the Git 2.55.0 source and is checked against 6,370 independent Git 2.55.0 runs.

- [#351](https://github.com/ash-r1/type-git/pull/351) [`430bd25`](https://github.com/ash-r1/type-git/commit/430bd257df00cb819bf90fe83c61ee27717ba9e1) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.status()` now refuses `ignored: 'matching'` with `untracked: 'no'`, which Git rejects.

  **Behavior change:** a numeric `findRenames` is now a whole percentage from 1 to 100, emitted as `--find-renames=<n>%`. Git reads digits without `%` as a fraction, so before this change `findRenames: 100` meant 10% and `findRenames: 5` meant 50%; values from 10 to 99 keep their meaning. `0` (which Git treats as its 50% default), fractions and values above 100 are now refused.

  In the strict API, `['-u', '']` for `git status` and `git commit` is now emitted as `--untracked-files=` (no untracked files) instead of a bare `-u`, which meant all. The status audit scope is now complete under the new completion criterion.

- [#360](https://github.com/ash-r1/type-git/pull/360) [`2c11c7d`](https://github.com/ash-r1/type-git/commit/2c11c7d7eccc1b27b984b09b502e868ef07e2b53) Thanks [@ash-r1](https://github.com/ash-r1)! - **Behavior change:** `repo.push()`, `repo.fetch()` and `repo.pull()` now refuse a nonempty `refspec` (or, for pull, a `branch`) without a nonempty `remote`. Git reads the first word after the options as the repository, so before, the refspec or branch was silently used as the remote name. `repo.pull({ all: true, remote })` is refused too, as Git refuses it.

  `clone`, `fetch`, `pull` and `push` now match Git 2.55.0 in more places, in the strict API (types and runtime) and in the convenience methods:

  - Refspec words must parse as Git refspecs (for example `''`, `main~` and `a:` are refused for push), and a word `tag` must be followed by a tag name whose expanded refspec is valid (`refs/tags/<tag>` for push, `:refs/tags/<tag>` under `--delete`, `refs/tags/<tag>:refs/tags/<tag>` for fetch and pull). Fetch applies this only where it reads refspecs: under `--multiple` every word, `tag` included, names a remote, and `--negotiate-only` reads no refspecs.
  - `push --delete` accepts only nonempty valid ref names without `:` (only this check applies under `--delete`, so a name such as `+.topic` is kept as Git keeps it), and push options cannot contain a newline.
  - The strict `push` refuses a dash-prefixed refspec operand object (for example `--force`) even after `["--"]`, unless a help exit comes first, as the strict `pull` already does for its operands. The repository word is not affected. When the repository names a remote group, Git runs one child `git push` per remote with the refspec words and no separator, where such a word is read as an option.
  - The strict `clone`, `fetch`, `pull` and `push` accept `--help-all`, which Git handles at any position.
  - `pull --cleanup` accepts only Git's cleanup modes, and the strict `pull` now accepts `--git-completion-helper` and `--git-completion-helper-all` as a single word and parses its options the way `fetch` does.
  - `clone --origin` (and, without it, `clone.defaultRemoteName` passed with `-c`) must be a valid remote name; `clone -c` keys must be valid configuration keys; and a recursive clone cannot use both `--reference` and `--reference-if-able`.

  The clone, fetch, pull and push audits now record closures over their Git 2.55.0 sources, checked against independent Git runs.

- [#349](https://github.com/ash-r1/type-git/pull/349) [`806b1b5`](https://github.com/ash-r1/type-git/commit/806b1b5a05fc7442eb54cb0408591b897cec065c) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `untrusted: true` to `git.open()`, `openBare()` and `openRaw()` for repository directories written by someone else (Git 2.38 or later). Every command then runs with hooks and the filesystem monitor turned off, the `ext::` transport refused and implicit bare repositories refused, and opening fails with `GitError` kind `'UnsafeRepoConfig'` when the repository's own configuration sets any key outside a closed list of data-only keys, such as `core.fsmonitor`, `include.path`, `alias.*` or `diff.<driver>.textconv`, or a remote or submodule URL that is a local path.

  `FsAdapter` gains an optional `readDirectory(dirPath)`, implemented by the Node.js, Bun and Deno adapters; untrusted mode fails with `CapabilityMissing` on an adapter without it.

### Patch Changes

- [#362](https://github.com/ash-r1/type-git/pull/362) [`2fce1f4`](https://github.com/ash-r1/type-git/commit/2fce1f49a3134c29fed45897bf2d88ff17e6388c) Thanks [@ash-r1](https://github.com/ash-r1)! - `git branch` now checks `--format` and `--sort` the same way Git 2.55.0 does in list mode (an explicit `--list`, a filter option such as `--merged`, or no action and no branch name). The checks apply in the strict API, and `repo.branch.list()` checks its `sort` option:

  - A `--format` value needs a `)` after every `%(`. Each atom must be a ref-filter field name, optionally prefixed with `*`, and its argument must be one that field accepts. For example, `%(refname:short)`, `%(objectname:short=7)`, `%(align:10,left)` and `%(color:bold red)` are accepted, while `%(foo)`, `%(objectname:short=0)`, `%(color:bogus)` and `%(align)` are refused. `%(rest)` is refused.
  - A `--sort` key is an optional `-`, an optional `version:` or `v:`, and a field with the same argument rules, such as `-committerdate` or `v:refname`.

  Outside list mode Git ignores both options, so they are not checked. Some checks run only while Git prints or compares a ref, such as the `%(if)`/`%(then)`/`%(end)` structure and date formats like `%(authordate:bogus)`. Git also looks up the commit named by `%(ahead-behind:…)` or `%(is-base:…)`. These are left to Git. With these checks, the branch audit is complete.

- [#355](https://github.com/ash-r1/type-git/pull/355) [`65cf7e0`](https://github.com/ash-r1/type-git/commit/65cf7e01b484268947a459cae0acf78a7bf85099) Thanks [@ash-r1](https://github.com/ash-r1)! - New branch names are now checked against Git 2.55.0's ref name rules (`check_refname_format` on `refs/heads/<name>`, a leading `-` and the name `HEAD` refused), in the strict API (types and runtime) for `git branch` creation and the `-m`/`-M`/`-c`/`-C` target, and at runtime in `repo.branch.create()` and `repo.branch.rename()`. Names such as `a..b`, `x.lock`, `a b` or `bad/` are refused before Git runs. A name with a leading `@{-N}` or an `@{u}`, `@{upstream}` or `@{push}` mark is rewritten by Git from the repository first and is still passed through.

  The checks live in `src/constraints/refname.ts` (`validRefnameFormat`, also with `REFNAME_ALLOW_ONELEVEL`, and `branchNameSyntax`), with the scalar parsers `branch-name` and `refname-onelevel` for other commands that take ref names. This closes the branch-name obligation of the branch audit; the `--format` and `--sort` grammars stay open.

- [#357](https://github.com/ash-r1/type-git/pull/357) [`34188f8`](https://github.com/ash-r1/type-git/commit/34188f8b33c12b13562d537939362cfdace8f631) Thanks [@ash-r1](https://github.com/ash-r1)! - `git commit` now checks `--author`, `--date` and only mode the same way Git 2.55.0 does. The checks apply in the strict API and in `repo.commit()`:

  - An `--author` value containing `>` must split as `Name <email>`. Its name must not be empty or made only of the characters Git strips. For example, `x>` and ` <a@example.test>` are refused. A value without `>` is still looked up by Git among existing authors. The strict API checks this in its types and at runtime.
  - `--date` text without a digit must contain a word that Git's approxidate recognizes. That word can be a month prefix of three or more letters, `now`, `today`, `noon`, `yesterday`, `one` to `ten`, `last`, and so on. `friday`, `ja` and `x` are refused, and so is digit-free text where no recognized word follows the last `never`, which Git always turns into a time before 1973. When a recognized word follows `never`, repeated moves can wrap the year depending on the clock, so Git decides. A valid `Date` passed to `repo.commit()` is accepted; an invalid `Date` is refused.
  - In the strict API, `--only` with `--amend` and a plain (non-`amend:`) fixup now needs paths, a pathspec file or `--allow-empty`, as in Git 2.32 and later. `repo.commit()` still passes this case to Git, because Git 2.31 and older accept it.

  Dry runs and status formats are not checked, because Git returns before reading the author. With these checks, the commit audit is complete.

- [#352](https://github.com/ash-r1/type-git/pull/352) [`94b0989`](https://github.com/ash-r1/type-git/commit/94b0989845ceb911cb515c2e96a73db97b99007f) Thanks [@ash-r1](https://github.com/ash-r1)! - `git commit` checks now match Git 2.55.0 in two more places, in the strict API (types and runtime) and in `repo.commit()`:

  - A run of ASCII letters directly before `:` in `--fixup` must be `amend` or `reword`, as Git refuses others (`--fixup=x:HEAD`, `--fixup=Amend:HEAD`); any other text before `:` stays part of the commit name.
  - `--reset-author` together with `--amend` and a fixup is refused, since Git refuses it in every repository state.

  `repo.commit()` also now refuses `message` together with an `amend:` or `reword:` fixup at runtime. The commit audit now records a closure over `builtin/commit.c`; the `--author` ident and `--date` grammars and one version-dependent only-mode refusal stay open.

- [#358](https://github.com/ash-r1/type-git/pull/358) [`964b443`](https://github.com/ash-r1/type-git/commit/964b4434b2a59053f1af6921fd6f969a0bcd2531) Thanks [@ash-r1](https://github.com/ash-r1)! - The strict API now refuses an empty operand for `git merge`, which Git can never resolve to a commit. It also refuses a second `-s` that names a strategy outside the built-in table: Git resolves at most one custom strategy per run, and refuses the second one while parsing options, even when a later `-h` would print usage. The merge audit is now complete: its closure over `builtin/merge.c` names every refusal site of the Git 2.55.0 source and is checked against 8,959 independent Git 2.55.0 merges. `-X` values, an empty `-m`, strategy names and message files stay with Git, because Git refuses them only when a strategy runs, a merge commit is written, or the file or strategy is missing.

- [#348](https://github.com/ash-r1/type-git/pull/348) [`4c0ca8d`](https://github.com/ash-r1/type-git/commit/4c0ca8d35aec442af51301222407e65fbfa33552) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.reset(target, { mode })` now refuses a `mode` other than `soft`, `mixed`, `hard`, `merge` or `keep` with `GitArgumentError` before Git starts. The mode becomes `--<mode>`, so an unchecked string from JavaScript or untrusted input could name any other reset option, such as `--pathspec-from-file=<file>`.

- [#346](https://github.com/ash-r1/type-git/pull/346) [`5e773d5`](https://github.com/ash-r1/type-git/commit/5e773d5f94d03abee10b63c7bf764ec1da433769) Thanks [@ash-r1](https://github.com/ash-r1)! - Document the security model in the README: what the high-level, strict and raw APIs check, which environment variables are inherited, and that a repository's own configuration and hooks are outside it. The `raw()` JSDoc now says that `argv` is not checked and points untrusted data to `stdin`.

- [#359](https://github.com/ash-r1/type-git/pull/359) [`822b4fe`](https://github.com/ash-r1/type-git/commit/822b4fe01ed77c861b124dd7e7d69ebf2ce94f8d) Thanks [@ash-r1](https://github.com/ash-r1)! - `git stash` checks now match Git 2.55.0 for empty operands, in the strict API (types and runtime): an empty stash reference for `stash apply`, `drop`, `pop` and `export`, an empty branch name or stash reference for `stash branch`, an empty commit for `stash store` (also with `--quiet`) and an empty revision for `stash import` are refused, as Git refuses them in every repository. An explicit `refs/stash@{}`, the form an empty stash reference expands to, is refused in the same stash reference positions. For `stash show` these reference and count checks also apply when `--git-completion-helper` follows the stash reference, because Git resolves the reference before the completion helper exits. `stash branch` also checks the new branch name against Git's ref name rules (names rewritten from `@{-N}` or upstream marks are left to Git), and `stash export --to-ref` must be a valid ref name other than `FETCH_HEAD` or `MERGE_HEAD`.

  `repo.stash.apply()`, `pop()` and `drop()` now refuse an index that is not an integer from 0 to 99999999 with `GitArgumentError` before Git runs. Before, a negative or fractional index reached Git as `stash@{-1}` or `stash@{1.5}`, which Git reads as an invalid revision or a reflog date, and nine or more digits are read as a timestamp, so a different entry could be applied or dropped. `repo.stash.push({ paths })` now refuses an empty path, which Git rejects as a pathspec.

  Every stash audit scope is now complete: each records a closure over `builtin/stash.c`, checked against independent Git 2.55.0 runs.

- [#361](https://github.com/ash-r1/type-git/pull/361) [`ccf1885`](https://github.com/ash-r1/type-git/commit/ccf18851c0aaf725b9dfd10f35cc750031cc4c00) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.switch()` now passes the branch directly after `-c`, `-C` or `--orphan`. Before, an option such as `quiet` could end up between `-c` and the name, so `repo.switch('feat', { create: true, quiet: true })` ran `git switch -c --quiet feat`.

  `git switch` and `git restore` are now checked against Git 2.55.0:

  - Strict API (types and runtime): a new branch name from `-c`, `-C` or `--orphan` must pass Git's ref name rules. `--track` or `--no-track` without a creation option needs a start point that leaves a valid branch name after its first `/`, once a leading `refs/` and then `remotes/` are skipped, so `origin/` and `origin/HEAD` are refused while `refs/remotes/origin/feat` derives `feat`. `git restore --source=` with an empty value is refused.
  - `repo.switch()`: refuses `conflict` with `force` or `discard`, `detach` or `orphan` with `track`, and `startPoint` without `create` or `forceCreate`. It also checks the name in create modes and the name that `track` derives from the target.
  - `repo.restore()`: refuses `ours`/`theirs` with `merge` or `conflict`, and `ignoreUnmerged` with `merge` or `conflict`. It also refuses an empty path list without a `pathspecFromFile`, and an empty `source`. Before, `source: ''` was dropped, so the paths were restored from the index instead.

  The switch and restore audits are recorded as complete.

## 0.7.0

### Minor Changes

- [#332](https://github.com/ash-r1/type-git/pull/332) [`0c4be45`](https://github.com/ash-r1/type-git/commit/0c4be45c582cebe8452e2169dbce48bef78b853f) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the `type-git/strict` entry point. `strict()` wraps a `Git` client, `TypeGit`, worktree repository or bare repository and returns a view with every original member plus the grammar-checked `command()`. The grammar-checked implementation now lives in this entry point; the `command()` methods on `Git`, `WorktreeRepo`, `BareRepo` and `TypeGit` and `CliRunner.runCommand()` are removed (see below). `type-git/strict` also exports `GitCommandArgument`, `GitCommandClient`, `GitCommandExecOpts`, `GitCommandName`, `CheckedCommandArguments`, `Strict<T>`, `StrictGit`, `StrictWorktreeRepo` and `StrictBareRepo`, and the main entry point now exports `CompanionExecutable`.

- [#339](https://github.com/ash-r1/type-git/pull/339) [`5f4718d`](https://github.com/ash-r1/type-git/commit/5f4718d99d458d17024f1b895cc26711b87dcde3) Thanks [@ash-r1](https://github.com/ash-r1)! - **Breaking:** `git.clone(url, path, { config })` now accepts only data-only config keys.

  `git clone -c` applies the key to the initial fetch and writes it into the new repository, so keys such as `protocol.ext.allow` (with an `ext::` URL), `include.path`, `core.sshCommand` or `core.fsmonitor` let the caller's input run a program. The `config` option is now typed as `CloneConfig`, which declares only keys that hold data, and a runtime check refuses any other key. The data-only keys are `user.name` and `user.email`, checkout and transfer settings such as `core.autocrlf` and `protocol.version`, `http.*` and `http.<url>.*` transport settings such as `extraHeader`, `proxy` and `sslVerify`, and the others listed in `CloneConfigSchema`. Keys that switch off Git's protections against a malicious repository (`core.protectNTFS`, `core.protectHFS`, `*.fsckObjects`) are not accepted either. At runtime, section and variable names match case-insensitively (ASCII only), as in Git; the `CloneConfig` type declares only the canonical spellings, so in an object literal `core.autocrlf` type-checks and `CORE.AUTOCRLF` is rejected. An object passed through a variable is not checked for extra keys, so there the runtime check is what refuses a key outside the list. Values must not contain NUL, CR or LF.

  Any other key is refused with `GitArgumentError` before Git starts. Set it with `repo.config` after cloning, or pass a trusted value through `raw()` or strict `command()`. To clone without running the Git LFS smudge filter, use `git.raw(['clone', url, path], { env: { GIT_LFS_SKIP_SMUDGE: '1' } })`.

- [#340](https://github.com/ash-r1/type-git/pull/340) [`c368398`](https://github.com/ash-r1/type-git/commit/c368398adec18c9e608252f5cd8136c377c1d65a) Thanks [@ash-r1](https://github.com/ash-r1)! - **Breaking:** `GIT_SSH` and `GIT_SSH_COMMAND` are no longer inherited from the parent environment by default.

  Both name a program that Git runs for every SSH fetch, push or ls-remote, so whoever controls the parent environment chose that command. They now follow the same rule as `GIT_ASKPASS`, `SSH_ASKPASS` and `GIT_PROXY_COMMAND`: no variable that names a program is in `DEFAULT_ENV_ALLOWLIST`. Opt back in with `inheritEnv: ['GIT_SSH_COMMAND']` (or `{ add: ['GIT_SSH_COMMAND'] }`), or pass the value through the `env` option. `GIT_SSH_VARIANT`, the SSH agent variables and the TLS settings are still inherited.

- [#331](https://github.com/ash-r1/type-git/pull/331) [`06a29e3`](https://github.com/ash-r1/type-git/commit/06a29e30928051f606b951b604600781045ad974) Thanks [@ash-r1](https://github.com/ash-r1)! - **Breaking:** the grammar-checked `command()` is now available only through `type-git/strict`.

  `Git`, `WorktreeRepo`, `BareRepo` and `TypeGit` no longer have `command()`, and `CliRunner.runCommand()` is removed; wrap a client or repository with `strict()` from `type-git/strict` instead (the wrapper keeps every other member). `GitCommandArgument`, `GitCommandClient`, `GitCommandExecOpts` and `GitCommandName` are no longer exported from the main entry point; import them from `type-git/strict`.

  The main entry point keeps `raw()`, the high-level API and the runtime checks against argument injection, but no longer loads the option-grammar catalogue or its types. An application that only calls high-level methods such as `repo.status()` now bundles to about 180 KB minified (1.6 MB in 0.6.0), and its type check no longer reads the 5 MB catalogue declarations. See `docs/migrations/0.7.0.md`.

### Patch Changes

- [#336](https://github.com/ash-r1/type-git/pull/336) [`d534106`](https://github.com/ash-r1/type-git/commit/d5341065cd43159a23fac5972ff470421f806689) Thanks [@ash-r1](https://github.com/ash-r1)! - Align typed `git diff` arguments with Git 2.55.0 option grammar and rule combinations, checked against an independent corpus of 3,090 native outcomes covering every typed diff option spelling, sampled value grammars, rule-family pairs and operand forms:

  - `--max-depth` with a non-negative value is refused without revisions (Git dies for worktree and `--cached` index diffs).
  - `--find-object` with `--pickaxe-regex` or `-i` is refused for `git diff` (Git aborts with `BUG()` when computing the diff).
  - `--no-walk` still in effect together with `--graph` is refused for revision-walking commands, as `setup_revisions` does; a later `-n`/`--max-count` re-enables walking.
  - `--exclude-hidden` accepts only `fetch`, `receive` and `uploadpack`.

- [#342](https://github.com/ash-r1/type-git/pull/342) [`a8ca314`](https://github.com/ash-r1/type-git/commit/a8ca314948d2155ea1337c6e08b11aad8811494e) Thanks [@ash-r1](https://github.com/ash-r1)! - `strict(...).command('diff-files' | 'diff-index', ...)` now refuses a non-negative final `--max-depth`, which Git rejects for worktree and index diffs, and `--find-object` combined with `--pickaxe-regex`, `-i` or `--regexp-ignore-case`, which aborts Git with an internal BUG(). A residual `-h` still exits with usage first. `diff-tree` is unchanged.

- [#337](https://github.com/ash-r1/type-git/pull/337) [`effb2cc`](https://github.com/ash-r1/type-git/commit/effb2cc09040dc999339b7627a5f3fe39bbf6893) Thanks [@ash-r1](https://github.com/ash-r1)! - Align typed `git log` and `git show` arguments with Git 2.55.0 option grammar and rule combinations, checked against an independent corpus of 6,918 native outcomes covering every typed log/show option spelling (except help, completion and `--end-of-options` exits), sampled value grammars, rule-family pairs and operand forms:

  - `git show --graph` is refused unless a later `--do-walk`, `-n`, `--max-count` or `--max-count-oldest` re-enables walking (`git show` starts with `--no-walk` in effect).
  - `--follow` without a pathspec, with more than one path after `--`, or with `--full-diff` is refused for log and show.
  - `--find-object` with `--pickaxe-regex` or `-i` is refused for log and show (Git aborts with `BUG()`).
  - `-L` is refused together with `--check` and the stat, numstat, shortstat and dirstat formats, unless `--name-only`, `--name-status`, `-s`, `--no-patch` or `--no-no-patch` drops them (a later `-p` does not bring the stat back). The `-L <range>:<file>` value syntax is left to Git.
  - The first-pass `--quiet`/`-q` of log and show now suppresses output before diff options are parsed, so it conflicts with `--name-only`, `--name-status` and `--check` unless a later format option clears it.

- [#338](https://github.com/ash-r1/type-git/pull/338) [`6e92d84`](https://github.com/ash-r1/type-git/commit/6e92d84f610884b6e3229aa9cb3461bde642e1aa) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.show()` now checks combinations of `stat`, `nameOnly`, `nameStatus` and `quiet` at compile time and at runtime. The `format`, decoration and mailmap strings are still passed to Git unchecked.

  - `nameOnly` with `nameStatus` is rejected. Previously `nameStatus` was silently dropped.
  - `quiet` with `nameOnly` or `nameStatus` is rejected. Git parses `--quiet` before the other diff options, so `diff_setup_done` fails. Git 2.55.0 accepts the pair when `--stat` is also given, but older releases such as Git 2.25 reject it, so `stat` does not lift the rule.

## 0.6.0

### Minor Changes

- [#188](https://github.com/ash-r1/type-git/pull/188) [`a1c421e`](https://github.com/ash-r1/type-git/commit/a1c421eb06a7d49dfa4e84cbbd9a125d94d0c390) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native clone, fetch and push option passes, including Git's pairwise alias handling in long-option abbreviation. Preserve target flags, exact-match precedence, sticky ambiguity, negation and help timing in deterministic generated spelling tables shared by runtime and literal TypeScript checks.

- [#171](https://github.com/ash-r1/type-git/pull/171) [`7ac405b`](https://github.com/ash-r1/type-git/commit/7ac405ba974b278017b2579ac78ccac3fcff8bba) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject NUL-containing literal CLI arguments in the typed command API, including values, operands, literal unions, help calls, and dispatched subcommands. These strings cannot be represented in OS argv; dynamic inputs keep runtime validation.

- [#182](https://github.com/ash-r1/type-git/pull/182) [`18e3d5f`](https://github.com/ash-r1/type-git/commit/18e3d5faf249b6ac65c5963f71e519f16ef604c6) Thanks [@ash-r1](https://github.com/ash-r1)! - Model Git's assumed stash push parser and retained path boundaries in runtime and literal type validation. Preserve native subcommand-name typo checks before fallback help, including reflog prefixes. Compare both interpreters against expanded independent Git corpora.

- [#148](https://github.com/ash-r1/type-git/pull/148) [`92c00c9`](https://github.com/ash-r1/type-git/commit/92c00c950dc5f2e92365148c98ec11b3a2186740) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed bisect operations and custom-term constraints. Compare final option values through a shared declarative equality predicate, deterministic exploration and literal TypeScript validation, while preserving custom dispatch and native delegated arguments.

- [#173](https://github.com/ash-r1/type-git/pull/173) [`e431b48`](https://github.com/ash-r1/type-git/commit/e431b486d76a62779d371f173ea255495f12a058) Thanks [@ash-r1](https://github.com/ash-r1)! - Share declarative boolean callback profiles between runtime validation and compiler literal checks. Apply signed integer bounds, callback-specific names and normalized values to submodule recursion, signed push and pull rebase options. Reject Unicode case-fold lookalikes that native Git does not accept.

- [#180](https://github.com/ash-r1/type-git/pull/180) [`70562eb`](https://github.com/ash-r1/type-git/commit/70562eb6321c2ba377ab2e32cc5e95ce0d4a52b7) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed log options to stash list and model its repository-conditioned child invocation. Validate the unconditional parser while preserving Git's success when no stash exists, and defer child value/combination checks until native execution determines the repository state.

- [#187](https://github.com/ash-r1/type-git/pull/187) [`10170ca`](https://github.com/ash-r1/type-git/commit/10170cae10e8f3e75b8339cab9d2074f232f0fa6) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native checkout, switch, restore and reset option passes before their operand consumers. Preserve checkout/reset's distinct retained separator rules in declarative metadata, runtime validation and TypeScript literal checks while allowing ordinary native abbreviations, clusters and help exits.

- [#181](https://github.com/ash-r1/type-git/pull/181) [`21cc529`](https://github.com/ash-r1/type-git/commit/21cc52991342bbf2a192e664a0d56aea41d777a9) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native option parsing for eight stash subcommands, including long-name abbreviations and ambiguity, short clusters, help timing, unknown-option policies, separator retention and literal remaining operands. Share source-generated spelling tables between runtime and literal type checks.

- [#157](https://github.com/ash-r1/type-git/pull/157) [`519fb02`](https://github.com/ash-r1/type-git/commit/519fb02bccbbe22cedc9f9f9ac073b971b1bb2bc) Thanks [@ash-r1](https://github.com/ash-r1)! - Execute Scalar, gitk and gitweb through their standalone programs with configurable paths, preserving repository context, environment, audit and cancellation. Add Scalar's ten operation schemas, conditional maintenance validation, and GUI/CGI argument entrypoints.

- [#174](https://github.com/ash-r1/type-git/pull/174) [`e1e5b22`](https://github.com/ash-r1/type-git/commit/e1e5b224c62e5ad61564c894a03ee583dad7013e) Thanks [@ash-r1](https://github.com/ash-r1)! - Match Git's compound decimal callback grammar for shortlog wrapping and show-branch reflog parameters. Share LP64 unsigned-long negation and saturation rules between runtime and literal checks, reject unconsumed numeric newlines, and preserve shortlog's ordered help exits and delegated color callback behavior.

- [#133](https://github.com/ash-r1/type-git/pull/133) [`03d1c11`](https://github.com/ash-r1/type-git/commit/03d1c1159f0a084a1b98b7ee14f1a1ed394c71df) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed CLI scopes for seven config subcommands, notes and its ten operations, and stash create. Follow Git's parser termination rules, preserve dash-prefixed literal config values and stash messages, validate immediate config type transitions, and position inherited notes options before the subcommand.

- [#144](https://github.com/ash-r1/type-git/pull/144) [`b0218f0`](https://github.com/ash-r1/type-git/commit/b0218f038953b96a117e6225b20633fb79adce00) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed scopes for backfill, last-modified, diff-pairs, range-diff and replay. Preserve native command defaults, protocol requirements, sticky diff filters, target selection and delegated diff/revision rules.

- [#156](https://github.com/ash-r1/type-git/pull/156) [`be8c221`](https://github.com/ash-r1/type-git/commit/be8c221c6dabe742cb89da2a71dd2ffab413acb4) Thanks [@ash-r1](https://github.com/ash-r1)! - Model exact first-word subcommand dispatch and the legacy config, implicit stash and default reflog grammars. Apply child constraints only after native dispatch; preserve ignored legacy edit/exists operands and defer repository-dependent stash list parsing.

  Preserve the existing façade command overloads, including text and byte output, while adding dispatch-aware argument checking.

  Emit declarations before bundling and retain separate full typecheck/prepublish validation to keep catalogue growth from exhausting declaration-bundler memory.

- [#167](https://github.com/ash-r1/type-git/pull/167) [`25b6b43`](https://github.com/ash-r1/type-git/commit/25b6b43d665e356be73f16f888e9ad9747d09f59) Thanks [@ash-r1](https://github.com/ash-r1)! - Share final scalar validation between declarative rules, runtime checks, and deterministic finite exploration. Validate filters in clone and submodule-update convenience methods and preserve Git's signed integer conversion and overwrite behavior for clone/fetch depth options.

- [#159](https://github.com/ash-r1/type-git/pull/159) [`5bbe8da`](https://github.com/ash-r1/type-git/commit/5bbe8da5494eba3f06e312e5152fa7647582e595) Thanks [@ash-r1](https://github.com/ash-r1)! - Add Arch/CVS frontend schemas from their implemented Perl parsers, preserving string values, ignored excess export operands, explicit server export roots and version early returns.

- [#161](https://github.com/ash-r1/type-git/pull/161) [`fbce995`](https://github.com/ash-r1/type-git/commit/fbce995e19974e3b9d0e60d9662e659d869aca84) Thanks [@ash-r1](https://github.com/ash-r1)! - Add the GUI and citool entrypoints plus all explicit GUI operations. Model UI operand counts and blame/browser ordering from their Tcl source, retaining explicit native-validation gaps for headless environments.

- [#154](https://github.com/ash-r1/type-git/pull/154) [`b250b78`](https://github.com/ash-r1/type-git/commit/b250b7821b4ccc7dd62996369dfa248c23ca7438) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed help and daemon grammars plus all fsmonitor daemon operations. Preserve native listing modes, explicit negative selectors, service prerequisites and platform-specific support boundaries.

- [#189](https://github.com/ash-r1/type-git/pull/189) [`2c98981`](https://github.com/ash-r1/type-git/commit/2c989816501440a1ecb8ad9693ea3b340e0a1544) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native merge, rebase, for-each-ref and show-branch option passes, including prefixes, consumed end markers, reached message-file checks and literal refs after show-branch's first operand.

- [#143](https://github.com/ash-r1/type-git/pull/143) [`ccb1842`](https://github.com/ash-r1/type-git/commit/ccb1842ac1ec42639de3d352d77b5fbd5c8d2374) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed rev-list, bundle operations, history rewriting and repository inspection scopes. Preserve native missing-object action transitions and shared case-insensitive diff algorithm names, including default.

- [#155](https://github.com/ash-r1/type-git/pull/155) [`3f3c59b`](https://github.com/ash-r1/type-git/commit/3f3c59b41b8be7c89e0676093ddb2b8665ba2570) Thanks [@ash-r1](https://github.com/ash-r1)! - Add fast-import, HTTP fetch/push/backend and IMAP send command schemas, preserving native callback timing, import signature modes, CLI marks repetition and input arities. Extend declarative numeric ranges with optional upper bounds for immediate validation and deterministic exploration.

- [#150](https://github.com/ash-r1/type-git/pull/150) [`7bd9a48`](https://github.com/ash-r1/type-git/commit/7bd9a48972f8b9a104a7a191755c4256c7cb2c2b) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed update-index and fast-export scopes. Validate remaining arguments at native callback boundaries, preserve callbacks consuming literal words, and model index versions, chmod, export modes and anonymization prerequisites.

- [#140](https://github.com/ash-r1/type-git/pull/140) [`00bcf72`](https://github.com/ash-r1/type-git/commit/00bcf72144f346310635dcf1afc25b9b72ae33ac) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed CLI schemas for update-ref, checkout-index, read-tree, merge-file and merge-tree. Preserve native callback ordering, operand limits, last-wins merge choices and original-token restrictions in trivial merge mode, using a shared array-cardinality predicate.

- [#138](https://github.com/ash-r1/type-git/pull/138) [`104a406`](https://github.com/ash-r1/type-git/commit/104a406cfc7a815b846f411c53b657be7203d5b1) Thanks [@ash-r1](https://github.com/ash-r1)! - Add 25 typed file, reference and object inspection commands with declarative operand partitioning, native format modes, sort defaults, and conditional describe delegation. Preserve ignored native operands instead of imposing documentation-only arity limits.

- [#165](https://github.com/ash-r1/type-git/pull/165) [`bfca02a`](https://github.com/ash-r1/type-git/commit/bfca02a8a95e0d851604cd7c092450e6874a1fc5) Thanks [@ash-r1](https://github.com/ash-r1)! - Include LFS's two dynamically registered Cobra completion helpers in the upstream inventory and typed CLI. Extract their argument grammar from the pinned dependency, preserve literal completion inputs, and verify dependency source fingerprints during reproduction.

- [#139](https://github.com/ash-r1/type-git/pull/139) [`64276e9`](https://github.com/ash-r1/type-git/commit/64276e9a1719c397239db4657b4a585e996b6e03) Thanks [@ash-r1](https://github.com/ash-r1)! - Add 26 typed maintenance, storage and ref command scopes with Git-derived operand and combination rules. Model case-sensitive task duplication separately from case-insensitive name matching, extend deterministic exploration to relational membership predicates, and validate case-insensitive literals without enumerating every spelling.

- [#191](https://github.com/ash-r1/type-git/pull/191) [`b754fd0`](https://github.com/ash-r1/type-git/commit/b754fd0f100952bf7e66983b8d65838f04a91431) Thanks [@ash-r1](https://github.com/ash-r1)! - Model mandatory Git subcommand selection and validate the selected refs operation through the root command API, including native help and option-boundary ordering.

- [#153](https://github.com/ash-r1/type-git/pull/153) [`a922cf2`](https://github.com/ash-r1/type-git/commit/a922cf218dd45758dc026459c5020cacf83211a6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed recursive merge aliases, merge-index, difftool, mergetool and request-pull. Preserve native head separators, tool-help early returns, frontend selection differences and ignored tail arguments.

- [#132](https://github.com/ash-r1/type-git/pull/132) [`f963767`](https://github.com/ash-r1/type-git/commit/f963767401826b312210ea46dff97950a37dc83a) Thanks [@ash-r1](https://github.com/ash-r1)! - Extend typed command access to clone, status, commit, fetch, push, branch, checkout, switch, restore, reset, tag, worktree operations, and ten stash operations. Preserve ordered parser behavior, including branch action bits, immediate command-mode conflicts, conflict callback side effects, empty filenames, and explicit path separators. Validate modeled combinations with the shared constraint system and deterministic finite-domain exploration.

- [#168](https://github.com/ash-r1/type-git/pull/168) [`80506f1`](https://github.com/ash-r1/type-git/commit/80506f1dff2fa6b1b910ee8c57c87fc817fbcddd) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate native Git integer options using compiler-recorded signedness, storage widths, optional defaults, and zeroing negations. Accept native numeric strings and bigint without losing 64-bit precision, preserve argv spellings, and validate literal ranges and normalized option combinations in TypeScript.

- [#325](https://github.com/ash-r1/type-git/pull/325) [`98d72df`](https://github.com/ash-r1/type-git/commit/98d72df258a34303f3b87311207950671f3ebf58) Thanks [@ash-r1](https://github.com/ash-r1)! - `NodeExecAdapter` accepts a `windowsHide` option, also available through `createNodeAdapters({ windowsHide })` and `TypeGit.create({ windowsHide })`, so Git processes no longer open console windows on Windows when it is `true`. Only this vetted option is exposed; arbitrary `child_process.spawn` options such as `shell` are not passed through. The default stays Node's default (`false`).

  Add [`docs/adapters.md`](https://github.com/ash-r1/type-git/blob/main/docs/adapters.md), which documents the execution adapter contract: which processes `createGit`, `open` and typed commands start, the working directory each receives (the bare-repository check in `open` runs with no `cwd`), the complete `env` with `inheritEnv: false`, stdin early-close handling, cancellation, and the `CapabilityMissing` error when `spawnBytes` is absent.

  **Impact on custom `ExecAdapter` / `FsAdapter` implementations (0.5.0 → 0.6.0):**

  - `SpawnOptions.stdin` is now `string | Uint8Array` (was `string`). Adapters that pass it to a string-only API fail type checking and must also write bytes.
  - `SpawnResult` is now generic (`SpawnResult<Output = string>`); the default is unchanged.
  - `ExecAdapter.spawnBytes` is a new optional method. Without it, `command(..., { stdout: 'bytes' })` throws a `GitError` with kind `CapabilityMissing`; other calls are unaffected.
  - `FsAdapter.createTempDirectory` is a new optional method used by repository-requiring probes in repository-less contexts; without it the runner falls back to a path beside a `createTempFile` file. `deleteFile` on a `createTempFile` path is expected to release everything that call allocated.
  - Typed `command()` calls may start additional internal probe processes (for example `git <command> -h` or `git init --bare` in a temporary directory). Adapters that only allow specific invocations must accept them; see `docs/adapters.md`.
  - Companion programs (new in 0.6.0, for example `gitk`) run in a bare repository context receive the repository directory as `cwd`; plain Git commands in a bare context still receive no `cwd`.

- [#169](https://github.com/ash-r1/type-git/pull/169) [`4efe6f0`](https://github.com/ash-r1/type-git/commit/4efe6f036c867910f72f570386a9bace13a60c84) Thanks [@ash-r1](https://github.com/ash-r1)! - Model Git numeric callback conversion stages separately from native integer handlers. Accept decimal strings and bigint for supported callbacks, validate C overflow/narrowing and callback-specific checks in runtime and literal types, and share mainline conversion with convenience cherry-pick/revert methods. Preserve large numeric shorthand and explicitly empty optional short arguments.

- [#166](https://github.com/ash-r1/type-git/pull/166) [`338b7f7`](https://github.com/ash-r1/type-git/commit/338b7f702c1a6171509b0be3d7f9632e891474c4) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate shared Git object-filter argument grammars in the typed command API and model clone/fetch auto-filter conflicts, resets, and persistent parser history declaratively. Compare bounded filter sequences and lexical boundary cases with native Git 2.55.

- [#170](https://github.com/ash-r1/type-git/pull/170) [`fa950fb`](https://github.com/ash-r1/type-git/commit/fa950fba76a345c13d2c98ad18a5fddb0a4feb0e) Thanks [@ash-r1](https://github.com/ash-r1)! - Check object-filter numeric limits and percent-decoded combined filters in literal command arguments. Share native unsigned-long bounds with runtime validation, preserve Git's malformed and zero-byte escape behavior, and reject decoded invalid child filters before execution. Dynamic or compiler-budget-exceeding values retain runtime validation. Keep symbolic number/bigint slots in numeric string templates eligible for runtime checks rather than rejecting potentially valid input.

- [#141](https://github.com/ash-r1/type-git/pull/141) [`648f444`](https://github.com/ash-r1/type-git/commit/648f4442844ec293bdd4619f5624fd4c80ca8c01) Thanks [@ash-r1](https://github.com/ash-r1)! - Add 17 typed object and utility command scopes, including cat-file, repack, replace and rerere operations. Apply Git-derived callback, mode, operand and prerequisite rules while preserving native ignored arguments and final-value behavior.

- [#172](https://github.com/ash-r1/type-git/pull/172) [`51d63e5`](https://github.com/ash-r1/type-git/commit/51d63e52e806f88acb04268f4397b1f670e710d5) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered help exits for 19 ordinary single-pass command parsers. Validate color callback values for branch, tag, for-each-ref and show-branch against Git's ASCII case-insensitive always/auto/never grammar, while preserving arguments that Git ignores after help. Keep OS string and structured token checks active for ignored arguments.

- [#162](https://github.com/ash-r1/type-git/pull/162) [`f82af08`](https://github.com/ash-r1/type-git/commit/f82af08941792d81649d990bf5b8add05e7095a1) Thanks [@ash-r1](https://github.com/ash-r1)! - Add all registered git-p4 operations with inherited option declarations extracted deterministically from Python AST. Model operand counts, immediate choices, explicit keep-path destinations and accumulated positive shelve changelists.

- [#151](https://github.com/ash-r1/type-git/pull/151) [`f9d4593`](https://github.com/ash-r1/type-git/commit/f9d4593e89be7ded0c6cef92e570fb4a9da67266) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed pack-objects, index-pack, unpack-objects and pack-redundant scopes, including output/input modes, revision-walk prerequisites, callback arities and native obsolete-command acknowledgement. Add Uint8Array command input and explicit byte stdout capture across Node, Bun and Deno so pack data can pass through the public command API without UTF-8 conversion.

- [#192](https://github.com/ash-r1/type-git/pull/192) [`a7a775c`](https://github.com/ash-r1/type-git/commit/a7a775cfb27dbde043591acdf7e22ab9746cd331) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native single-word parse-options completion exits in declarative command metadata and the shared runtime and literal parsers.

- [#137](https://github.com/ash-r1/type-git/pull/137) [`2d9cfd2`](https://github.com/ash-r1/type-git/commit/2d9cfd200f68199d76305c323fc3e06339611516) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed apply and am commands, following immediate callback validation and conditional patch delegation. Preserve native command-mode aliases and value-dependent modes, and deterministically enumerate their transitions. Omit two negated apply callbacks that abort Git 2.55.

- [#328](https://github.com/ash-r1/type-git/pull/328) [`5bafc45`](https://github.com/ash-r1/type-git/commit/5bafc45b8794728868c315a9a767c234a7331d23) Thanks [@ash-r1](https://github.com/ash-r1)! - `raw()` and typed `command()` on `Git`, `TypeGit`, worktree and bare repositories accept a per-call `env` (new exported type `CommandExecOpts`; `GitCommandExecOpts` now extends it). The variables are applied on top of the environment resolved from `createGit` / `open` options for that call only, including any internal probe the call starts, so setting a variable such as `GIT_LFS_SKIP_SMUDGE` for one command no longer requires a separate `createGit` and `open`. Names must be non-empty without `=` or NUL and values must be strings without NUL; invalid entries throw `GitArgumentError` before any process starts. On Windows, where variable names are case-insensitive, a per-call variable replaces a resolved one that differs only in case (for example `Path` and `PATH`). Previously, untyped JavaScript callers could already pass `env` to `raw()` without validation; entries whose value is not a string (for example `undefined`) now throw instead of being forwarded to the adapter.

- [#175](https://github.com/ash-r1/type-git/pull/175) [`d39f4f4`](https://github.com/ash-r1/type-git/commit/d39f4f4d22b2e0d19ad8db1d1157e4504871f1c0) Thanks [@ash-r1](https://github.com/ash-r1)! - Model initial parse-options help exits for log, show, whatchanged, fast-export, cherry-pick and revert. Derive first-pass recognition from pinned Git tables and interpret serialized argument words, including split values and short clusters, before checking reached callbacks. Share decoration and fast-export reencoding boolean grammars between runtime and compiler checks.

  Observe initial depth conversion independently of C long width for CLI and convenience calls, reject universally invalid literal depths while retaining dynamic inputs and source alternatives, and select submodule update init aliases from the actual helper capability. Preserve native help exit codes and limit readonly observations to relevant parser paths.

- [#142](https://github.com/ash-r1/type-git/pull/142) [`fbb7213`](https://github.com/ash-r1/type-git/commit/fbb7213455e0dc50a41ab52029ffaebb78d21c7b) Thanks [@ash-r1](https://github.com/ash-r1)! - Add 20 typed protocol and text utility scopes, including mailinfo, mailsplit, interpret-trailers, URL parsing, hook operations, credential helpers and internal checkout/archive helpers. Preserve native callback effects, operand grammars, attached short values and ignored helper operations.

- [#179](https://github.com/ash-r1/type-git/pull/179) [`236b62e`](https://github.com/ash-r1/type-git/commit/236b62ee8978675e5d71528fa49b70755a984c2b) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate format-patch through its native option and revision parser phases. Honor help before final subject/cover checks, preserve earlier callback failures, and interpret retained argv with phase-specific option definitions in runtime and literal type checks.

- [#190](https://github.com/ash-r1/type-git/pull/190) [`484ac2e`](https://github.com/ash-r1/type-git/commit/484ac2e5a5843aa94ddb186277db96afa15e84b4) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native refs subcommand and ref/signature option parsing, preserving show-ref's HEAD flag in short clusters and using a separate internal help exit.

- [#186](https://github.com/ash-r1/type-git/pull/186) [`515d449`](https://github.com/ash-r1/type-git/commit/515d4493c141f2039e91364765c3ecd54a04f1df) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native branch, tag, status and commit option passes, including long prefixes, LASTARG_DEFAULT consumption and help timing. Validate column token lists, empty object callback arguments, final untracked-file boolean values and commit cleanup modes using shared declarative rules and literal TypeScript checks.

  Require every finite literal alternative to satisfy final constraints; preserve early exits and runtime deferral for opaque and symbolic strings.

- [#135](https://github.com/ash-r1/type-git/pull/135) [`7a93d8d`](https://github.com/ash-r1/type-git/commit/7a93d8d10963b79b9ce1febae6149c433802f725) Thanks [@ash-r1](https://github.com/ash-r1)! - Add all seven explicit reflog operations and stash show to the typed command API. Model command parser defaults and attached short values used by delegated parsers. Expand shared object-filter and dirstat constraints from pinned Git source.

- [#177](https://github.com/ash-r1/type-git/pull/177) [`67081e4`](https://github.com/ash-r1/type-git/commit/67081e4ea3ccb3f496648bbfdb402ba945b2dbf0) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate the actual argument stream retained by Git's initial parser before applying revision and diff constraints. Preserve consumed values, remaining short clusters, command-specific separators and separate option meanings across parser phases in runtime and literal type checks.

- [#134](https://github.com/ash-r1/type-git/pull/134) [`1eba63b`](https://github.com/ash-r1/type-git/commit/1eba63ba88ce2939d56df05460802e3c6da25c0e) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed log, show, diff, diff-files, diff-index, diff-tree and explicit no-index command scopes. Share reviewed revision/diff rules, validate immediate parser transitions in runtime and literal types, and explore those transitions deterministically. Correct native negative option spelling and filename-negation behavior.

- [#146](https://github.com/ash-r1/type-git/pull/146) [`d0d4130`](https://github.com/ash-r1/type-git/commit/d0d41301602573543262d13e9313ad91f374e8fc) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed pull, shortlog, show-branch, rev-parse dispatch modes, pickaxe and whatchanged scopes. Preserve callback grammars, native aliases, separate-value options, deprecated-command opt-in and mode transitions.

- [#149](https://github.com/ash-r1/type-git/pull/149) [`1d89be4`](https://github.com/ash-r1/type-git/commit/1d89be49268da572918838d0b6aed827720c8ef2) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed root dispatch for bundle, commit-graph, history, hook, maintenance, multi-pack-index, refs and repo, preserving parent option placement and required registered operations.

- [#145](https://github.com/ash-r1/type-git/pull/145) [`11481c9`](https://github.com/ash-r1/type-git/commit/11481c94e3642c5c705a66b7dab9ec2a085d74b9) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed blame, annotate, grep, format-patch and archive scopes. Support native numeric shorthand such as grep -12, preserve command-specific short options and callback ordering, and model early-return behavior without imposing extra Git restrictions.

- [#160](https://github.com/ash-r1/type-git/pull/160) [`f56a87b`](https://github.com/ash-r1/type-git/commit/f56a87b6a1e932404ab742b84681e8cce258a235) Thanks [@ash-r1](https://github.com/ash-r1)! - Model send-email's staged option parsing, alias inspection restrictions, final suppression lists and native confirmation-prefix semantics without imposing configuration-dependent requirements unconditionally.

- [#136](https://github.com/ash-r1/type-git/pull/136) [`fbe9771`](https://github.com/ash-r1/type-git/commit/fbe9771ee25f23355bb79b41c292314969e280b4) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed merge, rebase, cherry-pick, revert, merge-base and commit-tree command scopes. Model continuation argument counts, backend transitions and ASCII enum matching; disambiguate repeated upstream option tables and preserve command-specific option precedence.

- [#158](https://github.com/ash-r1/type-git/pull/158) [`2dfee19`](https://github.com/ash-r1/type-git/commit/2dfee19a0fe651bf788540ccaa331bd8600364cf) Thanks [@ash-r1](https://github.com/ash-r1)! - Model filter-branch, quiltimport, instaweb actions and git-shell argument grammars. Add declarative array-element membership constraints and distinguish sourced Git shell libraries from executable subcommands in coverage reporting.

- [#184](https://github.com/ash-r1/type-git/pull/184) [`e9f2e68`](https://github.com/ash-r1/type-git/commit/e9f2e68a9dec4375f07d5d339be11c1250d64db0) Thanks [@ash-r1](https://github.com/ash-r1)! - Model stash show's initial option pass and retained-argument partition in shared runtime and literal type validation. Keep stash references separate from revision/path arguments, preserve native help timing, and parse deferred diff options only in the stream that Git actually receives.

- [#183](https://github.com/ash-r1/type-git/pull/183) [`3fb98f2`](https://github.com/ash-r1/type-git/commit/3fb98f2487154ba156a4fe84b3dfacac3989908d) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native stash import/export option passes in runtime and literal type validation. Preserve their literal `--` revision operands, native abbreviation and negation rules, and help exits before final arity or destination checks.

- [#176](https://github.com/ash-r1/type-git/pull/176) [`8ddce29`](https://github.com/ash-r1/type-git/commit/8ddce29c139257d8da26e801d75711e892eb1bfb) Thanks [@ash-r1](https://github.com/ash-r1)! - Share source-backed string grammars between runtime validation and TypeScript literal checking for fast-export anonymization maps and fast-import signature modes. Preserve first-colon splitting, identity mappings, case-sensitive mode names and arbitrary sign-if-invalid key suffixes, including an empty suffix.

- [#147](https://github.com/ash-r1/type-git/pull/147) [`c571c3d`](https://github.com/ash-r1/type-git/commit/c571c3dfe6f1e26aeb6237d0297624c9601bb025) Thanks [@ash-r1](https://github.com/ash-r1)! - Add 39 typed submodule, internal submodule helper and sparse-checkout scopes. Distinguish shell frontend spellings from helper options, preserve native dispatch, early returns and ignored operands, and model init/filter prerequisites and tracking choices.

- [#163](https://github.com/ash-r1/type-git/pull/163) [`4cca689`](https://github.com/ash-r1/type-git/commit/4cca6898c4fc96ad673aec2f147768fc9289afe2) Thanks [@ash-r1](https://github.com/ash-r1)! - Add git-svn and all 25 registered operations from reproducible option table extraction. Model operand requirements, alias overrides and explicit conflicts while permitting settings supplied through Git configuration. Record missing native SVN dependencies and remaining delegated grammars explicitly.

- [#178](https://github.com/ash-r1/type-git/pull/178) [`1fddb2b`](https://github.com/ash-r1/type-git/commit/1fddb2bf4d72f0cd1849d9191b6ac7adb3b8fb1b) Thanks [@ash-r1](https://github.com/ash-r1)! - Model the ordered native wrapper, log and revision parsers for reflog and reflog show. Match Git's help timing, retained arguments, decoration/color validation and implicit reflog traversal in both runtime and literal type checks.

- [#152](https://github.com/ash-r1/type-git/pull/152) [`83c2bbc`](https://github.com/ash-r1/type-git/commit/83c2bbcedd9b40e70ebf0e9d48223cf1cb59277b) Thanks [@ash-r1](https://github.com/ash-r1)! - Add typed fetch-pack, send-pack, upload-pack, receive-pack, remote-ext and remote-fd commands, including native destination arities, send mode constraints and literal helper arguments.

- [#185](https://github.com/ash-r1/type-git/pull/185) [`aac7f56`](https://github.com/ash-r1/type-git/commit/aac7f56a7941860d682f44ea9d57cdd566d45a86) Thanks [@ash-r1](https://github.com/ash-r1)! - Model native add, rm, mv and clean option passes in runtime and literal type validation. Resolve native long abbreviations and short clusters, reject unknown or malformed options before help, and preserve remaining paths literally after consumed end markers.

### Patch Changes

- [#314](https://github.com/ash-r1/type-git/pull/314) [`dcb1dbe`](https://github.com/ash-r1/type-git/commit/dcb1dbe0c2583785b2dd67b36a7b6fcbbf1e4589) Thanks [@ash-r1](https://github.com/ash-r1)! - `add` now rejects an empty pathspec (`''`), matching Git's "empty string is not a valid pathspec" error for final and interactive add. The typed command API refuses it at compile time and before execution; `repo.add()` refuses it before execution (its `string | string[]` parameter still accepts `''` at compile time). After a final `--edit`, operands go to Git's revision parsing and the typed command API still passes them through unchanged.

- [#312](https://github.com/ash-r1/type-git/pull/312) [`bd0799f`](https://github.com/ash-r1/type-git/commit/bd0799fcdcb4542f906e68d2b54fcfdaf718df4f) Thanks [@ash-r1](https://github.com/ash-r1)! - Align `repo.add()` options with Git's final `add` checks: `ignoreMissing` now requires `dryRun`, `chmod` is checked at runtime as `+x` or `-x`, and `all` with `ignoreRemoval` is rejected because the emitted `--ignore-removal` silently cancels `--all` (the Git-origin `all`/`update` rule no longer claims that combination, which Git accepts). The typed `add` command rules are now backed by an independent Git 2.55.0 corpus of mode, edit/interactive precedence, pathspec-file pointer and value outcomes, with Git 2.25.1 filename-pointer differences kept as explicit legacy cases.

- [#272](https://github.com/ash-r1/type-git/pull/272) [`a838c13`](https://github.com/ash-r1/type-git/commit/a838c13ce6810d0775c6371e37f65de9c75da3aa) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow the canonical sole diff-files --help-all flag to reach native Git usage output.

- [#274](https://github.com/ash-r1/type-git/pull/274) [`f689d96`](https://github.com/ash-r1/type-git/commit/f689d9630120cfef436c63463ce577bdf96a8706) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow the canonical sole diff-tree --help-all flag to reach native Git usage output.

- [#264](https://github.com/ash-r1/type-git/pull/264) [`75aeaf8`](https://github.com/ash-r1/type-git/commit/75aeaf85aef4db18fb58632df72e2f226e4d791e) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole check-ref-format --help-all tuple to reach selected native usage before refname arity validation.

- [#248](https://github.com/ash-r1/type-git/pull/248) [`afcac44`](https://github.com/ash-r1/type-git/commit/afcac44800b96a5876cb050ff24fa74269ab240a) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered cherry internal help and sole completion exits while preserving earlier abbreviation callback failures and end-of-options boundaries.

- [#239](https://github.com/ash-r1/type-git/pull/239) [`baf3b8a`](https://github.com/ash-r1/type-git/commit/baf3b8a2550d1a55f8108829bdc959e4444d5e28) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor ordered internal help and sole completion in merge-base, patch-id and stripspace while retaining reached mode conflicts and argument representation checks.

- [#296](https://github.com/ash-r1/type-git/pull/296) [`203f718`](https://github.com/ash-r1/type-git/commit/203f718fea91c34100249686e97ead0455da2c4c) Thanks [@ash-r1](https://github.com/ash-r1)! - Match the selected Git's handling of empty `+`-separated components in `combine:` object filters. Git 2.54 and later skip them, while older Git rejects them with `invalid filter-spec`; when a filter contains an empty component, a read-only clone help probe now selects the executable's behavior for both typed commands and convenience clone/fetch/submodule validation.

- [#269](https://github.com/ash-r1/type-git/pull/269) [`db467a8`](https://github.com/ash-r1/type-git/commit/db467a86305d7e508e644618620e1a1492a7b5fa) Thanks [@ash-r1](https://github.com/ash-r1)! - Reuse the per-command argument vocabulary during type checking to reduce repeated type instantiations, preserving literal command unions and empty command sets.

- [#164](https://github.com/ash-r1/type-git/pull/164) [`6678486`](https://github.com/ash-r1/type-git/commit/66784860991381869baf4ceba92b1b3dba684dbf) Thanks [@ash-r1](https://github.com/ash-r1)! - Require all pinned executable inventory entries to have audited typed CLI scopes, and publish separate API/constraint coverage metrics. Add isolated byte-for-byte upstream extraction verification with source fingerprint and compiler-profile checks.

- [#297](https://github.com/ash-r1/type-git/pull/297) [`9c23d71`](https://github.com/ash-r1/type-git/commit/9c23d719c6f998d7a789f14abe82b50babd0e9ea) Thanks [@ash-r1](https://github.com/ash-r1)! - `command()` now accepts optional general-mode options such as `GitCommandExecOpts<GitOutputMode> | undefined` or an optional `GitCommandExecOpts<'bytes'>`, resolving to `RawResult<string | Uint8Array>` instead of failing overload resolution. Literal `{ stdout: 'bytes' }` still yields `RawResult<Uint8Array>` and omitted or text-mode options still yield `RawResult<string>`.

- [#286](https://github.com/ash-r1/type-git/pull/286) [`d7dd724`](https://github.com/ash-r1/type-git/commit/d7dd72498d482d41758a9d4fe6a4ad9f34e3e9f3) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate commit-graph filter counts with the native decimal callback grammar, including literal types, negation and help ordering.

- [#249](https://github.com/ash-r1/type-git/pull/249) [`f69a476`](https://github.com/ash-r1/type-git/commit/f69a4766ef013f30e3df947135f15896b1ad7b2d) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered commit-tree internal help and sole completion exits while preserving reached parent and message-file callbacks.

- [#260](https://github.com/ash-r1/type-git/pull/260) [`773630d`](https://github.com/ash-r1/type-git/commit/773630d1cb4489f2b047de002cb8e57a4bced84d) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept credential sole usage words while retaining exact operation arity and first-word documentation dispatch.

- [#293](https://github.com/ash-r1/type-git/pull/293) [`9e5689c`](https://github.com/ash-r1/type-git/commit/9e5689c8d87a7a13ad187183a6739717d77d8b20) Thanks [@ash-r1](https://github.com/ash-r1)! - Ship the shared type declaration chunk once instead of as identical ESM and CJS copies (about 5 MB smaller unpacked), and add `require` type conditions to `exports` so CommonJS consumers using `moduleResolution: node16`/`nodenext` resolve the `.d.cts` declarations instead of failing with TS1479.

- [#226](https://github.com/ash-r1/type-git/pull/226) [`e9510b2`](https://github.com/ash-r1/type-git/commit/e9510b2930a8f7159ad85b5ad06b7115355c4ce8) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject nonpositive absolute numeric line locations and zero relative lengths in blame, annotate, and pickaxe ranges after option parsing. Preserve native help preemption, repeated ranges, and native-owned regex, function-name, and repository-dependent behavior.

- [#299](https://github.com/ash-r1/type-git/pull/299) [`d044397`](https://github.com/ash-r1/type-git/commit/d04439730e8e485ce27626866966740a0895a71f) Thanks [@ash-r1](https://github.com/ash-r1)! - Remove the private temporary directory created by `createTempFile` when the built-in Node.js, Bun, and Deno adapters delete that temp file, so the depth atoi probe no longer leaves an empty `type-git-depth-profile-*` directory behind in the system temp directory on every observation.

- [#289](https://github.com/ash-r1/type-git/pull/289) [`3335c2b`](https://github.com/ash-r1/type-git/commit/3335c2b827658a340cf714f45f6ad9a740f3c712) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve ordered diagnostic help and completion exits for bugreport and diagnose, including ignored later callback values and unknown words.

- [#320](https://github.com/ash-r1/type-git/pull/320) [`2328a7e`](https://github.com/ash-r1/type-git/commit/2328a7e3ba3bf8066d56c2ddefcbcf9a61d1ecfa) Thanks [@ash-r1](https://github.com/ash-r1)! - Match `git diff` argument dispatch to Git 2.55.0. `-h` is a residual word after `setup_revisions`, so option and combination errors (for example `--name-only --name-status -h`) are reported instead of being skipped as help. Without revisions, `--merge-base` and a non-first `--help` are rejected in the diff-files branch, and `--cached` rejects `--base`/`--ours`/`--theirs`/`-q` and non-default counts or numeric ages. Detached values that would become the path separator (`--`) or switch to no-index mode (`-S --no-index`) are rejected, `--follow` needs exactly one pathspec unless `--stdin` supplies paths. The aborting `--no-ignore-matching-lines` negation (a Git BUG abort) is no longer offered by any command that shares the diff option table, including `log`, `show`, `diff-tree`, `diff-files`, `diff-index`, `format-patch` and `blame`. `diff --no-index` rejects pathspecs after a `-` stdin path and `--follow`. Outcomes are checked against an independent Git 2.55.0 corpus with one literal-type witness per new rule family.

- [#291](https://github.com/ash-r1/type-git/pull/291) [`2da5211`](https://github.com/ash-r1/type-git/commit/2da52113cfcb11f921564b4aada8ed2100f26589) Thanks [@ash-r1](https://github.com/ash-r1)! - Stop shipping sourcemaps in the npm package, reducing the unpacked size by about 36MB.

- [#330](https://github.com/ash-r1/type-git/pull/330) [`451efff`](https://github.com/ash-r1/type-git/commit/451effff2873c5d39b6d63f7949236b16d82b96c) Thanks [@ash-r1](https://github.com/ash-r1)! - Export `type-git/package.json`, so tools and scripts can read the installed version, for example with `createRequire(import.meta.url)('type-git/package.json').version` or `require('type-git/package.json').version`.

- [#279](https://github.com/ash-r1/type-git/pull/279) [`b32ea95`](https://github.com/ash-r1/type-git/commit/b32ea95b4afc1e738de4cfecd949f3da1898268c) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate reached diff output indicator literals as one UTF-8 byte across the shared diff parser scopes.

  Reduce temporary type construction while collecting keys read by command constraints.

- [#265](https://github.com/ash-r1/type-git/pull/265) [`9781df2`](https://github.com/ash-r1/type-git/commit/9781df275a6a1d0d7bd09f4e846fd9d90730516c) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole fetch-pack --help-all tuple to reach selected native usage before destination arity validation.

- [#250](https://github.com/ash-r1/type-git/pull/250) [`0919761`](https://github.com/ash-r1/type-git/commit/0919761f34781ab18180d46557a5d4be99c42214) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered for-each-repo internal help and sole completion exits while preserving required config values and the first-operand parsing boundary.

- [#237](https://github.com/ash-r1/type-git/pull/237) [`866a96d`](https://github.com/ash-r1/type-git/commit/866a96dbafaabbd2b25eb0a3ece091403db81452) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor ordered internal help and sole completion in hash-object, rerere, merge-file and check-attr while retaining reached callbacks and argument shape checks.

- [#256](https://github.com/ash-r1/type-git/pull/256) [`4dfeff8`](https://github.com/ash-r1/type-git/commit/4dfeff845cf37b2a215d8570b0d66a741bc56343) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept get-tar-commit-id sole usage spellings while preserving zero-argument tar input handling.

- [#300](https://github.com/ash-r1/type-git/pull/300) [`26bb4c5`](https://github.com/ash-r1/type-git/commit/26bb4c5af2963382a4b1e296136e7e259326bfcb) Thanks [@ash-r1](https://github.com/ash-r1)! - Repository-requiring native probes (such as the `pack-objects --max-pack-size=-0 -h` sign probe used to validate `clone` filters like `blob:limit=-1`) no longer depend on `process.cwd()` when run for repository-less (global) contexts. They now run against a throwaway empty bare repository created in a fresh temp directory, which is removed afterwards, so validation is no longer silently skipped outside a repository and no longer reads an unrelated repository's configuration. `FsAdapter` gains an optional `createTempDirectory()` method, implemented by the Node, Bun and Deno adapters.

- [#230](https://github.com/ash-r1/type-git/pull/230) [`741e188`](https://github.com/ash-r1/type-git/commit/741e188831e4d9b7d36c20dc0b10c334fec88a98) Thanks [@ash-r1](https://github.com/ash-r1)! - Recognize grep's single-word completion helpers while rejecting reached multiword uses before later help. Preserve earlier help, pattern values, operands and the native unsupported-helper result on older Git.

- [#229](https://github.com/ash-r1/type-git/pull/229) [`a398d0c`](https://github.com/ash-r1/type-git/commit/a398d0c305ae6fccf70605aff6de97565e1e8b20) Thanks [@ash-r1](https://github.com/ash-r1)! - Recognize grep's internal `--help-all` and preserve its extended-help exit before later callbacks, including in first position. Keep earlier integer failures and help-looking pattern or operand values delegated to their native interpretation.

- [#227](https://github.com/ash-r1/type-git/pull/227) [`83e9f03`](https://github.com/ash-r1/type-git/commit/83e9f03b6a54217a03ee3c4876091c1de5f487a5) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve grep's internal long-help exit before later value callbacks while keeping earlier errors and stop-at-operand parsing. Short `-h` continues to suppress filenames and does not select help.

- [#228](https://github.com/ash-r1/type-git/pull/228) [`b9ed141`](https://github.com/ash-r1/type-git/commit/b9ed1417fabd94ad4e48a9b5c3275d730e179a69) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a lone `grep -h` to reach Git's native short-help shortcut before filename-option parsing and pattern validation. Additional arguments continue to use ordinary `-h` filename suppression.

- [#267](https://github.com/ash-r1/type-git/pull/267) [`80d63f5`](https://github.com/ash-r1/type-git/commit/80d63f55fa1ca7c0fae8fe96f14b12f469e98d46) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole index-pack --help-all tuple to reach selected native usage before pack-input arity validation.

- [#292](https://github.com/ash-r1/type-git/pull/292) [`7e44259`](https://github.com/ash-r1/type-git/commit/7e44259b7daf36a5343f451ea37cbb2c40be8d92) Thanks [@ash-r1](https://github.com/ash-r1)! - Ship the runtime command catalogue as compact JSON with shared subtrees, decoded on the first typed command call instead of evaluated as an object literal at import time. Each bundle shrinks by about 0.95 MB and importing the package no longer pays for the catalogue unless typed commands are used. Command types are unchanged.

- [#301](https://github.com/ash-r1/type-git/pull/301) [`87884f3`](https://github.com/ash-r1/type-git/commit/87884f35d099a3598061af9e0fa270b68687d342) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept a bare unit suffix (`k`, `m`, `g`, case-insensitive) as zero for unsigned magnitude values under the older strtoumax profile selected for Git 2.25, matching `git_parse_unsigned`, which lacks the `end == value` check there. Object filters such as `--filter=blob:limit=k` or `tree:G` and unsigned-long magnitude options such as `pack-objects --max-pack-size=g` are no longer rejected before execution on that profile, both at runtime and in the type-level grammar; such values also now trigger the selected executable's sign-policy probe.

- [#298](https://github.com/ash-r1/type-git/pull/298) [`8955b7d`](https://github.com/ash-r1/type-git/commit/8955b7d9e72c89b4a2a9f2a10f9fa1e634ffaa04) Thanks [@ash-r1](https://github.com/ash-r1)! - Refuse operand objects that Git would read as options in commands with a native first parser pass. `fetch`, `clone`, `push`, `reset`, `add`, `commit`, `log`, `stash list` and similar commands previously forwarded `{ operand: '--upload-pack=...' }`, `{ operand: '--hard' }` or `{ operand: '--' }` as live options or boundaries; `cherry-pick` and `revert` did so even after `['--']`, which their first parser drops before revision parsing. Such operands now raise the same `["--"]` separator error as other commands, while operands after an honored separator and words before a native help or completion exit are unchanged. The same refusal applies when the runner forwards the original argv after an inconclusive native profile observation, so those fallbacks no longer pass such an operand to Git as an option.

- [#244](https://github.com/ash-r1/type-git/pull/244) [`67c58c2`](https://github.com/ash-r1/type-git/commit/67c58c280cadcbe57b7a667c4f09176be4162ddd) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered ls-files internal help and sole completion words, preserving callbacks reached before help and validating argument shape after it.

- [#247](https://github.com/ash-r1/type-git/pull/247) [`42bc8be`](https://github.com/ash-r1/type-git/commit/42bc8beff22555416f843fdaae2ecb5e910dc845) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered ls-remote full help and sole completion words, preserving multiword -h as heads and the first-operand parsing boundary.

- [#245](https://github.com/ash-r1/type-git/pull/245) [`100e689`](https://github.com/ash-r1/type-git/commit/100e6891f468572535562aa965627a232b1a3dfe) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered ls-tree internal help and completion. Observe the selected Git's legacy bit or modern command-mode callbacks before help, preserving reached numeric checks and argument representation guards.

- [#246](https://github.com/ash-r1/type-git/pull/246) [`4c6a1ba`](https://github.com/ash-r1/type-git/commit/4c6a1ba84a9a8b43efdbf3ba0818c6af447f0a7e) Thanks [@ash-r1](https://github.com/ash-r1)! - Extend the selected ls-tree bit/command-mode profile to calls without help, allowing legacy mode combinations while retaining final tree requirements, reached callbacks and modern mode conflicts.

- [#251](https://github.com/ash-r1/type-git/pull/251) [`df818ad`](https://github.com/ash-r1/type-git/commit/df818adf42dadb39ee64b5ad45cc1d63d4c22f07) Thanks [@ash-r1](https://github.com/ash-r1)! - Model ordered mailinfo internal help and sole completion exits while preserving reached quoted-CR validation and required encoding values.

- [#266](https://github.com/ash-r1/type-git/pull/266) [`c333451`](https://github.com/ash-r1/type-git/commit/c3334512d5233a0741a5d480fbc2ca0260bb838b) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole mailsplit --help-all tuple to reach selected native usage before output-directory arity validation.

- [#234](https://github.com/ash-r1/type-git/pull/234) [`ee5c93f`](https://github.com/ash-r1/type-git/commit/ee5c93ff4c3b180f3a8b17edc1b4ee8ec8082a6d) Thanks [@ash-r1](https://github.com/ash-r1)! - Match native ordered internal help and sole-word completion in four maintenance command parsers.

- [#254](https://github.com/ash-r1/type-git/pull/254) [`3e435cf`](https://github.com/ash-r1/type-git/commit/3e435cf65ec2134a7c90a8b5d815141eb5911095) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept canonical and tagged sole merge-index usage words while preserving ordinary entrypoint arity.

- [#255](https://github.com/ash-r1/type-git/pull/255) [`fc793dc`](https://github.com/ash-r1/type-git/commit/fc793dc20a9fdd2793a8887394ff22a16e973389) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept merge-one-file first-word help in canonical and tagged forms while preserving normal operand arity.

- [#252](https://github.com/ash-r1/type-git/pull/252) [`f547720`](https://github.com/ash-r1/type-git/commit/f5477208a26892314bf2ec749ce92787d8b81149) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept the merge-ours --help-all flag while preserving the selected Git executable's help or index-comparison behavior.

- [#240](https://github.com/ash-r1/type-git/pull/240) [`df45e1b`](https://github.com/ash-r1/type-git/commit/df45e1bf1ac4c5cbb1def5e669f96c2afa70efa1) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor ordered internal help and sole completion in describe and name-rev while preserving reached callbacks and argument representation checks.

- [#200](https://github.com/ash-r1/type-git/pull/200) [`f8904f9`](https://github.com/ash-r1/type-git/commit/f8904f9783a94521ba18cb492258198c51ba55f9) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve selected Git filename parser profiles, optional path state, and native parser error ordering in runtime and literal constraints.

- [#302](https://github.com/ash-r1/type-git/pull/302) [`1a8b9c4`](https://github.com/ash-r1/type-git/commit/1a8b9c4ac8e3bcb55213dad9444649a352c9347d) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject negative unsigned magnitudes with more than one unit suffix (such as `-0kk` or `blob:limit=-0Kg`) at the type level, matching the runtime parser and Git, which accept at most one `k`/`m`/`g` suffix.

- [#238](https://github.com/ash-r1/type-git/pull/238) [`7332203`](https://github.com/ash-r1/type-git/commit/73322032d681627617fc741c4272833014392a6a) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor ordered internal help and sole completion in pack-objects and gc while preserving reached callbacks and argument representation checks.

- [#287](https://github.com/ash-r1/type-git/pull/287) [`756f0e0`](https://github.com/ash-r1/type-git/commit/756f0e0ce02e702a8788045bd272dc737a741053) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate pack-objects and index-pack index-version values with their native conversion and comma rules.

- [#263](https://github.com/ash-r1/type-git/pull/263) [`dddbfe2`](https://github.com/ash-r1/type-git/commit/dddbfe291283811edb5e85a6a16901edf8310e80) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole pack-redundant --help-all tuple to reach selected native usage handling before opt-in and pack arity checks.

- [#262](https://github.com/ash-r1/type-git/pull/262) [`a5731ea`](https://github.com/ash-r1/type-git/commit/a5731eaff0d84a9e9dbb6056d2703b9ed44812ec) Thanks [@ash-r1](https://github.com/ash-r1)! - Delegate pack-redundant deprecation acknowledgement to the selected Git so older successful calls are not rejected by modern-only constraints.

- [#278](https://github.com/ash-r1/type-git/pull/278) [`cc89e10`](https://github.com/ash-r1/type-git/commit/cc89e1080d20a1cd5190cf454ef96ec6e77aaee1) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate reached diff stat scalar and comma-field callbacks while preserving native command-specific help ordering.

- [#241](https://github.com/ash-r1/type-git/pull/241) [`62b7c9c`](https://github.com/ash-r1/type-git/commit/62b7c9c6cb9eaf48a347a4e6141c052c9d41c105) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor ordered internal help and sole completion in interpret-trailers and mktag while retaining reached callbacks and argument representation checks.

- [#233](https://github.com/ash-r1/type-git/pull/233) [`e878087`](https://github.com/ash-r1/type-git/commit/e878087245bf0b75b2eda3fdca16f0e748281957) Thanks [@ash-r1](https://github.com/ash-r1)! - Match ordered native internal-help and sole-word completion exits in six ordinary plumbing parsers.

- [#303](https://github.com/ash-r1/type-git/pull/303) [`35c7a97`](https://github.com/ash-r1/type-git/commit/35c7a97c537ae2c23072f539c0d26e38116804ae) Thanks [@ash-r1](https://github.com/ash-r1)! - Run internal capability probes without tracing. When `audit.onTrace` was set (or `GIT_TRACE*` variables were configured), trace lines were mixed into probe stderr, so exact diagnostic matches failed and native-constraint validation (for example rejecting `depth: 2147483648` on 64-bit Git) was silently skipped. Probes now strip `GIT_TRACE`, `GIT_TRACE2*`, `GIT_TRACE_*` and `GIT_CURL_VERBOSE` from their environment and no longer emit events to `onAudit` / `onTrace`; the user's own command is still traced and audited as before.

- [#235](https://github.com/ash-r1/type-git/pull/235) [`20d2f95`](https://github.com/ash-r1/type-git/commit/20d2f95642ed9e9eac905afa2d5e172817ec249c) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve native prune internal-help and completion exits while retaining earlier expiry-date failures.

- [#319](https://github.com/ash-r1/type-git/pull/319) [`685d71a`](https://github.com/ash-r1/type-git/commit/685d71a70ff884fc0e8747c3902f4fbfbaf90a89) Thanks [@ash-r1](https://github.com/ash-r1)! - Align the typed `pull` command with what Git forwards to `fetch`. Pull consumes its own `--` and passes the repository and refspec words to fetch without one, so a dash-prefixed operand such as `--upload-pack=<cmd>` became a fetch option; the typed API now rejects dash-prefixed `pull` operands even after `--`. The forwarded `--depth`, `--deepen` and `--jobs` values and the deepen/depth/unshallow combinations are now checked as fetch checks them, and a valueless `--jobs`/`-j` is rejected because fetch takes the next forwarded word as its value. These rules are backed by an independent Git 2.55.0 corpus.

- [#276](https://github.com/ash-r1/type-git/pull/276) [`9c2f0e8`](https://github.com/ash-r1/type-git/commit/9c2f0e86face5862b83e89b48c34b59ffed9634d) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject reached ambiguous --color spellings in blame, annotate and pickaxe while preserving ignored words after native help.

- [#288](https://github.com/ash-r1/type-git/pull/288) [`ee5a055`](https://github.com/ash-r1/type-git/commit/ee5a055a42e630e312eb4e1f8102bd64308dc86d) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate range-diff maximum memory values using native unsigned size_t bounds and ordered help handling.

- [#243](https://github.com/ash-r1/type-git/pull/243) [`aca0efe`](https://github.com/ash-r1/type-git/commit/aca0efecf75e8f33f624fda4834a6c6f1acd7093) Thanks [@ash-r1](https://github.com/ash-r1)! - Observe the selected Git's read-tree exclude callback family for calls without help. Accept legacy filenames and later -u while preserving the legacy final update prerequisite and duplicate rejection.

- [#242](https://github.com/ash-r1/type-git/pull/242) [`8472044`](https://github.com/ash-r1/type-git/commit/8472044214d039779020546fd1b4dd1c10e86694) Thanks [@ash-r1](https://github.com/ash-r1)! - Observe the selected Git exclude callback family before read-tree help, preserving legacy value and repetition rules without guessing a version threshold.

- [#231](https://github.com/ash-r1/type-git/pull/231) [`dddc75d`](https://github.com/ash-r1/type-git/commit/dddc75d92092eab8f85f82895f0a79d05de50291) Thanks [@ash-r1](https://github.com/ash-r1)! - Recognize full internal `--help-all` in branch, for-each-ref, tag, and show-branch while retaining their native first passes, earlier callback errors and separate documentation dispatch for first-word `--help`.

- [#310](https://github.com/ash-r1/type-git/pull/310) [`c2659b2`](https://github.com/ash-r1/type-git/commit/c2659b234da83577b4e597ed221802e6a5e48957) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject remotes, URLs, refs, names, and paths that start with `-` in the convenience APIs before spawning Git. Such values were parsed as options, so `fetch({ remote: '--upload-pack=<cmd>' })`, `clone`, `pull`, `push`, and `lsRemote` could run arbitrary commands and `log`, `diff`, and `show` could write files through `--output`. These calls now throw `GitArgumentError`; pass a path that starts with `-` as `./-name`. `config.set`, `config.add`, and `config.setRaw` now place `--` before the key so values such as `-1` are stored literally.

- [#261](https://github.com/ash-r1/type-git/pull/261) [`13172a4`](https://github.com/ash-r1/type-git/commit/13172a42a60a130a7b75d368d3811e74327c0c63) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept remote-fd and remote-ext sole usage words while preserving two-word remote/url calls and native helper responses.

- [#236](https://github.com/ash-r1/type-git/pull/236) [`43861bb`](https://github.com/ash-r1/type-git/commit/43861bb2b81972e35b7c5753a826c92b97c00484) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve repack help exits and select max-pack-size callback timing from the actual Git executable.

- [#315](https://github.com/ash-r1/type-git/pull/315) [`8a8a70b`](https://github.com/ash-r1/type-git/commit/8a8a70bbbe61da4a47a3b9546c88cd8fd7e45f4d) Thanks [@ash-r1](https://github.com/ash-r1)! - `restore` now rejects an empty pathspec (`''`), matching Git's "empty string is not a valid pathspec" error. The typed command API refuses it at compile time and before execution, while `-h` still exits first. The shared path check used by `repo.add()`, `repo.rm()`, path-mode `repo.checkout()` and `repo.restore()` refuses `''` before execution, including when it is passed as a single string. An empty `pathspecFromFile` is no longer treated as conflicting with command-line paths, because these APIs never emit `--pathspec-from-file` for an empty value.

- [#271](https://github.com/ash-r1/type-git/pull/271) [`80aeb10`](https://github.com/ash-r1/type-git/commit/80aeb106f8855e4d28a5feaa1b102d0c0e569628) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a canonical sole rev-list --help-all tuple to reach the selected Git version's usage handling without broadening ordinary argument value types.

- [#270](https://github.com/ash-r1/type-git/pull/270) [`1e13efb`](https://github.com/ash-r1/type-git/commit/1e13efbf41bf3fc10491c056b1143ae8fd56466b) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow the canonical rev-parse --help-all flag while preserving the selected Git version's sole usage shortcut and ordinary multiword flag behavior.

- [#304](https://github.com/ash-r1/type-git/pull/304) [`d6b55dc`](https://github.com/ash-r1/type-git/commit/d6b55dc30c95de1b0b672752b329937dabd201a5) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject deferred unknown revision/diff options before `--end-of-options` at the type level. Argument lists such as `[{ operand: '--bogus' }, { operand: '--end-of-options' }, { operand: 'HEAD' }]` for `log` used to type-check even though the runtime builder (like Git) rejects them with "Unrecognized revision option". The type-level revision parser now runs the same final usage check when it reaches `--end-of-options`.

- [#305](https://github.com/ash-r1/type-git/pull/305) [`f0d622b`](https://github.com/ash-r1/type-git/commit/f0d622b91e3cad4807a773ce0e4b711b657329fc) Thanks [@ash-r1](https://github.com/ash-r1)! - Reject single-dash long-option typos such as `-follow` in retained revision arguments at the type level even when the first short character is not a known short option. The runtime parser and native Git already fail with "requires two dashes" before a later completion exit like `--git-completion-helper`, but the type previously deferred the word as unknown and accepted the call.

- [#295](https://github.com/ash-r1/type-git/pull/295) [`3204222`](https://github.com/ash-r1/type-git/commit/3204222ab07a437595206b00b0e3ce342bba352e) Thanks [@ash-r1](https://github.com/ash-r1)! - Enable code splitting in the bundle so the generated command tables are emitted once per module format in a shared chunk instead of being inlined into every entry point (`type-git`, `type-git/node`, `type-git/bun`, `type-git/deno`). This shrinks the published `dist` from about 69MB to about 25MB without changing the public exports.

- [#285](https://github.com/ash-r1/type-git/pull/285) [`c46fad7`](https://github.com/ash-r1/type-git/commit/c46fad731b839f918d2bd8ac8d85b5fd942d6de8) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate shared parse-options color names in grep, including literal types, while preserving bare defaults, negation and help ordering.

  Share identical readonly predicate metadata to reduce duplicate compiler work during validation.

- [#281](https://github.com/ash-r1/type-git/pull/281) [`94942e2`](https://github.com/ash-r1/type-git/commit/94942e232ba0f3681a9cbebfc1044af6434bf844) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate shared diff-filter callback character sets in runtime and literal constraints while preserving native help ordering and raw argv.

- [#284](https://github.com/ash-r1/type-git/pull/284) [`ec7189b`](https://github.com/ash-r1/type-git/commit/ec7189b14a6b96e06b245231296306f91ff737ac) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate shared dirstat parameter strings while preserving native empty and bare arguments, decimal cutoffs, and help timing.

- [#282](https://github.com/ash-r1/type-git/pull/282) [`5413ff4`](https://github.com/ash-r1/type-git/commit/5413ff4ae2118211ead42c70db6171afcde10e8b) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate shared moved-color mode and whitespace callbacks with native boolean source profiles and ordered whitespace resets.

- [#280](https://github.com/ash-r1/type-git/pull/280) [`c3df283`](https://github.com/ash-r1/type-git/commit/c3df28303c473307cc72c7bfd087c021822cb384) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate reached shared diff rename/copy score strings and break-rewrite score pairs while preserving local short-option meanings and native help ordering.

- [#283](https://github.com/ash-r1/type-git/pull/283) [`bee96d9`](https://github.com/ash-r1/type-git/commit/bee96d9ff6bada7d26bfc5db55e3f88720753656) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate the shared whitespace-error highlighting callback while preserving empty values, one trailing comma, and native help timing.

- [#277](https://github.com/ash-r1/type-git/pull/277) [`d342a17`](https://github.com/ash-r1/type-git/commit/d342a17c67e6423446a111fd1bded90e4fd554a8) Thanks [@ash-r1](https://github.com/ash-r1)! - Validate reached diff color modes while preserving command-specific native help exits.

- [#275](https://github.com/ash-r1/type-git/pull/275) [`fc74391`](https://github.com/ash-r1/type-git/commit/fc7439109cd108439775fcedc2bfa4973679686d) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve native usage exits and ignored tails for diff --no-index while retaining ordinary argument constraints.

- [#313](https://github.com/ash-r1/type-git/pull/313) [`719f74d`](https://github.com/ash-r1/type-git/commit/719f74db1c99c3985f187f60de4ec76b57fc6a97) Thanks [@ash-r1](https://github.com/ash-r1)! - `stash push` and assumed `stash` push now reject an empty pathspec (`''`) at compile time and before execution, matching Git's "empty string is not a valid pathspec" error. A help exit before the pathspec still passes through.

- [#311](https://github.com/ash-r1/type-git/pull/311) [`4f36f12`](https://github.com/ash-r1/type-git/commit/4f36f1266ba0f6ccb667ca202f5422344d53c549) Thanks [@ash-r1](https://github.com/ash-r1)! - `repo.command('stash …')` no longer refuses a dash-prefixed message word such as `stash create -no-message` or `stash push -m -no-message`. The legacy Git 2.25 parent-pass probe treated its single-dash typo check as a wrapper error, although newer Git keeps these words as message text and the compile-time types already accepted them.

- [#316](https://github.com/ash-r1/type-git/pull/316) [`323ef1b`](https://github.com/ash-r1/type-git/commit/323ef1bf5a226537c06f49e10b746378cf75eac2) Thanks [@ash-r1](https://github.com/ash-r1)! - `status` and `commit` now reject an empty pathspec (`''`) in the typed command API, matching Git's "empty string is not a valid pathspec" error; `-h` still exits first. `commit --only` without paths or `--pathspec-from-file` is rejected unless `--allow-empty`, `--amend` or an `amend:` fixup applies, matching Git's "No paths with --include/--only does not make sense" error. `--amend` with a plain `--fixup` is left to Git, because Git 2.32 and later refuse it while older versions accept it. `repo.commit()` emits no paths, so it now rejects `include: true` without a nonempty `pathspecFromFile` and applies the same `only` requirement.

  `repo.commit()` also rejects a `reword:` fixup combined with `include`, `only` or `all`, as Git does. The `include` check also applies at compile time, so a call whose option types cannot rule it out (for example `include: someBoolean` without `pathspecFromFile`) is now a type error. The `only` and `reword:` checks run before execution only.

- [#225](https://github.com/ash-r1/type-git/pull/225) [`1d16412`](https://github.com/ash-r1/type-git/commit/1d16412d8a89fe5f8e4a37330ea3b5365b8d45be) Thanks [@ash-r1](https://github.com/ash-r1)! - Match native Git's streaming option order for blame, annotate, and pickaxe: reject reached invalid date modes before later help or replacement values, and let earlier help preempt later callback checks. Preserve revision operands and literal paths after `--`.

- [#306](https://github.com/ash-r1/type-git/pull/306) [`eee31ae`](https://github.com/ash-r1/type-git/commit/eee31ae27b38d837de688d00ad28310939f7954b) Thanks [@ash-r1](https://github.com/ash-r1)! - Treat a bare `-` as an operand in the `git svn` argument types, matching the runtime parser. Previously calls such as `git.command('svn', [['-i', 'x'], { operand: 'log' }, { operand: '-' }])` were rejected at compile time even though they run correctly.

- [#318](https://github.com/ash-r1/type-git/pull/318) [`1473901`](https://github.com/ash-r1/type-git/commit/1473901dd6730f317316030c6eac9d673090deed) Thanks [@ash-r1](https://github.com/ash-r1)! - `switch` now rejects an empty target, matching Git: an empty start point fails with "invalid reference" in every mode, and an empty `-c`, `-C` or `--orphan` name fails the branch-name check. The typed command API refuses both at compile time and before execution, while `-h` still exits first. `repo.switch('')` is refused before running Git.

- [#273](https://github.com/ash-r1/type-git/pull/273) [`a6926de`](https://github.com/ash-r1/type-git/commit/a6926decdcad00cfc4b88797e70a6a9a0a7c8a74) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow the canonical sole diff-index --help-all flag to reach native Git usage output.

- [#253](https://github.com/ash-r1/type-git/pull/253) [`583253a`](https://github.com/ash-r1/type-git/commit/583253ae696afd4fce5ec0754c92fb5b169ebe63) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept unpack-file sole help words while retaining native argument-count and blob validation behavior.

- [#268](https://github.com/ash-r1/type-git/pull/268) [`4bc67fa`](https://github.com/ash-r1/type-git/commit/4bc67fa7cf97dbaa73bab55843ff19bad4d31553) Thanks [@ash-r1](https://github.com/ash-r1)! - Allow a sole unpack-objects --help-all tuple to reach selected native usage handling.

- [#259](https://github.com/ash-r1/type-git/pull/259) [`64f04fc`](https://github.com/ash-r1/type-git/commit/64f04fcd614cc270db11de9aefa62422eb2e1651) Thanks [@ash-r1](https://github.com/ash-r1)! - Preserve upload-archive sole usage arity and first-word documentation dispatch while retaining native sideband archive results.

- [#258](https://github.com/ash-r1/type-git/pull/258) [`f4b8367`](https://github.com/ash-r1/type-git/commit/f4b8367edff562131262b4d9a67aef968e936680) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept archive-writer sole usage words while preserving exact one-repository arity and first-word documentation dispatch.

- [#232](https://github.com/ash-r1/type-git/pull/232) [`238b91e`](https://github.com/ash-r1/type-git/commit/238b91e1c562645df5f80ae3c602ad7655393f01) Thanks [@ash-r1](https://github.com/ash-r1)! - Match native internal help and sole-word completion parsing in column, fmt-merge-msg and update-ref while preserving earlier callback errors.

- [#257](https://github.com/ash-r1/type-git/pull/257) [`e828628`](https://github.com/ash-r1/type-git/commit/e8286281d4c46bbc4bd8234e174d7a14094bf0d5) Thanks [@ash-r1](https://github.com/ash-r1)! - Accept sole `git var -h` and `--help-all` usage words while preserving one-word variable queries and listing validation.

## 0.5.0

### Minor Changes

- [#129](https://github.com/ash-r1/type-git/pull/129) [`b279425`](https://github.com/ash-r1/type-git/commit/b2794250531b096b8206dc6fb42d78adf795c634) Thanks [@ash-r1](https://github.com/ash-r1)! - Derive typed option validation from an evidence-backed declarative constraint model. Add deterministic finite-domain exploration, generated clone type cases, and independent Git conformance tests.

  Remove overly strict restrictions on Git-supported flag combinations, preserve Git's argument precedence, and add missing clone filter prerequisites and other documented Git constraints. Allow zero parallel jobs and zero deepen values. Forward compatible sequencer control options instead of discarding them.

  Some previously accepted invalid combinations now fail earlier, including submodule filtering without its prerequisites, delete pushes without refs, incompatible commit message sources, and orphan worktree options. Every modeled restriction now records whether it comes from Git or a documented typed API exception.

  Preserve boolean ls-tree abbreviation, check literal command constraints against normalized option state, and distinguish excess option values from unknown flags.

- [#129](https://github.com/ash-r1/type-git/pull/129) [`b279425`](https://github.com/ash-r1/type-git/commit/b2794250531b096b8206dc6fb42d78adf795c634) Thanks [@ash-r1](https://github.com/ash-r1)! - Add deterministic decision-diagram exploration and compiler witnesses for every modelled option family, and a version-pinned upstream command audit ledger. Enforce evidenced reset, stash, tag, remote, submodule and LFS constraints; forward LFS conflict checkout, lock verification and migrate options correctly. LFS migration now separates mode-specific options and exposes positional refs/files.

- [#194](https://github.com/ash-r1/type-git/pull/194) [`b2ed982`](https://github.com/ash-r1/type-git/commit/b2ed982315fab0d910825db8bca1b875c1609d38) Thanks [@ash-r1](https://github.com/ash-r1)! - `revParse(ref, { verify: true, quiet: true })` now returns `undefined` when the ref cannot be resolved (for example, a commit that does not exist) instead of throwing a `GitError`. Other failures, such as running outside a repository, still throw. The return type of this overload is `Promise<string | undefined>`.

  `quiet` now requires `verify`, matching Git, which only honors `--quiet` in `--verify` mode. Passing `quiet` without `verify` is a type error and throws `GitArgumentError` at runtime.

- [#129](https://github.com/ash-r1/type-git/pull/129) [`b279425`](https://github.com/ash-r1/type-git/commit/b2794250531b096b8206dc6fb42d78adf795c634) Thanks [@ash-r1](https://github.com/ash-r1)! - Add ordered, typed CLI command access to global, worktree, and bare clients. Generate Git LFS registrations and native Git option tables from pinned upstream sources, validate declarative option/operand constraints at compile time and runtime, and publish deterministic finite-state exploration and coverage records.

## 0.4.0

This release tightens public input/output contracts and includes breaking type changes.
See the [0.4.0 migration guide](docs/migrations/0.4.0.md) before upgrading.

### Minor Changes

- [`ba48835`](https://github.com/ash-r1/type-git/commit/ba488351c32bf67b52a7079527520815b25d9035) Add audit mode for command lifecycle tracking

  New `audit` configuration option in `createGit()` provides hooks for observing Git command execution:

  - `onAudit(event)`: Receives start/end events for every Git command
  - `onTrace(trace)`: Receives GIT_TRACE output lines when enabled

  Example usage:

  ```typescript
  const git = await createGit({
    adapters: createNodeAdapters(),
    audit: {
      onAudit: (event) => {
        if (event.type === 'start') {
          console.log(`Starting: ${event.argv.join(' ')}`);
        } else {
          console.log(`Completed in ${event.duration}ms (exit ${event.exitCode})`);
        }
      },
      onTrace: (trace) => {
        console.log(`[GIT_TRACE] ${trace.line}`);
      },
    },
  });
  ```

  Types exported: `AuditEvent`, `AuditEventStart`, `AuditEventEnd`, `TraceEvent`, `AuditConfig`

- [`44f4e09`](https://github.com/ash-r1/type-git/commit/44f4e099f2196e53601d1ae1bd1fc11e3a5a0ad2) Forward `onLfsProgress` callback through `clone` and `push`

  `onLfsProgress` was already accepted on these methods' option types but was
  not wired to the runner. LFS transfer progress is now reported during
  `git.clone()` (downloads) and `repo.push()` (uploads), matching existing
  `onProgress` behavior.

- [`057469d`](https://github.com/ash-r1/type-git/commit/057469d625dc71f963fe5f4b6c4e600a57089033) Stop implicitly inheriting the full parent process environment (environment variable traversal prevention)

  Previously, every spawned Git command inherited the entire parent process environment. This leaked secrets that happen to live in the parent process (cloud credentials, API tokens, etc.) into Git and any tools it shells out to — credential helpers, hooks, and LFS transfer agents — which is an environment variable traversal risk.

  Now, only a curated allowlist of variables that Git genuinely needs to operate (e.g. `PATH`, `HOME`, locale, `SSH_AUTH_SOCK`, proxy settings, and Windows essentials) is inherited by default. Sensitive variables are no longer forwarded.

  A new `inheritEnv` option controls this behavior on `createGit()`, `git.open()`/`openBare()`/`openRaw()`, and `CliRunner`:

  - `undefined` (default): inherit only the built-in safe allowlist (`DEFAULT_ENV_ALLOWLIST`).
  - `true`: inherit the entire parent environment (previous behavior, opt-in).
  - `false`: inherit nothing beyond explicitly provided `env`.
  - `string[]`: inherit the default allowlist plus the named variables.

  ```typescript
  // Opt a specific variable back in
  const git = await createGit({
    adapters: createNodeAdapters(),
    inheritEnv: ['MY_CUSTOM_VAR'],
  });

  // Restore the previous "inherit everything" behavior
  const repo = await git.open('/path/to/repo', { inheritEnv: true });
  ```

  **Breaking:** Workflows that relied on arbitrary parent environment variables reaching Git (for example a commit-signing or credential helper that reads a token from the environment) must now opt those variables back in via `inheritEnv`.

  New exports: `EnvInheritance`, `DEFAULT_ENV_ALLOWLIST`, `resolveInheritedEnv`.

- [`49edd4e`](https://github.com/ash-r1/type-git/commit/49edd4ec68fd01adbb1e2999b24d415b85c29ad6) Add deny-list and predicate forms to `inheritEnv`

  `inheritEnv` previously only accepted `true` / `false` / `string[]`, so the
  default allowlist could be extended but never trimmed — dropping a single
  default entry (e.g. `SSH_AUTH_SOCK` for an HTTPS-only app) meant rebuilding the
  whole list by hand.

  Two new forms are now supported:

  - `{ add?: string[]; remove?: string[] }` — start from the default allowlist,
    add `add`, then subtract `remove` (`remove` wins on conflicts). For example
    `inheritEnv: { remove: ['SSH_AUTH_SOCK', 'SSH_AGENT_PID'] }`.
  - `(name: string) => boolean` — a predicate that decides each variable
    individually, bypassing the default allowlist entirely.

  `DEFAULT_ENV_ALLOWLIST` documentation now also calls out that the SSH agent vars
  (`SSH_AUTH_SOCK` / `SSH_AGENT_PID`) are included by default (and how to drop
  them), while the most credential-prone helpers (`GIT_ASKPASS` / `SSH_ASKPASS` /
  `GIT_PROXY_COMMAND`) are intentionally excluded.

- [`3fcf335`](https://github.com/ash-r1/type-git/commit/3fcf335ddbf9726ca6bbee5adddd40e435ac9e0e) Forward `onLfsProgress` through `pull` and the LFS transfer operations

  `onLfsProgress` was accepted on these methods' option types (via `ExecOpts`)
  but was never wired to the runner, so the callback silently never fired.
  LFS transfer progress is now reported during `repo.pull()`, `repo.lfs.pull()`,
  `repo.lfs.push()`, `repo.lfs.fetch()`, `repo.lfsExtra.preUpload()` and
  `repo.lfsExtra.preDownload()`, matching the existing `clone` / `push` behavior.

  The `--progress` enablement gate was also broadened from `onProgress` to
  `onProgress || onLfsProgress` (in `clone`, `push`, `pull` and `lfs.fetch`) so
  that passing only `onLfsProgress` still requests progress output.

- [`e9a7f67`](https://github.com/ash-r1/type-git/commit/e9a7f6702529b589b422fa7366769c93b6c5c8b9) Honor the object-form LFS mode (`open({ lfs: { skipSmudge } })`)

  Previously the object form of `LfsMode` (`{ skipSmudge?, skipDownload? }`) was
  stored but never consulted — only the string `'disabled'` had any effect, so
  `open({ lfs: { skipSmudge: true } })` was a silent no-op and checkout/pull still
  smudged LFS files.

  Now, when a repository is opened (or reconfigured via `setLfsMode`) with an
  object-form mode requesting `skipSmudge` and/or `skipDownload`, the
  working-tree-populating operations — `checkout`, `switch`, `reset`, `merge`,
  `pull`, `rebase` and `restore` — run with `GIT_LFS_SKIP_SMUDGE=1`. Git leaves
  LFS pointer files in place instead of downloading their contents. The objects
  can be materialized later via the explicit `repo.lfs.pull()` /
  `repo.lfs.checkout()` helpers, which use dedicated git-lfs commands and are not
  affected by the variable.

- [`98ef83e`](https://github.com/ash-r1/type-git/commit/98ef83e0ddbf84d4ee322993add2e058ca7aa7f0) Run `lfsExtra.preUpload()` batches concurrently and raise the default batch size

  Each `git lfs push --object-id` invocation pays a fixed cost (process spawn,
  credential lookup, LFS batch API round-trip) before any bytes are transferred.
  Previously the batches ran strictly one after another, so with many objects
  this fixed cost accumulated as pure waiting time. Batches now run with a
  bounded concurrency (new `concurrency` option, default 4; set 1 for the
  previous serial behavior), overlapping the fixed cost with other batches'
  transfers.

  Two related behaviors are defined precisely:

  - The first batch always runs alone; the remaining batches start only after
    it succeeds. A failure that affects every batch the same way (unreachable
    remote, missing local objects) is discovered with a single round-trip.
  - Once a batch fails or is aborted, no new batch is started; in-flight
    batches are awaited before returning. The objects of failed and unstarted
    batches are reported in `skippedCount`, so `uploadedCount + skippedCount`
    still equals the number of objects. Previously, every remaining batch was
    still attempted after a failure.

  The default `batchSize` is raised from 50 to 200. Git is spawned directly
  without a shell, so the binding command-line limit is the Windows
  CreateProcess limit of 32,767 characters rather than the 8KB shell limit the
  old default assumed; 200 OIDs stay around 40% of the real limit while paying
  the per-invocation fixed cost a quarter as often.

- [`f20036e`](https://github.com/ash-r1/type-git/commit/f20036e0c1b12f185e1b9eb359f090699efdfef0) Support `repo.lfs.push({ objectId: oids, stdin: true })` with newline-delimited input across Node.js, Bun, and Deno. Fix object-ID argument ordering for LFS pushes.
- Strengthen typed Git contracts for 0.4.0. Reject conflicting options at compile time and before execution, narrow output-mode and dynamic repository return types, preserve NUL-delimited paths and commit fields, and share the complete fetch/push and config implementations across repository contexts.

  Breaking changes: filename/object-only tree queries and filename-only diffs return string arrays; dynamic bare/mirror options return a discriminated repository union; unsupported typed output formats and conflicting options require migration; log bodies retain whitespace; LFS status uses actual status codes and optional sizes. See the 0.4 migration guide.

  Fix config error propagation and multiline values, LFS JSON contracts and fetch flags, commit statistics in quiet mode, stash metadata, UTF-8 chunk decoding, and cancellation cleanup. Add Bun/Deno TypeGit entrypoints and compile-time plus cross-runtime contract tests.

### Patch Changes

- [`780c445`](https://github.com/ash-r1/type-git/commit/780c445363f0a9290b4e9578968613b651775b23) Add common Git transport configuration variables to the default environment allowlist

  Following the environment variable traversal prevention change, Git's own SSH transport and TLS configuration variables were no longer inherited by default, which could break workflows relying on them (e.g. a custom SSH command).

  The default allowlist now also inherits these Git configuration variables, which are commonly needed for transport configuration: `GIT_SSH`, `GIT_SSH_COMMAND`, `GIT_SSH_VARIANT`, `GIT_SSL_CAINFO`, `GIT_SSL_CAPATH`, `GIT_TERMINAL_PROMPT`, and `GIT_CONFIG_NOSYSTEM`. These are configuration rather than application secrets (though, depending on local setup, values such as `GIT_SSH_COMMAND` may name a command Git executes).

  Credential-carrying / askpass variables — `GIT_ASKPASS`, `SSH_ASKPASS`, and `GIT_PROXY_COMMAND` — are intentionally **not** inherited by default, since they can carry inline credentials or invoke a helper that reads secrets from the environment. Opt into those (and any other variables) explicitly via `inheritEnv` when needed.

## 0.3.0-beta.0

### Patch Changes

- Promote the 0.3.0 prerelease to beta. Document the validation scope and compatibility policy, and run repository API type assertions in CI.

## 0.3.0-alpha.3

### Minor Changes

- [#123](https://github.com/ash-r1/type-git/pull/123) [`98ef83e`](https://github.com/ash-r1/type-git/commit/98ef83e0ddbf84d4ee322993add2e058ca7aa7f0) Thanks [@ash-r1](https://github.com/ash-r1)! - Run `lfsExtra.preUpload()` batches concurrently and raise the default batch size

  Each `git lfs push --object-id` invocation pays a fixed cost (process spawn,
  credential lookup, LFS batch API round-trip) before any bytes are transferred.
  Previously the batches ran strictly one after another, so with many objects
  this fixed cost accumulated as pure waiting time. Batches now run with a
  bounded concurrency (new `concurrency` option, default 4; set 1 for the
  previous serial behavior), overlapping the fixed cost with other batches'
  transfers.

  Two related behaviors are defined precisely:

  - The first batch always runs alone; the remaining batches start only after
    it succeeds. A failure that affects every batch the same way (unreachable
    remote, missing local objects) is discovered with a single round-trip.
  - Once a batch fails or is aborted, no new batch is started; in-flight
    batches are awaited before returning. The objects of failed and unstarted
    batches are reported in `skippedCount`, so `uploadedCount + skippedCount`
    still equals the number of objects. Previously, every remaining batch was
    still attempted after a failure.

  The default `batchSize` is raised from 50 to 200. Git is spawned directly
  without a shell, so the binding command-line limit is the Windows
  CreateProcess limit of 32,767 characters rather than the 8KB shell limit the
  old default assumed; 200 OIDs stay around 40% of the real limit while paying
  the per-invocation fixed cost a quarter as often.

- [#126](https://github.com/ash-r1/type-git/pull/126) [`f20036e`](https://github.com/ash-r1/type-git/commit/f20036e0c1b12f185e1b9eb359f090699efdfef0) Thanks [@ash-r1](https://github.com/ash-r1)! - Support `repo.lfs.push({ objectId: oids, stdin: true })` with newline-delimited input across Node.js, Bun, and Deno. Fix object-ID argument ordering for LFS pushes.

## 0.3.0-alpha.2

### Minor Changes

- [#122](https://github.com/ash-r1/type-git/pull/122) [`49edd4e`](https://github.com/ash-r1/type-git/commit/49edd4ec68fd01adbb1e2999b24d415b85c29ad6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add deny-list and predicate forms to `inheritEnv`

  `inheritEnv` previously only accepted `true` / `false` / `string[]`, so the
  default allowlist could be extended but never trimmed — dropping a single
  default entry (e.g. `SSH_AUTH_SOCK` for an HTTPS-only app) meant rebuilding the
  whole list by hand.

  Two new forms are now supported:

  - `{ add?: string[]; remove?: string[] }` — start from the default allowlist,
    add `add`, then subtract `remove` (`remove` wins on conflicts). For example
    `inheritEnv: { remove: ['SSH_AUTH_SOCK', 'SSH_AGENT_PID'] }`.
  - `(name: string) => boolean` — a predicate that decides each variable
    individually, bypassing the default allowlist entirely.

  `DEFAULT_ENV_ALLOWLIST` documentation now also calls out that the SSH agent vars
  (`SSH_AUTH_SOCK` / `SSH_AGENT_PID`) are included by default (and how to drop
  them), while the most credential-prone helpers (`GIT_ASKPASS` / `SSH_ASKPASS` /
  `GIT_PROXY_COMMAND`) are intentionally excluded.

- [#119](https://github.com/ash-r1/type-git/pull/119) [`3fcf335`](https://github.com/ash-r1/type-git/commit/3fcf335ddbf9726ca6bbee5adddd40e435ac9e0e) Thanks [@ash-r1](https://github.com/ash-r1)! - Forward `onLfsProgress` through `pull` and the LFS transfer operations

  `onLfsProgress` was accepted on these methods' option types (via `ExecOpts`)
  but was never wired to the runner, so the callback silently never fired.
  LFS transfer progress is now reported during `repo.pull()`, `repo.lfs.pull()`,
  `repo.lfs.push()`, `repo.lfs.fetch()`, `repo.lfsExtra.preUpload()` and
  `repo.lfsExtra.preDownload()`, matching the existing `clone` / `push` behavior.

  The `--progress` enablement gate was also broadened from `onProgress` to
  `onProgress || onLfsProgress` (in `clone`, `push`, `pull` and `lfs.fetch`) so
  that passing only `onLfsProgress` still requests progress output.

- [#120](https://github.com/ash-r1/type-git/pull/120) [`e9a7f67`](https://github.com/ash-r1/type-git/commit/e9a7f6702529b589b422fa7366769c93b6c5c8b9) Thanks [@ash-r1](https://github.com/ash-r1)! - Honor the object-form LFS mode (`open({ lfs: { skipSmudge } })`)

  Previously the object form of `LfsMode` (`{ skipSmudge?, skipDownload? }`) was
  stored but never consulted — only the string `'disabled'` had any effect, so
  `open({ lfs: { skipSmudge: true } })` was a silent no-op and checkout/pull still
  smudged LFS files.

  Now, when a repository is opened (or reconfigured via `setLfsMode`) with an
  object-form mode requesting `skipSmudge` and/or `skipDownload`, the
  working-tree-populating operations — `checkout`, `switch`, `reset`, `merge`,
  `pull`, `rebase` and `restore` — run with `GIT_LFS_SKIP_SMUDGE=1`. Git leaves
  LFS pointer files in place instead of downloading their contents. The objects
  can be materialized later via the explicit `repo.lfs.pull()` /
  `repo.lfs.checkout()` helpers, which use dedicated git-lfs commands and are not
  affected by the variable.

### Patch Changes

- [#117](https://github.com/ash-r1/type-git/pull/117) [`780c445`](https://github.com/ash-r1/type-git/commit/780c445363f0a9290b4e9578968613b651775b23) Thanks [@ash-r1](https://github.com/ash-r1)! - Add common Git transport configuration variables to the default environment allowlist

  Following the environment variable traversal prevention change, Git's own SSH transport and TLS configuration variables were no longer inherited by default, which could break workflows relying on them (e.g. a custom SSH command).

  The default allowlist now also inherits these Git configuration variables, which are commonly needed for transport configuration: `GIT_SSH`, `GIT_SSH_COMMAND`, `GIT_SSH_VARIANT`, `GIT_SSL_CAINFO`, `GIT_SSL_CAPATH`, `GIT_TERMINAL_PROMPT`, and `GIT_CONFIG_NOSYSTEM`. These are configuration rather than application secrets (though, depending on local setup, values such as `GIT_SSH_COMMAND` may name a command Git executes).

  Credential-carrying / askpass variables — `GIT_ASKPASS`, `SSH_ASKPASS`, and `GIT_PROXY_COMMAND` — are intentionally **not** inherited by default, since they can carry inline credentials or invoke a helper that reads secrets from the environment. Opt into those (and any other variables) explicitly via `inheritEnv` when needed.

## 0.3.0-alpha.1

### Minor Changes

- [#115](https://github.com/ash-r1/type-git/pull/115) [`057469d`](https://github.com/ash-r1/type-git/commit/057469d625dc71f963fe5f4b6c4e600a57089033) Thanks [@ash-r1](https://github.com/ash-r1)! - Stop implicitly inheriting the full parent process environment (environment variable traversal prevention)

  Previously, every spawned Git command inherited the entire parent process environment. This leaked secrets that happen to live in the parent process (cloud credentials, API tokens, etc.) into Git and any tools it shells out to — credential helpers, hooks, and LFS transfer agents — which is an environment variable traversal risk.

  Now, only a curated allowlist of variables that Git genuinely needs to operate (e.g. `PATH`, `HOME`, locale, `SSH_AUTH_SOCK`, proxy settings, and Windows essentials) is inherited by default. Sensitive variables are no longer forwarded.

  A new `inheritEnv` option controls this behavior on `createGit()`, `git.open()`/`openBare()`/`openRaw()`, and `CliRunner`:

  - `undefined` (default): inherit only the built-in safe allowlist (`DEFAULT_ENV_ALLOWLIST`).
  - `true`: inherit the entire parent environment (previous behavior, opt-in).
  - `false`: inherit nothing beyond explicitly provided `env`.
  - `string[]`: inherit the default allowlist plus the named variables.

  ```typescript
  // Opt a specific variable back in
  const git = await createGit({
    adapters: createNodeAdapters(),
    inheritEnv: ['MY_CUSTOM_VAR'],
  });

  // Restore the previous "inherit everything" behavior
  const repo = await git.open('/path/to/repo', { inheritEnv: true });
  ```

  **Breaking:** Workflows that relied on arbitrary parent environment variables reaching Git (for example a commit-signing or credential helper that reads a token from the environment) must now opt those variables back in via `inheritEnv`.

  New exports: `EnvInheritance`, `DEFAULT_ENV_ALLOWLIST`, `resolveInheritedEnv`.

## 0.3.0-alpha.0

### Minor Changes

- [#112](https://github.com/ash-r1/type-git/pull/112) [`ba48835`](https://github.com/ash-r1/type-git/commit/ba488351c32bf67b52a7079527520815b25d9035) Thanks [@ash-r1](https://github.com/ash-r1)! - Add audit mode for command lifecycle tracking

  New `audit` configuration option in `createGit()` provides hooks for observing Git command execution:

  - `onAudit(event)`: Receives start/end events for every Git command
  - `onTrace(trace)`: Receives GIT_TRACE output lines when enabled

  Example usage:

  ```typescript
  const git = await createGit({
    adapters: createNodeAdapters(),
    audit: {
      onAudit: (event) => {
        if (event.type === 'start') {
          console.log(`Starting: ${event.argv.join(' ')}`);
        } else {
          console.log(`Completed in ${event.duration}ms (exit ${event.exitCode})`);
        }
      },
      onTrace: (trace) => {
        console.log(`[GIT_TRACE] ${trace.line}`);
      },
    },
  });
  ```

  Types exported: `AuditEvent`, `AuditEventStart`, `AuditEventEnd`, `TraceEvent`, `AuditConfig`

- [#114](https://github.com/ash-r1/type-git/pull/114) [`44f4e09`](https://github.com/ash-r1/type-git/commit/44f4e099f2196e53601d1ae1bd1fc11e3a5a0ad2) Thanks [@ash-r1](https://github.com/ash-r1)! - Forward `onLfsProgress` callback through `clone` and `push`

  `onLfsProgress` was already accepted on these methods' option types but was
  not wired to the runner. LFS transfer progress is now reported during
  `git.clone()` (downloads) and `repo.push()` (uploads), matching existing
  `onProgress` behavior.

## 0.2.0

### Minor Changes

- [#110](https://github.com/ash-r1/type-git/pull/110) [`1874124`](https://github.com/ash-r1/type-git/commit/187412417648551e88d8263e690d53bb28c98a13) Thanks [@ash-r1](https://github.com/ash-r1)! - Add `await using` support with `Symbol.asyncDispose` for automatic resource cleanup

  - `SpawnHandle` now implements `AsyncDisposable`, allowing automatic process cleanup with `await using`
  - `TailHandle` now implements `AsyncDisposable`, allowing automatic file handle cleanup with `await using`
  - Added `ESNext.Disposable` to TypeScript lib configuration
  - Backward compatible: existing `kill()` and `stop()` methods continue to work as before

  Example usage:

  ```typescript
  // Automatic cleanup when scope exits (new)
  await using handle = adapter.spawnStreaming({ argv: ['git', 'fetch'] });
  for await (const line of handle.stdout) {
    console.log(line);
  }
  // Process automatically terminated and cleaned up

  // Traditional usage still works (existing)
  const handle = adapter.spawnStreaming({ argv: ['git', 'fetch'] });
  try {
    for await (const line of handle.stdout) {
      console.log(line);
    }
  } finally {
    handle.kill();
  }
  ```

## 0.1.1

### Patch Changes

- [#105](https://github.com/ash-r1/type-git/pull/105) [`9118d58`](https://github.com/ash-r1/type-git/commit/9118d58f94fd86ef780f65f25a100c2b5ed20715) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix parseGitLog hash field not being trimmed when previous commit body ends with newline

## 0.1.0

### Minor Changes

- [#84](https://github.com/ash-r1/type-git/pull/84) [`b3a6260`](https://github.com/ash-r1/type-git/commit/b3a6260974b72ca4bb0d4735d46fa8e078931daa) Thanks [@ash-r1](https://github.com/ash-r1)! - Add Git version check on initialization

  - Add `TypeGit.create()` static method that performs Git version validation
  - Require Git 2.30.0+ by default (recommended for modern distributions)
  - Add `useLegacyVersion` option to allow Git 2.25.0+ (e.g., Ubuntu 20.04 LTS default)
  - Throw `GitError` with kind `UnsupportedGitVersion` if Git version is below minimum
  - Deprecate constructor in favor of `TypeGit.create()` for version safety
  - Add CI test for legacy Git 2.25.x compatibility

### Patch Changes

- [#93](https://github.com/ash-r1/type-git/pull/93) [`4b54b1d`](https://github.com/ash-r1/type-git/commit/4b54b1dd32d14fc46dd40507fcc6b69444b39a86) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix biome lint warnings by moving regex literals to top-level constants and removing unnecessary async modifiers

- [#90](https://github.com/ash-r1/type-git/pull/90) [`6c9b01c`](https://github.com/ash-r1/type-git/commit/6c9b01cf841efabedd11bdb553955e59422a1232) Thanks [@ash-r1](https://github.com/ash-r1)! - Fix npm OIDC trusted publishing by updating to npm 11.5.1+

- [#97](https://github.com/ash-r1/type-git/pull/97) [`552e6c4`](https://github.com/ash-r1/type-git/commit/552e6c4b61bbe9eb294d3bf53d5db6894a787cc8) Thanks [@ash-r1](https://github.com/ash-r1)! - refactor: extract shared file polling logic to reduce cognitive complexity

  - Created `src/internal/file-polling.ts` shared module with `FilePollingAdapter` interface
  - Refactored `tail` and `tailStreaming` methods in Node.js, Bun, and Deno adapters to use the shared polling logic
  - Reduced code duplication across runtime adapters by ~70%
  - Eliminated 4 cognitive complexity warnings from Biome linter

- [#98](https://github.com/ash-r1/type-git/pull/98) [`79c8702`](https://github.com/ash-r1/type-git/commit/79c8702b91008ed370cf4900b8676f27b1300397) Thanks [@ash-r1](https://github.com/ash-r1)! - refactor: reduce cognitive complexity in remoteList, clone, and progress handling

  - Extract `parseRemoteLine`, `updateRemoteUrl`, `normalizeRemoteUrls` helpers for `remoteList`
  - Move regex patterns to top-level constants
  - Create `buildCloneArgs` helper using Options Map pattern for `clone` method
  - Extract `toLfsProgress`, `toGitProgress`, `processProgressLine` helpers for stderr progress handling
  - Reduces code duplication and improves maintainability

## 0.0.1

### Patch Changes

- [#81](https://github.com/ash-r1/type-git/pull/81) [`9aa2cb9`](https://github.com/ash-r1/type-git/commit/9aa2cb98f1304c5e1487bf7b1aeab6265f4e377a) Thanks [@ash-r1](https://github.com/ash-r1)! - Add lsTree method to RepoBase

  - Add `lsTree()` method to WorktreeRepo and BareRepo
  - Support options: `recursive`, `tree`, `path`, etc.
  - Return parsed tree entries with mode, type, hash, and path

- [#79](https://github.com/ash-r1/type-git/pull/79) [`debea12`](https://github.com/ash-r1/type-git/commit/debea12807c7dc67cc4fab0bb93678bff3942229) Thanks [@ash-r1](https://github.com/ash-r1)! - Add repository-scoped lsRemote method

  - Add `lsRemote()` method to WorktreeRepo and BareRepo
  - Enables listing remote references from within a repository context
  - Supports same options as `git.lsRemote()` with automatic remote resolution

- [#82](https://github.com/ash-r1/type-git/pull/82) [`7b7d1c6`](https://github.com/ash-r1/type-git/commit/7b7d1c64575b9fcd425ff0d382f1da4312615b3a) Thanks [@ash-r1](https://github.com/ash-r1)! - Add rev-parse with comprehensive options support

  - Add `revParse()` method to WorktreeRepo and BareRepo
  - Support various rev-parse options: `abbrevRef`, `symbolic`, `short`, `verify`, etc.
  - Parse output based on option combinations for type-safe results

- [#86](https://github.com/ash-r1/type-git/pull/86) [`6d0ebda`](https://github.com/ash-r1/type-git/commit/6d0ebda2dea78f3dc0dbd0147318acbd5ea7daa6) Thanks [@ash-r1](https://github.com/ash-r1)! - Add dual package support (ESM + CommonJS) using tsup

  - Build outputs both `.js` (ESM) and `.cjs` (CommonJS) formats
  - Add proper `require` and `import` conditions to package.json exports
  - Enable `require('type-git')` for CommonJS projects
  - Works with all `moduleResolution` settings (`bundler`, `node16`, `nodenext`)

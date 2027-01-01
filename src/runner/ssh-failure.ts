/**
 * The reason an ssh transport failed, for the message of a `GitError`. When ssh cannot connect,
 * authenticate or verify the server, or the hosting service refuses the repository, Git ends with
 * `fatal: Could not read from remote repository.` (connect.c), which alone does not say why; ssh
 * or the server printed the reason on the lines before it.
 */

/** Git's line after an ssh (or other connect-based) transport exited without answering. */
const COULD_NOT_READ = /^Could not read from remote repository\.\s*$/;

/**
 * Lines OpenSSH and PuTTY's plink print for a failed connection, each from the start of the line,
 * so that a server's banner (which ssh prints as the server sent it), a `remote: ` line or a
 * warning (`Warning: Permanently added ...`) is not taken for the reason:
 * - the host key cannot be verified: not known (with strict checking or no terminal to ask) or
 *   changed (after the `REMOTE HOST IDENTIFICATION HAS CHANGED` notice, which is left out);
 * - the server accepts none of the keys or methods (`<user>@<host>: Permission denied (...)`);
 * - the host cannot be reached or resolved, or the connection closes before authentication
 *   (`ssh: connect to host ...`, `ssh: Could not resolve hostname ...`, `Connection closed by
 *   ...`, `kex_exchange_identification: ...`, `banner exchange: ...`, `Connection timed out during
 *   banner exchange`, `Received disconnect from ...: Too many authentication failures`,
 *   `Unable to negotiate with ...`);
 * - the ssh configuration cannot work (`Bad owner or permissions on ...`, `Load key ...`).
 *
 * OpenSSH ends each of its own messages with CRLF (log.c writes `<message>\r\n` to standard
 * error), while a banner is printed as the server sent it, so a line counts only where standard
 * error had it with a CR before the line feed. A banner written with CRLF line ends still passes:
 * ssh's lines and such a banner cannot be told apart.
 */
const SSH_REASON =
  /^(?:Host key verification failed\.|No \S+ host key is known for .+ and you have requested strict checking\.|Host key for .+ has changed and you have requested strict checking\.|\S+@\S+: Permission denied \([^)]*\)\.|ssh: (?:connect to host |Could not resolve hostname ).+|(?:Connection (?:closed|reset) by|Connection timed out during banner exchange|banner exchange:|Received disconnect from|kex_exchange_identification:|Unable to negotiate with|Bad owner or permissions on|Load key ).*)$/;

/** PuTTY's plink (`FATAL ERROR: ...`), whose line ends are not checked. */
const PLINK_REASON = /^FATAL ERROR: .+$/;

/**
 * The refusals of ssh hosting services, which their server prints before Git's line: the same
 * sentences the category is read from (parsers/index.ts), from the start of a line, after
 * `remote: ` where GitLab's gitlab-shell prints them that way, and after the `GitLab: ` or `ERROR: `
 * prefix of some releases. GitHub (`ERROR: Repository not found.`, `ERROR: Permission to ... denied
 * to ...`, a read-only deploy key), GitLab, Bitbucket Cloud and Data Center (with or without
 * `conq: `) and Azure DevOps (`TF401019: ...`).
 */
const SERVER_REASON =
  /^(?:remote: )?((?:ERROR: (?:Repository not found\.|Permission to .* denied to .+|The key you are authenticating with has been marked as read only\.)|(?:GitLab: |ERROR: )?(?:The project you were looking for could not be found.*|A repository for this project does not exist yet\.|You can't push code to an archived project\..*|You are not allowed to (?:push|download|upload) code.*|This deploy key does not have write access to this project\..*)|(?:conq: )?repository (?:access denied|does not exist)\..*|The requested repository either does not exist or you do not have access\.|The requested repository does not exist, or you do not have permission to access it\.|TF401019: The Git repository with name or identifier .+))$/;

/**
 * The reason on `line`, without `remote: `, or `undefined` where it gives none. `crLines` holds the
 * lines standard error ended with CRLF.
 */
function reasonOn(line: string, crLines: ReadonlySet<string>): string | undefined {
  // Only the line end is trimmed: an indented line is not ssh's own.
  const text = line.trimEnd();
  if ((SSH_REASON.test(text) && crLines.has(text)) || PLINK_REASON.test(text)) {
    return text;
  }
  return SERVER_REASON.exec(text)?.[1]?.trimEnd();
}

/**
 * The message for `lines` (the lines Git and ssh wrote as messages, trace output left out, from
 * standard error `stderr`) whose
 * first `fatal:` line says `Could not read from remote repository.`: the reasons ssh or the
 * hosting service printed before that line, then that line; `undefined` where there is none.
 */
export function sshFailureMessage(
  lines: readonly string[],
  fatal: string,
  stderr: string,
): string | undefined {
  if (!COULD_NOT_READ.test(fatal)) {
    return undefined;
  }
  const crLines = new Set(
    stderr
      .split('\n')
      .filter((line) => line.endsWith('\r'))
      .map((line) => line.trimEnd()),
  );
  const end = lines.findIndex((line) => /^fatal:/i.test(line));
  const reasons = lines
    .slice(0, end === -1 ? lines.length : end)
    .map((line) => reasonOn(line, crLines))
    .filter((reason): reason is string => reason !== undefined);
  return reasons.length === 0 ? undefined : [...reasons.slice(-3), fatal.trim()].join('\n');
}

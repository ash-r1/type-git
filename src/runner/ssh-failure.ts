/**
 * The reason an ssh transport failed, for the message of a `GitError`. When ssh cannot connect,
 * authenticate or verify the server, Git ends with `fatal: Could not read from remote repository.`
 * (connect.c), which alone does not say why; ssh printed the reason on the lines before it.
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
 *   ...`, `kex_exchange_identification: ...`, `Unable to negotiate with ...`);
 * - the ssh configuration cannot work (`Bad owner or permissions on ...`, `Load key ...`);
 * - plink's `FATAL ERROR: ...`.
 */
const SSH_REASON =
  /^(?:Host key verification failed\.|No \S+ host key is known for .+ and you have requested strict checking\.|Host key for .+ has changed and you have requested strict checking\.|\S+@\S+: Permission denied \([^)]*\)\.|ssh: (?:connect to host |Could not resolve hostname ).+|(?:Connection (?:closed|reset) by|kex_exchange_identification:|Unable to negotiate with|Bad owner or permissions on|Load key ).+|FATAL ERROR: .+)$/;

/**
 * The message for `lines` (the lines Git and ssh wrote as messages, trace output left out) whose
 * first `fatal:` line says `Could not read from remote repository.`: ssh's reasons before that
 * line, then that line; `undefined` where ssh printed none of them (a server's own refusal, such as
 * `ERROR: Repository not found.`, is read by the category, not here).
 */
export function sshFailureMessage(lines: readonly string[], fatal: string): string | undefined {
  if (!COULD_NOT_READ.test(fatal)) {
    return undefined;
  }
  const end = lines.findIndex((line) => /^fatal:/i.test(line));
  const reasons = lines
    .slice(0, end === -1 ? lines.length : end)
    .map((line) => line.trim())
    .filter((line) => SSH_REASON.test(line));
  return reasons.length === 0 ? undefined : [...reasons.slice(-3), fatal.trim()].join('\n');
}

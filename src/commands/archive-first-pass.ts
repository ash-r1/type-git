/**
 * cmd_archive runs a first parse-options pass (KEEP_ALL, no usage) that only takes -o, --remote
 * and --exec, before any help exit of the archive parser. With --remote the rest of argv is sent
 * to the server, so one outcome is decided here whatever the later words do: a cleared
 * upload-archive program (--no-exec) makes git_connect dereference NULL and crash. (A help word
 * sent to the server made the archiver die until Git 2.56, where the server's usage exits 0.)
 * Returns the refusal, or `undefined`.
 */
export function archiveFirstPassProblem(args: readonly unknown[]): string | undefined {
  let remote: string | undefined;
  let execCleared = false;
  for (const token of args) {
    if (!Array.isArray(token)) {
      continue;
    }
    const [flag, value] = token as readonly unknown[];
    if (flag === '--' && token.length === 1) {
      break;
    }
    if (flag === '--remote' && typeof value === 'string') {
      remote = value;
    } else if (flag === '--no-remote') {
      remote = undefined;
    } else if (flag === '--exec') {
      execCleared = false;
    } else if (flag === '--no-exec') {
      execCleared = true;
    }
  }
  if (remote === undefined) {
    return undefined;
  }
  if (execCleared) {
    return '[cli.archive.remote-no-exec] --no-exec with --remote passes no upload-archive program, and Git crashes';
  }
  return undefined;
}

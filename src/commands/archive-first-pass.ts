/**
 * cmd_archive runs a first parse-options pass (KEEP_ALL, no usage) that only takes -o, --remote
 * and --exec, before any help exit of the archive parser. With --remote the rest of argv is sent
 * to the server, so two outcomes are decided here whatever the later words do: a cleared
 * upload-archive program (--no-exec) makes git_connect dereference NULL and crash, and a help
 * word makes the server print usage and exit 129, so the archiver dies. Returns the refusal, or
 * `undefined`. A leading --help is rewritten by Git's dispatcher before cmd_archive runs.
 */
export function archiveFirstPassProblem(args: readonly unknown[]): string | undefined {
  let remote: string | undefined;
  let execCleared = false;
  let help = false;
  for (const [index, token] of args.entries()) {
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
    } else if (flag === '-h' || flag === '--help-all' || (flag === '--help' && index > 0)) {
      help = true;
    }
  }
  if (remote === undefined) {
    return undefined;
  }
  if (execCleared) {
    return '[cli.archive.remote-no-exec] --no-exec with --remote passes no upload-archive program, and Git crashes';
  }
  if (help) {
    return '[cli.archive.remote-help] with --remote the server prints usage for a help word and the archiver dies';
  }
  return undefined;
}

const DIAGNOSTIC = /error:|fatal:/;

/**
 * Whether a probe that ends in `-h` reached Git's usage output without a diagnostic.
 *
 * Git 2.55 and older exit 129 after printing the usage for a directly requested `-h`; Git 2.56
 * exits 0 instead (parse-options `exit 0 on -h`). Both mean that every earlier word was accepted.
 * A usage printed after `error:` or `fatal:` is a refusal, not help.
 */
export function reachedHelp(result: { exitCode: number; stdout: string; stderr: string }): boolean {
  return (
    (result.exitCode === 0 || result.exitCode === 129) &&
    (result.stdout + result.stderr).includes('usage:') &&
    !DIAGNOSTIC.test(result.stderr)
  );
}

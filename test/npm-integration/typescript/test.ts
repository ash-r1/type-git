/**
 * TypeScript Type Definition Integration Test
 *
 * Verifies that type definitions are correctly exported and resolve properly.
 * This file is only type-checked (tsc --noEmit), not executed.
 */

// Test 1: Main entry point types
import {
  branchList,
  type GitContext,
  type GitError,
  init,
  log,
  openRepo,
  type RawResult,
  raw,
  status,
  version as gitVersion,
} from 'type-git';

// Test 2: Node adapter types
import { createContext, createNodeAdapters, node } from 'type-git/node';

// Test 3: Bun adapter types
import { createBunAdapters } from 'type-git/bun';

// Test 4: Deno adapter types
import { createDenoAdapters } from 'type-git/deno';

// Test 5: Strict entry point types
import { command } from 'type-git/strict';

// The other entry points' declarations (checked with skipLibCheck off in tsconfig.lib-check.json)
import type * as legacyEntry from 'type-git/legacy';
import type * as lfsEntry from 'type-git/lfs';
import type * as plumbingEntry from 'type-git/plumbing';

export type OtherEntries = [typeof legacyEntry, typeof lfsEntry, typeof plumbingEntry];

// Type assertions to ensure types are correctly inferred
async function testTypes(): Promise<void> {
  // A context is a plain value; createContext() is the recommended helper.
  const git: GitContext = { runtime: createNodeAdapters() };
  const helper: GitContext = createContext({ env: { GIT_TERMINAL_PROMPT: '0' } });
  const literal = { runtime: node, env: { GIT_TERMINAL_PROMPT: '0' } } satisfies GitContext;
  // @ts-expect-error A context carries no methods; command() is a function of type-git/strict.
  void git.command;

  // Test version
  const version: string = await gitVersion(git);
  console.log(version, helper, literal);

  await command(git, 'update-index', [['-z'], ['--stdin']]);
  await command(git, 'update-index', [['--again'], { operand: '--refresh' }]);
  // @ts-expect-error Stdin callbacks require the last argument even after declaration bundling.
  await command(git, 'update-index', [['--stdin'], ['-z']]);
  // @ts-expect-error Again consumes subsequent words literally.
  await command(git, 'update-index', [['--again'], ['--refresh']]);
  // @ts-expect-error Relational equality remains available through packaged declarations.
  await command(git, 'bisect start', [['--term-good', 'same'], ['--term-bad', 'same']]);

  // Public declarations retain ordered command validation after bundling.
  await command(git, 'log', [['--default', 'HEAD'], ['--format', '%s']]);
  await command(git, 'log', [['--max-count', -1], ['--max-count-oldest', 2]]);
  await command(git, 'diff', [['--name-only'], ['-s']]);
  await command(git, 'diff --no-index', [{ operand: 'left' }, { operand: 'right' }]);
  // @ts-expect-error The reverse order retains incompatible output bits.
  await command(git, 'diff', [['-s'], ['--name-only']]);
  // @ts-expect-error A later token cannot recover from an immediate parser rejection.
  await command(git, 'log', [['--max-count-oldest', 2], ['--skip', 0], ['--max-count', 1]]);

  await command(git, 'reflog show', [['--grep-reflog', 'pattern']]);
  await command(git, 'stash show', [['-S', 'needle'], ['-p']]);
  // @ts-expect-error Reflog mode is initialized before folding user options.
  await command(git, 'reflog show', [['--graph']]);

  await command(git, 'check-attr', [['--stdin'], { operand: 'text' }]);
  await command(git, 'ls-files', [['--format', '%(path)'], ['--unmerged']]);
  await command(git, 'for-each-ref', [['--start-after', 'refs/a'], ['--no-sort'], ['--sort', 'refname']]);
  // @ts-expect-error Explicit stage conflicts with format.
  await command(git, 'ls-files', [['--format', '%(path)'], ['--stage']]);
  // @ts-expect-error Branch shorthand takes no extra flags.
  await command(git, 'check-ref-format', [['--branch'], ['--normalize'], { operand: 'topic' }]);
  await command(git, 'am', [['--continue'], ['--resolved']]);
  await command(git, 'am', [['--show-current-patch'], ['--show-current-patch', 'raw']]);
  await command(git, 'apply', [['--3way'], ['--ours'], ['--theirs']]);
  // @ts-expect-error Callback values select conflicting native modes.
  await command(git, 'am', [['--show-current-patch', 'raw'], ['--show-current-patch', 'diff']]);
  // @ts-expect-error Three-way application cannot produce rejects.
  await command(git, 'apply', [['--3way'], ['--reject']]);
  await command(git, 'rebase', [['--empty', 'AsK'], { operand: 'HEAD' }]);
  await command(git, 'cherry-pick', [['--quit'], ['--quit'], ['-S']]);
  // @ts-expect-error Merge continuation uses original argument count.
  await command(git, 'merge', [['--quit'], ['--quit']]);
  // @ts-expect-error The two same-named C tables have different command scopes.
  await command(git, 'cherry-pick', [['--reference'], { operand: 'HEAD' }]);

  // Test raw method return type
  const rawResult: RawResult = await raw(git, ['--version']);
  const _stdout: string = rawResult.stdout;
  const _stderr: string = rawResult.stderr;
  const _exitCode: number = rawResult.exitCode;
  const _signal: string | undefined = rawResult.signal;

  // Test WorktreeRepo handles (from init and openRepo)
  const repo = await init(git, '/tmp/test-repo');
  const opened = await openRepo(git, '/tmp/test-repo');
  const _openedWorkdir: string = opened.workdir;
  // @ts-expect-error Repository handles carry no methods.
  void opened.status;
  if (repo.kind === 'worktree') {
    const _workdir: string = repo.workdir;
    const parsed = await status(repo);
    const _entries: typeof parsed.entries = parsed.entries;

    // Test branch operations
    const branches = await branchList(repo);
    const _branchName: string | undefined = branches[0]?.name;

    // Test log operations
    const logs = await log(repo);
    const _hash: string | undefined = logs[0]?.hash;
    const viaRepo: RawResult = await command(repo, 'log', [['--oneline']]);
    void viaRepo;
  }

  // Test adapters return correct structure
  const nodeAdapters = createNodeAdapters();
  console.log(nodeAdapters.exec, nodeAdapters.fs);

  const bunAdapters = createBunAdapters();
  console.log(bunAdapters.exec, bunAdapters.fs);

  const denoAdapters = createDenoAdapters();
  console.log(denoAdapters.exec, denoAdapters.fs);
}

// Test error types
function testErrorTypes(error: unknown): void {
  if (error instanceof Error) {
    const gitError = error as GitError;
    // GitError has kind, category, and context properties
    const _kind: string = gitError.kind;
    const _category: string = gitError.category;
    // argv and exitCode are in context
    const _argv: string[] | undefined = gitError.context.argv;
    const _exitCode: number | undefined = gitError.context.exitCode;
  }
}

// Export to prevent unused warnings
function testNumericCommandTypes(git: GitContext, count: number): void {
  command(git, 'grep', [['-12'], { operand: 'pattern' }]);
  command(git, 'grep', [[`-${count}`], { operand: 'pattern' }]);
  command(git, 'archive', [['-123'], ['--list']]);
  // @ts-expect-error Numeric shorthand accepts decimal digits, not fractions.
  command(git, 'grep', [['-1.5'], { operand: 'pattern' }]);
  // @ts-expect-error Exponent notation is not a single numeric shorthand token.
  command(git, 'grep', [['-1e2'], { operand: 'pattern' }]);
  // @ts-expect-error Numeric shorthand is not available on arbitrary commands.
  command(git, 'version', [['-12']]);
}

export { testTypes, testErrorTypes, testNumericCommandTypes };

export function testFallbackCommandTypes(git: GitContext): void {
  command(git, 'config', [{ operand: 'get' }, ['--all'], { operand: 'test.key' }]);
  // @ts-expect-error Root dispatch must retain the child's conflicting option rule.
  command(git, 'config', [{ operand: 'get' }, ['--all'], ['--default', ''], { operand: 'test.key' }]);
  // @ts-expect-error Child-only options are unavailable before root dispatch.
  command(git, 'config', [['--append'], { operand: 'test.key' }, { operand: 'v' }]);
  command(git, 'config', [['--edit'], { operand: 'ignored' }]);
  // @ts-expect-error Modern edit has a different operand contract.
  command(git, 'config', [{ operand: 'edit' }, { operand: 'ignored' }]);
  command(git, 'stash', [{ operand: 'push' }, { operand: 'path' }]);
  // @ts-expect-error Implicit push requires a separator before a path.
  command(git, 'stash', [{ operand: 'path' }]);
}

export function testNativeIntegerTypes(git: GitContext, mixed: 1 | 2147483648, bad: 1 | 'bad'): void {
  command(git, 'column', [['--width', '  +010k'], ['-h']]);
  command(git, 'pack-objects', [['--max-pack-size', 18446744073709551615n], ['-h']]);
  command(git, 'pack-objects', [['--max-pack-size', '0x0'], ['--stdout']]);
  // Older decimal/int source families accept this before help; selection is checked at runtime.
  command(git, 'column', [['--width', 2147483648], ['-h']]);
  // Every member is accepted by the older decimal/int family.
  command(git, 'column', [['--width', mixed], ['-h']]);
  // @ts-expect-error Neither source family accepts the bad literal union arm.
  command(git, 'column', [['--width', bad], ['-h']]);
  // @ts-expect-error Unicode Kelvin sign is not Git's ASCII k unit.
  command(git, 'column', [['--width', '1K'], ['-h']]);
  // @ts-expect-error A nonzero normalized value conflicts with stdout.
  command(git, 'pack-objects', [['--max-pack-size', '0b1k'], ['--stdout']]);
}

export function testNumericCallbackTypes(git: GitContext): void {
  command(git, 'describe', [['--abbrev', '2147483648'], ['--long']]);
  command(git, 'cherry-pick', [['--mainline', '-4294967295'], ['-h']]);
  command(git, 'grep', [['-9223372036854775808'], { operand: 'needle' }]);
  command(git, 'diff-files', [['-U', '']]);
  // C long 32 saturation can retain a nonzero abbreviation.
  command(git, 'describe', [['--abbrev', '4294967296'], ['--long']]);
  // C long 32 saturation can leave this mainline positive.
  command(git, 'cherry-pick', [['--mainline', '2147483648'], ['-h']]);
  // Older revision-count callbacks consume the initial decimal prefix.
  command(git, 'rev-list', [['--max-count', '1k'], ['--all']]);
}

export function testUniversalCallbackFailures(git: GitContext): void {
  // @ts-expect-error Zero mainline fails for every observed ABI.
  command(git, 'cherry-pick', [['--mainline', '0'], ['-h']]);
  // @ts-expect-error Zero abbreviation conflicts with long on every observed ABI.
  command(git, 'describe', [['--abbrev', '0'], ['--long']]);
  // @ts-expect-error Unsafe JavaScript numbers cannot preserve the original Git argument.
  command(git, 'rev-list', [['--max-count', 9007199254740992], ['--all']]);
}

/** Verify packed declarations apply decoded filter grammar and native numeric bounds. */
export function testObjectFilterByteTypes(git: GitContext, dynamicCount: number): void {
  command(git, 'fetch', [['--filter', `tree:${dynamicCount}`]]);
  command(git, 'fetch', [['--filter', 'tree:18446744073709551615']]);
  command(git, 'fetch', [['--filter', 'combine:tree:%2b1']]);
  // @ts-expect-error Numeric unit multiplication overflows unsigned long.
  command(git, 'fetch', [['--filter', 'blob:limit=17179869184g']]);
  // @ts-expect-error Percent-encoded children must still satisfy their grammar.
  command(git, 'fetch', [['--filter', 'combine:tree:%ff']]);
  // @ts-expect-error Escaped separators are applied in the next nested combine stage.
  command(git, 'fetch', [['--filter', 'combine:combine:tree:1%2Bauto']]);
}

/** Verify packed declarations reject known argv NUL while preserving unrelated dynamic words. */
export function testArgvStringTypes(git: GitContext, dynamic: string): void {
  // @ts-expect-error Other dynamic tokens cannot erase a known NUL value.
  command(git, 'log', [['--format', 'a\0b'], { operand: dynamic }, ['-h']]);
  command(git, 'log', [['--format', 'text'], ['-h']]);
  // @ts-expect-error NUL cannot be serialized even when help suppresses Git semantic rules.
  command(git, 'log', [['--format', 'a\0b'], ['-h']]);
  // @ts-expect-error The same representation rule applies through command dispatch.
  command(git, 'config', [{ operand: 'get' }, { operand: 'a\0b' }]);
}

/** Verify packed declarations check callbacks before help and preserve ignored words after help. */
export function testParserExitTypes(git: GitContext, dynamic: string): void {
  command(git, 'branch', [['--color', 'AuTo'], ['-h']]);
  command(git, 'branch', [['-h'], ['--color', 'invalid'], ['--track', 'invalid']]);
  command(git, 'branch', [['--color', dynamic], ['-h']]);
  command(git, 'for-each-ref', [['-h'], ['--count', 'invalid']]);
  // @ts-expect-error The callback rejects invalid color before reaching help.
  command(git, 'branch', [['--color', 'invalid'], ['-h']]);
  // @ts-expect-error Config boolean synonyms do not belong to the color callback grammar.
  command(git, 'tag', [['--color', 'true']]);
  // @ts-expect-error Help cannot suppress the argv representation rule.
  command(git, 'show-branch', [['-h'], ['--color', 'a\0b']]);
}

export function testBooleanCallbackTypes(git: GitContext, dynamic: string): void {
  command(git, 'push', [['--signed', 'IF-ASKED'], ['-h']]);
  command(git, 'push', [['--signed', undefined], ['-h']]);
  command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', '0k']]);
  command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', dynamic]]);
  // @ts-expect-error Truthy values are not a push recursion mode.
  command(git, 'push', [['--recurse-submodules', '1k'], ['-h']]);
  // @ts-expect-error Numeric boolean input still has signed integer bounds.
  command(git, 'checkout', [['--recurse-submodules', '2147483648'], ['-h']]);
  // @ts-expect-error Unicode case folding differs from native ASCII matching.
  command(git, 'push', [['--signed', 'if-asKed'], ['-h']]);
  // @ts-expect-error Normalize numeric booleans before checking combinations.
  command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', '1k']]);
}

/** Check packaged compound numeric declarations, dynamic inputs, and reached callback failures. */
export function testCompoundDecimalTypes(git: GitContext, dynamic: string): void {
  command(git, 'shortlog', [['-w', '-18446744073709551540'], ['-h']]);
  command(git, 'shortlog', [['-w', dynamic], ['-h']]);
  command(git, 'shortlog', [['-h'], ['-w', '76\n']]);
  command(git, 'show-branch', [['--reflog', '1,date\n'], ['-h']]);
  // @ts-expect-error Width must exceed both nonzero indentations.
  command(git, 'shortlog', [['-w', '9,0,9'], ['-h']]);
  // @ts-expect-error Numeric trailing newlines are not consumed by strtoul.
  command(git, 'show-branch', [['--reflog', '1\n'], ['-h']]);
  // @ts-expect-error This overflow saturates ULONG_MAX before the checked int conversion.
  command(git, 'shortlog', [['-w', '-18446744073709551616'], ['-h']]);
}

/** Verify packaged initial-pass declarations for reached callbacks, help, and dynamic inputs. */
export function testPhasedParserExitTypes(git: GitContext, dynamic: string): void {
  command(git, 'log', [['--color', 'invalid'], ['-h']]);
  command(git, 'log', [['-n', '-h']]);
  command(git, 'log', [['--decorate', dynamic], ['-h']]);
  command(git, 'fast-export', [['--reencode', 'ABORT'], ['-h']]);
  // @ts-expect-error The initial callback runs before help.
  command(git, 'log', [['--decorate', 'invalid'], ['-h']]);
  // @ts-expect-error The split value is another initial-pass option, not opaque data.
  command(git, 'log', [['-n', '--decorate=invalid'], ['-h']]);
}

/** Check packaged literal depth constraints and independently available helper init aliases. */
export function testObservedDepthAndInitTypes(git: GitContext, dynamic: string): void {
  command(git, 'fetch', [['--all'], ['--depth', '2147483648']]);
  command(git, 'fetch', [['--all'], ['--depth', '-4294967295']]);
  command(git, 'fetch', [['--all'], ['--depth', dynamic]]);
  command(git, 'submodule update', [['-i']]);
  command(git, 'submodule--helper update', [['-i']]);
  // @ts-expect-error Both observed depth profiles reject a negative final depth.
  command(git, 'fetch', [['--all'], ['--depth', '-1']]);
  // @ts-expect-error Both observed depth profiles reject this negative overflow.
  command(git, 'fetch', [['--all'], ['--depth', '-9223372036854775809']]);
}

/** Verify packaged case-sensitive callback languages and first-separator semantics. */
export function testStringCallbackTypes(git: GitContext, dynamic: string): void {
  command(git, 'fast-export', [['--anonymize-map', 'one:two:'], ['-h']]);
  command(git, 'fast-export', [['-h'], ['--anonymize-map', ':']]);
  command(git, 'fast-import', [['--signed-tags', 'sign-if-invalid=']]);
  command(git, 'fast-import', [['--signed-commits', dynamic]]);
  // @ts-expect-error The first separator leaves an empty key.
  command(git, 'fast-export', [['--anonymize-map', ':value'], ['-h']]);
  // @ts-expect-error Only sign-if-invalid accepts a key suffix.
  command(git, 'fast-import', [['--signed-tags', 'strip=key']]);
}

export function testResidualArgvTypes(git: GitContext): void {
  command(git, 'log', [['-n', '-L'], { operand: '1,1:file' }, { operand: '0' }]);
  command(git, 'log', [['--'], ['--color', 'invalid']]);
  command(git, 'fast-export', [['-G', '--'], ['-h']]);
  // @ts-expect-error -L consumes -h in the initial pass, leaving -G without a value.
  command(git, 'log', [['-G', '-L'], ['-h']]);
  // @ts-expect-error Fast-export drops the first -- and the next pass validates color.
  command(git, 'fast-export', [['--'], ['--color', 'invalid']]);
}

/** Check installed declaration types for ordered reflog help and callback execution. */
export function testReflogWrapperTypes(git: GitContext): void {
  command(git, 'reflog show', [['--decorate', 'invalid'], ['-h']]);
  command(git, 'reflog', [{ operand: 'show' }, ['-G', '-L'], ['-h']]);
  command(git, 'reflog show', [['--help'], ['--decorate', 'invalid']]);
  // @ts-expect-error The root wrapper delegates before reaching help.
  command(git, 'reflog', [['--decorate', 'invalid'], ['-h']]);
  // @ts-expect-error No wrapper help exit suppresses this invalid callback.
  command(git, 'reflog show', [['--decorate', 'invalid']]);
}

/** Validate installed format-patch declarations across native parser phases. */
export function testFormatPatchParserTypes(git: GitContext): void {
  command(git, 'format-patch', [['-n'], ['-k'], ['-h']]);
  command(git, 'format-patch', [['--cover-from-description', 'invalid'], ['-h']]);
  command(git, 'format-patch', [['-h'], ['--thread', 'invalid']]);
  // @ts-expect-error The thread callback executes before help.
  command(git, 'format-patch', [['--thread', 'invalid'], ['-h']]);
  // @ts-expect-error Repeated directory callbacks execute before help.
  command(git, 'format-patch', [['-o', 'out'], ['-o', 'out'], ['-h']]);
}

/** Check installed declarations for repository-dependent stash-list parsing. */
export function testConditionalStashTypes(git: GitContext): void {
  command(git, 'stash list', [['--format', '%gs'], ['--max-count', '1']]);
  command(git, 'stash list', [['--color', 'invalid']]);
  command(git, 'stash', [{ operand: 'list' }, ['--graph']]);
  // @ts-expect-error Native unconditional typo detection precedes the ref gate.
  command(git, 'stash list', [{ operand: '-no-color' }]);
  // @ts-expect-error A help exit cannot serialize a NUL byte.
  command(git, 'stash list', [['-h'], ['--format', '\0']]);
}

export function testNativeStashParserTypes(git: GitContext): void {
  command(git, 'stash push', [['--unified', '-2'], ['-h']]);
  command(git, 'stash pop', [{ operand: '-qh' }]);
  command(git, 'stash apply', [{ operand: '--label-o=ours' }, ['-h']]);
  command(git, 'stash store', [{ operand: '--unknown' }, ['-h']]);
  command(git, 'stash save', [['--'], ['--unified', 'bad']]);
  // Legacy parent help precedes the modern clear arity check.
  command(git, 'stash clear', [{ operand: 'file' }, ['-h']]);
  // Legacy parent help precedes the modern child integer callback.
  command(git, 'stash push', [['--unified', 'bad'], ['-h']]);
  // Legacy parent help precedes modern child abbreviation resolution.
  command(git, 'stash apply', [{ operand: '--label=ours' }, ['-h']]);
}

/** Keep universal child failures distinct from source-dependent parent help. */
export function testNativeStashWithoutHelp(git: GitContext): void {
  // @ts-expect-error Without parent help, clear rejects positional operands.
  command(git, 'stash clear', [{ operand: 'file' }]);
  // @ts-expect-error A reached integer callback rejects malformed syntax.
  command(git, 'stash push', [['--unified', 'bad']]);
  // @ts-expect-error This child prefix does not select an unambiguous native option.
  command(git, 'stash apply', [{ operand: '--label=ours' }]);
  // @ts-expect-error Representation validation still runs before parent help.
  command(git, 'stash clear', [['-h'], { operand: '\0' }]);
}

/** Check assumed push while preserving legacy parent help alternatives. */
export function testAssumedStashTypes(git: GitContext): void {
  command(git, 'stash', [['--patch'], { operand: 'file' }, ['--unified', 'bad']]);
  command(git, 'stash', [['--'], ['--unified', 'bad']]);
  command(git, 'stash', [['--unified', '-2'], ['-h']]);
  command(git, 'reflog show', [{ operand: '-show' }, ['-h']]);
  // @ts-expect-error A separator after the first operand is a literal path.
  command(git, 'stash', [{ operand: 'file' }, ['--'], ['-h']]);
  // @ts-expect-error The initial wrapper catches the subcommand-name typo before help.
  command(git, 'reflog', [{ operand: '-sho' }, ['-h']]);
}

/** Check transfer declarations while retaining source-dependent parent help. */
export function testStashTransferTypes(git: GitContext): void {
  command(git, 'stash import', [{ operand: 'one' }, { operand: 'two' }, ['-h']]);
  command(git, 'stash import', [['--']]);
  command(git, 'stash export', [['--print'], ['--to-ref', 'refs/exported'], ['-h']]);
  command(git, 'stash export', [{ operand: '--pri' }, ['-h']]);
  // @ts-expect-error -- is retained, so this has two operands.
  command(git, 'stash import', [['--'], ['-h']]);
  // Legacy parent help exits before the newer child command-mode flag check.
  command(git, 'stash export', [{ operand: '--no-print' }, ['-h']]);
}

/** Check partition declarations without narrowing away legacy parent help. */
export function testStashShowPartitionTypes(git: GitContext): void {
  command(git, 'stash show', [['--color', 'bad'], ['-h']]);
  command(git, 'stash show', [['--'], ['--default', 'foo']]);
  command(git, 'stash show', [['--'], ['-h'], { operand: '-unknown' }]);
  // @ts-expect-error Plain words after -- still count as stash references.
  command(git, 'stash show', [['--'], { operand: 'foo' }, { operand: 'one' }]);
  // Legacy parent help may exit before the modern own-table flag check.
  command(git, 'stash show', [{ operand: '--include-untracked=1' }, ['-h']]);
}

/** Check ordinary worktree parser declarations from the freshly packed public API. */
export function testWorktreeParserTypes(git: GitContext): void {
  command(git, 'add', [{ operand: '--dry-r' }, ['-h']]);
  command(git, 'rm', [{ operand: '-nh' }]);
  command(git, 'mv', [['--'], { operand: 'file' }, ['-h']]);
  // @ts-expect-error A dash operand before ["--"] would reach clean as options.
  command(git, 'clean', [{ operand: '-nq' }]);
  // @ts-expect-error A consumed marker leaves one path, not help.
  command(git, 'mv', [['--'], ['-h']]);
  // @ts-expect-error Flags reject attached data before later help.
  command(git, 'rm', [{ operand: '--quiet=1' }, ['-h']]);
}

/** Verify reference parser declarations from the freshly packed public API. */
export function testReferenceParserTypes(git: GitContext): void {
  command(git, 'branch', [['--contains']]);
  command(git, 'tag', [['--column', 'never,row'], ['-n', '0']]);
  command(git, 'status', [['--untracked-files', '-1']]);
  command(git, 'commit', [['--cleanup', 'bad'], ['-h']]);
  // @ts-expect-error LASTARG_DEFAULT consumes -h before the invalid color callback.
  command(git, 'branch', [['--contains'], ['-h'], ['--color', 'bad']]);
  // @ts-expect-error Explicit column mode conflicts with requested lines.
  command(git, 'tag', [['--column', 'row'], ['-n', '0']]);
  // @ts-expect-error Git false-valued spellings suppress untracked files.
  command(git, 'status', [['--ignored', 'matching'], ['--untracked-files', 'OFF']]);
  // @ts-expect-error Invalid cleanup is rejected even in dry-run mode.
  command(git, 'commit', [['--dry-run'], ['--cleanup', 'bad']]);
}

/** Check checkout-family declarations from the freshly packed public API. */
export function testCheckoutParserTypes(git: GitContext): void {
  command(git, 'switch', [{ operand: '--det' }, ['-h']]);
  command(git, 'restore', [['--'], ['-h']]);
  command(git, 'reset', [{ operand: 'file' }, { operand: 'other' }, ['--'], ['-h']]);
  command(git, 'checkout', [['--'], ['--'], ['-h']]);
  // @ts-expect-error Checkout scans the retained stream and allows only one reference before --.
  command(git, 'checkout', [{ operand: 'file' }, { operand: 'other' }, ['--'], ['-h']]);
  // @ts-expect-error Hard reset cannot update explicitly separated paths.
  command(git, 'reset', [['--hard'], ['--'], ['-h']]);
  // @ts-expect-error Detached checkout cannot update explicitly separated paths.
  command(git, 'checkout', [['--detach'], ['--'], ['-h']]);
}

/** Check native alias declarations from the freshly packed public API. */
export function testAliasParserTypes(git: GitContext): void {
  command(git, 'clone', [{ operand: '--recur' }, ['-h']]);
  command(git, 'fetch', [{ operand: '--negotiation-t=HEAD' }, ['-h']]);
  command(git, 'push', [{ operand: '--bra' }, ['-h']]);
  command(git, 'clone', [['--'], { operand: 'remote.git' }, ['-h']]);
  // @ts-expect-error A native alias preserves its target's no-value flag grammar.
  command(git, 'push', [{ operand: '--branches=1' }, ['-h']]);
  // @ts-expect-error Literal -h after -- cannot suppress clone's final arity check.
  command(git, 'clone', [['--'], { operand: 'one' }, { operand: 'two' }, ['-h']]);
}

function mandatorySubcommandContracts(git: GitContext) {
  command(git, 'refs', [{ operand: 'list' }, ['--count', 1]]);
  command(git, 'refs', [['-h'], { operand: 'list' }, ['--count', 'bad']]);
  command(git, 'refs', [{ operand: 'verify' }, { operand: '--help' }]);
  // @ts-expect-error Unknown mandatory subcommands fail before later help.
  command(git, 'refs', [{ operand: 'unknown' }, ['-h']]);
  // @ts-expect-error A boundary cannot replace mandatory subcommand selection.
  command(git, 'refs', [['--'], { operand: 'list' }]);
  // @ts-expect-error The selected child rejects malformed callback values.
  command(git, 'refs', [{ operand: 'list' }, ['--count', 'bad'], ['-h']]);
}
void mandatorySubcommandContracts;

import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'cat-file', [['-t'], { operand: 'HEAD' }]);
command(git, 'cat-file', [{ operand: 'commit' }, { operand: 'HEAD' }]);
command(git, 'cat-file', [['--batch'], ['--textconv'], ['--path', 'tracked'], { operand: 'ignored' }]);
command(git, 'cat-file', [['--unordered'], ['-t'], { operand: 'HEAD' }]);
// @ts-expect-error Same batch option cannot be repeated.
command(git, 'cat-file', [['--batch'], ['--batch']]);
// @ts-expect-error Different batch options also conflict, before help.
command(git, 'cat-file', [['--batch'], ['--batch-check'], ['-h']]);
// @ts-expect-error Even the disabled buffer setting requires batch mode.
command(git, 'cat-file', [['--no-buffer'], ['-t'], { operand: 'HEAD' }]);
// @ts-expect-error Batch query modes reject operands.
command(git, 'cat-file', [['--batch-check'], { operand: 'HEAD' }]);
// @ts-expect-error Single-object queries cannot combine with batch mode.
command(git, 'cat-file', [['-s'], ['--batch']]);
command(git, 'repack', [['-a'], ['-b'], ['--no-write-midx'], { operand: 'ignored' }]);
command(git, 'repack', [['--write-midx', 'incremental']]);
command(git, 'repack', [['--write-midx', '']]);
// @ts-expect-error Unknown callback value cannot be overwritten.
command(git, 'repack', [['--write-midx', 'bad'], ['--no-write-midx']]);
// @ts-expect-error Unreachable strategies are exclusive.
command(git, 'repack', [['-A'], ['--cruft']]);
// @ts-expect-error Explicit bitmap writing with MIDX disabled requires a full repack.
command(git, 'repack', [['-b'], ['--no-write-midx']]);
// @ts-expect-error Filter output requires a filter.
command(git, 'repack', [['--filter-to', 'out']]);
command(git, 'replace', []);
command(git, 'replace', [['--format', ''], ['--list']]);
command(git, 'replace', [['--format', 'bad earlier'], ['--format', 'short']]);
command(git, 'replace', [{ operand: 'old' }, { operand: 'new' }]);
command(git, 'replace', [['--graft'], { operand: 'HEAD' }]);
// @ts-expect-error Implicit replacement requires two objects.
command(git, 'replace', [{ operand: 'old' }]);
// @ts-expect-error Force cannot apply to implicit listing.
command(git, 'replace', [['--force']]);
// @ts-expect-error Raw requires edit mode.
command(git, 'replace', [['--raw'], { operand: 'old' }, { operand: 'new' }]);
// @ts-expect-error Delete cannot have a listing format.
command(git, 'replace', [['--delete'], ['--format', 'short'], { operand: 'old' }]);
command(git, 'rerere', []);
command(git, 'rerere', [{ operand: 'status' }, { operand: 'ignored' }]);
// @ts-expect-error Unknown rerere operation.
command(git, 'rerere', [{ operand: 'unknown' }]);
command(git, 'rerere clear', [{ operand: 'ignored' }]);
command(git, 'rerere forget', []);
command(git, 'rerere diff', []);
command(git, 'rerere status', []);
command(git, 'rerere remaining', []);
command(git, 'rerere gc', []);
command(git, 'for-each-repo', [['--config', 'missing.repos']]);
command(git, 'for-each-repo', [['--config', 'example.repos'], { operand: 'status' }, { operand: '--short' }]);
// @ts-expect-error The configuration key is required.
command(git, 'for-each-repo', [{ operand: 'status' }]);
command(git, 'column', [['--mode', 'column'], ['--width', 40]]);
// @ts-expect-error Column takes no operands.
command(git, 'column', [{ operand: 'extra' }]);
command(git, 'fmt-merge-msg', [['--log', -1], ['-m', 'message']]);
command(git, 'bugreport', [['--diagnose', 'stats'], ['--no-suffix']]);
// @ts-expect-error Diagnose callback values are case-sensitive.
command(git, 'bugreport', [['--diagnose', 'STATS']]);
command(git, 'diagnose', [['--mode', 'all'], { operand: 'ignored' }]);
command(git, 'version', [['--build-options'], { operand: 'ignored' }]);
command(git, 'var', [['-l']]);
command(git, 'var', [{ operand: 'GIT_AUTHOR_IDENT' }]);
// @ts-expect-error Unknown native variable.
command(git, 'var', [{ operand: 'UNKNOWN' }]);
// @ts-expect-error Native manual parser requires a single word.
command(git, 'var', [['-l'], ['-l']]);

// @ts-expect-error An incremental bitmap request requires an explicit MIDX writer.
command(git, 'repack', [['-b']]);
command(git, 'repack', [['-b'], ['-m']]);

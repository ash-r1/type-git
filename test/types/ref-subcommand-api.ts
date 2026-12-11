import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;

// Native -h means show HEAD; long internal help has a separate exit token.
command(git, 'show-ref', [['-h']]);
command(git, 'show-ref', [['-h'], ['--verify'], ['--help-all']]);
command(git, 'show-ref', [['--help-all'], ['--abbrev', 'bad']]);
// @ts-expect-error The HEAD flag does not bypass final verify arity.
command(git, 'show-ref', [['-h'], ['--verify']]);
// @ts-expect-error The HEAD flag does not bypass a reached integer callback.
command(git, 'show-ref', [['-h'], ['--abbrev', 'bad'], ['--help-all']]);
// @ts-expect-error Hash's reached wrapper delegates explicit values to the abbrev callback.
command(git, 'show-ref', [['--hash', 'bad'], ['--help-all']]);
// @ts-expect-error An explicitly empty hash length is also rejected before help.
command(git, 'show-ref', [['--hash', ''], ['--help-all']]);
// @ts-expect-error A native h flag in a cluster cannot conceal an unknown x.
command(git, 'show-ref', [{ operand: '-hx' }, ['--help-all']]);
// @ts-expect-error Native h flags do not bypass final operation conflicts.
command(git, 'show-ref', [['--verify'], ['--exists'], ['-h']]);

command(git, 'refs list', [{ operand: '--col=always' }, ['-h']]);
command(git, 'refs list', [['--'], ['-h']]);
// @ts-expect-error A retained pattern still conflicts with stdin mode.
command(git, 'refs list', [['--stdin'], ['--'], ['-h']]);
command(git, 'refs exists', [['--'], { operand: 'refs/heads/main' }]);
// @ts-expect-error After the boundary, -h is an extra literal reference.
command(git, 'refs exists', [['--'], { operand: 'refs/heads/main' }, ['-h']]);
command(git, 'refs migrate', [{ operand: '--ref-f=bad' }, ['-h']]);
// @ts-expect-error An unknown storage format is checked after ordinary parsing.
command(git, 'refs migrate', [['--ref-format', 'bad']]);
// @ts-expect-error Retained words cannot bypass verify's zero-operand rule.
command(git, 'refs verify', [['--'], ['-h']]);
// @ts-expect-error Optimize also has no retained operands.
command(git, 'refs optimize', [['--'], ['-h']]);

command(git, 'symbolic-ref', [['-m', ''], ['-h']]);
// @ts-expect-error Empty messages are checked after parsing when help was not reached.
command(git, 'symbolic-ref', [['-m', ''], { operand: 'HEAD' }]);
command(git, 'symbolic-ref', [['--'], { operand: 'HEAD' }]);
command(git, 'verify-tag', [{ operand: '--for=bad' }, ['-h']]);
command(git, 'verify-commit', [{ operand: '-vhh' }]);
// @ts-expect-error KEEP_ARGV0 does not supply a public tag operand.
command(git, 'verify-tag', [['--']]);
// @ts-expect-error KEEP_ARGV0 does not supply a public commit operand.
command(git, 'verify-commit', [['--']]);

command(git, 'show-ref', [{ operand: dynamic }, ['--help-all']]);
command(git, 'refs list', [{ operand: dynamic }, ['-h']]);

// Internal help-all is a declared API flag, including before later unknown words.
command(git, 'refs exists', [['--help-all'], { operand: '--unknown' }]);
command(git, 'refs list', [['--help-all'], { operand: '--unknown' }]);
command(git, 'refs migrate', [['--help-all'], { operand: '--unknown' }]);
command(git, 'refs optimize', [['--help-all'], { operand: '--unknown' }]);
command(git, 'refs verify', [['--help-all'], { operand: '--unknown' }]);
command(git, 'symbolic-ref', [['--help-all'], { operand: '--unknown' }]);
command(git, 'verify-commit', [['--help-all'], { operand: '--unknown' }]);
command(git, 'verify-tag', [['--help-all'], { operand: '--unknown' }]);

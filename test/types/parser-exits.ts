import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
// Values ignored after help remain serializable but need not belong to the callback grammar.
command(git, 'branch', [['-h'], ['--track', 'invalid']]);
command(git, 'branch', [['-h'], ['--track', dynamic]]);
command(git, 'for-each-ref', [['-h'], ['--count', 'bad']]);
command(git, 'tag', [['-h'], ['--delete'], ['--verify']]);
command(git, 'show-branch', [['-h'], { operand: 'HEAD' }, ['--more', 'bad']]);
command(git, 'branch', [['-h'], ['--'], ['--'], ['--color', 'invalid']]);
command(git, 'branch', [['--color', dynamic], ['-h']]);
// @ts-expect-error Leading --help delegates to git-help; it is not this parser's exit.
command(git, 'branch', [['--help'], ['--color', 'invalid']]);
// @ts-expect-error Invalid callback value is reached before help.
command(git, 'branch', [['--track', 'invalid'], ['-h']]);
// @ts-expect-error Invalid integer is reached before help.
command(git, 'for-each-ref', [['--count', 'bad'], ['-h']]);
// @ts-expect-error A color value containing -h is not an exit token.
command(git, 'branch', [['--color', '-h'], ['--color', 'auto']]);
// After --, help and color spellings are literal list patterns.
command(git, 'branch', [['--list'], ['--'], ['-h'], ['--color', 'invalid']]);
// @ts-expect-error A literal -h cannot suppress the final creation arity check.
command(git, 'branch', [['--'], ['-h'], { operand: 'two' }, { operand: 'three' }]);
// Show-branch stops option interpretation: Git resolves this literal ref.
command(git, 'show-branch', [{ operand: 'HEAD' }, ['-h']]);
// @ts-expect-error OS argv cannot represent NUL even after the parser exits.
command(git, 'branch', [['-h'], ['--color', 'a\0b']]);
// @ts-expect-error Structured option values must still be strings.
command(git, 'branch', [['-h'], ['--color', 7]]);

// The same parser exit applies to native integers, callbacks and final rules.
command(git, 'fetch', [['-h'], ['--filter', 'invalid']]);
command(git, 'clone', [['-h'], ['--filter', 'invalid']]);
command(git, 'checkout', [['-h'], ['--unified', 'invalid']]);
command(git, 'rebase', [['-h'], ['--apply'], ['--merge']]);
command(git, 'switch', [['-h'], ['--conflict', 'invalid']]);
command(git, 'add', [['--chmod', 'invalid'], ['-h']]);
command(git, 'status', [['--untracked-files', 'invalid'], ['-h']]);
// @ts-expect-error This callback conflict is reached before help.
command(git, 'rebase', [['--apply'], ['--merge'], ['-h']]);
// @ts-expect-error The integer callback is reached before help.
command(git, 'checkout', [['--unified', 'invalid'], ['-h']]);

// Ordinary worktree parsers decode serialized words before consuming path operands.
command(git, 'add', [{ operand: '--dry-r' }, ['-h']]);
command(git, 'rm', [{ operand: '-nh' }]);
command(git, 'mv', [{ operand: '--ver' }, ['-h']]);
// @ts-expect-error A dash operand before ["--"] is refused, as at runtime (no help exits here).
command(git, 'clean', [{ operand: '-nq' }]);
command(git, 'add', [['--'], ['--unified', 'bad']]);
command(git, 'rm', [{ operand: '--end-of-options' }, ['-h']]);
command(git, 'mv', [['--'], { operand: 'file' }, ['-h']]);
command(git, 'add', [['--chmod', 'bad'], ['-h']]);
// @ts-expect-error Unknown words are rejected before later help.
command(git, 'add', [{ operand: '--unknown' }, ['-h']]);
// @ts-expect-error Native flags reject attached data before help.
command(git, 'rm', [{ operand: '--quiet=1' }, ['-h']]);
// @ts-expect-error The consumed marker leaves only one path, so mv fails arity.
command(git, 'mv', [['--'], ['-h']]);
// @ts-expect-error The exclude callback explicitly forbids negation.
command(git, 'clean', [{ operand: '--no-exclude=x' }, ['-h']]);
// @ts-expect-error Reached integer syntax errors precede help.
command(git, 'add', [['--unified', 'bad'], ['-h']]);

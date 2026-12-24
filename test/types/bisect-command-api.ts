import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const term: string;
declare const choice: 'fixed' | 'broken';
command(git, 'bisect start', [['--no-checkout'], ['--term-good', 'fixed'], ['--term-bad', 'broken']]);
command(git, 'bisect start', [['--term-good', term], ['--term-bad', 'broken']]);
// @ts-expect-error Two values of one union type may be the same term.
command(git, 'bisect start', [['--term-good', choice], ['--term-bad', choice]]);
command(git, 'bisect start', [['--term-good', 'start'], ['--term-old', 'fixed']]);
command(git, 'bisect start', [['--term-good', 'same'], ['--term-bad', 'same'], ['--term-new', 'other']]);
// @ts-expect-error Final good and bad terms must differ.
command(git, 'bisect start', [['--term-good', 'same'], ['--term-bad', 'same']]);
// @ts-expect-error The initial bad term is bad.
command(git, 'bisect start', [['--term-good', 'bad']]);
// @ts-expect-error Builtin commands cannot be custom terms.
command(git, 'bisect start', [['--term-bad', 'start']]);
// @ts-expect-error Terms must be nonempty.
command(git, 'bisect start', [['--term-good', '']]);
command(git, 'bisect', [{ operand: 'custom-term' }, { operand: 'HEAD' }]);
// @ts-expect-error Root dispatch needs an operation or term.
command(git, 'bisect', []);
command(git, 'bisect terms', [['--term-good']]);
// @ts-expect-error Only one query argument, including repeated flags.
command(git, 'bisect terms', [['--term-good'], ['--term-good']]);
// @ts-expect-error A query must be a supported option.
command(git, 'bisect terms', [{ operand: 'good' }]);
command(git, 'bisect good', [{ operand: 'HEAD~1' }, { operand: 'HEAD~2' }]);
// @ts-expect-error The bad term takes at most one revision.
command(git, 'bisect bad', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }]);
command(git, 'bisect log', [{ operand: '--ignored' }]);
command(git, 'bisect view', [{ operand: '--oneline' }]);
command(git, 'bisect run', [{ operand: 'true' }]);
// @ts-expect-error Run requires a command.
command(git, 'bisect run', []);
// @ts-expect-error Reset takes at most one revision.
command(git, 'bisect reset', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }]);
// @ts-expect-error Next accepts no arguments.
command(git, 'bisect next', [{ operand: 'HEAD' }]);
command(git, 'bisect replay', [{ operand: 'logfile' }]);

declare const oldOpaqueTerm: string & { readonly termBrand: unique symbol };
declare const newOpaqueTerm: typeof oldOpaqueTerm;
declare const oldTemplateTerm: `custom-${string}`;
declare const newTemplateTerm: typeof oldTemplateTerm;
command(git, 'bisect start', [['--term-good', oldOpaqueTerm], ['--term-bad', newOpaqueTerm]]);
command(git, 'bisect start', [['--term-good', oldTemplateTerm], ['--term-bad', newTemplateTerm]]);

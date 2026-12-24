import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';

declare const git: GitContext;

// A value typed as a union of literals is refused when any member would be refused, and accepted
// when every member is accepted.


declare const sameOrOther: 'a' | 'b';
declare const otherTerms: 'c' | 'b';
// @ts-expect-error The member 'a' makes both terms equal.
command(git, 'bisect start', [['--term-good', 'a'], ['--term-bad', sameOrOther]]);
command(git, 'bisect start', [['--term-good', 'a'], ['--term-bad', otherTerms]]);
// @ts-expect-error Two unions that share a member may be equal.
command(git, 'bisect start', [['--term-good', otherTerms], ['--term-bad', sameOrOther]]);


declare const dashOrName: '-x' | 'v1';
// @ts-expect-error The member '-x' is an option word among the operands.
command(git, 'describe', [['--contains'], { operand: dashOrName }]);

declare const config: 'a.b=1' | 'bad';
// @ts-expect-error The member 'bad' has no section or variable name.
command(git, 'clone', [['-c', config], { operand: 'x' }]);

// A union of whole argument tokens may set several keys together, so it stays a runtime check.
declare const notOrAll: ['--not'] | ['--all'];
command(git, 'log', [['--no-walk'], ['--graph'], notOrAll, { operand: 'HEAD' }]);

// When two conditions of one rule read the same value, each member is checked against both: a
// remote name is refused when it starts with '-' and is not '-'. '-' is a lone dash and 'o' has no
// dash, so no member meets both conditions and the union is accepted.
declare const loneDashOrName: '-' | 'o';
command(git, 'remote add', [{ operand: loneDashOrName }, { operand: 'u' }]);
declare const printModes: 'print' | 'print-info';
command(git, 'rev-list', [['--missing-only'], ['--missing', printModes], { operand: 'HEAD' }]);
declare const printOrAllow: 'print' | 'allow-any';
// @ts-expect-error The member 'allow-any' is not a print action, which --missing-only requires.
command(git, 'rev-list', [['--missing-only'], ['--missing', printOrAllow], { operand: 'HEAD' }]);
declare const rangeForms: 'a..b' | 'a^!';
command(git, 'range-diff', [{ operand: rangeForms }, { operand: 'c..d' }]);
declare const oldestCounts: 1 | 0;
command(git, 'log', [['--max-count-oldest', oldestCounts]]);
declare const oldestOrNegative: 1 | -1;
// @ts-expect-error The member -1 is a negative count in oldest-first mode.
command(git, 'log', [['--max-count-oldest', oldestOrNegative]]);

// Two union words stay a runtime check, so large unions beside another union still compile.
declare const manyNames: 'v1' | 'v2' | 'v3' | 'v4' | 'v5' | 'v6' | 'v7' | 'v8' | 'v9' | 'v10';
command(git, 'describe', [['--contains'], { operand: manyNames }, { operand: manyNames }]);

// A single union word is expanded whatever its size; a template union of 2,000 names compiles.
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
declare const thousands: `ref-${Digit}${Digit}${Digit}-${'a' | 'b'}`;
command(git, 'describe', [['--contains'], { operand: thousands }]);
declare const dashThousands: `ref-${Digit}${Digit}${Digit}` | '-x';
// @ts-expect-error The member '-x' is an option word among the operands.
command(git, 'describe', [['--contains'], { operand: dashThousands }]);
declare const twoNames: 'a' | 'b';
command(git, 'describe', [['--contains'], { operand: twoNames }, { operand: thousands }]);

// A union of 1,024 object IDs is read one ID at a time.
type Hex = Digit | 'a' | 'b' | 'c' | 'd' | 'e' | 'f';
declare const objectIds: `${'0' | '1' | '2' | '3'}${Hex}${Hex}0000000000000000000000000000000000000000000000000000000000000`;
command(git, 'lfs push', [['--object-id'], { operand: 'origin' }, { operand: objectIds }]);

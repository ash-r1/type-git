import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';

declare const git: GitContext;
declare const strategy: string;

// Git 2.56.1 resolves only the first -s that names a strategy outside the built-in table; a second
// one, even the same name again, is not found (cli.merge.custom-strategies).
command(git, 'merge', [['-s', 'custom'], { operand: 'b' }]);
command(git, 'merge', [['-s', 'custom'], ['-s', 'ours'], { operand: 'b' }]);
command(git, 'merge', [['-s', 'ours'], ['-s', 'ort'], { operand: 'b' }]);
// @ts-expect-error Two custom strategies.
command(git, 'merge', [['-s', 'custom'], ['-s', 'other'], { operand: 'b' }]);
// @ts-expect-error The same custom strategy twice.
command(git, 'merge', [['-s', 'custom'], ['-s', 'custom'], { operand: 'b' }]);
// @ts-expect-error Two custom strategies around a built-in one.
command(git, 'merge', [['-s', 'custom'], ['-s', 'ours'], ['--strategy', 'other'], { operand: 'b' }]);
// A broad string may name a built-in strategy, so the runtime check decides it.
command(git, 'merge', [['-s', 'custom'], ['-s', strategy], { operand: 'b' }]);

declare const builtinOrCustom: 'ours' | 'other';
declare const builtins: 'ours' | 'ort';
// @ts-expect-error The member 'other' would be a second custom strategy.
command(git, 'merge', [['-s', 'custom'], ['-s', builtinOrCustom], { operand: 'b' }]);
command(git, 'merge', [['-s', 'custom'], ['-s', builtins], { operand: 'b' }]);

// The -s callback resolves each name while options are parsed, so the second custom strategy is
// refused before a later help word, and a help word before it ends parsing first.
// @ts-expect-error Refused before -h is reached.
command(git, 'merge', [['-s', 'custom'], ['-s', 'other'], ['-h']]);
command(git, 'merge', [['-s', 'custom'], ['-h'], ['-s', 'other']]);
// @ts-expect-error --no-strategy clears the list but not the loaded command lists.
command(git, 'merge', [['-s', 'custom'], ['--no-strategy'], ['-s', 'other'], { operand: 'b' }]);

// Six -s values of a union type give 6^6 combinations; they stay a runtime check and compile.
declare const builtin: 'ort' | 'recursive' | 'resolve' | 'octopus' | 'ours' | 'subtree';
command(git, 'merge', [
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  ['-s', builtin],
  { operand: 'b' },
]);

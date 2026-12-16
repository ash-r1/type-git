import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'merge-index', [['-h']]);
command(git, 'merge-index', [['--help-all']]);
command(git, 'merge-index', [{ operand: '-h' }]);
command(git, 'merge-index', [{ operand: '--help-all' }]);
command(git, 'merge-index', [{ operand: 'program' }, ['-a']]);
command(git, 'merge-index', [{ operand: '-h' }, { operand: 'file' }]);
// @ts-expect-error A normal program word still needs a second argument.
command(git, 'merge-index', [{ operand: 'program' }]);
// @ts-expect-error No argument is not a usage shortcut.
command(git, 'merge-index', []);
// @ts-expect-error Canonical help flags remain sole-word-only.
command(git, 'merge-index', [['-h'], { operand: 'file' }]);
// @ts-expect-error Completion is not part of the handwritten parser.
command(git, 'merge-index', [['--git-completion-helper']]);
// @ts-expect-error A bare separator is not a help shortcut.
command(git, 'merge-index', [['--']]);
// @ts-expect-error Flag shape validation remains active.
command(git, 'merge-index', [['--help-all', true]]);
declare const help: '-h' | '--help-all';
command(git, 'merge-index', [{ operand: help }]);
// @ts-expect-error No help union arm may hide an extra word.
command(git, 'merge-index', [[help], { operand: 'file' }]);
declare const maybeHelp: '-h' | 'program';
// @ts-expect-error The program union arm is invalid with one word.
command(git, 'merge-index', [{ operand: maybeHelp }]);

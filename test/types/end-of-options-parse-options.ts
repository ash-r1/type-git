import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

// parse_options stops at --end-of-options, so a later dash word is an operand.
command(git, 'show-ref', [['--end-of-options']]);
command(git, 'show-ref', [['--end-of-options'], { operand: '-x' }]);
command(git, 'remote remove', [['--end-of-options'], { operand: '-x' }]);
command(git, 'for-each-ref', [['--end-of-options']]);
command(git, 'cat-file', [['-t'], ['--end-of-options'], { operand: 'HEAD' }]);
// Here Git reads the first -- after the marker as its separator.
command(git, 'check-attr', [['--end-of-options'], { operand: 'diff' }, ['--'], { operand: 'f' }]);
// @ts-expect-error An option after the marker is an operand word in Git; spell it as one.
command(git, 'show-ref', [['--end-of-options'], ['--heads']]);
// @ts-expect-error A later -- is an operand word there, spelled { operand: '--' }.
command(git, 'show-ref', [['--end-of-options'], ['--']]);
// @ts-expect-error mailsplit has its own argument loop and refuses the marker.
command(git, 'mailsplit', [['--end-of-options']]);

// bundle create hands the words after its file to the revision parser, which reads one more marker.
command(git, 'bundle create', [{ operand: 'f.bundle' }, ['--end-of-options'], { operand: 'HEAD' }]);
command(git, 'bundle create', [
  ['--end-of-options'],
  { operand: 'f.bundle' },
  ['--end-of-options'],
  { operand: 'HEAD' },
]);
command(git, 'bundle create', [
  { operand: 'f.bundle' },
  ['--end-of-options'],
  { operand: 'HEAD' },
  ['--'],
  { operand: 'path' },
]);
command(git, 'bundle create', [{ operand: 'f.bundle' }, { operand: 'HEAD' }, ['--end-of-options']]);
// @ts-expect-error The revision parser reads a second marker as a revision, which Git refuses.
command(git, 'bundle create', [
  { operand: 'f.bundle' },
  ['--end-of-options'],
  ['--end-of-options'],
  { operand: 'HEAD' },
]);
// @ts-expect-error After the separator the marker is a path; spell it as an operand.
command(git, 'bundle create', [
  { operand: 'f.bundle' },
  ['--'],
  ['--end-of-options'],
  { operand: 'HEAD' },
]);
// @ts-expect-error Other options after the file are still revision words; spell them as operands.
command(git, 'bundle create', [{ operand: 'f.bundle' }, ['--all']]);
// submodule absorbgitdirs reads its options with parse_options.
command(git, 'submodule absorbgitdirs', [['--end-of-options']]);
command(git, 'submodule absorbgitdirs', [['--end-of-options'], { operand: '-x' }]);
command(git, 'submodule absorbgitdirs', [['--end-of-options'], { operand: '--' }, { operand: 'x' }]);
// @ts-expect-error A later -- is a pathspec word there, spelled { operand: '--' }.
command(git, 'submodule absorbgitdirs', [['--end-of-options'], ['--'], { operand: 'x' }]);
command(git, 'bundle create', [
  { operand: 'f.bundle' },
  { operand: 'HEAD' },
  { operand: 'main' },
  ['--end-of-options'],
  { operand: 'next' },
]);
// @ts-expect-error The revision parser takes this -- as its separator; spell it ["--"].
command(git, 'bundle create', [
  { operand: 'f.bundle' },
  ['--end-of-options'],
  { operand: 'HEAD' },
  { operand: '--' },
]);
// @ts-expect-error A parent that requires a subcommand does not dispatch one after the marker.
command(git, 'hook', [['--end-of-options'], { operand: 'list' }, { operand: 'pre-commit' }]);
// bundle create reads its file first, so a -- right after the marker names the file.
command(git, 'bundle create', [['--end-of-options'], { operand: '--' }, { operand: 'HEAD' }]);
// @ts-expect-error After the file, a -- is the revision parser's separator, spelled ['--'].
command(git, 'bundle create', [['--end-of-options'], { operand: 'b' }, { operand: '--' }]);

import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
// diff-tree, diff-index and diff-files reach a later -h only after setup_revisions.
git.command('diff-index', [{ operand: 'HEAD' }, ['-h']]);
git.command('diff-files', [['-p'], ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-index reaches -h.
git.command('diff-index', [{ operand: '' }, ['-h']]);
// @ts-expect-error diff_setup_done refuses the conflicting output formats before -h.
git.command('diff-files', [['--name-only'], ['--name-status'], ['-h']]);
// @ts-expect-error The revision option conflicts are also checked before -h.
git.command('diff-tree', [['--graph'], ['--reverse'], { operand: 'HEAD' }, ['-h']]);
// diff-index and diff-files read revision words like diff-tree.
git.command('diff-files', [['--ignore-missing'], { operand: '' }]);
// @ts-expect-error A lone "^" negates an empty revision.
git.command('diff-files', [{ operand: '^' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
git.command('diff-index', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// setup_revisions honors --end-of-options and still takes the first "--" as the separator.
git.command('diff-tree', [['--end-of-options'], { operand: 'HEAD' }]);
git.command('diff-index', [['--end-of-options'], { operand: 'HEAD' }, ['--'], { operand: 'f' }]);
git.command('diff-files', [['--end-of-options'], ['--'], { operand: '-f' }]);
// @ts-expect-error No option follows --end-of-options.
git.command('diff-tree', [['--end-of-options'], ['-p'], { operand: 'HEAD' }]);
// A dash word after --end-of-options is a revision and can name a ref.
git.command('diff-index', [['--end-of-options'], { operand: '-x' }]);
// @ts-expect-error A raw "--" operand would become the separator; use ["--"].
git.command('diff-index', [['--end-of-options'], { operand: '--' }]);
// @ts-expect-error blame's --end-of-options does not end its option parsing.
git.command('blame', [['--end-of-options'], { operand: 'HEAD' }, { operand: 'f' }]);
// @ts-expect-error A --help-all after blame's marker is not a help request.
git.command('blame', [['--end-of-options'], ['--help-all'], { operand: 'f' }]);
// Help given before the marker still exits.
git.command('blame', [['--help-all'], ['--end-of-options'], { operand: 'f' }]);

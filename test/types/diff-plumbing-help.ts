import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// diff-tree, diff-index and diff-files reach a later -h only after setup_revisions.
command(git, 'diff-index', [{ operand: 'HEAD' }, ['-h']]);
command(git, 'diff-files', [['-p'], ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-index reaches -h.
command(git, 'diff-index', [{ operand: '' }, ['-h']]);
// @ts-expect-error diff_setup_done refuses the conflicting output formats before -h.
command(git, 'diff-files', [['--name-only'], ['--name-status'], ['-h']]);
// @ts-expect-error The revision option conflicts are also checked before -h.
command(git, 'diff-tree', [['--graph'], ['--reverse'], { operand: 'HEAD' }, ['-h']]);
// diff-index and diff-files read revision words like diff-tree.
command(git, 'diff-files', [['--ignore-missing'], { operand: '' }]);
// @ts-expect-error A lone "^" negates an empty revision.
command(git, 'diff-files', [{ operand: '^' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'diff-index', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// setup_revisions honors --end-of-options and still takes the first "--" as the separator.
command(git, 'diff-tree', [['--end-of-options'], { operand: 'HEAD' }]);
command(git, 'diff-index', [['--end-of-options'], { operand: 'HEAD' }, ['--'], { operand: 'f' }]);
command(git, 'diff-files', [['--end-of-options'], ['--'], { operand: '-f' }]);
// @ts-expect-error No option follows --end-of-options.
command(git, 'diff-tree', [['--end-of-options'], ['-p'], { operand: 'HEAD' }]);
// A dash word after --end-of-options is a revision and can name a ref.
command(git, 'diff-index', [['--end-of-options'], { operand: '-x' }]);
// @ts-expect-error A raw "--" operand would become the separator; use ["--"].
command(git, 'diff-index', [['--end-of-options'], { operand: '--' }]);
// @ts-expect-error blame's --end-of-options does not end its option parsing.
command(git, 'blame', [['--end-of-options'], { operand: 'HEAD' }, { operand: 'f' }]);
// @ts-expect-error A --help-all after blame's marker is not a help request.
command(git, 'blame', [['--end-of-options'], ['--help-all'], { operand: 'f' }]);
// Help given before the marker still exits.
command(git, 'blame', [['--help-all'], ['--end-of-options'], { operand: 'f' }]);

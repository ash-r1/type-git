import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';

declare const noIndexUnionGit: GitContext;
// Each call that expects an error stays on one line: TypeScript 7 reports a failed overload
// on the offending array element, below a directive placed above a multi-line call.
declare const noIndexUnionFlag: '--diff-algorithm' | '--stat-width';
// @ts-expect-error Every possible earlier callback must reach the usage exit.
command(noIndexUnionGit, 'diff --no-index', [[noIndexUnionFlag, 'invalid'], ['--help-all'], ['--unknown-tail']]);

declare const noIndexMixedUnionFlag: '--diff-algorithm' | '--src-prefix';
// @ts-expect-error A valid prefix branch cannot hide an invalid diff-algorithm callback.
command(noIndexUnionGit, 'diff --no-index', [[noIndexMixedUnionFlag, 'invalid'], ['--help-all'], ['--unknown-tail']]);

declare const noIndexValidUnionFlag: '--src-prefix' | '--dst-prefix';
command(noIndexUnionGit, 'diff --no-index', [
  [noIndexValidUnionFlag, 'kept'], ['--help-all'], ['--unknown-tail'],
]);

// @ts-expect-error An invalid literal diff-algorithm callback runs before help.
command(noIndexUnionGit, 'diff --no-index', [['--diff-algorithm', 'invalid'], ['--help-all'], ['--unknown-tail']]);

declare const noIndexIgnoredUnionFlag: '--word-diff' | '--unknown-tail';
command(noIndexUnionGit, 'diff --no-index', [
  ['--help-all'], [noIndexIgnoredUnionFlag, 'invalid'],
]);
declare const noIndexMalformedUnionFlag: '--quiet' | '--unknown-tail';
// @ts-expect-error A known flag still cannot carry a value in an ignored tail.
command(noIndexUnionGit, 'diff --no-index', [['--help-all'], [noIndexMalformedUnionFlag, 'invalid']]);

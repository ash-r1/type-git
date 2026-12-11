import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'update-index', [['-z'], ['--stdin']]);
command(git, 'update-index', [{ operand: 'file' }, ['--stdin']]);
// @ts-expect-error Stdin must be the final argument.
command(git, 'update-index', [['--stdin'], ['-z']]);
// @ts-expect-error Index-info cannot precede a filename.
command(git, 'update-index', [['--index-info'], { operand: 'file' }]);
command(git, 'update-index', [['--again'], { operand: '--refresh' }]);
// @ts-expect-error The again callback consumes the remaining words literally.
command(git, 'update-index', [['--again'], ['--refresh']]);
command(git, 'update-index', [['--unresolve'], { operand: 'file' }]);
command(git, 'update-index', [['--add'], ['--cacheinfo', '100644,0000000000000000000000000000000000000000,path']]);
// @ts-expect-error Cacheinfo consumes a separate value.
command(git, 'update-index', [['--cacheinfo']]);
// @ts-expect-error Chmod callbacks reject other modes immediately.
command(git, 'update-index', [['--chmod', 'invalid'], ['--chmod', '+x']]);
command(git, 'fast-export', [['--no-data']]);
// @ts-expect-error The command requires at least one argument.
command(git, 'fast-export', []);
// @ts-expect-error Map requires anonymization.
command(git, 'fast-export', [['--anonymize-map', 'from:to']]);
command(git, 'fast-export', [['--anonymize-map', 'from:to'], ['--anonymize']]);
// @ts-expect-error Filename pointers conflict even for empty strings.
command(git, 'fast-export', [['--import-marks', ''], ['--import-marks-if-exists', '']]);
// @ts-expect-error Sign callbacks are case sensitive.
command(git, 'fast-export', [['--signed-tags', 'STRIP']]);
command(git, 'fast-export', [['--reencode', 'ABORT'], { operand: 'HEAD' }]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'update-index', [['--index-version', 2147483648], ['--index-version', 2]]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'update-index', [['--index-version', -2147483649], ['--index-version', 2]]);
command(git, 'update-index', [['--index-version', -2147483648]]);
command(git, 'update-index', [['--index-version', 2147483647], ['--index-version', 2]]);

// Unrelated string callbacks must not recursively case-fold opaque path values.
command(git, 'update-index', [['--add'], ['--cacheinfo', '100644,0000000000000000000000000000000000000000,aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']]);
// ASCII enum handling must also tolerate ordinary long literal format strings.
command(git, 'shortlog', [['--group', 'format:%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h%h']]);

// @ts-expect-error Reencoding callback rejects unsupported literal modes immediately.
command(git, 'fast-export', [['--reencode', 'unknown'], ['--reencode', 'yes']]);
// @ts-expect-error An anonymization key cannot be empty, even before a later valid map.
command(git, 'fast-export', [['--anonymize'], ['--anonymize-map', ':to'], ['--anonymize-map', 'valid']]);
// @ts-expect-error An anonymization replacement cannot be empty.
command(git, 'fast-export', [['--anonymize'], ['--anonymize-map', 'from:']]);
// @ts-expect-error An anonymization token cannot be empty.
command(git, 'fast-export', [['--anonymize'], ['--anonymize-map', '']]);
command(git, 'fast-export', [['--anonymize'], ['--anonymize-map', 'from:to:']]);
command(git, 'fast-export', [['--reencode', 'NO']]);

// @ts-expect-error Fast-export rewrites parents by default, conflicting with children output.
command(git, 'fast-export', [['--children'], ['--no-data']]);
command(git, 'fast-export', [['--parents'], ['--no-data']]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'fast-export', [['--progress', 2147483648], ['--progress', 1], ['--no-data']]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'fast-export', [['--progress', -2147483649], ['--progress', 1], ['--no-data']]);
command(git, 'fast-export', [['--progress', 2147483647], ['--progress', 1], ['--no-data']]);
command(git, 'fast-export', [['--progress', -2147483648], ['--progress', 1], ['--no-data']]);

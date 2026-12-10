import type { GitCommandArgument, StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
git.command('rev-parse', [['--help-all']]);
git.command('rev-parse', [['--help-all'], { operand: 'HEAD' }]);
git.command('rev-parse', [['--verify'], ['--help-all'], { operand: 'HEAD' }]);
// @ts-expect-error Git 2.55.0: --verify with only a passthrough flag has no revision (Needed a single revision).
git.command('rev-parse', [['--verify'], ['--help-all']]);
// @ts-expect-error Multiword full-help does not bypass callback validation.
git.command('rev-parse', [['--help-all'], ['--path-format', 'invalid']]);
// @ts-expect-error Earlier invalid callbacks remain rejected.
git.command('rev-parse', [['--path-format', 'invalid'], ['--help-all']]);
// @ts-expect-error Full-help is a value-less flag.
git.command('rev-parse', [['--help-all', true]]);
// @ts-expect-error Unknown options are not enabled by full-help.
git.command('rev-parse', [['--help-all'], ['--not-a-rev-parse-option']]);

export const dynamicPaths: readonly GitCommandArgument<'rev-parse'>[] = [['--path-format', 'relative']];
git.command('rev-parse', dynamicPaths);
// @ts-expect-error Dynamic arrays preserve the existing path-format enumeration.
export const invalidDynamicPaths: readonly GitCommandArgument<'rev-parse'>[] = [['--path-format', 'invalid']];
export type RevParsePathFormat = Extract<GitCommandArgument<'rev-parse'>, readonly ['--path-format', unknown]>[1];
export const narrowPathFormat = (value: RevParsePathFormat): 'absolute' | 'relative' => value;

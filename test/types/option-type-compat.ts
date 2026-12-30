// Ways callers use option types that must keep type-checking when the rule expansion
// behind CheckedOptions changes (annotated values, wrappers, Parameters, function values).
import type {
  FetchOpts,
  LfsMigrateImportOpts,
  PushOpts,
  WorktreeRepo,
} from '../../src/core/repo.js';
import * as main from '../../src/index.js';
import * as lfs from '../../src/lfs/index.js';

const git = { ...main, ...lfs };

declare const repo: WorktreeRepo;
declare const flag: boolean;
declare const name: string;
declare const refs: string[];

void git.push(repo, { remote: 'origin', refspec: 'main' });
void git.push(repo, { remote: 'origin', signal: new AbortController().signal });
void git.push(repo);

// A value annotated with the exported option type.
const annotated: PushOpts = { remote: 'origin', force: true };
void git.push(repo, annotated);

// The caller's own function that takes the option type.
function wrap(opts: PushOpts) {
  return git.push(repo, opts);
}
void wrap({ remote: name });

// The option type read back from the function signature.
type PushParam = Parameters<typeof git.push>[1];
const fromParameters: PushParam = { remote: 'origin', tags: true };
void git.push(repo, fromParameters);

// The function used as a value and through a higher-order function.
const pushFn = git.push;
void pushFn(repo, { remote: 'origin' });
const pushFns: Array<(r: WorktreeRepo, o?: PushOpts) => Promise<void>> = [git.push];
void pushFns;
const fetchFns: Array<(r: WorktreeRepo, o?: FetchOpts) => Promise<void>> = [git.fetch];
void fetchFns;
const pushResult: ReturnType<typeof git.push> = Promise.resolve();
void pushResult;
async function run<A extends unknown[]>(f: (...a: A) => Promise<void>, ...args: A) {
  await f(...args);
}
void run(git.push, repo, { remote: 'origin' });

// Conditional spreads, boolean variables, strings and arrays.
void git.push(repo, { remote: 'origin', ...(flag ? { force: true } : {}) });
void git.push(repo, { remote: 'origin', force: flag });
void git.push(repo, { remote: name, refspec: refs });
const unannotated = { remote: 'origin', force: true };
void git.push(repo, unannotated);
declare const optional: { remote?: string; force?: boolean };
void git.push(repo, optional);

// @ts-expect-error Unknown keys are refused.
void git.push(repo, { remote: 'origin', forcee: true });
// @ts-expect-error --all takes no refspec.
void git.push(repo, { all: true, refspec: 'main' });
// @ts-expect-error --mirror and --tags conflict.
void git.push(repo, { mirror: true, tags: true });
// @ts-expect-error A boolean that may be true still conflicts with a refspec.
void git.push(repo, { all: flag, refspec: 'main' });

void git.lfsMigrateImport(repo, { include: '*.bin', everything: true });
void git.lfsMigrateImport(repo, { noRewrite: true, files: ['a.bin'], message: 'm' });
const lfsAnnotated: LfsMigrateImportOpts = { include: ['*.bin'] };
void git.lfsMigrateImport(repo, lfsAnnotated);
// @ts-expect-error --everything takes no ref arguments.
void git.lfsMigrateImport(repo, { everything: true, refs: ['main'] });
// @ts-expect-error Unknown keys are refused.
void git.lfsMigrateImport(repo, { includes: '*.bin' });
// @ts-expect-error File arguments need --no-rewrite.
void git.lfsMigrateImport(repo, { files: ['a'] });
// @ts-expect-error Unsupported keys are refused.
void git.lfsMigrateImport(repo, { top: 1 });

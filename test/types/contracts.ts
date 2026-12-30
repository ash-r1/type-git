import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';
import { createContext as createBunContext, bun } from '../../src/adapters/bun/index.js';
import { createContext as createDenoContext, deno } from '../../src/adapters/deno/index.js';
import { createContext as createNodeContext, node } from '../../src/adapters/node/index.js';
import type { CloneOpts, InitOpts } from '../../src/core/git.js';
import type { WorktreeRepo, BareRepo, LsTreeEntry, LsTreeOpts, DiffResult, DiffOpts, DiffOutput, DiffNameStatus, DiffEntry, ConfigGetOpts } from '../../src/core/repo.js';

function expectType<T>(_value: T): void {}

/** Compiled by tsc in CI, never executed. @ts-expect-error must correspond to a real error. */
export async function contracts(git: GitContext, repo: WorktreeRepo, bare: BareRepo, flag: boolean, cloneOpts: CloneOpts, initOpts: InitOpts, treeOpts: LsTreeOpts, diffOpts: DiffOpts, configOpts: ConfigGetOpts): Promise<void> {
  expectType<WorktreeRepo>(await tg.init(git, 'path'));
  expectType<BareRepo>(await tg.init(git, 'path', { bare: true }));
  expectType<WorktreeRepo | BareRepo>(await tg.init(git, 'path', initOpts));
  const dynamic = await tg.clone(git, 'url', 'path', { bare: flag });
  // @ts-expect-error Dynamic bare flags cannot guarantee a working tree.
  tg.status(dynamic);
  if (dynamic.kind === 'worktree') expectType<WorktreeRepo>(dynamic);
  else expectType<BareRepo>(dynamic);
  // @ts-expect-error A hand-written handle names a path but is not a repository type-git opened.
  tg.status({ kind: 'worktree', workdir: '/repo' });
  // @ts-expect-error The same holds for bare repositories.
  tg.raw({ kind: 'bare', gitDir: '/repo.git' }, ['version']);
  // A copy keeps the type-only mark; the command still refuses it when it runs.
  tg.status({ ...repo });
  expectType<WorktreeRepo | BareRepo>(await tg.clone(git, 'url', 'path', cloneOpts));
  expectType<BareRepo>(await tg.clone(git, 'url', 'path', { mirror: true }));
  expectType<WorktreeRepo>(await tg.clone(git, 'url', 'path', { bare: false, mirror: false }));
  expectType<LsTreeEntry[]>(await tg.lsTree(repo, 'HEAD'));
  expectType<string[]>(await tg.lsTree(repo, 'HEAD', { nameOnly: true }));
  expectType<string[]>(await tg.lsTree(bare, 'HEAD', { objectOnly: true }));
  expectType<LsTreeEntry[] | string[]>(await tg.lsTree(bare, 'HEAD', treeOpts));
  expectType<DiffOutput>(await tg.diff(repo));
  expectType<DiffNameStatus>(await tg.diff(repo, 'HEAD', { nameStatus: true }));
  expectType<DiffOutput>(await tg.diff(repo, undefined, { numstat: true }));
  expectType<string[]>(await tg.diff(repo, 'HEAD', { nameOnly: true }));
  expectType<DiffResult | string[]>(await tg.diff(repo, 'HEAD', diffOpts));
  expectType<DiffResult>(await tg.diff(repo, 'HEAD', { nameStatus: flag }));
  expectType<DiffResult>(await tg.diff(bare, 'A..B', { nameStatus: flag }));
  expectType<DiffOutput>(await tg.diff(repo, 'HEAD', { nameStatus: false }));
  expectType<DiffOutput>(await tg.diff(repo, 'HEAD', { nameStatus: undefined }));
  expectType<DiffNameStatus>(await tg.diff(bare, 'A..B', { nameStatus: true }));
  expectType<DiffNameStatus>(await tg.diff(bare, undefined, { staged: true, nameStatus: true }));
  expectType<DiffOutput>(await tg.diff(bare, undefined, { staged: true }));
  const entry = (await tg.diff(repo, 'HEAD', { nameStatus: true })).files[0] as DiffEntry;
  // @ts-expect-error diff entries carry no line counts; numstat output is in raw
  void entry.additions;
  expectType<string | undefined>(await tg.configGetRaw(repo, 'user.name'));
  expectType<string[]>(await tg.configGetRaw(bare, 'test.multi', { all: true }));
  expectType<string | string[] | undefined>(await tg.globalConfigGetRaw(git, 'test.multi', configOpts));
  expectType<boolean>(await tg.revParse(repo, { isBareRepository: true }));
  expectType<string[]>(await tg.revParse(bare, { branches: true }));
  expectType<string>(await tg.revParse(repo, { gitDir: true }));
  expectType<string>(await tg.revParse(repo, 'HEAD', { verify: true }));
  expectType<string | undefined>(await tg.revParse(repo, 'HEAD', { verify: true, quiet: true }));
  expectType<string | undefined>(await tg.revParse(bare, 'HEAD', { verify: true, quiet: true }));
  expectType<string | undefined>(await tg.revParse(repo, 'HEAD', { verify: true, quiet: flag }));
  expectType<string | undefined>(await tg.revParse(bare, 'HEAD', { verify: true, quiet: flag }));
  expectType<string>(await tg.revParse(repo, 'HEAD', { verify: true, quiet: false }));
  // @ts-expect-error A quiet lookup may resolve to undefined.
  expectType<string>(await tg.revParse(repo, 'HEAD', { verify: true, quiet: true }));
  // @ts-expect-error Git only honors --quiet in --verify mode.
  await tg.revParse(repo, 'HEAD', { quiet: true });
  await tg.fetch(repo, { ipv4: flag, ipv6: false });
  await tg.lfsPush(repo, { objectId: ['oid'], stdin: true });
  await tg.add(repo, [], { pathspecFromFile: 'paths.txt' });
  await tg.restore(repo, [], { pathspecFromFile: 'paths.txt' });
  // @ts-expect-error Git forbids mixing command-line paths and pathspec files.
  await tg.add(repo, ['file'], { pathspecFromFile: 'paths.txt' });
  // @ts-expect-error Checkout pathspec files are also a separate input mode.
  await tg.checkout(repo, ['file'], { pathspecFromFile: 'paths.txt' });
  // Git accepts this combination; serialization preserves its semantics.
  await tg.clone(git, 'url', 'path', { ipv4: true, ipv6: true });
  // @ts-expect-error Conflicting repository layout.
  await tg.init(git, 'path', { bare: true, separateGitDir: 'other' });
  // @ts-expect-error URL output is not a ref list.
  await tg.lsRemote(git, 'url', { getUrl: true });
  // @ts-expect-error Symbolic refs are not object hashes.
  await tg.lsRemote(repo, 'origin', { symref: true });
  // @ts-expect-error Exclusive tree modes, also when passed via a variable.
  const invalidTree: LsTreeOpts = { nameOnly: true, objectOnly: true };
  expectType<unknown>(invalidTree);
  // @ts-expect-error status always reads porcelain v2; the option was removed.
  await tg.status(repo, { porcelain: 1 });
  // @ts-expect-error status always reads NUL-terminated output; the option was removed.
  await tg.status(repo, { nullTerminated: false });
  // @ts-expect-error Stats cannot be parsed as commits.
  await tg.log(repo, { stat: true });
  // Git accepts this combination; serialization preserves its semantics.
  await tg.log(repo, { merges: true, noMerges: true });
  // @ts-expect-error No remote is accepted for fetch --all.
  await tg.fetch(repo, { all: true, remote: 'origin' });
  // @ts-expect-error Conflicting shallow controls.
  await tg.fetch(bare, { depth: 1, unshallow: true });
  // Git accepts this combination; serialization preserves its semantics.
  await tg.push(bare, { force: true, forceWithLease: true });
  // @ts-expect-error --all cannot take refspecs.
  await tg.push(repo, { all: true, refspec: 'main' });
  // @ts-expect-error A dry run cannot yield a newly created commit.
  await tg.commit(repo, { message: 'test', dryRun: true });
  // @ts-expect-error Conflicting message sources.
  await tg.commit(repo, { message: 'test', file: 'message.txt' });
  // Git gives name-only output precedence over patch output.
  await tg.diff(repo, 'HEAD', { nameOnly: true, patch: true });
  // @ts-expect-error Merge-base is a flag, not a string-valued option.
  await tg.diff(repo, 'HEAD', { mergeBase: 'main' });
  // @ts-expect-error Git rejects --merge-base without a revision or --cached.
  await tg.diff(repo, undefined, { mergeBase: true });
  await tg.diff(repo);
  await tg.diff(repo, undefined, { mergeBase: true, staged: true });
  await tg.diff(repo, 'main', { mergeBase: true });
  await tg.diff(repo, 'main', { mergeBase: true, nameOnly: true });
  // A mergeBase typed boolean (an options variable) is left to the run-time check.
  const diffOptions: DiffOpts = {};
  await tg.diff(repo, undefined, diffOptions);
  const forward = (target?: string, options?: DiffOpts) => tg.diff(repo, target, options);
  void forward;

  // @ts-expect-error Exclusive checkout modes.
  await tg.checkout(repo, 'new', { createBranch: true, detach: true });
  // Git accepts this combination; serialization preserves its semantics.
  await tg.checkout(repo, ['file'], { ours: true, theirs: true });
  // @ts-expect-error Cannot select conflict stages from a tree.
  await tg.restore(repo, ['file'], { source: 'HEAD', ours: true });
  // @ts-expect-error Mutually exclusive sequencer operations.
  await tg.rebase(repo, { abort: true, continue: true });
  // @ts-expect-error A rebase action must be the only argument; Git prints usage.
  await tg.rebase(repo, { abort: true, upstream: 'main' });
  // @ts-expect-error Revert has no --no-verify flag.
  await tg.revert(repo, 'HEAD', { noVerify: true });
  // @ts-expect-error A query union must reject two path queries.
  await tg.revParse(repo, { gitDir: true, showToplevel: true });
  // @ts-expect-error A query cannot mix return types.
  await tg.revParse(bare, { gitDir: true, isBareRepository: true });
  // @ts-expect-error config --get-all has no default mode.
  await tg.configGetRaw(repo, 'test.key', { all: true, default: 'fallback' });
  // @ts-expect-error No invented values for names-only config output.
  await tg.configList(repo, { nameOnly: true });
  // @ts-expect-error LFS refs and object IDs are distinct modes.
  await tg.lfsPush(repo, { ref: 'main', objectId: 'oid' });
  // @ts-expect-error LFS --all does not support filtering.
  await tg.lfsFetch(repo, { all: true, include: '*.bin' });
}

export async function runtimeEntrypoints(flag: boolean): Promise<void> {
  // Every runtime entry builds a context that the main entry's functions accept.
  const contexts = [
    createNodeContext({ env: { GIT_TERMINAL_PROMPT: '0' } }),
    createBunContext(),
    createDenoContext(),
    { runtime: node } satisfies GitContext,
    { runtime: bun, inheritEnv: false } satisfies GitContext,
    { runtime: deno } satisfies GitContext,
  ];
  for (const ctx of contexts) {
    expectType<GitContext>(ctx);
    expectType<WorktreeRepo>(await tg.init(ctx, 'path'));
    expectType<BareRepo>(await tg.clone(ctx, 'url', 'path', { mirror: true }));
    const dynamic = await tg.init(ctx, 'path', { bare: flag });
    // @ts-expect-error All entrypoints must preserve the dynamic union.
    expectType<WorktreeRepo>(dynamic);
    // @ts-expect-error The union also holds a worktree.
    expectType<BareRepo>(dynamic);
    if (dynamic.kind === 'worktree') expectType<WorktreeRepo>(dynamic);
    else expectType<BareRepo>(dynamic);
    expectType<WorktreeRepo>(await tg.init(ctx, 'path', { bare: false }));
  }
  // @ts-expect-error A context needs a runtime.
  await tg.version({ env: {} });
}

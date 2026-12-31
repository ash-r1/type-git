/**
 * One sample value for every option key of the lightweight (hand-written) option types.
 *
 * Each table is checked with `satisfies Samples<Opts>`, so adding an option to a light option type
 * without a sample here fails `pnpm typecheck` (through `test/types/light-option-samples.ts`).
 * `src/impl/light-strict-sync.test.ts` then runs every sample through the light API and checks the
 * argv it builds against the generated strict grammar of the same Git command.
 */
import type { CloneOpts } from '../../src/core/git.js';
import type {
  AddOpts,
  BranchCopyOpts,
  BranchCreateOpts,
  BranchDeleteOpts,
  BranchRenameOpts,
  BranchOpts,
  CommitOpts,
  DiffOpts,
  FetchOpts,
  LogLineRangeOpts,
  LogOpts,
  LsFilesOpts,
  MergeOpts,
  PullOpts,
  PushOpts,
  RebaseOpts,
  ResetOpts,
  RestoreOpts,
  ShowOpts,
  StashApplyLabelOpts,
  StashApplyOpts,
  StashPushOpts,
  StashBranchOpts,
  StashCreateOpts,
  StashShowOpts,
  StashStoreOpts,
  StatusOpts,
  SwitchOpts,
} from '../../src/core/repo.js';

/** The key is declared `?: never`: the light API must refuse it. */
export const FORBIDDEN: unique symbol = Symbol('forbidden');
/** A sample that needs other options to be valid. */
export type WithOptions<V = unknown> = { readonly value: V; readonly with: Record<string, unknown> };
/** A key that does not become a Git option (the reason says why). */
export type Skip = { readonly skip: string };

export function withOptions<const V>(value: V, extra: Record<string, unknown>): WithOptions<V> {
  return { value, with: extra };
}
export function skip(reason: string): Skip {
  return { skip: reason };
}

type AllKeys<T> = T extends unknown ? keyof T : never;
/** The declared value type of `K` across every branch of `T`. */
type ValueOf<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? Exclude<T[K], undefined>
    : never
  : never;
/** A sample must be a value the option type accepts, so a wrong-typed sample fails typecheck. */
type SampleFor<V> = V | WithOptions<V> | Skip | typeof FORBIDDEN;
type Samples<T> = { [K in AllKeys<T>]-?: SampleFor<ValueOf<T, K>> };

export const STATUS = {
  ignored: 'no',
  untracked: 'all',
  findRenames: true,
  showStash: true,
  aheadBehind: false,
  ignoreSubmodules: 'all',
  noRenames: true,
} satisfies Samples<StatusOpts>;

export const LOG = {
  all: true,
  merges: true,
  source: true,
  decorate: true,
  decorateRefs: withOptions(['refs/heads/*', 'refs/tags/'], { decorate: true }),
  decorateRefsExclude: withOptions('refs/tags/*', { decorate: true }),
  maxCount: 1,
  skip: 1,
  author: 'A U Thor <a@example.com>',
  ref: 'HEAD',
  since: '2020-01-01',
  until: '2020-01-01',
  grep: ['fix', 'feat'],
  committer: 'C O Mitter <c@example.com>',
  ignoreCase: withOptions(true, { grep: 'fix' }),
  allMatch: withOptions(true, { grep: ['fix', 'feat'] }),
  invertGrep: withOptions(true, { grep: 'fix' }),
  pickaxe: 'needle',
  pickaxeGrep: 'need.e',
  pickaxeRegex: withOptions(true, { pickaxe: 'ne+dle' }),
  pickaxeAll: withOptions(true, { pickaxe: 'needle', diffFilter: 'A' }),
  diffFilter: 'AMd',
  follow: withOptions(true, { paths: ['file.txt'] }),
  branches: 'feat/*',
  tags: true,
  remotes: 'origin/*',
  glob: ['refs/heads/*', 'heads/feat/*'],
  exclude: withOptions('wip/*', { branches: true }),
  order: 'topo',
  firstParent: true,
  useMailmap: true,
  noMerges: true,
  ancestryPath: true,
  reverse: true,
  after: '2020-01-01',
  before: '2020-01-01',
  paths: ['file.txt'],
} satisfies Samples<LogOpts>;

/** `log` without the options Git refuses next to `-L`. */
// logLineRange leaves out the ref selectors, follow and paths. exclude stays: with no selector
// Git ignores it.
const {
  all: _all,
  paths: _paths,
  branches: _branches,
  tags: _tags,
  remotes: _remotes,
  glob: _glob,
  exclude: _exclude,
  follow: _follow,
  ...LOG_LINE_RANGE_REST
} = LOG;
const LOG_LINE_RANGE_SAMPLES = { ...LOG_LINE_RANGE_REST, exclude: 'refs/tags/*' };
export const LOG_LINE_RANGE = LOG_LINE_RANGE_SAMPLES satisfies Samples<LogLineRangeOpts>;

export const DIFF = {
  staged: true,
  paths: ['file.txt'],
  text: true,
  context: 1,
  abbrev: 1,
  nameOnly: true,
  nullTerminated: true,
  stat: true,
  nameStatus: true,
  patch: true,
  renameLimit: 1,
  ignoreWhitespace: true,
  reverse: true,
  patchWithRaw: true,
  numstat: true,
  patchWithStat: true,
  fullIndex: true,
  detectRewrites: true,
  detectRenames: true,
  detectCopies: true,
  findCopiesHarder: true,
  pickaxe: 'needle',
  pickaxeAll: true,
  diffFilter: 'ACDMRTUXB*',
  mergeBase: true,
  wordDiff: 'plain',
  ignoreSpaceChange: true,
  ignoreBlankLines: true,
  ignoreSpaceAtEol: true,
  ignoreCrAtEol: true,
  diffAlgorithm: 'histogram',
  stage: 'ours',
} satisfies Samples<DiffOpts>;

export const SHOW = {
  nameOnly: true,
  source: true,
  decorate: 'short',
  decorateRefs: 'refs/heads/*',
  decorateRefsExclude: 'refs/tags/*',
  stat: true,
  nameStatus: true,
  quiet: true,
  useMailmap: true,
  format: '%H',
  diffFilter: 'm',
  numstat: true,
  ignoreWhitespace: true,
  ignoreSpaceChange: true,
  ignoreBlankLines: true,
  ignoreSpaceAtEol: true,
  ignoreCrAtEol: true,
  diffAlgorithm: 'patience',
  firstParent: true,
  diffMerges: 'first-parent',
} satisfies Samples<ShowOpts>;

export const ADD = {
  intentToAdd: true,
  all: true,
  pathspecFromFile: 'paths.txt',
  verbose: true,
  update: true,
  ignoreRemoval: true,
  ignoreMissing: withOptions(true, { dryRun: true }),
  dryRun: true,
  chmod: '+x',
  force: true,
  renormalize: true,
  refresh: true,
  ignoreErrors: true,
  sparse: true,
  pathspecFileNul: withOptions(true, { pathspecFromFile: 'paths.txt' }),
} satisfies Samples<AddOpts>;

export const COMMIT = {
  fixup: 'HEAD',
  include: withOptions(true, { pathspecFromFile: 'paths.txt' }),
  paths: ['file.txt'],
  all: true,
  pathspecFromFile: 'paths.txt',
  message: 'another message',
  file: withOptions('message.txt', { message: undefined }),
  only: withOptions(true, { allowEmpty: true }),
  amend: true,
  allowEmpty: true,
  verbose: true,
  quiet: true,
  reuseMessage: withOptions('HEAD', { message: undefined }),
  squash: 'HEAD',
  author: 'A U Thor <a@example.com>',
  resetAuthor: true,
  noVerify: true,
  cleanup: 'strip',
  gpgSign: true,
  signoff: true,
  date: '2020-01-01',
  noGpgSign: true,
  trailer: 'Signed-off-by: A <a@example.com>',
  noPostRewrite: true,
  untrackedFiles: 'all',
  allowEmptyMessage: true,
  pathspecFileNul: withOptions(true, { pathspecFromFile: 'paths.txt' }),
} satisfies Samples<CommitOpts>;

export const SWITCH = {
  merge: true,
  track: withOptions(true, { create: true }),
  recurseSubmodules: true,
  quiet: true,
  progress: true,
  detach: true,
  orphan: true,
  overwriteIgnore: false,
  create: true,
  forceCreate: true,
  discard: true,
  force: true,
  conflict: 'merge',
  startPoint: withOptions('HEAD', { create: true }),
  guess: true,
  ignoreOtherWorktrees: true,
} satisfies Samples<SwitchOpts>;

export const RESTORE = {
  merge: true,
  staged: true,
  pathspecFromFile: 'paths.txt',
  ours: true,
  theirs: true,
  recurseSubmodules: true,
  source: 'HEAD',
  quiet: true,
  conflict: 'merge',
  ignoreUnmerged: true,
  worktree: true,
  overlay: true,
  progress: true,
  ignoreSkipWorktreeBits: true,
  pathspecFileNul: withOptions(true, { pathspecFromFile: 'paths.txt' }),
} satisfies Samples<RestoreOpts>;

export const BRANCH = {
  all: true,
  abbrev: 1,
  verbose: true,
  quiet: true,
  remotes: true,
  contains: 'HEAD',
  noContains: 'HEAD',
  merged: 'HEAD',
  noMerged: 'HEAD',
  sort: 'refname',
  pointsAt: 'HEAD',
  ignoreCase: true,
  patterns: ['feat/*', '-x'],
} satisfies Samples<BranchOpts>;

export const BRANCH_CREATE = {
  track: true,
  recurseSubmodules: true,
  force: true,
  startPoint: 'HEAD',
  createReflog: true,
} satisfies Samples<BranchCreateOpts>;

export const BRANCH_DELETE = {
  remote: true,
  force: true,
} satisfies Samples<BranchDeleteOpts>;

export const BRANCH_RENAME = {
  force: true,
} satisfies Samples<BranchRenameOpts>;

export const BRANCH_COPY = {
  force: true,
} satisfies Samples<BranchCopyOpts>;

export const CLONE = {
  local: true,
  filter: 'blob:none',
  mirror: true,
  bare: true,
  separateGitDir: 'separate.git',
  alsoFilterSubmodules: withOptions(true, { filter: 'blob:none', recurseSubmodules: true }),
  recurseSubmodules: true,
  reference: 'reference',
  referenceIfAble: 'reference',
  origin: 'upstream',
  depth: 1,
  jobs: 1,
  verbose: true,
  quiet: true,
  progress: true,
  branch: 'main',
  sparse: true,
  singleBranch: true,
  noCheckout: true,
  cleanupOnAbort: skip('removes a partial clone after an abort; not a Git option'),
  rejectShallow: true,
  noHardlinks: true,
  shared: true,
  template: 'template',
  dissociate: true,
  shallowSince: '2020-01-01',
  shallowExclude: 'main',
  noTags: true,
  shallowSubmodules: true,
  config: { 'user.name': 'Sync test' },
  ipv4: true,
  ipv6: true,
  remoteSubmodules: true,
  revision: 'refs/heads/main',
  refFormat: 'reftable',
  serverOption: ['a=1'],
  bundleUri: 'https://example.com/bundles',
} satisfies Samples<CloneOpts>;

export const FETCH = {
  keep: true,
  all: true,
  filter: 'blob:none',
  recurseSubmodules: true,
  depth: 1,
  jobs: 1,
  verbose: true,
  quiet: true,
  progress: true,
  unshallow: true,
  deepen: 1,
  remote: 'origin',
  remotes: ['origin', 'upstream'],
  refspec: withOptions('main', { remote: 'origin' }),
  tags: true,
  dryRun: true,
  porcelain: true,
  force: true,
  shallowSince: '2020-01-01',
  shallowExclude: 'main',
  noTags: true,
  ipv4: true,
  ipv6: true,
  prune: true,
  setUpstream: true,
  append: true,
  atomic: true,
  prefetch: true,
  pruneTags: true,
  writeFetchHead: false,
  updateHeadOk: true,
  refetch: true,
  updateShallow: true,
  refmap: withOptions('+refs/heads/*:refs/remotes/origin/*', { remote: 'origin', refspec: 'main' }),
  showForcedUpdates: false,
  writeCommitGraph: true,
  serverOption: ['a=1', 'b'],
  negotiationTip: ['refs/heads/*', 'HEAD'],
  autoMaintenance: false,
} satisfies Samples<FetchOpts>;

export const PULL = {
  keep: true,
  all: true,
  verify: true,
  recurseSubmodules: true,
  depth: 1,
  jobs: 1,
  verbose: true,
  log: true,
  stat: true,
  quiet: true,
  progress: true,
  unshallow: true,
  deepen: 1,
  remote: 'origin',
  tags: true,
  dryRun: true,
  commit: true,
  squash: true,
  ff: 'only',
  strategy: 'ort',
  strategyOption: 'ours',
  compactSummary: true,
  cleanup: 'strip',
  verifySignatures: true,
  allowUnrelatedHistories: true,
  gpgSign: true,
  autostash: true,
  signoff: true,
  branch: withOptions('main', { remote: 'origin' }),
  refspec: withOptions(['main', 'next'], { remote: 'origin' }),
  force: true,
  rebase: true,
  shallowSince: '2020-01-01',
  shallowExclude: 'main',
  ipv4: true,
  ipv6: true,
  prune: true,
  setUpstream: true,
  append: true,
  updateShallow: true,
  onProgress: skip('a progress callback, not a Git option'),
  noStat: true,
  refmap: withOptions('', { remote: 'origin', branch: 'main' }),
  showForcedUpdates: true,
  serverOption: 'a=1',
  negotiationTip: 'HEAD',
} satisfies Samples<PullOpts>;

export const PUSH = {
  all: true,
  mirror: true,
  recurseSubmodules: 'on-demand',
  verbose: true,
  quiet: true,
  progress: true,
  remote: 'origin',
  refspec: withOptions('main', { remote: 'origin' }),
  tags: true,
  branches: true,
  deleteRefs: withOptions(true, { remote: 'origin', refspec: 'topic' }),
  pushOption: 'ci.skip',
  dryRun: true,
  porcelain: true,
  noVerify: true,
  force: true,
  signed: true,
  ipv4: true,
  ipv6: true,
  prune: true,
  setUpstream: true,
  atomic: true,
  forceWithLease: true,
  repo: 'origin',
  forceIfIncludes: true,
  thin: false,
  followTags: true,
} satisfies Samples<PushOpts>;

export const MERGE = {
  message: 'message',
  abort: true,
  verbose: true,
  log: true,
  stat: true,
  quiet: true,
  progress: true,
  squash: true,
  continue: true,
  quit: true,
  ff: 'only',
  noCommit: true,
  strategy: 'ort',
  strategyOption: 'ours',
  noVerify: true,
  noDiffstat: true,
  compactSummary: true,
  cleanup: 'strip',
  rerereAutoupdate: true,
  verifySignatures: true,
  allowUnrelatedHistories: true,
  gpgSign: true,
  autostash: true,
  overwriteIgnore: false,
  signoff: true,
  intoName: 'main',
  file: 'MERGE_MSG.txt',
} satisfies Samples<MergeOpts>;

export const REBASE = {
  abort: true,
  verbose: true,
  skip: true,
  quiet: true,
  continue: true,
  strategy: 'ort',
  strategyOption: 'ours',
  noVerify: true,
  rerereAutoupdate: true,
  gpgSign: true,
  autostash: true,
  signoff: true,
  whitespace: 'fix',
  empty: 'keep',
  upstream: 'main',
  onto: 'main',
  rebaseMerges: true,
  keepBase: true,
  committerDateIsAuthorDate: true,
  resetAuthorDate: true,
  ignoreWhitespace: true,
  forceRebase: true,
  noFf: true,
  apply: true,
  autosquash: true,
  updateRefs: true,
  exec: 'true',
  forkPoint: true,
  root: true,
  rescheduleFailedExec: true,
  reapplyCherryPicks: true,
  quit: true,
  trailer: ['Reviewed-by: A U Thor <a@example.com>', 'Ack'],
} satisfies Samples<RebaseOpts>;

export const RESET = {
  intentToAdd: true,
  mode: 'soft',
  pathspecFromFile: 'paths.txt',
  paths: ['file.txt'],
  recurseSubmodules: true,
  quiet: true,
  noRefresh: true,
  pathspecFileNul: withOptions(true, { pathspecFromFile: 'paths.txt' }),
} satisfies Samples<ResetOpts>;

export const STASH_PUSH = {
  staged: true,
  includeUntracked: true,
  all: true,
  pathspecFromFile: 'paths.txt',
  paths: ['file.txt'],
  message: 'message',
  quiet: true,
  keepIndex: true,
  pathspecFileNul: withOptions(true, { pathspecFromFile: 'paths.txt' }),
} satisfies Samples<StashPushOpts>;

export const STASH_APPLY = {
  index: 1,
  reinstateIndex: true,
} satisfies Samples<StashApplyOpts>;

export const STASH_SHOW = {
  index: 1,
  includeUntracked: true,
  onlyUntracked: true,
  findRenames: 50,
} satisfies Samples<StashShowOpts>;

export const STASH_BRANCH = { index: 1 } satisfies Samples<StashBranchOpts>;

export const STASH_CREATE = { message: 'message' } satisfies Samples<StashCreateOpts>;

export const STASH_STORE = { message: 'message' } satisfies Samples<StashStoreOpts>;

export const STASH_APPLY_WITH_LABELS = {
  ...STASH_APPLY,
  labelOurs: 'ours',
  labelTheirs: 'theirs',
  labelBase: 'base',
} satisfies Samples<StashApplyOpts & StashApplyLabelOpts>;

export const LS_FILES = {
  cached: true,
  deleted: true,
  modified: true,
  others: true,
  ignored: withOptions(true, { others: true, excludeStandard: true }),
  killed: true,
  unmerged: true,
  stage: true,
  tags: true,
  eol: true,
  directory: withOptions(true, { others: true }),
  noEmptyDirectory: withOptions(true, { others: true, directory: true }),
  exclude: withOptions(['*.log'], { others: true }),
  excludeFrom: withOptions('.gitignore', { others: true }),
  excludeStandard: withOptions(true, { others: true }),
  errorUnmatch: withOptions(true, { paths: ['file.txt'] }),
  withTree: 'HEAD',
  recurseSubmodules: true,
  deduplicate: true,
  sparse: true,
  paths: ['file.txt'],
} satisfies Samples<LsFilesOpts>;

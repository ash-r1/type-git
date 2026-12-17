import type { GitCommandArgument } from '../../src/commands/types.js';
import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'lfs version', []);
command(git, 'lfs pointer', [['--file', 'file.bin']]);
command(git, 'lfs pointer', [['--check'], ['--stdin']], { stdin: 'pointer' });
command(git, 'lfs checkout', [['--ours'], ['--to', 'out'], { operand: 'file' }]);
command(git, 'lfs checkout', [['--ours'], ['--ours', false]]);
command(git, 'lfs checkout', [['--ours'], ['--ours', false], ['--theirs'], ['--to', 'out'], { operand: 'file' }]);
command(git, 'lfs migrate info', [['--pointers', 'ignored earlier'], ['--pointers', 'ignore']]);
command(git, 'lfs status', [['--porcelain']]);
command(git, 'lfs checkout', [['--ours'], ['--theirs'], ['--help']]);
// @ts-expect-error unknown command name
command(git, 'lfs unknown-command', []);
// @ts-expect-error unknown option
command(git, 'lfs checkout', [['--include', '*.bin']]);
// @ts-expect-error missing value
command(git, 'lfs pointer', [['--file']]);
// @ts-expect-error numeric option requires a number
command(git, 'lfs locks', [['--limit', 'one']]);
// @ts-expect-error conflict stages cannot both be selected
command(git, 'lfs checkout', [['--ours'], ['--theirs'], ['--to', 'out'], { operand: 'file' }]);
// @ts-expect-error conflict stage requires a destination
command(git, 'lfs checkout', [['--ours']]);
// @ts-expect-error destination requires a stage
command(git, 'lfs checkout', [['--to', 'out']]);
// @ts-expect-error check cannot take pointer comparison input
command(git, 'lfs pointer', [['--check'], ['--pointer', 'pointer']]);
// @ts-expect-error prune verification modes conflict
command(git, 'lfs prune', [['--verify-remote'], ['--no-verify-remote']]);
// @ts-expect-error fetch json and prune conflict
command(git, 'lfs fetch', [['--json'], ['--prune']]);
// @ts-expect-error config scopes are exclusive
command(git, 'lfs install', [['--local'], ['--system']]);
// @ts-expect-error unknown behavior
command(git, 'lfs prune', [['--when-unverified', 'ignore']]);
// @ts-expect-error cobra may select the hooks subcommand from any hooks word
command(git, 'lfs install', [['--help'], ['--'], { operand: 'hooks' }]);
// @ts-expect-error a short option value after --help can name a subcommand too
command(git, 'lfs migrate', [['--help'], ['-I', 'export']]);
// @ts-expect-error a subcommand name after -h and -- still selects the subcommand
command(git, 'lfs ext', [['-h'], ['--'], { operand: 'list' }]);
command(git, 'lfs install', [['--'], { operand: '' }]);
// @ts-expect-error git rev-parse would read a dash-prefixed reference as an option
command(git, 'lfs fetch', [['--'], { operand: 'origin' }, { operand: '--all' }]);
// @ts-expect-error an object ID with ../ names a file outside the LFS object store
command(git, 'lfs push', [['--object-id'], { operand: 'origin' }, { operand: '../../../secret' }]);
command(git, 'lfs push', [
  ['--object-id'],
  { operand: 'origin' },
  { operand: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
]);
command(git, 'lfs push', [{ operand: 'origin' }, { operand: 'main' }]);
command(git, 'lfs migrate', [['--help'], ['-I', '*.bin']]);
export const dynamic: GitCommandArgument<'lfs pointer'>[] = [['--file', 'file.bin']];
command(git, 'lfs pointer', dynamic);

// @ts-expect-error conflict checkout needs exactly one operand
command(git, 'lfs checkout', [['--ours'], ['--to', 'out']]);
// @ts-expect-error conflict checkout cannot take multiple operands
command(git, 'lfs checkout', [['--ours'], ['--to', 'out'], { operand: 'a' }, { operand: 'b' }]);
// @ts-expect-error post-checkout hook requires three operands
command(git, 'lfs post-checkout', [{ operand: 'old' }, { operand: 'new' }]);
command(git, 'lfs post-checkout', [{ operand: 'old' }, { operand: 'new' }, { operand: '1' }]);
// @ts-expect-error stdin fetch does not take command-line refs after the remote
command(git, 'lfs fetch', [['--stdin'], { operand: 'origin' }, { operand: 'main' }]);
// @ts-expect-error ordinary push requires a ref without --all or --stdin
command(git, 'lfs push', [{ operand: 'origin' }]);
command(git, 'lfs push', [['--all'], { operand: 'origin' }]);
command(git, 'lfs push', [['--stdin'], { operand: 'origin' }]);
// @ts-expect-error unknown completion shell
command(git, 'lfs completion', [{ operand: 'powershell' }]);
command(git, 'lfs completion', [{ operand: 'bash' }]);

// Native parse-options flags use explicit negated spellings, never --flag=false.
command(git, 'hash-object', []);
command(git, 'hash-object', [['--stdin']], { stdin: 'hello' });
command(git, 'hash-object', [['--stdin'], ['--no-stdin'], ['--stdin']]);
command(git, 'hash-object', [['--path', 'file'], ['--no-path'], ['--no-filters']]);
command(git, 'hash-object', [['--no-filters'], ['--filters'], ['--path', 'file']]);
// @ts-expect-error Git rejects repeated stdin object requests.
command(git, 'hash-object', [['--stdin'], ['--stdin']]);
// @ts-expect-error Stdin paths and explicit files cannot be combined.
command(git, 'hash-object', [['--stdin-paths'], { operand: 'file' }]);
// @ts-expect-error Attribute paths require filters.
command(git, 'hash-object', [['--path', 'file'], ['--no-filters']]);
// @ts-expect-error Native Git flags do not accept Cobra boolean values.
command(git, 'hash-object', [['--stdin', false]]);
// @ts-expect-error Options cannot follow an explicit end-of-options marker.
command(git, 'hash-object', [['--'], ['--stdin']]);

command(git, 'remote add', [['--mirror'], { operand: 'origin' }, { operand: '.' }]);
command(git, 'remote add', [['--mirror', 'push'], ['--track', ''], ['--no-track'], { operand: 'origin' }, { operand: '.' }]);
command(git, 'remote show', [['-v'], ['-n'], { operand: 'origin' }]);
command(git, 'remote set-head', [['--auto'], { operand: 'origin' }]);
command(git, 'add', [['--all'], ['--ignore-removal'], ['--update']]);
command(git, 'add', [['--interactive'], ['--chmod', 'ignored']]);
command(git, 'add', [['--unified', -1]]);
command(git, 'rm', [['--pathspec-from-file', '-']], { stdin: 'file' });
command(git, 'mv', [{ operand: 'old' }, { operand: 'new' }]);
// @ts-expect-error Two operands are required.
command(git, 'remote add', [{ operand: 'origin' }]);
// @ts-expect-error An empty track value is still an entry for native Git.
command(git, 'remote add', [['--mirror', 'push'], ['--track', ''], { operand: 'origin' }, { operand: '.' }]);
// @ts-expect-error Automatic and explicit remote head modes differ in arity.
command(git, 'remote set-head', [['--auto'], { operand: 'origin' }, { operand: 'main' }]);
// @ts-expect-error Independent all and update flags conflict in noninteractive mode.
command(git, 'add', [['--all'], ['--update']]);
// @ts-expect-error An executable mode is validated outside interactive mode.
command(git, 'add', [['--chmod', 'invalid']]);
// @ts-expect-error A pathspec file replaces explicit paths.
command(git, 'rm', [['--pathspec-from-file', '-'], { operand: 'file' }]);
// @ts-expect-error Missing destination.
command(git, 'mv', [{ operand: 'old' }]);
// @ts-expect-error Ignored-only and all-untracked modes conflict.
command(git, 'clean', [['-x'], ['-X']]);

command(git, 'status', [['--long'], ['--short'], ['-z']]);
command(git, 'status', [['--porcelain', 'v2'], ['-u']]);
command(git, 'commit', [['--file', ''], ['-m', 'message'], ['--allow-empty']]);
command(git, 'commit', [['--fixup', 'HEAD'], ['-m', 'extra']]);
command(git, 'clone', [['--filter', 'blob:none'], ['--recurse-submodules'], ['--also-filter-submodules'], { operand: '.' }]);
command(git, 'clone', [['--mirror'], ['--no-mirror'], ['--separate-git-dir', 'gitdir'], { operand: '.' }]);
command(git, 'worktree list', [['--porcelain'], ['-z']]);
command(git, 'worktree list', [['--verbose'], ['--no-verbose'], ['--porcelain']]);
command(git, 'worktree add', [['--orphan'], ['-b', 'empty'], { operand: 'dir' }]);
// @ts-expect-error Last output mode is long, incompatible with NUL.
command(git, 'status', [['--short'], ['--long'], ['-z']]);
// @ts-expect-error Porcelain callback rejects bad values immediately, even when overwritten.
command(git, 'status', [['--porcelain', 'invalid'], ['--porcelain', '2']]);
// @ts-expect-error Matching ignored files needs untracked output.
command(git, 'status', [['--ignored', 'matching'], ['--untracked-files', 'no']]);
// @ts-expect-error Empty -m still counts as a literal message.
command(git, 'commit', [['--fixup', 'amend:HEAD'], ['-m', '']]);
// @ts-expect-error With a fixup, --amend reuses no message for --reset-author.
command(git, 'commit', [['--reset-author'], ['--amend'], ['--fixup', 'HEAD']]);
command(git, 'commit', [['--reset-author'], ['--amend']]);
command(git, 'commit', [['--reset-author'], ['--amend'], ['--fixup', 'HEAD'], ['--no-fixup']]);
// @ts-expect-error A letters-only --fixup prefix before ':' must be amend or reword.
command(git, 'commit', [['--fixup', 'x:HEAD']]);
// @ts-expect-error Suboption names are case-sensitive.
command(git, 'commit', [['--fixup', 'Amend:HEAD']]);
// Any other text before ':' (digits, a path) is part of the commit name.
command(git, 'commit', [['--fixup', 'HEAD~1:file']]);
command(git, 'commit', [['--fixup', ':/subject']]);
command(git, 'commit', [['--fixup', 'v1:HEAD']]);
// @ts-expect-error An --author containing '>' must have a '<' before it.
command(git, 'commit', [['--author', 'x>']]);
// @ts-expect-error The name before '<' cannot be empty.
command(git, 'commit', [['--author', ' <a@example.test>']]);
// @ts-expect-error A name of characters that ident.c strips is refused.
command(git, 'commit', [['--author', ',;: <a@example.test>']]);
command(git, 'commit', [['--author', 'A <a@example.test>']]);
// Without '>' the value names an existing author; dry runs never reach the check.
command(git, 'commit', [['--author', 'nickname']]);
command(git, 'commit', [['--author', 'x>'], ['--dry-run']]);
// @ts-expect-error Git 2.32+ refuses --only --amend with a plain fixup and no paths.
command(git, 'commit', [['--only'], ['--amend'], ['--fixup', 'HEAD']]);
command(git, 'commit', [['--only'], ['--amend'], ['--fixup', 'amend:HEAD']]);
command(git, 'commit', [['--only'], ['--amend'], ['--fixup', 'HEAD'], ['--allow-empty']]);
// @ts-expect-error Reword fixup forbids content selection.
command(git, 'commit', [['--fixup', 'reword:HEAD'], ['--only']]);
// @ts-expect-error parse_pathspec rejects an empty status pathspec.
command(git, 'status', [{ operand: '' }]);
// @ts-expect-error Every status operand is a pathspec, including those after the end marker.
command(git, 'status', [['--short'], ['--'], { operand: 'file' }, { operand: '' }]);
// Help exits before the status pathspec is parsed.
command(git, 'status', [['-h'], ['--'], { operand: '' }]);
// @ts-expect-error parse_pathspec rejects an empty commit pathspec, even in a dry run.
command(git, 'commit', [['--dry-run'], ['--'], { operand: '' }]);
command(git, 'commit', [['-h'], { operand: '' }]);
// @ts-expect-error Only mode without paths needs --allow-empty or --amend.
command(git, 'commit', [['-m', 'message'], ['--only']]);
// @ts-expect-error The last --no-allow-empty removes the exemption.
command(git, 'commit', [['-m', 'message'], ['--only'], ['--allow-empty'], ['--no-allow-empty']]);
command(git, 'commit', [['-m', 'message'], ['--only'], ['--allow-empty']]);
command(git, 'commit', [['-m', 'message'], ['--only'], ['--amend']]);
command(git, 'commit', [['-m', 'message'], ['--only'], { operand: 'file' }]);
command(git, 'commit', [['-m', 'message'], ['--only'], ['--pathspec-from-file', 'paths']]);
// @ts-expect-error A plain fixup without --amend or --allow-empty needs paths.
command(git, 'commit', [['--only'], ['--fixup', 'HEAD']]);
command(git, 'commit', [['--only'], ['--amend'], ['--fixup', 'HEAD'], ['--no-fixup']]);
command(git, 'commit', [['--only'], ['--fixup', 'amend:HEAD']]);
command(git, 'commit', [['--only'], ['--fixup', 'HEAD'], ['--allow-empty']]);
// @ts-expect-error Explicit revision cannot be combined with a selected branch.
command(git, 'clone', [['--revision', 'HEAD'], ['--branch', 'main'], { operand: '.' }]);
// @ts-expect-error Bundle URI and shallow history options conflict.
command(git, 'clone', [['--bundle-uri', 'file'], ['--depth', '1'], { operand: '.' }]);
// @ts-expect-error Orphan worktree also rejects explicitly disabled tracking.
command(git, 'worktree add', [['--orphan'], ['--no-track'], { operand: 'dir' }]);
// @ts-expect-error Verbose porcelain is rejected by Git.
command(git, 'worktree list', [['--porcelain'], ['--verbose']]);

command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', 'no']]);
command(git, 'fetch', [['--negotiate-only'], ['--recurse-submodules', 'OFF']]);
command(git, 'fetch', [['--multiple'], { operand: 'origin' }, { operand: 'backup' }]);
command(git, 'push', [['--branches'], ['--no-all'], ['--tags']]);
command(git, 'clone', [['--filter', 'blob:none'], ['--recursive', ''], ['--also-filter-submodules'], { operand: '.' }]);
// @ts-expect-error Explicit recursive fetch is incompatible with porcelain.
command(git, 'fetch', [['--porcelain'], ['--recurse-submodules']]);
// @ts-expect-error Negotiate only cannot recurse on demand.
command(git, 'fetch', [['--negotiate-only'], ['--recurse-submodules', 'on-demand']]);
// @ts-expect-error All repositories mode cannot include a positional remote.
command(git, 'fetch', [['--all'], { operand: 'origin' }]);
// @ts-expect-error Delete requires both positional remote and refs, even with --repo.
command(git, 'push', [['--delete'], ['--repo', 'origin'], { operand: 'branch' }]);
// @ts-expect-error Branches is an alias for all and conflicts with tags.
command(git, 'push', [['--branches'], ['--tags']]);
// @ts-expect-error Negating recursion clears all previously accumulated pathspecs.
command(git, 'clone', [['--recursive'], ['--no-recursive'], ['--filter', 'blob:none'], ['--also-filter-submodules'], { operand: '.' }]);

// Branch bit flags accumulate inside each action group; the groups are exclusive.
command(git, 'branch', [['-d'], ['-D'], { operand: 'old' }]);
command(git, 'branch', [['-d'], ['--no-delete'], ['--list']]);
command(git, 'branch', [['--show-current'], { operand: 'ignored' }, { operand: 'also-ignored' }]);
command(git, 'branch', [['-a'], ['-r'], ['-D'], { operand: 'origin/old' }]);
// @ts-expect-error -D retains its own bit even after --no-delete.
command(git, 'branch', [['-D'], ['--no-delete'], ['--list']]);
// @ts-expect-error Filters implicitly select list mode.
command(git, 'branch', [['--contains', 'HEAD'], ['--no-list'], ['-D'], { operand: 'old' }]);
// @ts-expect-error Copy and rename are separate actions.
command(git, 'branch', [['-M'], ['-C'], { operand: 'new' }]);
// @ts-expect-error Combined scope cannot delete branches.
command(git, 'branch', [['-r'], ['-a'], ['-D'], { operand: 'old' }]);
// @ts-expect-error Explicitly enabled columns conflict with verbose listing.
command(git, 'branch', [['-v'], ['--column']]);
// @ts-expect-error A layout word alone also enables columns.
command(git, 'branch', [['--column', 'row'], ['--verbose']]);
command(git, 'branch', [['-v'], ['--column', 'never']]);
command(git, 'branch', [['-v'], ['--no-verbose'], ['--column']]);
// Auto columns depend on the terminal and are left to native Git.
command(git, 'branch', [['-v'], ['--column', 'auto']]);
// @ts-expect-error Tracking callback rejects invalid values even if overwritten.
command(git, 'branch', [['--track', 'bad'], ['--track', 'direct'], { operand: 'new' }]);
// @ts-expect-error check_refname_format refuses '..' in a new branch name.
command(git, 'branch', [{ operand: 'a..b' }]);
// @ts-expect-error A new branch name cannot be HEAD.
command(git, 'branch', [{ operand: 'HEAD' }, { operand: 'main' }]);
// @ts-expect-error A component cannot end with .lock.
command(git, 'branch', [['-m'], { operand: 'old' }, { operand: 'new.lock' }]);
// @ts-expect-error A sole rename operand is the new name.
command(git, 'branch', [['-M'], { operand: 'a b' }]);
// @ts-expect-error A copy target cannot end with '/'.
command(git, 'branch', [['-c'], ['--'], { operand: 'x/' }]);
// @ts-expect-error An '@{' that Git cannot interpret stays in the name.
command(git, 'branch', [{ operand: 'a@{b' }]);
// @ts-expect-error @{-0} is not a prior checkout.
command(git, 'branch', [{ operand: '@{-0}' }]);
command(git, 'branch', [{ operand: '@{-1}' }]);
// @ts-expect-error The text after a rewritten @{-N} or mark is appended literally.
command(git, 'branch', [{ operand: '@{-1}..' }]);
// @ts-expect-error A ':' before a mark stops the rewrite and is forbidden anyway.
command(git, 'branch', [{ operand: 'a:b@{u}' }]);
// @ts-expect-error The second @{u} stays in the name.
command(git, 'branch', [{ operand: 'topic@{u}@{x' }]);
command(git, 'branch', [{ operand: '@{-1}x' }]);
command(git, 'branch', [{ operand: 'topic@{u}x' }]);
command(git, 'branch', [{ operand: '@{-1}x@{U}' }]);
// The rewritten tail keeps its case: only '.lock' is refused.
command(git, 'branch', [{ operand: '@{-1}.LOCK' }]);
command(git, 'branch', [{ operand: 'topic@{Push}.LOCK' }]);
// @ts-expect-error A '.lock' tail is refused after any rewrite.
command(git, 'branch', [{ operand: 'topic@{PUSH}x.lock' }]);
command(git, 'branch', [{ operand: 'topic@{U}' }]);
command(git, 'branch', [{ operand: 'x/HEAD' }, { operand: 'a..b' }]);
command(git, 'branch', [['-m'], { operand: 'a..b' }, { operand: 'fixed' }]);
command(git, 'branch', [['-d'], { operand: 'a..b' }]);
command(git, 'branch', [{ operand: '@' }]);
command(git, 'switch', [['--create', 'new']]);
command(git, 'switch', [['--detach']]);
command(git, 'switch', [['--conflict', 'diff3'], ['--no-conflict'], ['--force'], { operand: 'main' }]);
// @ts-expect-error Conflict enables merge, which conflicts with discard-changes.
command(git, 'switch', [['--discard-changes'], ['--conflict', 'diff3'], { operand: 'main' }]);
// @ts-expect-error --no-conflict does not cancel explicitly requested --merge.
command(git, 'switch', [['--merge'], ['--conflict', 'diff3'], ['--no-conflict'], ['--force'], { operand: 'main' }]);
// @ts-expect-error Orphan switch rejects a start point.
command(git, 'switch', [['--orphan', 'empty'], { operand: 'HEAD' }]);
// @ts-expect-error Orphan also rejects --no-track.
command(git, 'switch', [['--orphan', 'empty'], ['--no-track']]);
command(git, 'restore', [['--ours'], ['--theirs'], { operand: 'file' }]);
command(git, 'restore', [['--staged'], ['--worktree'], { operand: 'file' }]);
command(git, 'restore', [['--no-staged'], ['--worktree'], { operand: 'file' }]);
// @ts-expect-error Explicit no-staged suppresses the implicit worktree destination.
command(git, 'restore', [['--no-staged'], { operand: 'file' }]);
// @ts-expect-error Stage selection cannot restore from a tree.
command(git, 'restore', [['--source', 'HEAD'], ['--ours'], { operand: 'file' }]);
// @ts-expect-error Conflict callback reenables a previously disabled merge.
command(git, 'restore', [['--no-merge'], ['--conflict', 'diff3'], ['--staged'], { operand: 'file' }]);
// @ts-expect-error An empty switch target is never a valid reference.
command(git, 'switch', [['--'], { operand: '' }]);
// @ts-expect-error An empty new branch name fails the branch-name check.
command(git, 'switch', [['-c', ''], { operand: 'main' }]);
// @ts-expect-error The same check applies to orphan branches.
command(git, 'switch', [['--orphan', '']]);
// Help exits before either check.
command(git, 'switch', [['-c', ''], ['-h']]);
command(git, 'switch', [['-c', 'topic'], { operand: 'main' }]);
// @ts-expect-error parse_pathspec rejects an empty restore pathspec.
command(git, 'restore', [['--'], { operand: '' }]);
// @ts-expect-error Every restore operand is a pathspec, including later ones.
command(git, 'restore', [['--staged'], { operand: 'file' }, { operand: '' }]);
// Help exits before the pathspec is parsed.
command(git, 'restore', [['-h'], ['--'], { operand: '' }]);
// @ts-expect-error Explicit overlay is incompatible with patch mode.
command(git, 'checkout', [['--patch'], ['--overlay'], { operand: 'file' }]);
command(git, 'checkout', [['--patch'], ['--no-overlay'], { operand: 'file' }]);

command(git, 'reset', [['--hard'], ['--mixed'], ['--intent-to-add'], ['--'], { operand: 'file' }]);
// @ts-expect-error Last reset mode is hard and cannot update explicit paths.
command(git, 'reset', [['--mixed'], ['--hard'], ['--'], { operand: 'file' }]);
// @ts-expect-error Even mixed is an explicit mode, forbidden with patch.
command(git, 'reset', [['--mixed'], ['--patch']]);
// Reset recognizes -- only at retained index 0 or 1; this later marker is a path.
command(git, 'reset', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--'], { operand: 'file' }]);
// @ts-expect-error A late marker cannot remove paths from a hard reset.
command(git, 'reset', [['--hard'], { operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty reset path is not a valid pathspec.
command(git, 'reset', [['--'], { operand: '' }]);
// @ts-expect-error An empty reset word is never a revision, even before a separator.
command(git, 'reset', [{ operand: '' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty single reset word is ambiguous whatever the repository holds.
command(git, 'reset', [{ operand: '' }]);
command(git, 'reset', [{ operand: 'HEAD' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty merge operand never resolves to a commit.
command(git, 'merge', [{ operand: '' }]);
// @ts-expect-error An empty merge operand is refused even beside a valid one.
command(git, 'merge', [{ operand: 'topic' }, { operand: '' }]);
command(git, 'merge', [['--no-ff'], { operand: 'topic' }]);
// @ts-expect-error Explicit path mode cannot create a branch.
command(git, 'checkout', [['-b', 'new'], ['--'], { operand: 'file' }]);
command(git, 'tag', [['--list'], ['--list']]);
command(git, 'tag', [['--delete'], { operand: 'old' }]);
command(git, 'tag', [['--list'], ['-n', 2]]);
command(git, 'tag', [['--file', ''], ['--message', 'message'], { operand: 'tag' }]);
// @ts-expect-error Git CMDMODE rejects a change immediately, even if the first mode is repeated later.
command(git, 'tag', [['--list'], ['--delete'], ['--list']]);
// @ts-expect-error CMDMODE options do not support negation.
command(git, 'tag', [['--list'], ['--no-list']]);
// @ts-expect-error Creation options cannot accompany implicit listing.
command(git, 'tag', [['--contains', 'HEAD'], ['--annotate'], { operand: 'pattern' }]);
command(git, 'stash push', [['--all'], ['--no-include-untracked'], ['--staged']]);
command(git, 'stash save', [{ operand: 'multiple' }, { operand: 'message' }, { operand: 'words' }]);
command(git, 'stash export', [['--print']]);
// @ts-expect-error Export requires exactly one output mode.
command(git, 'stash export', []);
// @ts-expect-error Export output modes conflict.
command(git, 'stash export', [['--print'], ['--to-ref', 'refs/stashes/export']]);
// @ts-expect-error Last untracked mode is enabled and conflicts with staged.
command(git, 'stash push', [['--no-include-untracked'], ['--all'], ['--staged']]);
// @ts-expect-error Store requires one commit.
command(git, 'stash store', []);
// @ts-expect-error Import requires exactly one commit.
command(git, 'stash import', [{ operand: 'a' }, { operand: 'b' }]);

command(git, 'config set', [{ operand: 'test.value' }, { operand: '--literal' }]);
command(git, 'config get', [['--type', 'int'], ['--int'], { operand: 'test.value' }]);
command(git, 'config get', [['--int'], ['--no-type'], ['--bool'], { operand: 'test.value' }]);
// @ts-expect-error Type callbacks reject an immediate change between nonempty types.
command(git, 'config get', [['--int'], ['--bool'], ['--int'], { operand: 'test.value' }]);
// @ts-expect-error Options are not parsed after the first config operand.
command(git, 'config get', [{ operand: 'test.value' }, ['--all']]);
// @ts-expect-error A separator after an operand would be another config value.
command(git, 'config set', [{ operand: 'test.value' }, ['--'], { operand: 'text' }]);
// @ts-expect-error Explicit sources are mutually exclusive.
command(git, 'config list', [['--global'], ['--local']]);
// @ts-expect-error Empty patterns are still specified patterns.
command(git, 'config set', [['--append'], ['--value', ''], { operand: 'test.value' }, { operand: 'x' }]);
// @ts-expect-error Fixed-value matching requires a pattern.
command(git, 'config unset', [['--fixed-value'], { operand: 'test.value' }]);
command(git, 'notes add', [['--ref', 'custom'], ['-m', 'one'], ['-F', 'file']]);
command(git, 'notes copy', [{ operand: 'HEAD~1' }]);
// @ts-expect-error --ref expands to refs/notes/, which is not a valid ref name.
command(git, 'notes add', [['--ref', ''], ['-m', 'one']]);
command(git, 'notes get-ref', [['--ref', '']]);
// @ts-expect-error Git can never open an empty note file.
command(git, 'notes add', [['-F', '']]);
// @ts-expect-error An empty object name never resolves.
command(git, 'notes show', [{ operand: '' }]);
// @ts-expect-error An empty notes ref never resolves.
command(git, 'notes merge', [{ operand: '' }]);
command(git, 'notes remove', [['--stdin'], { operand: 'HEAD' }], { stdin: 'HEAD~1\n' });
// @ts-expect-error Copy reads all objects from stdin when selected.
command(git, 'notes copy', [['--stdin'], { operand: 'HEAD' }]);
// @ts-expect-error Explicit strategy selects merge, not continuation.
command(git, 'notes merge', [['--commit'], ['--strategy', 'ours']]);
// @ts-expect-error Merge needs one ref in normal mode.
command(git, 'notes merge', []);
command(git, 'stash create', [{ operand: '--help' }, { operand: '--' }]);
// @ts-expect-error Stash create does not parse options or a separator.
command(git, 'stash create', [['--']]);
// @ts-expect-error parse_pathspec rejects an empty stash pathspec after option parsing.
command(git, 'stash push', [['--'], { operand: '' }]);
// @ts-expect-error Assumed push applies the same pathspec check.
command(git, 'stash', [['--'], { operand: '' }]);
// Help exits before the pathspec is parsed.
command(git, 'stash push', [['-h'], ['--'], { operand: '' }]);
command(git, 'stash push', [['--'], { operand: 'path' }]);
// @ts-expect-error An empty stash reference expands to refs/stash@{}, which never resolves.
command(git, 'stash apply', [{ operand: '' }]);
// @ts-expect-error Drop resolves the same empty reference.
command(git, 'stash drop', [{ operand: '' }]);
// @ts-expect-error Pop resolves the same empty reference, with or without --index.
command(git, 'stash pop', [['--index'], { operand: '' }]);
// @ts-expect-error Root dispatch reaches the same child check.
command(git, 'stash', [{ operand: 'apply' }, { operand: '' }]);
// Help exits before the reference is resolved.
command(git, 'stash apply', [{ operand: '' }, ['-h']]);
command(git, 'stash apply', [{ operand: '0' }]);
// @ts-expect-error The explicit expansion of an empty reference is refused the same way.
command(git, 'stash apply', [{ operand: 'refs/stash@{}' }]);
// @ts-expect-error Show resolves the same explicit expansion.
command(git, 'stash show', [{ operand: 'refs/stash@{}' }]);
// @ts-expect-error The reference is resolved before a later completion helper exits.
command(git, 'stash show', [{ operand: 'refs/stash@{}' }, ['--git-completion-helper']]);
// @ts-expect-error The empty reference is resolved before the completion helper too.
command(git, 'stash show', [['--git-completion-helper'], { operand: '' }]);
// @ts-expect-error So is the stash revision count.
command(git, 'stash show', [{ operand: '0' }, { operand: '1' }, ['--git-completion-helper']]);
command(git, 'stash show', [{ operand: 'stash@{0}' }, ['--git-completion-helper']]);
command(git, 'stash show', [{ operand: 'refs/stash@{}' }, ['-h']]);
// @ts-expect-error The explicit expansion is never a stash reference for stash branch.
command(git, 'stash branch', [{ operand: 'topic' }, { operand: 'refs/stash@{}' }]);
// @ts-expect-error Export cannot find refs/stash@{} as a stash entry.
command(git, 'stash export', [['--print'], { operand: 'refs/stash@{}' }]);
command(git, 'stash apply', [{ operand: 'stash@{0}' }]);
// @ts-expect-error An empty branch name fails checkout -b.
command(git, 'stash branch', [{ operand: '' }]);
// @ts-expect-error An empty stash reference after the branch name never resolves.
command(git, 'stash branch', [{ operand: 'topic' }, { operand: '' }]);
command(git, 'stash branch', [{ operand: 'topic' }, { operand: '0' }]);
// @ts-expect-error An empty commit name never resolves, even with --quiet.
command(git, 'stash store', [['-q'], { operand: '' }]);
// @ts-expect-error An empty revision is never a valid exported stash.
command(git, 'stash import', [{ operand: '' }]);
// @ts-expect-error An empty stash entry cannot be found for export.
command(git, 'stash export', [['--print'], { operand: '0' }, { operand: '' }]);
command(git, 'stash export', [['--print'], { operand: '0' }]);
// @ts-expect-error checkout -b refuses a branch name that fails check_branch_ref.
command(git, 'stash branch', [{ operand: 'a..b' }]);
// @ts-expect-error HEAD is never a valid new branch name.
command(git, 'stash branch', [{ operand: 'HEAD' }, { operand: '0' }]);
command(git, 'stash branch', [{ operand: 'topic/name' }]);
// @ts-expect-error refs_update_ref refuses a --to-ref that fails check_refname_format.
command(git, 'stash export', [['--to-ref', 'a..b']]);
// @ts-expect-error An empty --to-ref is not a ref name.
command(git, 'stash export', [['--to-ref', '']]);
// @ts-expect-error The pseudoref FETCH_HEAD cannot be updated.
command(git, 'stash export', [['--to-ref', 'FETCH_HEAD']]);
command(git, 'stash export', [['--to-ref', 'HEAD']]);
command(git, 'stash export', [['--to-ref', 'out'], { operand: '0' }]);
// The last --to-ref is cleared by --no-to-ref before --print is chosen.
command(git, 'stash export', [['--to-ref', 'a..b'], ['--no-to-ref'], ['--print']]);
// @ts-expect-error parse_pathspec rejects an empty add pathspec after the final checks.
command(git, 'add', [['--'], { operand: '' }]);
// @ts-expect-error Interactive add parses the same pathspec, even after edit mode.
command(git, 'add', [['-e'], ['-i'], { operand: '' }]);
// Final edit mode passes operands to revision parsing, which stays delegated.
command(git, 'add', [['-e'], { operand: '' }]);
command(git, 'add', [['-h'], { operand: '' }]);

command(git, 'log', [['--default', 'HEAD'], ['--format', '%s']]);
command(git, 'log', [['--graph'], ['--reverse'], ['--reverse']]);
command(git, 'log', [['--max-count', -1], ['--max-count-oldest', 1]]);
command(git, 'log', [['--max-count-oldest', 1], ['-n', 2]]);
command(git, 'log', [['--cherry-pick'], ['--cherry']]);
command(git, 'diff', [['--name-only'], ['-s']]);
command(git, 'diff', [['-s'], ['--name-only'], ['-p']]);
command(git, 'diff', [['-S', 'needle'], ['--pickaxe-regex']]);
command(git, 'show', [['--combined-all-paths'], ['--dd']]);
command(git, 'diff-files', []);
command(git, 'diff-index', [{ operand: 'HEAD' }]);
command(git, 'diff-tree', [['--stdin'], ['--stdin']], { stdin: '' });
// @ts-expect-error Graph and reverse cannot coexist.
command(git, 'log', [['--graph'], ['--reverse']]);
// @ts-expect-error Reflog filters require reflog traversal.
command(git, 'log', [['--grep-reflog', 'pattern']]);
// @ts-expect-error A later reset cannot undo an immediately rejected transition.
command(git, 'log', [['--max-count-oldest', 1], ['--max-count', 1], ['--max-count-oldest', 1]]);
// @ts-expect-error A preceding finite count rejects entry into oldest mode.
command(git, 'log', [['--max-count', 1], ['--max-count-oldest', 1]]);
// @ts-expect-error --skip rejects oldest mode even for zero.
command(git, 'log', [['--max-count-oldest', 1], ['--skip', 0]]);
// @ts-expect-error --cherry sets the mark bit before --cherry-pick checks it.
command(git, 'log', [['--cherry'], ['--cherry-pick']]);
// @ts-expect-error Revision stdin cannot be requested twice.
command(git, 'log', [['--stdin'], ['--stdin']]);
// @ts-expect-error Final bitmask contains suppressed output and name-only.
command(git, 'diff', [['-s'], ['--name-only']]);
// Older native callbacks accept this overwritten empty pattern; runtime selects the executable profile.
command(git, 'diff', [['-S', ''], ['-S', 'nonempty']]);
// @ts-expect-error Pickaxe kinds conflict.
command(git, 'diff', [['-S', 'one'], ['-G', 'two']]);
// @ts-expect-error A first-parent merge diff is not combined output.
command(git, 'show', [['--dd'], ['--combined-all-paths']]);
// Older native profiles clear the filename; selected-profile validation occurs at runtime.
command(git, 'commit', [['--file', 'message'], ['--no-file'], ['--message', 'text']]);
// @ts-expect-error A retained ordinary filename conflicts with a message in every profile.
command(git, 'commit', [['--file', 'message'], ['--message', 'text']]);

command(git, 'diff --no-index', [{ operand: 'left' }, { operand: 'right' }]);
// @ts-expect-error No-index uses the diff parser without revision traversal flags.
command(git, 'diff --no-index', [['--graph'], { operand: 'left' }, { operand: 'right' }]);
// @ts-expect-error Two comparison paths are required.
command(git, 'diff --no-index', [{ operand: 'left' }]);
// @ts-expect-error A -n count also blocks oldest mode unless it is -1.
command(git, 'log', [['-n', 2], ['--max-count-oldest', 1]]);

// The inventory includes a removed spelling that Git recognizes only to reject.
command(git, 'log', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'log', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
command(git, 'show', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'show', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
command(git, 'diff', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'diff', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
command(git, 'diff-files', [['--unpacked']]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'diff-files', [['--unpacked', 'HEAD']]);
command(git, 'diff-index', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'diff-index', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
command(git, 'diff-tree', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
command(git, 'diff-tree', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);

command(git, 'reflog show', [['--grep-reflog', 'pattern']]);
command(git, 'reflog show', [['--reverse'], ['--reverse']]);
// @ts-expect-error Reflog traversal is already active before the graph option.
command(git, 'reflog show', [['--graph']]);
// @ts-expect-error Reverse conflicts with the command's implicit reflog traversal.
command(git, 'reflog show', [['--reverse']]);
command(git, 'reflog exists', [{ operand: 'HEAD' }, { operand: 'ignored extra' }]);
command(git, 'reflog expire', [['--single-worktree']]);
command(git, 'reflog expire', [['--all'], { operand: 'HEAD' }]);
command(git, 'reflog drop', []);
command(git, 'reflog drop', [{ operand: 'refs/heads/temporary' }]);
// @ts-expect-error Drop prohibits explicit refs with --all (expire does not).
command(git, 'reflog drop', [['--all'], { operand: 'HEAD' }]);
// @ts-expect-error A ref is required by exists.
command(git, 'reflog exists', []);
// @ts-expect-error List takes no operands.
command(git, 'reflog list', [{ operand: 'HEAD' }]);
const nullOid = '0000000000000000000000000000000000000000';
command(git, 'reflog write', [{ operand: 'HEAD' }, { operand: nullOid }, { operand: nullOid }, { operand: 'message' }]);
// @ts-expect-error The first 40 characters of an object ID must be hex digits.
command(git, 'reflog write', [{ operand: 'HEAD' }, { operand: 'old' }, { operand: 'new' }, { operand: 'message' }]);
// @ts-expect-error A one-level ref name that is not a root ref is refused.
command(git, 'reflog write', [{ operand: 'main' }, { operand: nullOid }, { operand: nullOid }, { operand: 'm' }]);
// @ts-expect-error A reflog entry needs a name before @{.
command(git, 'reflog delete', [{ operand: '@{0}' }]);
// @ts-expect-error Git cannot parse this expiry date.
command(git, 'reflog expire', [['--expire', 'bogus']]);
command(git, 'reflog expire', [['--expire', '2.weeks.ago']]);
// @ts-expect-error Write requires four operands.
command(git, 'reflog write', [{ operand: 'HEAD' }]);
command(git, 'stash show', [['-S', 'needle'], ['-n', 1], ['-p']]);
// @ts-expect-error Non-dash --default values become stash operands before revision parsing.
command(git, 'stash show', [['--default', 'HEAD']]);
// @ts-expect-error Only one stash operand is accepted.
command(git, 'stash show', [{ operand: 'one' }, { operand: 'two' }]);

command(git, 'log', [['--filter', 'blob:none'], ['--objects']]);
command(git, 'log', [['--filter', 'blob:none'], ['--no-filter']]);
// @ts-expect-error Active object filters require object enumeration.
command(git, 'log', [['--filter', 'blob:none']]);
command(git, 'diff', [['-s'], ['--name-only'], ['--dirstat']]);

// @ts-expect-error The explicit empty word becomes an invalid empty stash reference.
command(git, 'stash show', [['-I', ''], ['-p']]);
// @ts-expect-error The explicit empty order-file value becomes an invalid empty stash reference.
command(git, 'stash show', [['-O', ''], ['-p']]);
command(git, 'stash show', [['--ignore-matching-lines', ''], ['-p']]);

command(git, 'merge', [['--quit']]);
command(git, 'merge', [['--no-ff'], ['--ff-only'], ['--squash'], { operand: 'HEAD' }]);
command(git, 'merge', [['--squash'], ['--commit'], ['--no-commit'], { operand: 'HEAD' }]);
command(git, 'merge', [['--cleanup', 'bad'], ['--cleanup', 'strip'], { operand: 'HEAD' }]);
// @ts-expect-error A merge continuation must be the only argument, even when repeated.
command(git, 'merge', [['--quit'], ['--quit']]);
// @ts-expect-error A separator also counts as an extra argument.
command(git, 'merge', [['--quit'], ['--']]);
// @ts-expect-error Squash cannot use a final no-ff request.
command(git, 'merge', [['--squash'], ['--no-ff'], { operand: 'HEAD' }]);
// @ts-expect-error Cleanup validates its final value.
command(git, 'merge', [['--cleanup', 'bad'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--empty', 'AsK'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--empty', 'KEEP'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--interactive'], ['--merge'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--apply'], ['--keep-base'], ['--no-reapply-cherry-picks'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--reschedule-failed-exec'], { operand: 'HEAD' }]);
command(git, 'rebase', [['-C', '2'], ['--ignore-whitespace'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Backend conflicts fail immediately, before a later flag can restore the first backend.
command(git, 'rebase', [['--apply'], ['--merge'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Both forms of keep-empty imply merge immediately.
command(git, 'rebase', [['--no-keep-empty'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Reapply-cherry-picks negation still implies merge without keep-base.
command(git, 'rebase', [['--apply'], ['--no-reapply-cherry-picks'], { operand: 'HEAD' }]);
// @ts-expect-error Root has no separate upstream operand.
command(git, 'rebase', [['--root'], { operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error Implicit whitespace strategy is selected before queued apply arguments.
command(git, 'rebase', [['-C', '2'], ['--ignore-whitespace'], { operand: 'HEAD' }]);
// @ts-expect-error ASCII case folding does not accept arbitrary enum words.
command(git, 'rebase', [['--empty', 'invalid'], { operand: 'HEAD' }]);
// @ts-expect-error Unicode lookalikes are not ASCII enum variants.
command(git, 'rebase', [['--empty', 'ASK'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--trailer', 'Reviewed-by: Test'], ['--exec', 'make test'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--apply'], ['-C', '3'], ['--whitespace', 'fix'], { operand: 'HEAD' }]);
command(git, 'rebase', [['--apply'], ['--whitespace', ''], { operand: 'HEAD' }]);
// @ts-expect-error An empty trailer is refused before the rebase starts.
command(git, 'rebase', [['--trailer', ''], { operand: 'HEAD' }]);
// @ts-expect-error A trailer cannot start with its separator.
command(git, 'rebase', [['--trailer', '=value'], { operand: 'HEAD' }]);
// @ts-expect-error An exec command of only blanks is empty.
command(git, 'rebase', [['--exec', ' \t'], { operand: 'HEAD' }]);
// @ts-expect-error An exec command cannot span lines.
command(git, 'rebase', [['--exec', 'true\nfalse'], { operand: 'HEAD' }]);
// @ts-expect-error The apply context takes digits only.
command(git, 'rebase', [['--apply'], ['-C', 'x'], { operand: 'HEAD' }]);
// @ts-expect-error Whitespace takes one of apply's actions.
command(git, 'rebase', [['--apply'], ['--whitespace', 'bogus'], { operand: 'HEAD' }]);
// @ts-expect-error An empty onto never names a commit.
command(git, 'rebase', [['--onto', ''], { operand: 'HEAD' }]);
// @ts-expect-error An empty operand never names a commit.
command(git, 'rebase', [{ operand: '' }]);
command(git, 'cherry-pick', [['--quit'], ['--quit'], ['--edit']]);
command(git, 'cherry-pick', [['--quit'], ['--strategy', 'unused']]);
command(git, 'cherry-pick', [['--quit'], ['-S']]);
command(git, 'cherry-pick', [['--mainline', 4294967297], ['--no-mainline'], ['--quit']]);
command(git, 'revert', [['--quit'], ['--strategy-option', ''], ['--no-strategy-option']]);
command(git, 'revert', [['--reference'], { operand: 'HEAD' }]);
// @ts-expect-error The same C identifier denotes different extra-option tables; reference is revert-only.
command(git, 'cherry-pick', [['--reference'], { operand: 'HEAD' }]);
// @ts-expect-error Fast-forward replay is cherry-pick-only.
command(git, 'revert', [['--ff'], { operand: 'HEAD' }]);
// @ts-expect-error Cherry-pick empty enum is case-sensitive, unlike rebase.
command(git, 'cherry-pick', [['--empty', 'KEEP'], { operand: 'HEAD' }]);
// @ts-expect-error Empty string-list entries still activate strategy options.
command(git, 'cherry-pick', [['--quit'], ['--strategy-option', '']]);
// @ts-expect-error Continuation rejects leftover revision options.
command(git, 'cherry-pick', [['--quit'], ['--max-count', 1]]);
// @ts-expect-error A revision argument or revision parser option is required.
command(git, 'cherry-pick', []);
// @ts-expect-error Fast-forward replay cannot request editing.
command(git, 'cherry-pick', [['--ff'], ['--edit'], { operand: 'HEAD' }]);
command(git, 'merge-base', [['--independent']]);
command(git, 'merge-base', [['--all'], ['--fork-point'], { operand: 'HEAD' }]);
// @ts-expect-error Ancestor testing needs exactly two commits.
command(git, 'merge-base', [['--is-ancestor'], { operand: 'a' }, { operand: 'b' }, { operand: 'c' }]);
// @ts-expect-error All and independent modes conflict.
command(git, 'merge-base', [['--all'], ['--independent'], { operand: 'HEAD' }]);
command(git, 'commit-tree', [['-m', 'first'], ['-F', 'file'], { operand: 'HEAD^{tree}' }]);
// @ts-expect-error Commit-tree requires one tree.
command(git, 'commit-tree', []);

// @ts-expect-error Zero is rejected by the native mainline callback on both supported C ABIs.
command(git, 'cherry-pick', [['--mainline', 0], { operand: 'HEAD' }]);
// @ts-expect-error A later clear cannot hide an invalid earlier mainline value.
command(git, 'revert', [['-m', -1], ['--no-mainline'], ['--quit']]);
// @ts-expect-error Fractional mainline values are invalid before continuation dispatch.
command(git, 'cherry-pick', [['--mainline', 1.5], ['--no-mainline'], ['--quit']]);
// The execution ABI is unknown to declarations: LLP64 saturates positive overflow.
command(git, 'cherry-pick', [['--mainline', 4294967296], ['--no-mainline'], ['--quit']]);
// @ts-expect-error Either accepting ABI normalizes mainline to a nonzero value incompatible with quit.
command(git, 'cherry-pick', [['--mainline', 4294967297], ['--quit']]);

command(git, 'tag', [['--list'], ['--no-trailer']]);
command(git, 'tag', [['--trailer', 'Reviewed-by: Test'], ['--no-trailer']]);
command(git, 'tag', [['--contains', 'HEAD'], ['--no-trailer']]);
// @ts-expect-error A trailer added after a clear still requires creation mode.
command(git, 'tag', [['--list'], ['--no-trailer'], ['--trailer', 'Reviewed-by: Test']]);
// @ts-expect-error An empty rebase-merges value still requests the merge backend.
command(git, 'rebase', [['--apply'], ['--rebase-merges', ''], { operand: 'HEAD' }]);

command(git, 'apply', [['--3way'], ['--ours'], ['--theirs']]);
command(git, 'apply', [['--reject'], ['--3way'], ['--no-reject']]);
command(git, 'apply', [['--cached'], ['--intent-to-add']]);
// @ts-expect-error Three-way application cannot produce rejects.
command(git, 'apply', [['--reject'], ['--3way']]);
// @ts-expect-error A resolution variant requires three-way application.
command(git, 'apply', [['--ours']]);
// @ts-expect-error Callback rejects invalid values even if later overwritten.
command(git, 'apply', [['--whitespace', 'BAD'], ['--whitespace', 'warn']]);
// @ts-expect-error Negated native callback aborts Git 2.55 and is omitted.
command(git, 'apply', [['--no-directory']]);
command(git, 'am', [['--continue'], ['--resolved'], ['-r']]);
command(git, 'am', [['--show-current-patch'], ['--show-current-patch', 'raw']]);
command(git, 'am', [['--show-current-patch', 'diff'], ['--show-current-patch', 'diff']]);
command(git, 'am', [['--quit'], ['--whitespace', 'invalid'], { operand: 'ignored-in-stray-state' }]);
// @ts-expect-error Changing the native callback's enum value changes the mode.
command(git, 'am', [['--show-current-patch', 'raw'], ['--show-current-patch', 'diff']]);
// @ts-expect-error Native mode conflict survives later repetition.
command(git, 'am', [['--continue'], ['--skip'], ['--continue']]);
// @ts-expect-error Callback and fixed modes share the same native variable.
command(git, 'am', [['--continue'], ['--show-current-patch']]);
// @ts-expect-error Case-sensitive enum callback.
command(git, 'am', [['--empty', 'KEEP']]);

// OPTION_UNSIGNED is a checked uint32 in Git 2.55, including before later replacement.
command(git, 'apply', [['-C', 0]]);
command(git, 'apply', [['-C', 4294967295]]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'apply', [['-C', -1], ['-C', 1]]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'apply', [['-C', 4294967296], ['-C', 1]]);
declare const unsignedContextUnion: 0 | -1;
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'apply', [['-C', unsignedContextUnion]]);

declare const patchMode: 'raw' | 'diff';
command(git, 'am', [['--show-current-patch', patchMode]]);
// @ts-expect-error The incoming union can switch from raw to diff.
command(git, 'am', [['--show-current-patch', 'raw'], ['--show-current-patch', patchMode]]);
// @ts-expect-error The accumulated union can differ from the incoming raw mode.
command(git, 'am', [['--show-current-patch', patchMode], ['--show-current-patch', 'raw']]);
// @ts-expect-error Equal unions do not prove that both runtime selections are identical.
command(git, 'am', [['--show-current-patch', patchMode], ['--show-current-patch', patchMode]]);

declare const signedCountUnion: 1 | 2147483648;
declare const validCountUnion: 1 | 2;
command(git, 'apply', [['-p', validCountUnion]]);
// Older atoi accepts both signedCountUnion members before a later replacement.
command(git, 'apply', [['-p', signedCountUnion], ['-p', 1]]);
// Older revision count also accepts every member of this union.
command(git, 'rev-list', [['--max-count', signedCountUnion], { operand: 'HEAD' }]);

command(git, 'am', [['--quit'], ['--no-whitespace']]);
command(git, 'am', [['--no-directory'], ['--abort']]);
command(git, 'am', [['--show-current-patch', 'diff'], ['--no-directory']]);
// @ts-expect-error Normal patch application would reach Git's aborting negated callback.
command(git, 'am', [['--no-whitespace']]);
// @ts-expect-error A later positive setting does not remove the queued negation.
command(git, 'am', [['--no-directory'], ['--directory', 'safe']]);
// @ts-expect-error Continue may apply later patches and is not a pre-apply exit.
command(git, 'am', [['--continue'], ['--no-whitespace']]);

command(git, 'ls-files', [['--format', '%(path)'], ['--unmerged']]);
command(git, 'ls-files', [['--ignored'], ['--cached'], ['--exclude', '']]);
// @ts-expect-error Explicit stage output conflicts with a custom format.
command(git, 'ls-files', [['--format', '%(path)'], ['--stage']]);
// @ts-expect-error Ignored output requires an explicit exclude source.
command(git, 'ls-files', [['--ignored'], ['--cached']]);
command(git, 'ls-tree', [['--name-only'], ['--name-only'], { operand: 'HEAD' }]);
// Legacy bit modes permit both spellings; the selected modern parser retains its runtime conflict.
command(git, 'ls-tree', [['--name-only'], ['--name-status'], { operand: 'HEAD' }]);
command(git, 'for-each-ref', [['--start-after', 'refs/heads/a'], ['--no-sort'], ['--sort', 'refname']]);
// @ts-expect-error The default sort entry plus an explicit sort conflicts with start-after.
command(git, 'for-each-ref', [['--start-after', 'refs/heads/a'], ['--sort', 'refname']]);
// @ts-expect-error Only one quoting style can remain active.
command(git, 'for-each-ref', [['--shell'], ['--python']]);
command(git, 'check-attr', [['--stdin'], { operand: 'text' }, { operand: 'diff' }]);
command(git, 'check-attr', [['-z'], { operand: 'text' }, ['--'], { operand: 'tracked' }]);
// @ts-expect-error Without --all, attributes must precede the separator.
command(git, 'check-attr', [['--'], { operand: 'tracked' }]);
// @ts-expect-error Stdin path mode excludes explicit paths after the separator.
command(git, 'check-attr', [['--stdin'], { operand: 'text' }, ['--'], { operand: 'tracked' }]);
command(git, 'check-ignore', [['--stdin'], ['--quiet']]);
// @ts-expect-error NUL input requires stdin for check-ignore (unlike check-attr).
command(git, 'check-ignore', [['-z'], { operand: 'tracked' }]);
command(git, 'check-mailmap', [['--stdin'], { operand: 'Test <test@example.com>' }]);
command(git, 'show-ref', [['--exclude-existing'], { operand: 'ignored' }]);
// @ts-expect-error Exists takes exactly one ref.
command(git, 'show-ref', [['--exists'], { operand: 'HEAD' }, { operand: 'other' }]);
command(git, 'symbolic-ref', [{ operand: 'HEAD' }]);
// @ts-expect-error HEAD cannot be deleted.
command(git, 'symbolic-ref', [['--delete'], { operand: 'HEAD' }]);
declare const templateTarget: `${string}/main`;
// A template target is not a singleton value, so runtime validation decides it.
command(git, 'symbolic-ref', [{ operand: 'HEAD' }, { operand: templateTarget }]);
command(git, 'symbolic-ref', [{ operand: 'HEAD' }, { operand: 'refs/heads/main' }]);
// @ts-expect-error HEAD can point only below refs/.
command(git, 'symbolic-ref', [{ operand: 'HEAD' }, { operand: 'heads/main' }]);
declare const mixedTarget: 'refs/heads/main' | 'heads/main';
// @ts-expect-error A union is checked member by member.
command(git, 'symbolic-ref', [{ operand: 'HEAD' }, { operand: mixedTarget }]);
declare const refsTargets: 'refs/heads/a' | 'refs/heads/b';
command(git, 'symbolic-ref', [{ operand: 'HEAD' }, { operand: refsTargets }]);
command(git, 'describe', [['--contains'], ['--dirty'], { operand: 'HEAD' }]);
// @ts-expect-error Dirty restricts operands when contains delegation is inactive.
command(git, 'describe', [['--dirty'], { operand: 'HEAD' }]);
// @ts-expect-error Long describe output requires nonzero abbreviation.
command(git, 'describe', [['--long'], ['--abbrev', 0]]);
command(git, 'name-rev', [['--stdin'], ['--no-stdin'], ['--all']]);
// @ts-expect-error Deprecated stdin remains active despite negating annotate-stdin.
command(git, 'name-rev', [['--stdin'], ['--no-annotate-stdin'], ['--all']]);
command(git, 'cherry', [{ operand: 'a' }, { operand: 'b' }, { operand: 'c' }, { operand: 'd' }]);
command(git, 'format-rev', [['--format', '%H'], ['--stdin-mode', 'bad'], ['--stdin-mode', 'revs']]);
// @ts-expect-error Required stdin mode is missing.
command(git, 'format-rev', [['--format', '%H']]);
command(git, 'check-ref-format', [['--branch'], { operand: 'topic' }]);
// @ts-expect-error Branch shorthand cannot be combined with another flag.
command(git, 'check-ref-format', [['--branch'], ['--normalize'], { operand: 'topic' }]);
// @ts-expect-error This manual parser does not recognize --.
command(git, 'check-ref-format', [['--'], { operand: 'refs/heads/topic' }]);
command(git, 'write-tree', [{ operand: 'ignored' }]);
command(git, 'mktree', [{ operand: 'ignored' }]);
command(git, 'mktag', [{ operand: 'ignored' }]);
command(git, 'show-index', [{ operand: 'ignored' }]);
command(git, 'patch-id', [['--stable'], { operand: 'ignored' }]);
command(git, 'unpack-file', [{ operand: 'HEAD:tracked' }]);
command(git, 'verify-commit', [{ operand: 'HEAD' }]);
command(git, 'verify-tag', [{ operand: 'v1' }]);
command(git, 'verify-pack', [{ operand: 'pack.idx' }]);
command(git, 'count-objects', [['--verbose']]);
command(git, 'stripspace', [['--comment-lines']]);
command(git, 'ls-remote', [['--refs'], { operand: '.' }, { operand: '--literal-pattern' }]);
// @ts-expect-error Options must precede the remote operand.
command(git, 'ls-remote', [{ operand: '.' }, ['--refs']]);
// @ts-expect-error The push tag shorthand needs the tag name that follows it.
command(git, 'push', [{ operand: 'origin' }, { operand: 'main' }, { operand: 'tag' }]);
command(git, 'push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'tag' }]);
// @ts-expect-error --delete accepts only plain ref names.
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: 'a:b' }]);
// @ts-expect-error --delete refuses an empty name.
command(git, 'push', [['-d'], { operand: 'origin' }, { operand: '' }]);
// The repository word may contain ':' and the word after 'tag' is a tag name.
command(git, 'push', [['--delete'], { operand: 'host:repo' }, { operand: 'tag' }, { operand: 'v1' }]);
command(git, 'push', [['--delete'], ['--no-delete'], { operand: 'origin' }, { operand: 'a:b' }]);
// @ts-expect-error Push options cannot contain newlines.
command(git, 'push', [['-o', 'a\nb'], { operand: 'origin' }]);
command(git, 'push', [['-o', 'a\nb'], ['--no-push-option'], { operand: 'origin' }]);
// @ts-expect-error The fetch tag shorthand needs the tag name that follows it.
command(git, 'fetch', [{ operand: 'origin' }, { operand: 'tag' }]);
command(git, 'fetch', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v1' }]);
// With --multiple every word is a remote, and --negotiate-only does not read refspecs.
command(git, 'fetch', [['--multiple'], { operand: 'origin' }, { operand: 'tag' }]);
command(git, 'fetch', [['--negotiate-only'], { operand: 'origin' }, { operand: 'tag' }]);
// @ts-expect-error pull forwards a refspec word 'tag' to fetch, which needs the tag name after it.
command(git, 'pull', [{ operand: 'origin' }, { operand: 'tag' }]);
command(git, 'pull', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v1' }]);
command(git, 'pull', [{ operand: 'tag' }]);
// @ts-expect-error The tag name must form a valid refspec: refs/tags/ is not a ref name.
command(git, 'push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: '' }]);
// @ts-expect-error A deleted name must be a valid ref name.
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: 'bad name' }]);
// @ts-expect-error A deleted name cannot be a pattern.
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: 'a*' }]);
// @ts-expect-error fetch expands the tag shorthand to refs/tags/<tag>:refs/tags/<tag>.
command(git, 'fetch', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'a.' }]);
// @ts-expect-error pull forwards the expanded tag refspec to fetch.
command(git, 'pull', [{ operand: 'origin' }, { operand: 'tag' }, { operand: '.x' }]);
// A ':' splits the push refspec and '*' makes a pattern, so these stay accepted.
command(git, 'push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'a:b' }]);
command(git, 'push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v*' }]);
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: 'tag' }, { operand: '@' }]);
// Git expands a deleted name to ':<name>', so a leading '+' is part of the ref name.
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: '+.topic' }]);
command(git, 'pull', [['--quiet'], ['--help-all']]);
command(git, 'push', [['--help-all']]);
command(git, 'clone', [['--help-all']]);
command(git, 'fetch', [['--all'], ['--help-all']]);
// @ts-expect-error clone --origin must form a valid remote-tracking refspec.
command(git, 'clone', [['--origin', 'up stream'], { operand: 'source' }]);
// @ts-expect-error A remote name component cannot end with .lock.
command(git, 'clone', [['--origin', 'a.lock/b'], { operand: 'source' }]);
command(git, 'clone', [['--origin', 'up/stream'], { operand: 'source' }]);
// @ts-expect-error A recursive clone cannot use both --reference and --reference-if-able.
command(git, 'clone', [['--recursive'], ['--reference', 'a'], ['--reference-if-able', 'b'], { operand: 'source' }]);
command(git, 'clone', [['--recursive'], ['--reference', 'a'], ['--reference-if-able', 'b'], ['--no-reference'], { operand: 'source' }]);
// @ts-expect-error A clone --config key needs a section and a variable name.
command(git, 'clone', [['-c', 'a=b'], { operand: 'source' }]);
// @ts-expect-error A clone --config key cannot end with a dot.
command(git, 'clone', [['--config', 'core.=x'], { operand: 'source' }]);
command(git, 'clone', [['-c', 'core.autocrlf=false'], ['-c', '.x.y=1'], { operand: 'source' }]);
// A word that may be the tag shorthand consumes the next word, so it stays a runtime check.
const pushWord: string = String(Date.now());
command(git, 'push', [['--delete'], { operand: 'origin' }, { operand: pushWord }, { operand: 'a:b' }]);

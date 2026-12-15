import type { GitCommandArgument } from '../../src/commands/types.js';
import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
git.command('lfs version', []);
git.command('lfs pointer', [['--file', 'file.bin']]);
git.command('lfs pointer', [['--check'], ['--stdin']], { stdin: 'pointer' });
git.command('lfs checkout', [['--ours'], ['--to', 'out'], { operand: 'file' }]);
git.command('lfs checkout', [['--ours'], ['--ours', false]]);
git.command('lfs checkout', [['--ours'], ['--ours', false], ['--theirs'], ['--to', 'out'], { operand: 'file' }]);
git.command('lfs migrate info', [['--pointers', 'ignored earlier'], ['--pointers', 'ignore']]);
git.command('lfs status', [['--porcelain']]);
git.command('lfs checkout', [['--ours'], ['--theirs'], ['--help']]);
// @ts-expect-error unknown command name
git.command('lfs unknown-command', []);
// @ts-expect-error unknown option
git.command('lfs checkout', [['--include', '*.bin']]);
// @ts-expect-error missing value
git.command('lfs pointer', [['--file']]);
// @ts-expect-error numeric option requires a number
git.command('lfs locks', [['--limit', 'one']]);
// @ts-expect-error conflict stages cannot both be selected
git.command('lfs checkout', [['--ours'], ['--theirs'], ['--to', 'out'], { operand: 'file' }]);
// @ts-expect-error conflict stage requires a destination
git.command('lfs checkout', [['--ours']]);
// @ts-expect-error destination requires a stage
git.command('lfs checkout', [['--to', 'out']]);
// @ts-expect-error check cannot take pointer comparison input
git.command('lfs pointer', [['--check'], ['--pointer', 'pointer']]);
// @ts-expect-error prune verification modes conflict
git.command('lfs prune', [['--verify-remote'], ['--no-verify-remote']]);
// @ts-expect-error fetch json and prune conflict
git.command('lfs fetch', [['--json'], ['--prune']]);
// @ts-expect-error config scopes are exclusive
git.command('lfs install', [['--local'], ['--system']]);
// @ts-expect-error unknown behavior
git.command('lfs prune', [['--when-unverified', 'ignore']]);
// @ts-expect-error cobra may select the hooks subcommand from any hooks word
git.command('lfs install', [['--help'], ['--'], { operand: 'hooks' }]);
// @ts-expect-error a short option value after --help can name a subcommand too
git.command('lfs migrate', [['--help'], ['-I', 'export']]);
// @ts-expect-error a subcommand name after -h and -- still selects the subcommand
git.command('lfs ext', [['-h'], ['--'], { operand: 'list' }]);
git.command('lfs install', [['--'], { operand: '' }]);
// @ts-expect-error git rev-parse would read a dash-prefixed reference as an option
git.command('lfs fetch', [['--'], { operand: 'origin' }, { operand: '--all' }]);
// @ts-expect-error an object ID with ../ names a file outside the LFS object store
git.command('lfs push', [['--object-id'], { operand: 'origin' }, { operand: '../../../secret' }]);
git.command('lfs push', [
  ['--object-id'],
  { operand: 'origin' },
  { operand: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
]);
git.command('lfs push', [{ operand: 'origin' }, { operand: 'main' }]);
git.command('lfs migrate', [['--help'], ['-I', '*.bin']]);
export const dynamic: GitCommandArgument<'lfs pointer'>[] = [['--file', 'file.bin']];
git.command('lfs pointer', dynamic);

// @ts-expect-error conflict checkout needs exactly one operand
git.command('lfs checkout', [['--ours'], ['--to', 'out']]);
// @ts-expect-error conflict checkout cannot take multiple operands
git.command('lfs checkout', [['--ours'], ['--to', 'out'], { operand: 'a' }, { operand: 'b' }]);
// @ts-expect-error post-checkout hook requires three operands
git.command('lfs post-checkout', [{ operand: 'old' }, { operand: 'new' }]);
git.command('lfs post-checkout', [{ operand: 'old' }, { operand: 'new' }, { operand: '1' }]);
// @ts-expect-error stdin fetch does not take command-line refs after the remote
git.command('lfs fetch', [['--stdin'], { operand: 'origin' }, { operand: 'main' }]);
// @ts-expect-error ordinary push requires a ref without --all or --stdin
git.command('lfs push', [{ operand: 'origin' }]);
git.command('lfs push', [['--all'], { operand: 'origin' }]);
git.command('lfs push', [['--stdin'], { operand: 'origin' }]);
// @ts-expect-error unknown completion shell
git.command('lfs completion', [{ operand: 'powershell' }]);
git.command('lfs completion', [{ operand: 'bash' }]);

// Native parse-options flags use explicit negated spellings, never --flag=false.
git.command('hash-object', []);
git.command('hash-object', [['--stdin']], { stdin: 'hello' });
git.command('hash-object', [['--stdin'], ['--no-stdin'], ['--stdin']]);
git.command('hash-object', [['--path', 'file'], ['--no-path'], ['--no-filters']]);
git.command('hash-object', [['--no-filters'], ['--filters'], ['--path', 'file']]);
// @ts-expect-error Git rejects repeated stdin object requests.
git.command('hash-object', [['--stdin'], ['--stdin']]);
// @ts-expect-error Stdin paths and explicit files cannot be combined.
git.command('hash-object', [['--stdin-paths'], { operand: 'file' }]);
// @ts-expect-error Attribute paths require filters.
git.command('hash-object', [['--path', 'file'], ['--no-filters']]);
// @ts-expect-error Native Git flags do not accept Cobra boolean values.
git.command('hash-object', [['--stdin', false]]);
// @ts-expect-error Options cannot follow an explicit end-of-options marker.
git.command('hash-object', [['--'], ['--stdin']]);

git.command('remote add', [['--mirror'], { operand: 'origin' }, { operand: '.' }]);
git.command('remote add', [['--mirror', 'push'], ['--track', ''], ['--no-track'], { operand: 'origin' }, { operand: '.' }]);
git.command('remote show', [['-v'], ['-n'], { operand: 'origin' }]);
git.command('remote set-head', [['--auto'], { operand: 'origin' }]);
git.command('add', [['--all'], ['--ignore-removal'], ['--update']]);
git.command('add', [['--interactive'], ['--chmod', 'ignored']]);
git.command('add', [['--unified', -1]]);
git.command('rm', [['--pathspec-from-file', '-']], { stdin: 'file' });
git.command('mv', [{ operand: 'old' }, { operand: 'new' }]);
// @ts-expect-error Two operands are required.
git.command('remote add', [{ operand: 'origin' }]);
// @ts-expect-error An empty track value is still an entry for native Git.
git.command('remote add', [['--mirror', 'push'], ['--track', ''], { operand: 'origin' }, { operand: '.' }]);
// @ts-expect-error Automatic and explicit remote head modes differ in arity.
git.command('remote set-head', [['--auto'], { operand: 'origin' }, { operand: 'main' }]);
// @ts-expect-error Independent all and update flags conflict in noninteractive mode.
git.command('add', [['--all'], ['--update']]);
// @ts-expect-error An executable mode is validated outside interactive mode.
git.command('add', [['--chmod', 'invalid']]);
// @ts-expect-error A pathspec file replaces explicit paths.
git.command('rm', [['--pathspec-from-file', '-'], { operand: 'file' }]);
// @ts-expect-error Missing destination.
git.command('mv', [{ operand: 'old' }]);
// @ts-expect-error Ignored-only and all-untracked modes conflict.
git.command('clean', [['-x'], ['-X']]);

git.command('status', [['--long'], ['--short'], ['-z']]);
git.command('status', [['--porcelain', 'v2'], ['-u']]);
git.command('commit', [['--file', ''], ['-m', 'message'], ['--allow-empty']]);
git.command('commit', [['--fixup', 'HEAD'], ['-m', 'extra']]);
git.command('clone', [['--filter', 'blob:none'], ['--recurse-submodules'], ['--also-filter-submodules'], { operand: '.' }]);
git.command('clone', [['--mirror'], ['--no-mirror'], ['--separate-git-dir', 'gitdir'], { operand: '.' }]);
git.command('worktree list', [['--porcelain'], ['-z']]);
git.command('worktree list', [['--verbose'], ['--no-verbose'], ['--porcelain']]);
git.command('worktree add', [['--orphan'], ['-b', 'empty'], { operand: 'dir' }]);
// @ts-expect-error Last output mode is long, incompatible with NUL.
git.command('status', [['--short'], ['--long'], ['-z']]);
// @ts-expect-error Porcelain callback rejects bad values immediately, even when overwritten.
git.command('status', [['--porcelain', 'invalid'], ['--porcelain', '2']]);
// @ts-expect-error Matching ignored files needs untracked output.
git.command('status', [['--ignored', 'matching'], ['--untracked-files', 'no']]);
// @ts-expect-error Empty -m still counts as a literal message.
git.command('commit', [['--fixup', 'amend:HEAD'], ['-m', '']]);
// @ts-expect-error With a fixup, --amend reuses no message for --reset-author.
git.command('commit', [['--reset-author'], ['--amend'], ['--fixup', 'HEAD']]);
git.command('commit', [['--reset-author'], ['--amend']]);
git.command('commit', [['--reset-author'], ['--amend'], ['--fixup', 'HEAD'], ['--no-fixup']]);
// @ts-expect-error A letters-only --fixup prefix before ':' must be amend or reword.
git.command('commit', [['--fixup', 'x:HEAD']]);
// @ts-expect-error Suboption names are case-sensitive.
git.command('commit', [['--fixup', 'Amend:HEAD']]);
// Any other text before ':' (digits, a path) is part of the commit name.
git.command('commit', [['--fixup', 'HEAD~1:file']]);
git.command('commit', [['--fixup', ':/subject']]);
git.command('commit', [['--fixup', 'v1:HEAD']]);
// @ts-expect-error An --author containing '>' must have a '<' before it.
git.command('commit', [['--author', 'x>']]);
// @ts-expect-error The name before '<' cannot be empty.
git.command('commit', [['--author', ' <a@example.test>']]);
// @ts-expect-error A name of characters that ident.c strips is refused.
git.command('commit', [['--author', ',;: <a@example.test>']]);
git.command('commit', [['--author', 'A <a@example.test>']]);
// Without '>' the value names an existing author; dry runs never reach the check.
git.command('commit', [['--author', 'nickname']]);
git.command('commit', [['--author', 'x>'], ['--dry-run']]);
// @ts-expect-error Git 2.32+ refuses --only --amend with a plain fixup and no paths.
git.command('commit', [['--only'], ['--amend'], ['--fixup', 'HEAD']]);
git.command('commit', [['--only'], ['--amend'], ['--fixup', 'amend:HEAD']]);
git.command('commit', [['--only'], ['--amend'], ['--fixup', 'HEAD'], ['--allow-empty']]);
// @ts-expect-error Reword fixup forbids content selection.
git.command('commit', [['--fixup', 'reword:HEAD'], ['--only']]);
// @ts-expect-error parse_pathspec rejects an empty status pathspec.
git.command('status', [{ operand: '' }]);
// @ts-expect-error Every status operand is a pathspec, including those after the end marker.
git.command('status', [['--short'], ['--'], { operand: 'file' }, { operand: '' }]);
// Help exits before the status pathspec is parsed.
git.command('status', [['-h'], ['--'], { operand: '' }]);
// @ts-expect-error parse_pathspec rejects an empty commit pathspec, even in a dry run.
git.command('commit', [['--dry-run'], ['--'], { operand: '' }]);
git.command('commit', [['-h'], { operand: '' }]);
// @ts-expect-error Only mode without paths needs --allow-empty or --amend.
git.command('commit', [['-m', 'message'], ['--only']]);
// @ts-expect-error The last --no-allow-empty removes the exemption.
git.command('commit', [['-m', 'message'], ['--only'], ['--allow-empty'], ['--no-allow-empty']]);
git.command('commit', [['-m', 'message'], ['--only'], ['--allow-empty']]);
git.command('commit', [['-m', 'message'], ['--only'], ['--amend']]);
git.command('commit', [['-m', 'message'], ['--only'], { operand: 'file' }]);
git.command('commit', [['-m', 'message'], ['--only'], ['--pathspec-from-file', 'paths']]);
// @ts-expect-error A plain fixup without --amend or --allow-empty needs paths.
git.command('commit', [['--only'], ['--fixup', 'HEAD']]);
git.command('commit', [['--only'], ['--amend'], ['--fixup', 'HEAD'], ['--no-fixup']]);
git.command('commit', [['--only'], ['--fixup', 'amend:HEAD']]);
git.command('commit', [['--only'], ['--fixup', 'HEAD'], ['--allow-empty']]);
// @ts-expect-error Explicit revision cannot be combined with a selected branch.
git.command('clone', [['--revision', 'HEAD'], ['--branch', 'main'], { operand: '.' }]);
// @ts-expect-error Bundle URI and shallow history options conflict.
git.command('clone', [['--bundle-uri', 'file'], ['--depth', '1'], { operand: '.' }]);
// @ts-expect-error Orphan worktree also rejects explicitly disabled tracking.
git.command('worktree add', [['--orphan'], ['--no-track'], { operand: 'dir' }]);
// @ts-expect-error Verbose porcelain is rejected by Git.
git.command('worktree list', [['--porcelain'], ['--verbose']]);

git.command('fetch', [['--porcelain'], ['--recurse-submodules', 'no']]);
git.command('fetch', [['--negotiate-only'], ['--recurse-submodules', 'OFF']]);
git.command('fetch', [['--multiple'], { operand: 'origin' }, { operand: 'backup' }]);
git.command('push', [['--branches'], ['--no-all'], ['--tags']]);
git.command('clone', [['--filter', 'blob:none'], ['--recursive', ''], ['--also-filter-submodules'], { operand: '.' }]);
// @ts-expect-error Explicit recursive fetch is incompatible with porcelain.
git.command('fetch', [['--porcelain'], ['--recurse-submodules']]);
// @ts-expect-error Negotiate only cannot recurse on demand.
git.command('fetch', [['--negotiate-only'], ['--recurse-submodules', 'on-demand']]);
// @ts-expect-error All repositories mode cannot include a positional remote.
git.command('fetch', [['--all'], { operand: 'origin' }]);
// @ts-expect-error Delete requires both positional remote and refs, even with --repo.
git.command('push', [['--delete'], ['--repo', 'origin'], { operand: 'branch' }]);
// @ts-expect-error Branches is an alias for all and conflicts with tags.
git.command('push', [['--branches'], ['--tags']]);
// @ts-expect-error Negating recursion clears all previously accumulated pathspecs.
git.command('clone', [['--recursive'], ['--no-recursive'], ['--filter', 'blob:none'], ['--also-filter-submodules'], { operand: '.' }]);

// Branch bit flags accumulate inside each action group; the groups are exclusive.
git.command('branch', [['-d'], ['-D'], { operand: 'old' }]);
git.command('branch', [['-d'], ['--no-delete'], ['--list']]);
git.command('branch', [['--show-current'], { operand: 'ignored' }, { operand: 'also-ignored' }]);
git.command('branch', [['-a'], ['-r'], ['-D'], { operand: 'origin/old' }]);
// @ts-expect-error -D retains its own bit even after --no-delete.
git.command('branch', [['-D'], ['--no-delete'], ['--list']]);
// @ts-expect-error Filters implicitly select list mode.
git.command('branch', [['--contains', 'HEAD'], ['--no-list'], ['-D'], { operand: 'old' }]);
// @ts-expect-error Copy and rename are separate actions.
git.command('branch', [['-M'], ['-C'], { operand: 'new' }]);
// @ts-expect-error Combined scope cannot delete branches.
git.command('branch', [['-r'], ['-a'], ['-D'], { operand: 'old' }]);
// @ts-expect-error Explicitly enabled columns conflict with verbose listing.
git.command('branch', [['-v'], ['--column']]);
// @ts-expect-error A layout word alone also enables columns.
git.command('branch', [['--column', 'row'], ['--verbose']]);
git.command('branch', [['-v'], ['--column', 'never']]);
git.command('branch', [['-v'], ['--no-verbose'], ['--column']]);
// Auto columns depend on the terminal and are left to native Git.
git.command('branch', [['-v'], ['--column', 'auto']]);
// @ts-expect-error Tracking callback rejects invalid values even if overwritten.
git.command('branch', [['--track', 'bad'], ['--track', 'direct'], { operand: 'new' }]);
// @ts-expect-error check_refname_format refuses '..' in a new branch name.
git.command('branch', [{ operand: 'a..b' }]);
// @ts-expect-error A new branch name cannot be HEAD.
git.command('branch', [{ operand: 'HEAD' }, { operand: 'main' }]);
// @ts-expect-error A component cannot end with .lock.
git.command('branch', [['-m'], { operand: 'old' }, { operand: 'new.lock' }]);
// @ts-expect-error A sole rename operand is the new name.
git.command('branch', [['-M'], { operand: 'a b' }]);
// @ts-expect-error A copy target cannot end with '/'.
git.command('branch', [['-c'], ['--'], { operand: 'x/' }]);
// @ts-expect-error An '@{' that Git cannot interpret stays in the name.
git.command('branch', [{ operand: 'a@{b' }]);
// @ts-expect-error @{-0} is not a prior checkout.
git.command('branch', [{ operand: '@{-0}' }]);
git.command('branch', [{ operand: '@{-1}' }]);
// @ts-expect-error The text after a rewritten @{-N} or mark is appended literally.
git.command('branch', [{ operand: '@{-1}..' }]);
// @ts-expect-error A ':' before a mark stops the rewrite and is forbidden anyway.
git.command('branch', [{ operand: 'a:b@{u}' }]);
// @ts-expect-error The second @{u} stays in the name.
git.command('branch', [{ operand: 'topic@{u}@{x' }]);
git.command('branch', [{ operand: '@{-1}x' }]);
git.command('branch', [{ operand: 'topic@{u}x' }]);
git.command('branch', [{ operand: '@{-1}x@{U}' }]);
// The rewritten tail keeps its case: only '.lock' is refused.
git.command('branch', [{ operand: '@{-1}.LOCK' }]);
git.command('branch', [{ operand: 'topic@{Push}.LOCK' }]);
// @ts-expect-error A '.lock' tail is refused after any rewrite.
git.command('branch', [{ operand: 'topic@{PUSH}x.lock' }]);
git.command('branch', [{ operand: 'topic@{U}' }]);
git.command('branch', [{ operand: 'x/HEAD' }, { operand: 'a..b' }]);
git.command('branch', [['-m'], { operand: 'a..b' }, { operand: 'fixed' }]);
git.command('branch', [['-d'], { operand: 'a..b' }]);
git.command('branch', [{ operand: '@' }]);
git.command('switch', [['--create', 'new']]);
git.command('switch', [['--detach']]);
git.command('switch', [['--conflict', 'diff3'], ['--no-conflict'], ['--force'], { operand: 'main' }]);
// @ts-expect-error Conflict enables merge, which conflicts with discard-changes.
git.command('switch', [['--discard-changes'], ['--conflict', 'diff3'], { operand: 'main' }]);
// @ts-expect-error --no-conflict does not cancel explicitly requested --merge.
git.command('switch', [['--merge'], ['--conflict', 'diff3'], ['--no-conflict'], ['--force'], { operand: 'main' }]);
// @ts-expect-error Orphan switch rejects a start point.
git.command('switch', [['--orphan', 'empty'], { operand: 'HEAD' }]);
// @ts-expect-error Orphan also rejects --no-track.
git.command('switch', [['--orphan', 'empty'], ['--no-track']]);
git.command('restore', [['--ours'], ['--theirs'], { operand: 'file' }]);
git.command('restore', [['--staged'], ['--worktree'], { operand: 'file' }]);
git.command('restore', [['--no-staged'], ['--worktree'], { operand: 'file' }]);
// @ts-expect-error Explicit no-staged suppresses the implicit worktree destination.
git.command('restore', [['--no-staged'], { operand: 'file' }]);
// @ts-expect-error Stage selection cannot restore from a tree.
git.command('restore', [['--source', 'HEAD'], ['--ours'], { operand: 'file' }]);
// @ts-expect-error Conflict callback reenables a previously disabled merge.
git.command('restore', [['--no-merge'], ['--conflict', 'diff3'], ['--staged'], { operand: 'file' }]);
// @ts-expect-error An empty switch target is never a valid reference.
git.command('switch', [['--'], { operand: '' }]);
// @ts-expect-error An empty new branch name fails the branch-name check.
git.command('switch', [['-c', ''], { operand: 'main' }]);
// @ts-expect-error The same check applies to orphan branches.
git.command('switch', [['--orphan', '']]);
// Help exits before either check.
git.command('switch', [['-c', ''], ['-h']]);
git.command('switch', [['-c', 'topic'], { operand: 'main' }]);
// @ts-expect-error parse_pathspec rejects an empty restore pathspec.
git.command('restore', [['--'], { operand: '' }]);
// @ts-expect-error Every restore operand is a pathspec, including later ones.
git.command('restore', [['--staged'], { operand: 'file' }, { operand: '' }]);
// Help exits before the pathspec is parsed.
git.command('restore', [['-h'], ['--'], { operand: '' }]);
// @ts-expect-error Explicit overlay is incompatible with patch mode.
git.command('checkout', [['--patch'], ['--overlay'], { operand: 'file' }]);
git.command('checkout', [['--patch'], ['--no-overlay'], { operand: 'file' }]);

git.command('reset', [['--hard'], ['--mixed'], ['--intent-to-add'], ['--'], { operand: 'file' }]);
// @ts-expect-error Last reset mode is hard and cannot update explicit paths.
git.command('reset', [['--mixed'], ['--hard'], ['--'], { operand: 'file' }]);
// @ts-expect-error Even mixed is an explicit mode, forbidden with patch.
git.command('reset', [['--mixed'], ['--patch']]);
// Reset recognizes -- only at retained index 0 or 1; this later marker is a path.
git.command('reset', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--'], { operand: 'file' }]);
// @ts-expect-error A late marker cannot remove paths from a hard reset.
git.command('reset', [['--hard'], { operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty reset path is not a valid pathspec.
git.command('reset', [['--'], { operand: '' }]);
// @ts-expect-error An empty reset word is never a revision, even before a separator.
git.command('reset', [{ operand: '' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty single reset word is ambiguous whatever the repository holds.
git.command('reset', [{ operand: '' }]);
git.command('reset', [{ operand: 'HEAD' }, ['--'], { operand: 'file' }]);
// @ts-expect-error An empty merge operand never resolves to a commit.
git.command('merge', [{ operand: '' }]);
// @ts-expect-error An empty merge operand is refused even beside a valid one.
git.command('merge', [{ operand: 'topic' }, { operand: '' }]);
git.command('merge', [['--no-ff'], { operand: 'topic' }]);
// @ts-expect-error Explicit path mode cannot create a branch.
git.command('checkout', [['-b', 'new'], ['--'], { operand: 'file' }]);
git.command('tag', [['--list'], ['--list']]);
git.command('tag', [['--delete'], { operand: 'old' }]);
git.command('tag', [['--list'], ['-n', 2]]);
git.command('tag', [['--file', ''], ['--message', 'message'], { operand: 'tag' }]);
// @ts-expect-error Git CMDMODE rejects a change immediately, even if the first mode is repeated later.
git.command('tag', [['--list'], ['--delete'], ['--list']]);
// @ts-expect-error CMDMODE options do not support negation.
git.command('tag', [['--list'], ['--no-list']]);
// @ts-expect-error Creation options cannot accompany implicit listing.
git.command('tag', [['--contains', 'HEAD'], ['--annotate'], { operand: 'pattern' }]);
git.command('stash push', [['--all'], ['--no-include-untracked'], ['--staged']]);
git.command('stash save', [{ operand: 'multiple' }, { operand: 'message' }, { operand: 'words' }]);
git.command('stash export', [['--print']]);
// @ts-expect-error Export requires exactly one output mode.
git.command('stash export', []);
// @ts-expect-error Export output modes conflict.
git.command('stash export', [['--print'], ['--to-ref', 'refs/stashes/export']]);
// @ts-expect-error Last untracked mode is enabled and conflicts with staged.
git.command('stash push', [['--no-include-untracked'], ['--all'], ['--staged']]);
// @ts-expect-error Store requires one commit.
git.command('stash store', []);
// @ts-expect-error Import requires exactly one commit.
git.command('stash import', [{ operand: 'a' }, { operand: 'b' }]);

git.command('config set', [{ operand: 'test.value' }, { operand: '--literal' }]);
git.command('config get', [['--type', 'int'], ['--int'], { operand: 'test.value' }]);
git.command('config get', [['--int'], ['--no-type'], ['--bool'], { operand: 'test.value' }]);
// @ts-expect-error Type callbacks reject an immediate change between nonempty types.
git.command('config get', [['--int'], ['--bool'], ['--int'], { operand: 'test.value' }]);
// @ts-expect-error Options are not parsed after the first config operand.
git.command('config get', [{ operand: 'test.value' }, ['--all']]);
// @ts-expect-error A separator after an operand would be another config value.
git.command('config set', [{ operand: 'test.value' }, ['--'], { operand: 'text' }]);
// @ts-expect-error Explicit sources are mutually exclusive.
git.command('config list', [['--global'], ['--local']]);
// @ts-expect-error Empty patterns are still specified patterns.
git.command('config set', [['--append'], ['--value', ''], { operand: 'test.value' }, { operand: 'x' }]);
// @ts-expect-error Fixed-value matching requires a pattern.
git.command('config unset', [['--fixed-value'], { operand: 'test.value' }]);
git.command('notes add', [['--ref', 'custom'], ['-m', 'one'], ['-F', 'file']]);
git.command('notes copy', [{ operand: 'HEAD~1' }]);
// @ts-expect-error --ref expands to refs/notes/, which is not a valid ref name.
git.command('notes add', [['--ref', ''], ['-m', 'one']]);
git.command('notes get-ref', [['--ref', '']]);
// @ts-expect-error Git can never open an empty note file.
git.command('notes add', [['-F', '']]);
// @ts-expect-error An empty object name never resolves.
git.command('notes show', [{ operand: '' }]);
// @ts-expect-error An empty notes ref never resolves.
git.command('notes merge', [{ operand: '' }]);
git.command('notes remove', [['--stdin'], { operand: 'HEAD' }], { stdin: 'HEAD~1\n' });
// @ts-expect-error Copy reads all objects from stdin when selected.
git.command('notes copy', [['--stdin'], { operand: 'HEAD' }]);
// @ts-expect-error Explicit strategy selects merge, not continuation.
git.command('notes merge', [['--commit'], ['--strategy', 'ours']]);
// @ts-expect-error Merge needs one ref in normal mode.
git.command('notes merge', []);
git.command('stash create', [{ operand: '--help' }, { operand: '--' }]);
// @ts-expect-error Stash create does not parse options or a separator.
git.command('stash create', [['--']]);
// @ts-expect-error parse_pathspec rejects an empty stash pathspec after option parsing.
git.command('stash push', [['--'], { operand: '' }]);
// @ts-expect-error Assumed push applies the same pathspec check.
git.command('stash', [['--'], { operand: '' }]);
// Help exits before the pathspec is parsed.
git.command('stash push', [['-h'], ['--'], { operand: '' }]);
git.command('stash push', [['--'], { operand: 'path' }]);
// @ts-expect-error An empty stash reference expands to refs/stash@{}, which never resolves.
git.command('stash apply', [{ operand: '' }]);
// @ts-expect-error Drop resolves the same empty reference.
git.command('stash drop', [{ operand: '' }]);
// @ts-expect-error Pop resolves the same empty reference, with or without --index.
git.command('stash pop', [['--index'], { operand: '' }]);
// @ts-expect-error Root dispatch reaches the same child check.
git.command('stash', [{ operand: 'apply' }, { operand: '' }]);
// Help exits before the reference is resolved.
git.command('stash apply', [{ operand: '' }, ['-h']]);
git.command('stash apply', [{ operand: '0' }]);
// @ts-expect-error The explicit expansion of an empty reference is refused the same way.
git.command('stash apply', [{ operand: 'refs/stash@{}' }]);
// @ts-expect-error Show resolves the same explicit expansion.
git.command('stash show', [{ operand: 'refs/stash@{}' }]);
// @ts-expect-error The reference is resolved before a later completion helper exits.
git.command('stash show', [{ operand: 'refs/stash@{}' }, ['--git-completion-helper']]);
// @ts-expect-error The empty reference is resolved before the completion helper too.
git.command('stash show', [['--git-completion-helper'], { operand: '' }]);
// @ts-expect-error So is the stash revision count.
git.command('stash show', [{ operand: '0' }, { operand: '1' }, ['--git-completion-helper']]);
git.command('stash show', [{ operand: 'stash@{0}' }, ['--git-completion-helper']]);
git.command('stash show', [{ operand: 'refs/stash@{}' }, ['-h']]);
// @ts-expect-error The explicit expansion is never a stash reference for stash branch.
git.command('stash branch', [{ operand: 'topic' }, { operand: 'refs/stash@{}' }]);
// @ts-expect-error Export cannot find refs/stash@{} as a stash entry.
git.command('stash export', [['--print'], { operand: 'refs/stash@{}' }]);
git.command('stash apply', [{ operand: 'stash@{0}' }]);
// @ts-expect-error An empty branch name fails checkout -b.
git.command('stash branch', [{ operand: '' }]);
// @ts-expect-error An empty stash reference after the branch name never resolves.
git.command('stash branch', [{ operand: 'topic' }, { operand: '' }]);
git.command('stash branch', [{ operand: 'topic' }, { operand: '0' }]);
// @ts-expect-error An empty commit name never resolves, even with --quiet.
git.command('stash store', [['-q'], { operand: '' }]);
// @ts-expect-error An empty revision is never a valid exported stash.
git.command('stash import', [{ operand: '' }]);
// @ts-expect-error An empty stash entry cannot be found for export.
git.command('stash export', [['--print'], { operand: '0' }, { operand: '' }]);
git.command('stash export', [['--print'], { operand: '0' }]);
// @ts-expect-error checkout -b refuses a branch name that fails check_branch_ref.
git.command('stash branch', [{ operand: 'a..b' }]);
// @ts-expect-error HEAD is never a valid new branch name.
git.command('stash branch', [{ operand: 'HEAD' }, { operand: '0' }]);
git.command('stash branch', [{ operand: 'topic/name' }]);
// @ts-expect-error refs_update_ref refuses a --to-ref that fails check_refname_format.
git.command('stash export', [['--to-ref', 'a..b']]);
// @ts-expect-error An empty --to-ref is not a ref name.
git.command('stash export', [['--to-ref', '']]);
// @ts-expect-error The pseudoref FETCH_HEAD cannot be updated.
git.command('stash export', [['--to-ref', 'FETCH_HEAD']]);
git.command('stash export', [['--to-ref', 'HEAD']]);
git.command('stash export', [['--to-ref', 'out'], { operand: '0' }]);
// The last --to-ref is cleared by --no-to-ref before --print is chosen.
git.command('stash export', [['--to-ref', 'a..b'], ['--no-to-ref'], ['--print']]);
// @ts-expect-error parse_pathspec rejects an empty add pathspec after the final checks.
git.command('add', [['--'], { operand: '' }]);
// @ts-expect-error Interactive add parses the same pathspec, even after edit mode.
git.command('add', [['-e'], ['-i'], { operand: '' }]);
// Final edit mode passes operands to revision parsing, which stays delegated.
git.command('add', [['-e'], { operand: '' }]);
git.command('add', [['-h'], { operand: '' }]);

git.command('log', [['--default', 'HEAD'], ['--format', '%s']]);
git.command('log', [['--graph'], ['--reverse'], ['--reverse']]);
git.command('log', [['--max-count', -1], ['--max-count-oldest', 1]]);
git.command('log', [['--max-count-oldest', 1], ['-n', 2]]);
git.command('log', [['--cherry-pick'], ['--cherry']]);
git.command('diff', [['--name-only'], ['-s']]);
git.command('diff', [['-s'], ['--name-only'], ['-p']]);
git.command('diff', [['-S', 'needle'], ['--pickaxe-regex']]);
git.command('show', [['--combined-all-paths'], ['--dd']]);
git.command('diff-files', []);
git.command('diff-index', [{ operand: 'HEAD' }]);
git.command('diff-tree', [['--stdin'], ['--stdin']], { stdin: '' });
// @ts-expect-error Graph and reverse cannot coexist.
git.command('log', [['--graph'], ['--reverse']]);
// @ts-expect-error Reflog filters require reflog traversal.
git.command('log', [['--grep-reflog', 'pattern']]);
// @ts-expect-error A later reset cannot undo an immediately rejected transition.
git.command('log', [['--max-count-oldest', 1], ['--max-count', 1], ['--max-count-oldest', 1]]);
// @ts-expect-error A preceding finite count rejects entry into oldest mode.
git.command('log', [['--max-count', 1], ['--max-count-oldest', 1]]);
// @ts-expect-error --skip rejects oldest mode even for zero.
git.command('log', [['--max-count-oldest', 1], ['--skip', 0]]);
// @ts-expect-error --cherry sets the mark bit before --cherry-pick checks it.
git.command('log', [['--cherry'], ['--cherry-pick']]);
// @ts-expect-error Revision stdin cannot be requested twice.
git.command('log', [['--stdin'], ['--stdin']]);
// @ts-expect-error Final bitmask contains suppressed output and name-only.
git.command('diff', [['-s'], ['--name-only']]);
// Older native callbacks accept this overwritten empty pattern; runtime selects the executable profile.
git.command('diff', [['-S', ''], ['-S', 'nonempty']]);
// @ts-expect-error Pickaxe kinds conflict.
git.command('diff', [['-S', 'one'], ['-G', 'two']]);
// @ts-expect-error A first-parent merge diff is not combined output.
git.command('show', [['--dd'], ['--combined-all-paths']]);
// Older native profiles clear the filename; selected-profile validation occurs at runtime.
git.command('commit', [['--file', 'message'], ['--no-file'], ['--message', 'text']]);
// @ts-expect-error A retained ordinary filename conflicts with a message in every profile.
git.command('commit', [['--file', 'message'], ['--message', 'text']]);

git.command('diff --no-index', [{ operand: 'left' }, { operand: 'right' }]);
// @ts-expect-error No-index uses the diff parser without revision traversal flags.
git.command('diff --no-index', [['--graph'], { operand: 'left' }, { operand: 'right' }]);
// @ts-expect-error Two comparison paths are required.
git.command('diff --no-index', [{ operand: 'left' }]);
// @ts-expect-error A -n count also blocks oldest mode unless it is -1.
git.command('log', [['-n', 2], ['--max-count-oldest', 1]]);

// The inventory includes a removed spelling that Git recognizes only to reject.
git.command('log', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('log', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
git.command('show', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('show', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
git.command('diff', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('diff', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
git.command('diff-files', [['--unpacked']]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('diff-files', [['--unpacked', 'HEAD']]);
git.command('diff-index', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('diff-index', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);
git.command('diff-tree', [['--unpacked'], { operand: 'HEAD' }]);
// @ts-expect-error Git rejects --unpacked=<packfile>; only the bare flag is supported.
git.command('diff-tree', [['--unpacked', 'HEAD'], { operand: 'HEAD' }]);

git.command('reflog show', [['--grep-reflog', 'pattern']]);
git.command('reflog show', [['--reverse'], ['--reverse']]);
// @ts-expect-error Reflog traversal is already active before the graph option.
git.command('reflog show', [['--graph']]);
// @ts-expect-error Reverse conflicts with the command's implicit reflog traversal.
git.command('reflog show', [['--reverse']]);
git.command('reflog exists', [{ operand: 'HEAD' }, { operand: 'ignored extra' }]);
git.command('reflog expire', [['--single-worktree']]);
git.command('reflog expire', [['--all'], { operand: 'HEAD' }]);
git.command('reflog drop', []);
git.command('reflog drop', [{ operand: 'refs/heads/temporary' }]);
// @ts-expect-error Drop prohibits explicit refs with --all (expire does not).
git.command('reflog drop', [['--all'], { operand: 'HEAD' }]);
// @ts-expect-error A ref is required by exists.
git.command('reflog exists', []);
// @ts-expect-error List takes no operands.
git.command('reflog list', [{ operand: 'HEAD' }]);
const nullOid = '0000000000000000000000000000000000000000';
git.command('reflog write', [{ operand: 'HEAD' }, { operand: nullOid }, { operand: nullOid }, { operand: 'message' }]);
// @ts-expect-error The first 40 characters of an object ID must be hex digits.
git.command('reflog write', [{ operand: 'HEAD' }, { operand: 'old' }, { operand: 'new' }, { operand: 'message' }]);
// @ts-expect-error A one-level ref name that is not a root ref is refused.
git.command('reflog write', [{ operand: 'main' }, { operand: nullOid }, { operand: nullOid }, { operand: 'm' }]);
// @ts-expect-error A reflog entry needs a name before @{.
git.command('reflog delete', [{ operand: '@{0}' }]);
// @ts-expect-error Git cannot parse this expiry date.
git.command('reflog expire', [['--expire', 'bogus']]);
git.command('reflog expire', [['--expire', '2.weeks.ago']]);
// @ts-expect-error Write requires four operands.
git.command('reflog write', [{ operand: 'HEAD' }]);
git.command('stash show', [['-S', 'needle'], ['-n', 1], ['-p']]);
// @ts-expect-error Non-dash --default values become stash operands before revision parsing.
git.command('stash show', [['--default', 'HEAD']]);
// @ts-expect-error Only one stash operand is accepted.
git.command('stash show', [{ operand: 'one' }, { operand: 'two' }]);

git.command('log', [['--filter', 'blob:none'], ['--objects']]);
git.command('log', [['--filter', 'blob:none'], ['--no-filter']]);
// @ts-expect-error Active object filters require object enumeration.
git.command('log', [['--filter', 'blob:none']]);
git.command('diff', [['-s'], ['--name-only'], ['--dirstat']]);

// @ts-expect-error The explicit empty word becomes an invalid empty stash reference.
git.command('stash show', [['-I', ''], ['-p']]);
// @ts-expect-error The explicit empty order-file value becomes an invalid empty stash reference.
git.command('stash show', [['-O', ''], ['-p']]);
git.command('stash show', [['--ignore-matching-lines', ''], ['-p']]);

git.command('merge', [['--quit']]);
git.command('merge', [['--no-ff'], ['--ff-only'], ['--squash'], { operand: 'HEAD' }]);
git.command('merge', [['--squash'], ['--commit'], ['--no-commit'], { operand: 'HEAD' }]);
git.command('merge', [['--cleanup', 'bad'], ['--cleanup', 'strip'], { operand: 'HEAD' }]);
// @ts-expect-error A merge continuation must be the only argument, even when repeated.
git.command('merge', [['--quit'], ['--quit']]);
// @ts-expect-error A separator also counts as an extra argument.
git.command('merge', [['--quit'], ['--']]);
// @ts-expect-error Squash cannot use a final no-ff request.
git.command('merge', [['--squash'], ['--no-ff'], { operand: 'HEAD' }]);
// @ts-expect-error Cleanup validates its final value.
git.command('merge', [['--cleanup', 'bad'], { operand: 'HEAD' }]);
git.command('rebase', [['--empty', 'AsK'], { operand: 'HEAD' }]);
git.command('rebase', [['--empty', 'KEEP'], { operand: 'HEAD' }]);
git.command('rebase', [['--interactive'], ['--merge'], { operand: 'HEAD' }]);
git.command('rebase', [['--apply'], ['--keep-base'], ['--no-reapply-cherry-picks'], { operand: 'HEAD' }]);
git.command('rebase', [['--reschedule-failed-exec'], { operand: 'HEAD' }]);
git.command('rebase', [['-C', '2'], ['--ignore-whitespace'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Backend conflicts fail immediately, before a later flag can restore the first backend.
git.command('rebase', [['--apply'], ['--merge'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Both forms of keep-empty imply merge immediately.
git.command('rebase', [['--no-keep-empty'], ['--apply'], { operand: 'HEAD' }]);
// @ts-expect-error Reapply-cherry-picks negation still implies merge without keep-base.
git.command('rebase', [['--apply'], ['--no-reapply-cherry-picks'], { operand: 'HEAD' }]);
// @ts-expect-error Root has no separate upstream operand.
git.command('rebase', [['--root'], { operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error Implicit whitespace strategy is selected before queued apply arguments.
git.command('rebase', [['-C', '2'], ['--ignore-whitespace'], { operand: 'HEAD' }]);
// @ts-expect-error ASCII case folding does not accept arbitrary enum words.
git.command('rebase', [['--empty', 'invalid'], { operand: 'HEAD' }]);
// @ts-expect-error Unicode lookalikes are not ASCII enum variants.
git.command('rebase', [['--empty', 'ASK'], { operand: 'HEAD' }]);
git.command('rebase', [['--trailer', 'Reviewed-by: Test'], ['--exec', 'make test'], { operand: 'HEAD' }]);
git.command('rebase', [['--apply'], ['-C', '3'], ['--whitespace', 'fix'], { operand: 'HEAD' }]);
git.command('rebase', [['--apply'], ['--whitespace', ''], { operand: 'HEAD' }]);
// @ts-expect-error An empty trailer is refused before the rebase starts.
git.command('rebase', [['--trailer', ''], { operand: 'HEAD' }]);
// @ts-expect-error A trailer cannot start with its separator.
git.command('rebase', [['--trailer', '=value'], { operand: 'HEAD' }]);
// @ts-expect-error An exec command of only blanks is empty.
git.command('rebase', [['--exec', ' \t'], { operand: 'HEAD' }]);
// @ts-expect-error An exec command cannot span lines.
git.command('rebase', [['--exec', 'true\nfalse'], { operand: 'HEAD' }]);
// @ts-expect-error The apply context takes digits only.
git.command('rebase', [['--apply'], ['-C', 'x'], { operand: 'HEAD' }]);
// @ts-expect-error Whitespace takes one of apply's actions.
git.command('rebase', [['--apply'], ['--whitespace', 'bogus'], { operand: 'HEAD' }]);
// @ts-expect-error An empty onto never names a commit.
git.command('rebase', [['--onto', ''], { operand: 'HEAD' }]);
// @ts-expect-error An empty operand never names a commit.
git.command('rebase', [{ operand: '' }]);
git.command('cherry-pick', [['--quit'], ['--quit'], ['--edit']]);
git.command('cherry-pick', [['--quit'], ['--strategy', 'unused']]);
git.command('cherry-pick', [['--quit'], ['-S']]);
git.command('cherry-pick', [['--mainline', 4294967297], ['--no-mainline'], ['--quit']]);
git.command('revert', [['--quit'], ['--strategy-option', ''], ['--no-strategy-option']]);
git.command('revert', [['--reference'], { operand: 'HEAD' }]);
// @ts-expect-error The same C identifier denotes different extra-option tables; reference is revert-only.
git.command('cherry-pick', [['--reference'], { operand: 'HEAD' }]);
// @ts-expect-error Fast-forward replay is cherry-pick-only.
git.command('revert', [['--ff'], { operand: 'HEAD' }]);
// @ts-expect-error Cherry-pick empty enum is case-sensitive, unlike rebase.
git.command('cherry-pick', [['--empty', 'KEEP'], { operand: 'HEAD' }]);
// @ts-expect-error Empty string-list entries still activate strategy options.
git.command('cherry-pick', [['--quit'], ['--strategy-option', '']]);
// @ts-expect-error Continuation rejects leftover revision options.
git.command('cherry-pick', [['--quit'], ['--max-count', 1]]);
// @ts-expect-error A revision argument or revision parser option is required.
git.command('cherry-pick', []);
// @ts-expect-error Fast-forward replay cannot request editing.
git.command('cherry-pick', [['--ff'], ['--edit'], { operand: 'HEAD' }]);
git.command('merge-base', [['--independent']]);
git.command('merge-base', [['--all'], ['--fork-point'], { operand: 'HEAD' }]);
// @ts-expect-error Ancestor testing needs exactly two commits.
git.command('merge-base', [['--is-ancestor'], { operand: 'a' }, { operand: 'b' }, { operand: 'c' }]);
// @ts-expect-error All and independent modes conflict.
git.command('merge-base', [['--all'], ['--independent'], { operand: 'HEAD' }]);
git.command('commit-tree', [['-m', 'first'], ['-F', 'file'], { operand: 'HEAD^{tree}' }]);
// @ts-expect-error Commit-tree requires one tree.
git.command('commit-tree', []);

// @ts-expect-error Zero is rejected by the native mainline callback on both supported C ABIs.
git.command('cherry-pick', [['--mainline', 0], { operand: 'HEAD' }]);
// @ts-expect-error A later clear cannot hide an invalid earlier mainline value.
git.command('revert', [['-m', -1], ['--no-mainline'], ['--quit']]);
// @ts-expect-error Fractional mainline values are invalid before continuation dispatch.
git.command('cherry-pick', [['--mainline', 1.5], ['--no-mainline'], ['--quit']]);
// The execution ABI is unknown to declarations: LLP64 saturates positive overflow.
git.command('cherry-pick', [['--mainline', 4294967296], ['--no-mainline'], ['--quit']]);
// @ts-expect-error Either accepting ABI normalizes mainline to a nonzero value incompatible with quit.
git.command('cherry-pick', [['--mainline', 4294967297], ['--quit']]);

git.command('tag', [['--list'], ['--no-trailer']]);
git.command('tag', [['--trailer', 'Reviewed-by: Test'], ['--no-trailer']]);
git.command('tag', [['--contains', 'HEAD'], ['--no-trailer']]);
// @ts-expect-error A trailer added after a clear still requires creation mode.
git.command('tag', [['--list'], ['--no-trailer'], ['--trailer', 'Reviewed-by: Test']]);
// @ts-expect-error An empty rebase-merges value still requests the merge backend.
git.command('rebase', [['--apply'], ['--rebase-merges', ''], { operand: 'HEAD' }]);

git.command('apply', [['--3way'], ['--ours'], ['--theirs']]);
git.command('apply', [['--reject'], ['--3way'], ['--no-reject']]);
git.command('apply', [['--cached'], ['--intent-to-add']]);
// @ts-expect-error Three-way application cannot produce rejects.
git.command('apply', [['--reject'], ['--3way']]);
// @ts-expect-error A resolution variant requires three-way application.
git.command('apply', [['--ours']]);
// @ts-expect-error Callback rejects invalid values even if later overwritten.
git.command('apply', [['--whitespace', 'BAD'], ['--whitespace', 'warn']]);
// @ts-expect-error Negated native callback aborts Git 2.55 and is omitted.
git.command('apply', [['--no-directory']]);
git.command('am', [['--continue'], ['--resolved'], ['-r']]);
git.command('am', [['--show-current-patch'], ['--show-current-patch', 'raw']]);
git.command('am', [['--show-current-patch', 'diff'], ['--show-current-patch', 'diff']]);
git.command('am', [['--quit'], ['--whitespace', 'invalid'], { operand: 'ignored-in-stray-state' }]);
// @ts-expect-error Changing the native callback's enum value changes the mode.
git.command('am', [['--show-current-patch', 'raw'], ['--show-current-patch', 'diff']]);
// @ts-expect-error Native mode conflict survives later repetition.
git.command('am', [['--continue'], ['--skip'], ['--continue']]);
// @ts-expect-error Callback and fixed modes share the same native variable.
git.command('am', [['--continue'], ['--show-current-patch']]);
// @ts-expect-error Case-sensitive enum callback.
git.command('am', [['--empty', 'KEEP']]);

// OPTION_UNSIGNED is a checked uint32 in Git 2.55, including before later replacement.
git.command('apply', [['-C', 0]]);
git.command('apply', [['-C', 4294967295]]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
git.command('apply', [['-C', -1], ['-C', 1]]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
git.command('apply', [['-C', 4294967296], ['-C', 1]]);
declare const unsignedContextUnion: 0 | -1;
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
git.command('apply', [['-C', unsignedContextUnion]]);

declare const patchMode: 'raw' | 'diff';
git.command('am', [['--show-current-patch', patchMode]]);
// @ts-expect-error The incoming union can switch from raw to diff.
git.command('am', [['--show-current-patch', 'raw'], ['--show-current-patch', patchMode]]);
// @ts-expect-error The accumulated union can differ from the incoming raw mode.
git.command('am', [['--show-current-patch', patchMode], ['--show-current-patch', 'raw']]);
// @ts-expect-error Equal unions do not prove that both runtime selections are identical.
git.command('am', [['--show-current-patch', patchMode], ['--show-current-patch', patchMode]]);

declare const signedCountUnion: 1 | 2147483648;
declare const validCountUnion: 1 | 2;
git.command('apply', [['-p', validCountUnion]]);
// Older atoi accepts both signedCountUnion members before a later replacement.
git.command('apply', [['-p', signedCountUnion], ['-p', 1]]);
// Older revision count also accepts every member of this union.
git.command('rev-list', [['--max-count', signedCountUnion], { operand: 'HEAD' }]);

git.command('am', [['--quit'], ['--no-whitespace']]);
git.command('am', [['--no-directory'], ['--abort']]);
git.command('am', [['--show-current-patch', 'diff'], ['--no-directory']]);
// @ts-expect-error Normal patch application would reach Git's aborting negated callback.
git.command('am', [['--no-whitespace']]);
// @ts-expect-error A later positive setting does not remove the queued negation.
git.command('am', [['--no-directory'], ['--directory', 'safe']]);
// @ts-expect-error Continue may apply later patches and is not a pre-apply exit.
git.command('am', [['--continue'], ['--no-whitespace']]);

git.command('ls-files', [['--format', '%(path)'], ['--unmerged']]);
git.command('ls-files', [['--ignored'], ['--cached'], ['--exclude', '']]);
// @ts-expect-error Explicit stage output conflicts with a custom format.
git.command('ls-files', [['--format', '%(path)'], ['--stage']]);
// @ts-expect-error Ignored output requires an explicit exclude source.
git.command('ls-files', [['--ignored'], ['--cached']]);
git.command('ls-tree', [['--name-only'], ['--name-only'], { operand: 'HEAD' }]);
// Legacy bit modes permit both spellings; the selected modern parser retains its runtime conflict.
git.command('ls-tree', [['--name-only'], ['--name-status'], { operand: 'HEAD' }]);
git.command('for-each-ref', [['--start-after', 'refs/heads/a'], ['--no-sort'], ['--sort', 'refname']]);
// @ts-expect-error The default sort entry plus an explicit sort conflicts with start-after.
git.command('for-each-ref', [['--start-after', 'refs/heads/a'], ['--sort', 'refname']]);
// @ts-expect-error Only one quoting style can remain active.
git.command('for-each-ref', [['--shell'], ['--python']]);
git.command('check-attr', [['--stdin'], { operand: 'text' }, { operand: 'diff' }]);
git.command('check-attr', [['-z'], { operand: 'text' }, ['--'], { operand: 'tracked' }]);
// @ts-expect-error Without --all, attributes must precede the separator.
git.command('check-attr', [['--'], { operand: 'tracked' }]);
// @ts-expect-error Stdin path mode excludes explicit paths after the separator.
git.command('check-attr', [['--stdin'], { operand: 'text' }, ['--'], { operand: 'tracked' }]);
git.command('check-ignore', [['--stdin'], ['--quiet']]);
// @ts-expect-error NUL input requires stdin for check-ignore (unlike check-attr).
git.command('check-ignore', [['-z'], { operand: 'tracked' }]);
git.command('check-mailmap', [['--stdin'], { operand: 'Test <test@example.com>' }]);
git.command('show-ref', [['--exclude-existing'], { operand: 'ignored' }]);
// @ts-expect-error Exists takes exactly one ref.
git.command('show-ref', [['--exists'], { operand: 'HEAD' }, { operand: 'other' }]);
git.command('symbolic-ref', [{ operand: 'HEAD' }]);
// @ts-expect-error HEAD cannot be deleted.
git.command('symbolic-ref', [['--delete'], { operand: 'HEAD' }]);
declare const templateTarget: `${string}/main`;
// A template target is not a singleton value, so runtime validation decides it.
git.command('symbolic-ref', [{ operand: 'HEAD' }, { operand: templateTarget }]);
git.command('symbolic-ref', [{ operand: 'HEAD' }, { operand: 'refs/heads/main' }]);
// @ts-expect-error HEAD can point only below refs/.
git.command('symbolic-ref', [{ operand: 'HEAD' }, { operand: 'heads/main' }]);
declare const mixedTarget: 'refs/heads/main' | 'heads/main';
// @ts-expect-error A union is checked member by member.
git.command('symbolic-ref', [{ operand: 'HEAD' }, { operand: mixedTarget }]);
declare const refsTargets: 'refs/heads/a' | 'refs/heads/b';
git.command('symbolic-ref', [{ operand: 'HEAD' }, { operand: refsTargets }]);
git.command('describe', [['--contains'], ['--dirty'], { operand: 'HEAD' }]);
// @ts-expect-error Dirty restricts operands when contains delegation is inactive.
git.command('describe', [['--dirty'], { operand: 'HEAD' }]);
// @ts-expect-error Long describe output requires nonzero abbreviation.
git.command('describe', [['--long'], ['--abbrev', 0]]);
git.command('name-rev', [['--stdin'], ['--no-stdin'], ['--all']]);
// @ts-expect-error Deprecated stdin remains active despite negating annotate-stdin.
git.command('name-rev', [['--stdin'], ['--no-annotate-stdin'], ['--all']]);
git.command('cherry', [{ operand: 'a' }, { operand: 'b' }, { operand: 'c' }, { operand: 'd' }]);
git.command('format-rev', [['--format', '%H'], ['--stdin-mode', 'bad'], ['--stdin-mode', 'revs']]);
// @ts-expect-error Required stdin mode is missing.
git.command('format-rev', [['--format', '%H']]);
git.command('check-ref-format', [['--branch'], { operand: 'topic' }]);
// @ts-expect-error Branch shorthand cannot be combined with another flag.
git.command('check-ref-format', [['--branch'], ['--normalize'], { operand: 'topic' }]);
// @ts-expect-error This manual parser does not recognize --.
git.command('check-ref-format', [['--'], { operand: 'refs/heads/topic' }]);
git.command('write-tree', [{ operand: 'ignored' }]);
git.command('mktree', [{ operand: 'ignored' }]);
git.command('mktag', [{ operand: 'ignored' }]);
git.command('show-index', [{ operand: 'ignored' }]);
git.command('patch-id', [['--stable'], { operand: 'ignored' }]);
git.command('unpack-file', [{ operand: 'HEAD:tracked' }]);
git.command('verify-commit', [{ operand: 'HEAD' }]);
git.command('verify-tag', [{ operand: 'v1' }]);
git.command('verify-pack', [{ operand: 'pack.idx' }]);
git.command('count-objects', [['--verbose']]);
git.command('stripspace', [['--comment-lines']]);
git.command('ls-remote', [['--refs'], { operand: '.' }, { operand: '--literal-pattern' }]);
// @ts-expect-error Options must precede the remote operand.
git.command('ls-remote', [{ operand: '.' }, ['--refs']]);
// @ts-expect-error The push tag shorthand needs the tag name that follows it.
git.command('push', [{ operand: 'origin' }, { operand: 'main' }, { operand: 'tag' }]);
git.command('push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'tag' }]);
// @ts-expect-error --delete accepts only plain ref names.
git.command('push', [['--delete'], { operand: 'origin' }, { operand: 'a:b' }]);
// @ts-expect-error --delete refuses an empty name.
git.command('push', [['-d'], { operand: 'origin' }, { operand: '' }]);
// The repository word may contain ':' and the word after 'tag' is a tag name.
git.command('push', [['--delete'], { operand: 'host:repo' }, { operand: 'tag' }, { operand: 'v1' }]);
git.command('push', [['--delete'], ['--no-delete'], { operand: 'origin' }, { operand: 'a:b' }]);
// @ts-expect-error Push options cannot contain newlines.
git.command('push', [['-o', 'a\nb'], { operand: 'origin' }]);
git.command('push', [['-o', 'a\nb'], ['--no-push-option'], { operand: 'origin' }]);
// @ts-expect-error The fetch tag shorthand needs the tag name that follows it.
git.command('fetch', [{ operand: 'origin' }, { operand: 'tag' }]);
git.command('fetch', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v1' }]);
// With --multiple every word is a remote, and --negotiate-only does not read refspecs.
git.command('fetch', [['--multiple'], { operand: 'origin' }, { operand: 'tag' }]);
git.command('fetch', [['--negotiate-only'], { operand: 'origin' }, { operand: 'tag' }]);
// @ts-expect-error pull forwards a refspec word 'tag' to fetch, which needs the tag name after it.
git.command('pull', [{ operand: 'origin' }, { operand: 'tag' }]);
git.command('pull', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v1' }]);
git.command('pull', [{ operand: 'tag' }]);
// @ts-expect-error The tag name must form a valid refspec: refs/tags/ is not a ref name.
git.command('push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: '' }]);
// @ts-expect-error A deleted name must be a valid ref name.
git.command('push', [['--delete'], { operand: 'origin' }, { operand: 'bad name' }]);
// @ts-expect-error A deleted name cannot be a pattern.
git.command('push', [['--delete'], { operand: 'origin' }, { operand: 'a*' }]);
// @ts-expect-error fetch expands the tag shorthand to refs/tags/<tag>:refs/tags/<tag>.
git.command('fetch', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'a.' }]);
// @ts-expect-error pull forwards the expanded tag refspec to fetch.
git.command('pull', [{ operand: 'origin' }, { operand: 'tag' }, { operand: '.x' }]);
// A ':' splits the push refspec and '*' makes a pattern, so these stay accepted.
git.command('push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'a:b' }]);
git.command('push', [{ operand: 'origin' }, { operand: 'tag' }, { operand: 'v*' }]);
git.command('push', [['--delete'], { operand: 'origin' }, { operand: 'tag' }, { operand: '@' }]);
// Git expands a deleted name to ':<name>', so a leading '+' is part of the ref name.
git.command('push', [['--delete'], { operand: 'origin' }, { operand: '+.topic' }]);
git.command('pull', [['--quiet'], ['--help-all']]);
git.command('push', [['--help-all']]);
git.command('clone', [['--help-all']]);
git.command('fetch', [['--all'], ['--help-all']]);
// @ts-expect-error clone --origin must form a valid remote-tracking refspec.
git.command('clone', [['--origin', 'up stream'], { operand: 'source' }]);
// @ts-expect-error A remote name component cannot end with .lock.
git.command('clone', [['--origin', 'a.lock/b'], { operand: 'source' }]);
git.command('clone', [['--origin', 'up/stream'], { operand: 'source' }]);
// @ts-expect-error A recursive clone cannot use both --reference and --reference-if-able.
git.command('clone', [['--recursive'], ['--reference', 'a'], ['--reference-if-able', 'b'], { operand: 'source' }]);
git.command('clone', [['--recursive'], ['--reference', 'a'], ['--reference-if-able', 'b'], ['--no-reference'], { operand: 'source' }]);
// @ts-expect-error A clone --config key needs a section and a variable name.
git.command('clone', [['-c', 'a=b'], { operand: 'source' }]);
// @ts-expect-error A clone --config key cannot end with a dot.
git.command('clone', [['--config', 'core.=x'], { operand: 'source' }]);
git.command('clone', [['-c', 'core.autocrlf=false'], ['-c', '.x.y=1'], { operand: 'source' }]);
// A word that may be the tag shorthand consumes the next word, so it stays a runtime check.
const pushWord: string = String(Date.now());
git.command('push', [['--delete'], { operand: 'origin' }, { operand: pushWord }, { operand: 'a:b' }]);

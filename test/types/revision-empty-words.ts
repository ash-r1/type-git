import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'log', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// An earlier --ignore-missing skips the empty word.
command(git, 'log', [['--ignore-missing'], { operand: '' }]);
command(git, 'log', [['--ignore-missing'], { operand: '' }, ['--ignore-missing']]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
command(git, 'log', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error --ignore-missing never skips an empty pathspec.
command(git, 'log', [['--ignore-missing'], ['--'], { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'show', [{ operand: '' }]);
command(git, 'show', [['--ignore-missing'], { operand: '' }]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
command(git, 'diff-tree', [{ operand: '' }, ['--ignore-missing'], { operand: 'HEAD' }]);
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// shortlog parses every option before the revision words.
command(git, 'shortlog', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'shortlog', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'whatchanged', [['--i-still-use-this'], ['--'], { operand: '' }]);
// @ts-expect-error A lone "^" negates an empty revision.
command(git, 'log', [{ operand: '^' }]);
command(git, 'log', [['--ignore-missing'], { operand: '^' }]);
// @ts-expect-error A later --ignore-missing does not reach back to a lone "^".
command(git, 'diff-tree', [{ operand: '^' }, ['--ignore-missing'], { operand: 'HEAD' }]);
// After "--" a lone "^" is an ordinary pathspec.
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '^' }]);
// @ts-expect-error An object name that starts with "^" or "~" never resolves after a leading "^".
command(git, 'log', [{ operand: '^^HEAD' }]);
// @ts-expect-error With "--", a "~" object name is a bad revision.
command(git, 'show', [{ operand: '~1' }, ['--']]);
// Without "--" Git tries "~1" as a path, which depends on the work tree.
command(git, 'show', [{ operand: '~1' }]);
// "^@" and "^!" can name refs, so Git decides them.
command(git, 'log', [{ operand: '^@' }]);
command(git, 'log', [{ operand: '^!' }]);
command(git, 'shortlog', [['--ignore-missing'], { operand: '^~' }]);
// Without "--", a word after a path is a path, so only the first word is a sure revision.
command(git, 'log', [{ operand: 'f' }, { operand: '^' }]);
command(git, 'log', [{ operand: 'f' }, { operand: '^^HEAD' }]);
// @ts-expect-error With "--", every earlier word is a revision.
command(git, 'log', [{ operand: 'f' }, { operand: '^' }, ['--']]);
// @ts-expect-error A lone "^" first, before a later --ignore-missing.
command(git, 'log', [{ operand: '^' }, ['--ignore-missing']]);
// @ts-expect-error A first "^" word that never resolves, before a later --ignore-missing.
command(git, 'log', [{ operand: '^^' }, ['--ignore-missing']]);
// @ts-expect-error The same word, with a repeated later --ignore-missing.
command(git, 'show', [{ operand: '^~1' }, ['--ignore-missing'], ['--ignore-missing']]);
// @ts-expect-error With "--" every earlier word is a revision; "~1" never resolves.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '~1' }, ['--ignore-missing'], ['--']]);
// @ts-expect-error With "--", ":" never resolves either.
command(git, 'diff-tree', [{ operand: ':' }, ['--ignore-missing'], ['--']]);
// @ts-expect-error whatchanged reads its words in the same order.
command(git, 'whatchanged', [['--i-still-use-this'], { operand: '^:' }, ['--ignore-missing']]);
// An earlier --ignore-missing skips them.
command(git, 'log', [['--ignore-missing'], { operand: '^^' }]);
command(git, 'log', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '~1' }, ['--']]);
// @ts-expect-error Without "--" "~1" starts the paths, so a later option word is refused.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '~1' }, ['--ignore-missing']]);
// @ts-expect-error The same for a first word.
command(git, 'log', [{ operand: '~1' }, ['--ignore-missing']]);
// Without "--" and without a later option, "~1" may be a path, so it stays with Git.
command(git, 'log', [{ operand: '~1' }]);
// shortlog parses every option before the revision words.
command(git, 'shortlog', [{ operand: '^^' }, ['--ignore-missing']]);
command(git, 'shortlog', [{ operand: '~1' }, ['--ignore-missing'], ['--']]);
// A runtime word stays a runtime check.
declare const word: string;
command(git, 'log', [{ operand: word }, ['--ignore-missing'], ['--']]);
// @ts-expect-error Without "--", an option word that setup_revisions reads after "~1" is refused.
command(git, 'log', [{ operand: '~1' }, ['--stat']]);
// @ts-expect-error A range with a side that never resolves is refused the same way.
command(git, 'log', [{ operand: 'HEAD..~1' }, ['--stat']]);
// A range whose sides may resolve is not.
command(git, 'log', [{ operand: 'HEAD..HEAD' }, ['--stat']]);
// @ts-expect-error A bare "^" is a bad revision, also before a later option.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '^' }, ['--oneline']]);
command(git, 'log', [['--ignore-missing'], { operand: 'HEAD' }, { operand: '^' }, ['--oneline']]);
// @ts-expect-error Without "--" a bare ".." is a path, so a later option is refused.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '..' }, ['--stat']]);
// @ts-expect-error --ignore-missing does not change that.
command(git, 'log', [['--ignore-missing'], { operand: '..' }, ['--stat']]);
// With "--" it means HEAD..HEAD.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '..' }, ['--stat'], ['--']]);
// @ts-expect-error A lone "." is a path, never a revision, so a later option is refused.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '.' }, ['--oneline']]);
// @ts-expect-error With "--" it is a bad revision.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '.' }, ['--']]);
// @ts-expect-error So is "^.".
command(git, 'show', [{ operand: '^.' }]);
// After "--" it is a path.
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '.' }]);
// @ts-expect-error "<rev>^-<n>" needs a positive parent number, so "HEAD^-0" never resolves.
command(git, 'log', [{ operand: 'HEAD' }, { operand: 'HEAD^-0' }, ['--stat']]);
// A positive parent number may resolve.
command(git, 'log', [{ operand: 'HEAD' }, { operand: 'HEAD^-1' }, ['--stat']]);
command(git, 'log', [{ operand: 'HEAD' }, { operand: 'HEAD^-' }, ['--stat']]);
command(git, 'log', [{ operand: 'HEAD^-+01' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^- 2147483647' }, ['--']]);
// @ts-expect-error With "--", a malformed parent number is a bad revision.
command(git, 'log', [{ operand: 'HEAD^-1x' }, ['--']]);
// @ts-expect-error The same for a number past INT_MAX.
command(git, 'log', [{ operand: 'HEAD^-2147483648' }, ['--']]);
// @ts-expect-error The same for a range, which Git then tries as one word.
command(git, 'log', [{ operand: 'HEAD^-1..HEAD' }, ['--']]);
// @ts-expect-error The same after a leading "^", even without "--".
command(git, 'show', [{ operand: '^HEAD^-00' }]);
// A word with ":" or "{" can resolve as a range or as the base of "^@" first, so it stays with Git.
command(git, 'log', [{ operand: ':/msg^-0^@' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{/msg^-0}..HEAD' }, ['--']]);
// @ts-expect-error Git reads only the first "^@", which here does not end the word.
command(git, 'log', [{ operand: ':/a^@b^-0^@' }, ['--']]);
// @ts-expect-error The same for the first "^!".
command(git, 'log', [{ operand: ':/a^!b^-1^!' }, ['--']]);
// @ts-expect-error The first "^@" decides before the "^!" that ends the word.
command(git, 'log', [{ operand: ':/a^-0^@^!' }, ['--']]);
// @ts-expect-error A "^!" that does not end the word leaves the whole word to "^-".
command(git, 'log', [{ operand: ':/a^!b^-0' }, ['--']]);
command(git, 'log', [{ operand: ':/a^@b^-1' }, ['--']]);
command(git, 'log', [{ operand: ':/a^-0^!^@' }, ['--']]);
command(git, 'log', [{ operand: ':/a^-0^^@' }, ['--']]);
// The base of "^!" may resolve too, and Git then checks that base.
command(git, 'log', [{ operand: ':/msg^-^!' }, ['--']]);
// @ts-expect-error A malformed parent number in that base is still refused.
command(git, 'log', [{ operand: ':/msg^-0^!' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^-2147483647' }, ['--']]);
// @ts-expect-error A 10-digit number past INT_MAX.
command(git, 'log', [{ operand: 'HEAD^-4294967297' }, ['--']]);
// @ts-expect-error A base with a "^-" suffix never resolves, so "^-" is checked on the whole word.
command(git, 'log', [{ operand: 'HEAD^-0^@' }, ['--']]);
// @ts-expect-error The same holds for "^-1^@": "HEAD^-1" is not a name get_oid can resolve.
command(git, 'log', [{ operand: 'HEAD^-1^@' }, ['--']]);
// @ts-expect-error And for "^!".
command(git, 'log', [{ operand: 'HEAD^-1^!' }, ['--']]);
command(git, 'log', [{ operand: '^-1^@' }, ['--']]);
command(git, 'log', [{ operand: '^-1^!' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{/2|^-0}^@' }, ['--']]);
// @ts-expect-error "@{1}" closes its braces, so the "^-" after it is a suffix again.
command(git, 'log', [{ operand: 'HEAD@{1}^-^!' }, ['--']]);
// A side with "@{" reads the branch configuration, whatever its name is.
command(git, 'log', [{ operand: '.x@{u}..HEAD^{/2|^-0}' }, ['--']]);
// @ts-expect-error A "^-" after "@{u}" is a suffix that never resolves.
command(git, 'log', [{ operand: '.x@{u}^-0..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'a^-0@{u}..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'a^-0@{u}^@' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{/[}]|^-0}..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{/[}]|^-0}^@' }, ['--']]);
// @ts-expect-error A "^-" after a closed "@{u}" is a suffix that never resolves.
command(git, 'log', [{ operand: 'a@{u}^-0..HEAD' }, ['--']]);
// @ts-expect-error The "^-0" after the closed "@{u}" is a suffix again.
command(git, 'log', [{ operand: 'a^-0@{u}^-0..HEAD' }, ['--']]);
// @ts-expect-error The same holds for the base of a final "^@".
command(git, 'log', [{ operand: 'a^-0@{u}^-0^@' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{commit}^-0}..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{commit}^-0}^@' }, ['--']]);
// @ts-expect-error Without a final "}", "^-0" after "^{commit}" is a suffix.
command(git, 'log', [{ operand: 'HEAD^{commit}^-0..HEAD' }, ['--']]);
// A "^-" between a "^{" and a later "}" is left to Git, which strips "^0" before it peels.
command(git, 'log', [{ operand: 'HEAD^{commit}^-0}^0..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD^{foo}^-0}..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD@{now}^-0}..HEAD' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD@{now}^-0}^@' }, ['--']]);
// @ts-expect-error Without a later "}", "^-0" after "@{now}" is a suffix.
command(git, 'log', [{ operand: 'HEAD@{now}^-0..HEAD' }, ['--']]);
// @ts-expect-error A "^-" after a closed "{...}" is a suffix as well.
command(git, 'log', [{ operand: 'HEAD..HEAD^{/x}^-0' }, ['--']]);
// @ts-expect-error Without "^!", "^@" or "..", the "^-" check still comes first.
command(git, 'log', [{ operand: ':/msg^-0' }, ['--']]);
// @ts-expect-error The same for a numeric count.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '~1' }, ['-5']]);
// @ts-expect-error diff-tree reads -h only after setup_revisions, so -h is refused there too.
command(git, 'diff-tree', [{ operand: '~1' }, ['-h']]);
// @ts-expect-error The same for an option before the -h.
command(git, 'diff-tree', [{ operand: ':' }, ['--stat'], ['-h']]);
// @ts-expect-error diff-tree hands every option to setup_revisions.
command(git, 'diff-tree', [{ operand: ':' }, ['-p']]);
// @ts-expect-error shortlog leaves the pseudo revision arguments to setup_revisions.
command(git, 'shortlog', [{ operand: '~1' }, ['--all']]);
// The first option pass of log reads --decorate before setup_revisions.
command(git, 'log', [{ operand: '~1' }, ['--decorate']]);
// An option before the word, an earlier --ignore-missing, or shortlog's own options are fine.
command(git, 'log', [['--stat'], { operand: '~1' }]);
command(git, 'log', [['--ignore-missing'], { operand: '~1' }, ['--stat']]);
command(git, 'shortlog', [{ operand: '~1' }, ['--all'], ['--ignore-missing']]);
command(git, 'shortlog', [{ operand: '~1' }, ['--stat']]);
command(git, 'log', [{ operand: word }, ['--stat']]);
// @ts-expect-error A range whose side starts with "^" never resolves, and the word starts with "^".
command(git, 'log', [{ operand: '^..HEAD' }]);
// @ts-expect-error With "--", a range with a "~" side is a bad revision.
command(git, 'log', [{ operand: 'HEAD..~1' }, ['--']]);
// @ts-expect-error With "--", a symmetric range with a "^" side is a bad revision.
command(git, 'show', [{ operand: 'HEAD...^' }, ['--']]);
// Without "--" Git tries "HEAD..~1" as a path, which depends on the work tree.
command(git, 'log', [{ operand: 'HEAD..~1' }]);
// An empty side means HEAD.
command(git, 'log', [{ operand: 'HEAD^..' }, ['--']]);
command(git, 'log', [{ operand: '..HEAD' }, ['--']]);
// A range word with ":" or "{" before its first ".." may still name one object; left to Git.
command(git, 'log', [{ operand: ':/fix..x' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD:a..b' }, ['--']]);
// @ts-expect-error After the "..", "{" cannot hold it: "HEAD.." has no "^{tree}".
command(git, 'log', [{ operand: 'HEAD..^{tree}' }, ['--']]);
// @ts-expect-error Nor can ":": the tree "~1..HEAD" before it never resolves.
command(git, 'log', [{ operand: '~1..HEAD:f' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD..HEAD:f' }, ['--']]);
// @ts-expect-error A name that starts with "." never resolves.
command(git, 'log', [{ operand: './' }, ['--']]);
// @ts-expect-error Neither with an ancestry suffix or a path.
command(git, 'show', [{ operand: '.x:f' }, ['--']]);
// @ts-expect-error A first word that starts with "^" is a revision even without "--".
command(git, 'log', [{ operand: '^.~1' }]);
// Without "--" Git tries "./" as a path.
command(git, 'log', [{ operand: './' }]);
// @ts-expect-error Describe output needs a valid ref name before "-<n>-g<hex>" (Git 2.49+).
command(git, 'log', [{ operand: '~x-1-gabcd' }, ['--']]);
// @ts-expect-error The same holds after "^".
command(git, 'log', [{ operand: '^.x-1-gabcd' }]);
// "<name>@{u}" reads branch.<name>.merge whatever the name is, so it is left to Git.
command(git, 'log', [{ operand: '.x@{u}' }, ['--']]);
command(git, 'diff-tree', [{ operand: 'HEAD..~y@{u}' }]);
// The base of a final "^@" is looked up first, and a ref may be named "-1".
command(git, 'log', [['--ignore-missing'], { operand: '^-1^@' }, ['--']]);
// @ts-expect-error --ignore-missing does not skip a "^-" parent number that strtol_i rejects.
command(git, 'log', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['--']]);
// @ts-expect-error Nor a first word that starts with "^".
command(git, 'show', [['--ignore-missing'], { operand: '^HEAD^-1x' }]);
// @ts-expect-error Nor before a later option word.
command(git, 'log', [['--ignore-missing'], { operand: 'HEAD' }, { operand: 'HEAD^-0' }, ['--stat']]);
command(git, 'log', [['--ignore-missing'], { operand: 'HEAD^-1' }, ['--']]);
// An earlier --ignore-missing skips it.
command(git, 'log', [['--ignore-missing'], { operand: '^..' }]);
// "..." has two empty sides, which mean HEAD.
command(git, 'log', [{ operand: '...' }, ['--']]);
// @ts-expect-error "...." splits into "" and ".", and a side that starts with "." never resolves.
command(git, 'log', [{ operand: '....' }, ['--']]);
// @ts-expect-error The same holds for the left side.
command(git, 'log', [{ operand: '.x..HEAD' }, ['--']]);
// @ts-expect-error A side that starts with "^" never resolves, also next to "!".
command(git, 'log', [{ operand: 'HEAD..^!' }, ['--']]);
// diff-tree reads -h only after setup_revisions, so the revision words are checked first.
command(git, 'diff-tree', [['-h']]);
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
command(git, 'diff-tree', [{ operand: '' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
command(git, 'diff-tree', [['-h'], { operand: '' }]);
// @ts-expect-error Without --stdin, diff-tree needs a tree.
command(git, 'diff-tree', [['-p']]);
// @ts-expect-error Words after "--" are paths, not trees.
command(git, 'diff-tree', [['-r'], ['--'], { operand: 'f' }]);
// @ts-expect-error A first word that never resolves makes every word a path, so no tree is left.
command(git, 'diff-tree', [['--stat'], { operand: '~1' }]);
// @ts-expect-error Later words are paths too.
command(git, 'diff-tree', [{ operand: '.x' }, { operand: 'HEAD' }]);
// A ref-listing option before it or --stdin can still give a tree.
command(git, 'diff-tree', [['--all'], { operand: '~1' }]);
command(git, 'diff-tree', [['--stdin'], { operand: '~1' }], { stdin: '' });
command(git, 'diff-tree', [['--stdin']], { stdin: '' });
command(git, 'diff-tree', [['--all']]);
command(git, 'diff-tree', [['--default', 'HEAD']]);
command(git, 'diff-tree', [['--help-all']]);
// blame reads --ignore-missing in its option pass; only an empty path stays refused.
command(git, 'blame', [['--ignore-missing'], { operand: '' }, { operand: 'f' }]);
command(git, 'blame', [{ operand: '' }, ['--ignore-missing'], { operand: 'f' }]);
command(git, 'blame', [['--ignore-missing'], ['--'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'blame', [{ operand: '' }, { operand: 'f' }]);
// @ts-expect-error The last word is the path, and an empty path is never found.
command(git, 'blame', [['--ignore-missing'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error The first word after "--" is the path.
command(git, 'blame', [['--ignore-missing'], ['--'], { operand: '' }, { operand: 'f' }]);
// @ts-expect-error The word after "--" is the path.
command(git, 'blame', [['--ignore-missing'], { operand: 'HEAD' }, ['--'], { operand: '' }]);
// stash list reads its words only when a stash exists.
command(git, 'stash list', [{ operand: '' }]);

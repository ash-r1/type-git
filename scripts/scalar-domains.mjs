import { booleanDomain } from './boolean-domains.mjs';
/** Fixed representatives for scalar validation; these do not enumerate infinite value languages. */
export function scalarRepresentatives(parser) {
  if (parser === 'blame-line-range') return ['', ',', '1', '0', '-1', '1,+0', '1,-0', '3,1', '1,999', '/pattern/', ':function', 'x', '1,x', '/open', ':', ':a:b', '^', '^,3', '^/x/', '^x', ',3', '1,^2'];
  if (parser === 'log-line-range') return ['', 'a', ':a', '1,1', '1,1:', '1,1:a', '0,1:a', '1,0:a', '1,+0:a', '1,-1:a', ',:a', '/x/,+1:a', ':f:a', '::a', '/x\\', ' -1,2:a'];
  const boolean = typeof parser === 'string' ? booleanDomain(parser) : undefined;
  if (boolean) return [...boolean, '', 'no', 'off', 'false', 'yes', 'true', 'on', 'normal', 'all', '0', '-1', '08', 'invalid'];
  if (typeof parser === 'object' && parser.kind === 'timestamp') return ['', ' ', '0', '1', '-1', '+1', '01', ' \t+1', '1\n', '1x', '0x10', '4294967295', '-2147483648', '18446744073709551615', '-18446744073709551615', '18446744073709551616', '-18446744073709551616'];
  if (typeof parser === 'object' && parser.kind === 'decimal') return ['', ' ', '-0', '+001', '010', '1k', '0x10', '1\n', -4294967295, -1, 0, 1, 2147483648, 4294967296, 4294967297, '2147483648', '-2147483649', '4294967296', '4294967297', '-4294967295', '9223372036854775807', '9223372036854775808', '-9223372036854775809', 9223372036854775808n, true];
  if (typeof parser === 'object' && parser.kind === 'integer') {
    const limit = 1n << BigInt(parser.bits - (parser.signed ? 1 : 0));
    const boundaries = [-limit - 1n, -limit, -1n, 0n, 1n, limit - 1n, limit];
    return [...boundaries, ...boundaries.map(String), ...boundaries.filter(n => n >= BigInt(Number.MIN_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER)).map(Number), '', '-0', '08', '0x10', '0b10', '  +010k', '1m', '-2g', '1 ', '1\n', '1.5', Number.MAX_SAFE_INTEGER + 1];
  }
  if (parser === 'object-filter' || parser === 'object-filter-auto') return ['', 'invalid', 'blob:none', 'auto', 'tree:0', 'tree:-1', 'combine:+'];
  if (parser === 'revision-exclude-parent' || parser === 'revision-exclude-parent-separated') return ['HEAD', '', '^', '^HEAD', 'HEAD^-', 'HEAD^-1', 'HEAD^-0', '^HEAD^-0', 'HEAD^-1x', 'HEAD^- 1', 'HEAD^-+1', 'HEAD^-1..HEAD', ':f^-0', 'x-1-gabcd^-0..HEAD', 'HEAD^@'];
  if (parser === 'revision-default') return ['HEAD', '', '^', '^HEAD', 'HEAD^!', 'HEAD^@', 'HEAD^-', 'HEAD^-1', 'HEAD..HEAD', 'HEAD...HEAD', '..', '...', 'HEAD:a..b', 'HEAD:a^!', 'HEAD^{/x^!}', 'HEAD@{u}..', 'HEAD^', 'HEAD~1', '.x', ':'];
  if (parser === 'revision-base' || parser === 'revision-base-separated') return ['HEAD', '', '^', '^HEAD', '^^', '^^HEAD', '~', '~1', '^~', ':', '^:', ':f', '^@', '^!', '@', '..', '...', '^..', '..^', 'HEAD..', 'HEAD^..', '^..HEAD', 'HEAD..~1', 'HEAD...^', '~1..HEAD', '^HEAD..x', ':..HEAD', ':/a..b', 'HEAD..^{tree}', 'a..b', '.x', './', '^./', '.x:f', 'HEAD:a..b', '~1..HEAD:f', '~x-1-gabcd', 'HEAD..~x-1-gabcd'];
  if (parser === 'track-start-point') return ['origin/feat', 'refs/remotes/origin/feat', 'remotes/origin/feat', 'origin/', 'origin', '', 'refs/x', 'remotes/', 'origin/HEAD', 'origin/a..b', 'origin/feat@{0}', 'origin/-x', 'origin/@{-1}', 'a/b/c'];
  if (parser === 'tag-refname') return ['v1', 'a/b', '-x', 'HEAD', '', 'a..b', 'a.lock', 'a/', '.a', 'a b', 'a@{b', '@'];
  if (parser === 'initial-branch') return ['main', 'a/b', '-x', 'HEAD', '', 'a..b', 'a.lock', 'a/', '.a', 'a b', 'a@{b', '@'];
  if (parser === 'shared-permission') return [true, '', 'group', 'umask', 'all', 'Group', 'true', '1k', '0x10', '08', '0', '2', '3', '0660', '0400', '-1', ' 0660', '0660 ', '077777777777', 'bogus'];
  if (parser === 'tag-name') return ['v1', 'a/b', '@', 'x/HEAD', '', '-x', 'HEAD', 'a..b', 'a.lock', 'a/', '.a', 'a b', 'a@{b', '@{-1}', 'x@{u}'];
  if (parser === 'branch-name') return ['topic', 'a/b', '@', 'x/HEAD', '', '-x', 'HEAD', 'a..b', 'a.lock', 'a/', '.a', 'a b', 'a@{b', '@{-1}', 'x@{u}'];
  if (parser === 'worktree-default-branch') return ['../topic', 'topic', '../-D', '-D', '../HEAD', '../a.lock', '../a b', 'dir/', '/', '', '/x', 'a\\b', '../@{-1}', '../x.'];
  if (parser === 'ref-format') return ['', '%(refname)', '%(refname:short)', '%(foo)', '%(', '%%(', '%(rest)', '%(color:red)', '%(color:bogus)', '%(align:10)', '%(align)'];
  if (parser === 'ref-format-without-bare-raw') return ['', '%(raw)', '%(*raw)', '%(raw:)', '%(raw:size)', '%%(raw)', '%(refname)', '%(raw', '%(rawx)'];
  if (parser === 'cat-file-batch-format') return [true, '', '%(objectname)', '%(objectsize:disk) %(rest)', '%%(bogus)', '%n%x', '%(bogus)', '%(objectname', '%(', '%()', '%(objectname)%('];
  if (parser === 'cat-file-object-filter') return ['blob:none', 'blob:limit=1k', 'object:type=blob', 'tree:0', 'sparse:oid=HEAD', 'combine:blob:none+tree:0', 'blob:none2'];
  if (parser === 'diff-tree-merge-base-count' || parser === 'diff-tree-merge-base-separated-count' || parser === 'diff-tree-merge-base-negative' || parser === 'diff-tree-merge-base-negative-first') return [[], ['HEAD'], ['HEAD~1', 'HEAD'], ['HEAD', 'HEAD', 'HEAD'], ['HEAD~1..HEAD'], ['HEAD~1...HEAD', 'HEAD'], ['^HEAD~1', 'HEAD'], ['HEAD^!'], ['HEAD^-', 'HEAD', 'HEAD'], ['HEAD^@'], ['^', 'HEAD'], [':/a..b', 'HEAD'], ['HEAD~1', 'HEAD', 'a', '^HEAD'], ['HEAD', '^HEAD~1']];
  if (parser === 'shortlog-stdin-groups') return [[], [['--group', 'author']], [['--group', 'Committer']], [['--group', 'author'], ['--group', 'committer']], [['--group', 'author'], ['--group', 'committer'], ['--no-committer']], [['-c'], ['--group', 'author']], [['--group', 'trailer:x'], ['--no-group'], ['--group', 'author']], [['--group', 'format:%an']]];
  if (parser === 'diff-tree-ignore-missing-trees') return [[], [''], ['', ''], ['', 'HEAD'], ['HEAD']];
  if (parser === 'cat-file-index-name') return ['HEAD', ':a', ':0:a', ':/a', ':', ':0:', ':3:/a', ':0', ':4:a', ':./a'];
  if (parser === 'object-name-with-path') return ['HEAD:a', 'HEAD', ':a', ':0:a', 'HEAD@{1:2}', 'HEAD@{0}:a', 'HEAD^{/x:y}', 'HEAD^{tree}', '', 'a:', 'x{y:z}'];
  if (parser === 'ref-sort-key') return ['refname', '-refname', 'v:refname', 'version:-refname', '', '-', 'foo', 'objectname:short=0', 'color:red', 'rest'];
  if (parser === 'submodule-name') return ['n', '', '..', 'a/..', '../a', 'a\\..\\b', 'a..b', '.a', '...'];
  if (parser === 'submodule-add-repository') return ['../up', './up', '/abs', 'host:repo', 'https://h/r.git', 'up', '', '.up', '..\\up'];
  if (parser === 'submodule-add-path' || parser === 'submodule-add-path-name' || parser === 'submodule-add-unforced-path' || parser === 'submodule-add-unforced-path-name') return ['new', 'a/b/', '', '.', 'a/..', '../x', './a/../../x', '-x', './-x', '/abs', 'c:/x', 'a\\..\\..\\x', './a\\..\\-x'];
  if (parser === 'submodule-add-default-path' || parser === 'submodule-add-guessable-path' || parser === 'submodule-add-guessed-path' || parser === 'submodule-add-guessed-name' || parser === 'submodule-add-guessed-unforced-name') return ['../up', '../-x', './-x', './a\\..\\-x', '/', '../up.git', 'host:22', '../ -x', 'x:', '', '../.', '../..', 'host:a\\..', './a\\..\\.'];
  if (parser === 'upstream-name') return ['main', 'origin/main', '@{-1}', 'HEAD', 'x.', '', ' ', 'a..b', 'main~1', ':/x', 'ma*', 'x.lock', 'main/'];
  if (parser === 'forked-pattern') return ['main', 'refs/heads/*', 'a b*', '@{-1}', 'HEAD', 'x.', '', ' ', 'a b', 'a..b', 'x.lock', 'a:b', '~', '.', '/', 'main/', 'a//b'];
  if (parser === 'refname-onelevel') return ['topic', 'refs/x', '@', '', '.a', '/a', 'a..b', 'a.lock', 'a/', 'a@{b'];
  if (parser === 'refs-prefix') return ['refs/heads/x', 'refs/', 'refs', 'heads/x', '', 'Refs/x', ' refs/x'];
  if (parser === 'rev-parse-verify-one' || parser === 'rev-parse-verify-default' || parser === 'rev-parse-verify-at-most-one') return [[], ['HEAD'], ['HEAD', 'main'], ['HEAD..main'], ['HEAD^@', 'HEAD'], ['HEAD^!', 'HEAD^-1', 'a...b'], ['HEAD:x..y'], ['^'], ['^', 'HEAD']];
  if (parser === 'symbolic-ref-update-name') return ['HEAD', 'FOO_BAR', 'foo', 'FETCH_HEAD', 'MERGE_HEAD', '', 'refs/heads/x', 'refs/heads/a..b', 'refs/', 'refs/a/../b', 'refs/heads//x', 'refs/heads/', 'main-worktree/FOO', '@'];
  if (parser === 'show-ref-verify-name') return ['HEAD', 'FOO_BAR', 'refs/heads/main', 'main', '', 'refs/heads/a..b', 'refs/', '-x', 'refs/heads/@', 'A.B'];
  if (parser === 'ident-line') return [true, 'A <a@example.test>', '<>', 'a<b>', '', 'bogus', 'A <a', 'a>b', 'a>b<c', '<a> <b'];
  if (parser === 'commit-author') return ['A <a@example.test>', 'nickname', 'x>', '<>', ' <a>', 'A <a', 'a>b<c', ',;: <a>', 'é <a>'];
  if (parser === 'config-key') return ['a.k', 'a.Sub sec.k', 'a', '.k', 'a.', 'a.1k', 'a_b.k', '', '-a.k'];
  if (parser === 'config-url') return ['https://h/x', 'file:///x', 'x', 'https://', 'http://h:0/', 'https://h/..', 'https://h/%zz'];
  if (parser === 'config-comment') return ['c', '# c', '', 'a\nb'];
  if (parser === 'config-section-name') return ['s', 's.sub', 's.a b', '', 's_x', '-s'];
  if (parser === 'config-value-int' || parser === 'config-value-bool' || parser === 'config-value-color') return ['1', '1k', '0x10', 'true', '', 'x', 'red', '9223372036854775808'];
  if (parser === 'commit-date') return ['', 'now', 'jan', 'ja', 'Mayo', 'friday', 'last', 'zero', 'one', '1', '2005-04-07T22:13:13', 'x'];
  // Refspec words, push options, remote names and clone -c parameters (push-refspecs.ts,
  // config-parameters.ts): one accepted value and the refusals each parser adds.
  if (parser === 'refspec-operands' || parser === 'fetch-refspec-operands') return [['origin', 'main'], ['origin', 'tag'], ['origin', 'tag', 'v1'], ['origin', 'tag', '']];
  if (parser === 'push-delete-operands') return [['origin', 'main'], ['origin', ''], ['origin', 'a:b'], ['origin', 'bad name']];
  if (parser === 'refspec-words' || parser === 'fetch-refspec-words') return ['main', 'tag', ['tag', 'v1'], ['tag', '']];
  if (parser === 'push-delete-refspecs') return ['main', '', 'a:b', 'bad name', ['main', 'a:b']];
  if (parser === 'push-option-text') return ['a', 'a\nb', ['a', 'a\nb']];
  if (parser === 'remote-name') return ['origin', '', 'a b', '.x', 'a:b'];
  if (parser === 'remote-url-delete-pattern') return ['u1', '', '^', '.*', 'x*', '^$'];
  if (parser === 'clone-config-parameters' || parser === 'clone-config-remote-name') return [['a.b=1'], ['a'], ['clone.defaultRemoteName=up'], ['clone.defaultRemoteName=a b'], ['clone.defaultRemoteName'], ['clone.rejectShallow=maybe']];
  if (parser === 'expiry-date') return ['', 'now', 'never', 'all', 'false', 'bogus', 'x never', '2.weeks.ago', 'jan', 'ja', 'NOW', 'one'];
  if (parser === 'gc-prune') return [true, '', 'now', 'never', 'bogus', '2.weeks.ago', 'ja'];
  if (parser === 'apply-directory') return ['sub', '', '.', '..', '../x', 'a/..', 'a/../..', '/..', '/a/../b', './..', 'a//..//..', '...', '.a/..'];
  if (parser === 'archive-virtual-file') return ['a:b', 'a:', ':b', 'ab', '', '"a":b', '"a', '""', '"":b', '"a\\q":b', '"a\\101":b', '"a"b:c'];
  if (parser === 'archive-output-format') return [undefined, 'out', 'out.tar', '.tar', 'x.tar.gz', 'out.zip', 'a.b/out', 'x.', '-'];
  if (parser === 'bisect-term') return ['fixed', 'a/b', '', 'a..b', 'x.lock', '.x', 'a b', 'x/', 'a@{b', '-x'];
  if (parser === 'sparse-cone-directory') return ['dir', 'a/b', '', '/dir', '!dir', 'd*r', 'd?r', '[d]', 'd]', 'a\\b'];
  if (parser === 'notes-ref') return ['commits', 'notes/x', 'refs/notes/x', 'refs/heads/x', '', 'a..b', 'x/', 'x.lock', 'refs/notes/'];
  if (parser === 'reflog-selector') return ['HEAD@{0}', 'main@{1.day.ago}', 'HEAD', '', '@{0}', 'a@{', '@{0}x@{1}'];
  if (parser === 'reflog-write-operands') {
    const oid = '0'.repeat(40);
    return [['refs/heads/x', oid, oid, 'm'], ['HEAD', oid, oid, ''], ['ORIG_HEAD', oid, `${oid}x`, 'm'], ['FETCH_HEAD', oid, oid, 'm'], ['main', oid, oid, 'm'], ['refs/heads/x', 'xyz', oid, 'm'], ['refs/heads/x', oid, oid.slice(1), 'm'], ['a..b/c', oid, oid, 'm'], ['refs/heads/x']];
  }
  if (parser === 'depth-initial') {
    const numbers = [-4294967295, -1, 0, 1, 2147483648, 4294967297];
    return [...numbers, ...numbers.map(String), '', '1suffix', '0x10'];
  }
  return [];
}

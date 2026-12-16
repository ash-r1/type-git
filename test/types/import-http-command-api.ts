import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'fast-import', [['--date-format', 'raw'], ['--depth', 8191]]);
command(git, 'fast-import', [['--import-marks', 'one'], ['--import-marks', 'two']]);
command(git, 'fast-import', [['--signed-tags', 'sign-if-invalid=key']]);
// @ts-expect-error Date format callback is case sensitive.
command(git, 'fast-import', [['--date-format', 'RAW']]);
// @ts-expect-error No positional input files.
command(git, 'fast-import', [{ operand: 'file' }]);
// Separator support depends on the selected native Git and is deferred.
command(git, 'fast-import', [['--']]);
command(git, 'http-fetch', [['--stdin'], { operand: 'file:///fixture' }]);
// @ts-expect-error Ordinary fetch requires an object and URL.
command(git, 'http-fetch', [{ operand: 'url' }]);
// @ts-expect-error Pack input requires index-pack arguments.
command(git, 'http-fetch', [['--packfile', 'oid'], { operand: 'url' }]);
command(git, 'http-fetch', [['--packfile', 'oid'], ['--index-pack-arg', ''], { operand: 'url' }]);
// @ts-expect-error Delete mode requires exactly one branch after its URL.
command(git, 'http-push', [['-d'], { operand: 'url' }]);
command(git, 'http-backend', [{ operand: '--ignored' }]);
command(git, 'imap-send', [['--list'], ['--folder', 'Drafts']]);
// @ts-expect-error IMAP send accepts no positional arguments.
command(git, 'imap-send', [{ operand: 'message' }]);

// @ts-expect-error Depth upper bound is checked at the incoming callback.
command(git, 'fast-import', [['--depth', 8192]]);
// @ts-expect-error A later valid depth cannot replace an invalid callback.
command(git, 'fast-import', [['--depth', 8192], ['--depth', 1]]);
declare const maybeTooDeep: 8191 | 8192;
// @ts-expect-error Every literal depth alternative must satisfy the upper bound.
command(git, 'fast-import', [['--depth', maybeTooDeep]]);
// @ts-expect-error Signing modes use the native case-sensitive callback grammar.
command(git, 'fast-import', [['--signed-tags', 'invalid']]);
// @ts-expect-error Later valid values do not erase callback rejection.
command(git, 'fast-import', [['--signed-tags', 'invalid'], ['--signed-tags', 'verbatim']]);
command(git, 'fast-import', [['--signed-tags', 'sign-if-invalid=']]);
// @ts-expect-error Signing modes use the native case-sensitive callback grammar.
command(git, 'fast-import', [['--signed-commits', 'invalid']]);
// @ts-expect-error Later valid values do not erase callback rejection.
command(git, 'fast-import', [['--signed-commits', 'invalid'], ['--signed-commits', 'verbatim']]);
command(git, 'fast-import', [['--signed-commits', 'sign-if-invalid=']]);
declare const dynamicImportMode: string;
command(git, 'fast-import', [['--signed-tags', dynamicImportMode]]);
declare const templateImportMode: `sign${string}`;
command(git, 'fast-import', [['--signed-tags', templateImportMode]]);
declare const opaqueImportMode: string & { readonly __mode: unique symbol };
command(git, 'fast-import', [['--signed-tags', opaqueImportMode]]);
declare const mixedImportModes: 'verbatim' | 'invalid';
// @ts-expect-error Known invalid alternatives are rejected.
command(git, 'fast-import', [['--signed-tags', mixedImportModes]]);

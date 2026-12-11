import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'mailinfo', [['-u'], ['-n'], ['--encoding', 'UTF-8'], ['--quoted-cr', 'strip'], { operand: 'message' }, { operand: 'patch' }]);
// @ts-expect-error Invalid callback values cannot be overwritten.
command(git, 'mailinfo', [['--quoted-cr', 'STRIP'], ['--quoted-cr', 'strip'], { operand: 'message' }, { operand: 'patch' }]);
command(git, 'mailsplit', [['-d', 4], ['-f', 0], ['-o', 'out']]);
command(git, 'mailsplit', [{ operand: 'out' }]);
// @ts-expect-error Native precision is 3 through 9.
command(git, 'mailsplit', [['-d', 2], ['-o', 'out']]);
// @ts-expect-error A directory is required without an output option.
command(git, 'mailsplit', []);
command(git, 'interpret-trailers', [['--if-exists', 'AdDiFdIfFeReNtNeIgHbOr'], ['--trailer', 'Acked-by: Test']]);
command(git, 'interpret-trailers', [['--trailer', 'Acked-by: Test'], ['--no-trailer'], ['--parse']]);
command(git, 'interpret-trailers', [['--parse'], ['--no-only-input'], ['--trailer', 'Acked-by: Test']]);
// @ts-expect-error Parse implies input-only and cannot add trailers.
command(git, 'interpret-trailers', [['--parse'], ['--trailer', 'Acked-by: Test']]);
// @ts-expect-error In-place editing requires files.
command(git, 'interpret-trailers', [['--in-place']]);
command(git, 'url-parse', [['--component', 'invalid earlier'], ['--component', 'host'], { operand: 'https://example.invalid' }]);
// @ts-expect-error Final component must be known.
command(git, 'url-parse', [['--component', 'unknown'], { operand: 'https://example.invalid' }]);
command(git, 'hook run', [['--ignore-missing'], { operand: 'pre-commit' }, ['--'], { operand: 'extra' }]);
command(git, 'hook run', [['--allow-unknown-hook-name'], ['--ignore-missing'], { operand: 'custom' }]);
command(git, 'hook list', [['--show-scope'], { operand: 'pre-commit' }]);
// @ts-expect-error Custom hooks require opt-in.
command(git, 'hook run', [['--ignore-missing'], { operand: 'custom' }]);
// @ts-expect-error Hook arguments require a separator.
command(git, 'hook run', [{ operand: 'pre-commit' }, { operand: 'extra' }]);
// @ts-expect-error Hook name must precede the separator.
command(git, 'hook run', [['--'], { operand: 'pre-commit' }]);
command(git, 'credential', [{ operand: 'fill' }]);
command(git, 'credential fill', []);
command(git, 'credential approve', []);
command(git, 'credential reject', []);
command(git, 'credential capability', []);
// @ts-expect-error Root credential operation is validated.
command(git, 'credential', [{ operand: 'unknown' }]);
command(git, 'credential-store', [['--file', 'isolated'], { operand: 'unknown' }]);
command(git, 'credential-cache', [['--socket', '/tmp/isolated'], { operand: 'unknown' }, { operand: 'ignored' }]);
command(git, 'credential-cache--daemon', [{ operand: '/tmp/isolated' }, { operand: 'ignored' }]);
command(git, 'checkout--worker', [['--prefix', 'out/']]);
// @ts-expect-error Worker protocol takes no operands.
command(git, 'checkout--worker', [{ operand: 'extra' }]);
command(git, 'merge-ours', [{ operand: 'ignored' }]);
command(git, 'merge-one-file', [{ operand: '' }, { operand: '' }, { operand: '' }, { operand: 'absent' }, { operand: '' }, { operand: '' }, { operand: '' }]);
// @ts-expect-error The per-file merge helper requires seven operands.
command(git, 'merge-one-file', []);
command(git, 'get-tar-commit-id', []);
command(git, 'upload-archive', [{ operand: 'repo' }]);
command(git, 'upload-archive--writer', [{ operand: 'repo' }]);
// @ts-expect-error Archive transport requires a repository.
command(git, 'upload-archive', []);

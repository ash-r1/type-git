import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'send-email', [['--identity', 'fixture'], ['--dump-aliases']]);
// @ts-expect-error Alias inspection excludes ordinary send options.
command(git, 'send-email', [['--dump-aliases'], ['--dry-run']]);
// @ts-expect-error The two alias operations are exclusive.
command(git, 'send-email', [['--dump-aliases'], ['--translate-aliases']]);
command(git, 'send-email', [['--dry-run'], ['--confirm', 'never-trailing'], { operand: 'patch' }]);
command(git, 'send-email', [['--confirm', 'bad'], ['--confirm', 'never']]);
// @ts-expect-error Native confirmation prefixes are case-sensitive.
command(git, 'send-email', [['--confirm', 'NEVER']]);
// @ts-expect-error Every suppression field is validated, including later entries.
command(git, 'send-email', [['--suppress-cc', 'author'], ['--suppress-cc', 'bad']]);
command(git, 'send-email', [['--suppress-cc', 'bad'], ['--git-completion-helper']]);
command(git, 'send-email', [['--dry-run'], ['--relogin-delay', 0], { operand: 'patch' }]);

command(git, 'send-email', [['--suppress-cc', 'author\n']]);
command(git, 'send-email', [['--suppress-cc', 'all\n']]);
// @ts-expect-error Perl's end anchor accepts only one final newline.
command(git, 'send-email', [['--suppress-cc', 'author\n\n']]);
// @ts-expect-error A CR before the final newline is not part of an allowed field.
command(git, 'send-email', [['--suppress-cc', 'author\r\n']]);

// Getopt::Long integers use Perl lexical rules, without JavaScript safe-integer limits.
command(git, 'send-email', [['--batch-size', 9007199254740992]]);
command(git, 'send-email', [['--batch-size', '18446744073709551616']]);
command(git, 'send-email', [['--batch-size', 18446744073709551616n]]);
command(git, 'send-email', [['--batch-size', '__12_']]);
command(git, 'send-email', [['--relogin-delay', '+12\n']]);
command(git, 'send-email', [['--smtp-debug', '']]);
command(git, 'send-email', [['--smtp-debug']]);
// @ts-expect-error The ordinary main parser rejects a decimal fraction.
command(git, 'send-email', [['--batch-size', '1.0']]);
// @ts-expect-error Leading spaces are not accepted by PAT_INT.
command(git, 'send-email', [['--relogin-delay', ' 12']]);
// @ts-expect-error A mandatory integer cannot be empty.
command(git, 'send-email', [['--batch-size', '']]);
// @ts-expect-error A later valid integer does not repair the earlier GetOptions error.
command(git, 'send-email', [['--batch-size', 'bad'], ['--batch-size', 1]]);
// @ts-expect-error Every member of a supplied finite union must be valid.
command(git, 'send-email', [['--batch-size', null as unknown as '12' | 'bad']]);
command(git, 'send-email', [['--batch-size', 'bad'], ['-h']]);
command(git, 'send-email', [['--smtp-debug', 'bad'], ['--git-completion-helper']]);
command(git, 'send-email', [['--git-completion-helper'], ['--relogin-delay', 'bad']]);
// @ts-expect-error Alias-mode validation precedes main completion.
command(git, 'send-email', [['--dump-aliases'], ['--batch-size', 'bad'], ['--git-completion-helper']]);
// @ts-expect-error Completion does not bypass the argv NUL representation boundary.
command(git, 'send-email', [['--batch-size', 'bad\0'], ['--git-completion-helper']]);

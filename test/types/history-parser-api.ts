import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;

command(git, 'merge', [{ operand: '--ff-o' }, ['-h']]);
command(git, 'merge', [['-h'], ['--file', '']]);
command(git, 'merge', [['--'], ['-h']]);
// @ts-expect-error The reached message-file callback cannot read an empty filename.
command(git, 'merge', [['--file', ''], ['-h']]);
// @ts-expect-error The reached message-file callback also applies to its short form.
command(git, 'merge', [['-F', ''], ['-h']]);
// @ts-expect-error A reached unknown option cannot be rescued by later help.
command(git, 'merge', [{ operand: '--unknown' }, ['-h']]);

command(git, 'rebase', [{ operand: '--keep-b' }, ['--onto', 'main'], ['-h']]);
command(git, 'rebase', [['--'], ['-h']]);
// @ts-expect-error Reached backend callbacks reject changing the selected backend.
command(git, 'rebase', [{ operand: '--mer' }, { operand: '--app' }, ['-h']]);

command(git, 'for-each-ref', [{ operand: '--col=always' }, ['-h']]);
command(git, 'for-each-ref', [['--'], ['-h']]);
// @ts-expect-error An empty object-name callback fails before help.
command(git, 'for-each-ref', [['--points-at', ''], ['-h']]);
// @ts-expect-error Literal patterns after -- still conflict with stdin mode.
command(git, 'for-each-ref', [['--stdin'], ['--'], ['-h']]);

// After the first operand, show-branch treats every following word as a ref.
command(git, 'show-branch', [{ operand: 'main' }, ['-h']]);
command(git, 'show-branch', [{ operand: 'main' }, ['--color', 'invalid']]);
command(git, 'show-branch', [{ operand: '--col=always' }, ['-h']]);
command(git, 'show-branch', [['--'], ['-h']]);
// @ts-expect-error The reached reflog callback rejects malformed decimal syntax.
command(git, 'show-branch', [{ operand: '--refl=bad' }, ['-h']]);

command(git, 'merge', [{ operand: dynamic }, ['-h']]);
command(git, 'rebase', [{ operand: dynamic }, ['-h']]);
command(git, 'for-each-ref', [{ operand: dynamic }, ['-h']]);
command(git, 'show-branch', [{ operand: dynamic }, ['-h']]);

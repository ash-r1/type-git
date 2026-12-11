import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
// Both native alias names match these prefixes; this is not an ambiguity.
command(git, 'clone', [{ operand: '--recur' }, ['-h']]);
command(git, 'clone', [{ operand: '--no-recur' }, ['-h']]);
// @ts-expect-error The unrelated negotiation-include option makes this prefix ambiguous.
command(git, 'fetch', [{ operand: '--negotiation-=HEAD' }, ['-h']]);
command(git, 'fetch', [{ operand: '--negotiation-t=HEAD' }, ['-h']]);
command(git, 'push', [{ operand: '--bra' }, ['--tags'], ['-h']]);
command(git, 'push', [{ operand: '--no-bra' }, ['-h']]);
command(git, 'clone', [['--'], { operand: 'remote.git' }, ['-h']]);
command(git, 'fetch', [['--dry-run'], ['--'], ['-h'], { operand: 'main' }]);
command(git, 'push', [['--dry-run'], { operand: '--end-of-options' }, ['-h'], { operand: 'main' }]);
command(git, 'clone', [{ operand: dynamic }, ['-h']]);
// @ts-expect-error An alias inherits the target flag's rejection of attached values.
command(git, 'push', [{ operand: '--branches=1' }, ['-h']]);
// @ts-expect-error A normal unresolved ambiguity still fails before help.
command(git, 'clone', [{ operand: '--s' }, ['-h']]);
// @ts-expect-error Unknown options fail before help in the ordinary parser.
command(git, 'fetch', [{ operand: '--unknown' }, ['-h']]);
// @ts-expect-error -h after the consumed marker is an extra operand, not help.
command(git, 'clone', [['--'], { operand: 'one' }, { operand: 'two' }, ['-h']]);

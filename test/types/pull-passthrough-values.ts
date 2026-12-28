import type { WorktreeRepo } from '../../src/core/repo.js';
import { command } from '../../src/strict/index.js';
declare const repo: WorktreeRepo;
// pull passes a final --signoff spelling, with its value, on to merge or rebase.
command(repo, 'pull', [['--signoff']]);
command(repo, 'pull', [['--signoff'], { operand: 'origin' }, { operand: 'main' }]);
command(repo, 'pull', [['--signoff', 'x'], ['--signoff']]);
command(repo, 'pull', [['--signoff', 'x'], ['--no-signoff']]);
command(repo, 'pull', [['--dry-run'], ['--signoff', 'x']]);
// @ts-expect-error merge and rebase --signoff take no value.
command(repo, 'pull', [['--signoff', 'x']]);
// @ts-expect-error An empty value is still a value.
command(repo, 'pull', [['--signoff', '']]);
command(repo, 'pull', [['--no-ipv6'], ['--ipv6']]);
// @ts-expect-error fetch has no --no-ipv4 from Git 2.42.
command(repo, 'pull', [['--no-ipv4']]);

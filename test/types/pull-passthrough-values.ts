import type { WorktreeRepo } from '../../src/core/repo.js';
import { command } from '../../src/strict/index.js';
declare const repo: WorktreeRepo;
// pull passes a final --signoff spelling, with its value, on to merge or rebase, which take no
// value; a pull into an unborn branch runs neither and accepts it, so the types leave it to Git.
command(repo, 'pull', [['--signoff']]);
command(repo, 'pull', [['--signoff'], { operand: 'origin' }, { operand: 'main' }]);
command(repo, 'pull', [['--signoff', 'x'], ['--signoff']]);
command(repo, 'pull', [['--signoff', 'x'], ['--no-signoff']]);
command(repo, 'pull', [['--dry-run'], ['--signoff', 'x']]);
command(repo, 'pull', [['--signoff', 'x']]);
command(repo, 'pull', [['--signoff', '']]);
command(repo, 'pull', [['--no-ipv6'], ['--ipv6']]);
// @ts-expect-error fetch has no --no-ipv4 from Git 2.42.
command(repo, 'pull', [['--no-ipv4']]);

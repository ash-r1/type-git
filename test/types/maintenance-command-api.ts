import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/commands/types.js';
declare const git: GitContext;
declare const task: string;
command(git, 'maintenance run', [['--task', 'InCrEmEnTaL-RePaCk'], ['--auto']]);
command(git, 'maintenance run', [['--task', 'gc'], ['--task', 'GC']]);
command(git, 'maintenance run', [['--task', task], ['--task', 'gc']]);
command(git, 'maintenance is-needed', [['--task', 'pack-refs']]);
command(git, 'maintenance run', [['--schedule', 'DaIlY']]);
command(git, 'maintenance start', [['--scheduler', 'SyStEmD-TiMeR']]);
// @ts-expect-error Exact repeated spelling is rejected immediately.
command(git, 'maintenance run', [['--task', 'gc'], ['--task', 'gc']]);
// @ts-expect-error Invalid task remains invalid before help.
command(git, 'maintenance is-needed', [['--task', 'unknown'], ['--help']]);
// @ts-expect-error Git uses ASCII case folding, not Unicode Kelvin-sign folding.
command(git, 'maintenance run', [['--task', 'pacK-refs']]);
// @ts-expect-error Invalid schedule cannot be repaired by a later value.
command(git, 'maintenance run', [['--schedule', 'monthly'], ['--schedule', 'daily']]);
// @ts-expect-error Auto and schedule cannot be combined.
command(git, 'maintenance run', [['--auto'], ['--schedule', 'daily']]);
// @ts-expect-error Task and schedule cannot be combined.
command(git, 'maintenance run', [['--task', 'gc'], ['--schedule', 'daily']]);
// @ts-expect-error Native callback rejects negated schedule.
command(git, 'maintenance run', [['--no-schedule']]);
// @ts-expect-error Maintenance takes no operands.
command(git, 'maintenance stop', [{ operand: 'extra' }]);
command(git, 'maintenance register', [['--config-file', '/tmp/registration']]);
command(git, 'maintenance unregister', [['--force']]);
command(git, 'gc', [['--auto'], ['--no-detach']]);
command(git, 'commit-graph write', [['--reachable'], ['--split', 'replace']]);
command(git, 'commit-graph verify', [['--shallow']]);
// @ts-expect-error Input sources are exclusive.
command(git, 'commit-graph write', [['--reachable'], ['--stdin-packs']]);
// @ts-expect-error Split callback is case-sensitive.
command(git, 'commit-graph write', [['--split', 'Replace']]);
command(git, 'multi-pack-index write', [['--incremental'], ['--no-write-chain-file'], ['--base', 'hash']]);
// @ts-expect-error No chain file requires incremental mode.
command(git, 'multi-pack-index write', [['--no-write-chain-file']]);
// @ts-expect-error Base requires no chain file.
command(git, 'multi-pack-index write', [['--base', 'hash']]);
command(git, 'multi-pack-index compact', [['--base', 'hash'], { operand: 'from' }, { operand: 'to' }]);
// @ts-expect-error Compact requires two endpoints.
command(git, 'multi-pack-index compact', [{ operand: 'from' }]);
command(git, 'multi-pack-index verify', []);
command(git, 'multi-pack-index expire', []);
command(git, 'multi-pack-index repack', [['--batch-size', 1048576]]);
command(git, 'refs migrate', [['--ref-format', 'bad earlier'], ['--ref-format', 'reftable'], ['--dry-run']]);
// @ts-expect-error Migration requires a format.
command(git, 'refs migrate', []);
command(git, 'refs verify', [['--strict']]);
command(git, 'refs exists', [{ operand: 'refs/heads/main' }]);
command(git, 'refs list', [['--format', '%(refname)']]);
// @ts-expect-error Shared for-each-ref quoting modes remain exclusive.
command(git, 'refs list', [['--shell'], ['--python']]);
command(git, 'refs optimize', [['--all'], ['--include', 'refs/heads/*']]);
command(git, 'pack-refs', [['--all'], ['--include', 'refs/heads/*']]);
command(git, 'fsck', [['--connectivity-only'], { operand: 'HEAD' }]);
command(git, 'fsck-objects', [['--strict']]);
command(git, 'prune', [['--dry-run'], { operand: 'HEAD' }]);
command(git, 'prune-packed', [['--dry-run']]);
command(git, 'update-server-info', [['--force']]);
command(git, 'stage', [['--all']]);
// @ts-expect-error Stage shares add's pathspec prerequisite.
command(git, 'stage', [['--pathspec-file-nul']]);
const dynamic: readonly GitCommandArgument<'maintenance run'>[] = [['--task', task]];
command(git, 'maintenance run', dynamic);

// Opaque string brands carry dynamic text; native callback validation remains required.
declare const maintenanceTextBrand: unique symbol;
type MaintenanceText = string & { readonly [maintenanceTextBrand]: true };
declare const dynamicTask: MaintenanceText;
declare const dynamicTask2: MaintenanceText;
declare const dynamicScheduler: MaintenanceText;
command(git, 'maintenance run', [['--task', dynamicTask]]);
command(git, 'maintenance run', [['--task', dynamicTask], ['--task', dynamicTask2]]);
command(git, 'maintenance start', [['--scheduler', dynamicScheduler], ['-h']]);

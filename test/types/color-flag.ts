import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const alternative: 'always' | 'bad';
command(git, 'grep', [['--color'], ['--help-all']]);
command(git, 'grep', [['--color', 'always'], ['--help-all']]);
command(git, 'grep', [['--color', 'AUTO'], ['--help-all']]);
command(git, 'grep', [['--color', 'never'], ['--help-all']]);
command(git, 'grep', [['--color', dynamic], ['--help-all']]);
command(git, 'grep', [['--no-color'], ['--help-all']]);
command(git, 'grep', [['--help-all'], ['--color', 'bad']]);
// @ts-expect-error A reached shared color callback rejects unknown names.
command(git, 'grep', [['--color', 'bad'], ['--help-all']]);
// @ts-expect-error Explicit empty text is not the bare optional default.
command(git, 'grep', [['--color', ''], ['--help-all']]);
// @ts-expect-error Boolean words are not color names for this callback.
command(git, 'grep', [['--color', 'true'], ['--help-all']]);
// @ts-expect-error Color names are not numeric configuration booleans.
command(git, 'grep', [['--color', '1'], ['--help-all']]);
// @ts-expect-error ASCII whitespace is not trimmed.
command(git, 'grep', [['--color', ' always'], ['--help-all']]);
// @ts-expect-error A later valid color cannot repair an earlier callback failure.
command(git, 'grep', [['--color', 'bad'], ['--color', 'auto'], ['--help-all']]);
// @ts-expect-error Every literal value alternative must be valid.
command(git, 'grep', [['--color', alternative], ['--help-all']]);
// @ts-expect-error Existing shared-color validation remains in place.
command(git, 'branch', [['--color', 'bad'], ['--help-all']]);
// @ts-expect-error Public optional strings do not accept explicit booleans.
command(git, 'grep', [['--color', true], ['--help-all']]);
// @ts-expect-error NUL is rejected even after an early help exit.
command(git, 'grep', [['--help-all'], ['--color', 'always\0']]);

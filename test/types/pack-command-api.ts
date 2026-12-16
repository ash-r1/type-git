import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'pack-objects', [['--stdout'], ['--thin']]);
command(git, 'pack-objects', [{ operand: 'pack-prefix' }]);
// @ts-expect-error A destination is required.
command(git, 'pack-objects', []);
// @ts-expect-error Stdout has no pack prefix.
command(git, 'pack-objects', [['--stdout'], { operand: 'prefix' }]);
// @ts-expect-error Thin packs require stdout.
command(git, 'pack-objects', [['--thin'], { operand: 'prefix' }]);
// @ts-expect-error Stdin packs cannot use the revision walk.
command(git, 'pack-objects', [['--stdout'], ['--stdin-packs'], ['--all']]);
command(git, 'pack-objects', [['--stdout'], ['--stdin-packs'], ['--unpacked']]);
// @ts-expect-error Cruft expiration enables cruft mode.
command(git, 'pack-objects', [['--cruft-expiration', 'now'], ['--all'], { operand: 'prefix' }]);
command(git, 'index-pack', [['--stdin'], ['--fix-thin']]);
// @ts-expect-error Fix-thin needs stdin.
command(git, 'index-pack', [['--fix-thin'], { operand: 'file.pack' }]);
// @ts-expect-error Explicit object format conflicts with stdin.
command(git, 'index-pack', [['--stdin'], ['--object-format', 'sha1']]);
// @ts-expect-error Singleton callbacks reject repetition immediately.
command(git, 'index-pack', [['-o', 'file.idx'], ['-o', 'file.idx'], { operand: 'file.pack' }]);
// @ts-expect-error Verification needs an index or pack name.
command(git, 'index-pack', [['--stdin'], ['--verify']]);
command(git, 'unpack-objects', [['-n'], ['--strict']]);
// @ts-expect-error Unpack reads stdin and accepts no filenames.
command(git, 'unpack-objects', [{ operand: 'file.pack' }]);
// The selected Git owns version-dependent deprecation acknowledgement.
command(git, 'pack-redundant', [['--all']]);
command(git, 'pack-redundant', [['--all'], ['--i-still-use-this'], { operand: 'ignored' }]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--compression', -2147483649], ['--compression', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--compression', 2147483648], ['--compression', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--compression', 2147483647], ['--compression', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--compression', -2147483648], ['--compression', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--depth', -2147483649], ['--depth', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--depth', 2147483648], ['--depth', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--depth', 2147483647], ['--depth', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--depth', -2147483648], ['--depth', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--window', -2147483649], ['--window', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--window', 2147483648], ['--window', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--window', 2147483647], ['--window', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--window', -2147483648], ['--window', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--threads', -2147483649], ['--threads', 1]]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'pack-objects', [['--stdout'], ['--threads', 2147483648], ['--threads', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--threads', 2147483647], ['--threads', 1]]);
command(git, 'pack-objects', [['--stdout'], ['--threads', -2147483648], ['--threads', 1]]);

const binaryPack = command(git, 'pack-objects', [['--stdout']], { stdout: 'bytes', stdin: 'object\n' });
binaryPack.then((result) => { result.stdout satisfies Uint8Array; });
const textIndex = command(git, 'index-pack', [['--stdin']], { stdin: new Uint8Array([0, 255]) });
textIndex.then((result) => { result.stdout satisfies string; });
declare const outputMode: 'text' | 'bytes';
command(git, 'pack-objects', [['--stdout']], { stdout: outputMode }).then((result) => { result.stdout satisfies string | Uint8Array; });

// @ts-expect-error A type parameter cannot select binary output while omitting the runtime option.
command<'pack-objects', readonly [readonly ['--stdout']], 'bytes'>(git, 'pack-objects', [['--stdout']]);

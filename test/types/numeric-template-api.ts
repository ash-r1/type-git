import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const count: number;
declare const large: bigint;
command(git, 'column', [['--width', `${count}`], ['-h']]);
command(git, 'column', [['--width', `${large}`], ['-h']]);
command(git, 'column', [['--width', `${count}k`], ['-h']]);
command(git, 'rev-list', [['--max-count', `1${count}`], ['--all']]);

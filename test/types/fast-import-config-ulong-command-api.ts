import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", ""]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "0"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1k"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1K"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1m"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1M"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1g"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1G"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1kb"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1KiB"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1t"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", " 1k"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "+1k"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "-0"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "-1"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "-1k"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "010"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "0x10"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "0b10"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "08"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1.5"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1e3"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "1_2"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "12\n"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "12 "]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "18446744073709551615"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "18446744073709551616"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "4294967295"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "4294967296"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "9007199254740992"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", "0xffffffffffffffff"]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", 1]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", 9007199254740992]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", 1n]]);
command(git, 'fast-import', [['--quiet'], ["--max-pack-size", 18446744073709551615n]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", ""]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "0"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1k"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1K"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1m"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1M"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1g"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1G"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1kb"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1KiB"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1t"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", " 1k"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "+1k"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "-0"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "-1"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "-1k"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "010"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "0x10"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "0b10"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "08"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1.5"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1e3"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "1_2"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "12\n"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "12 "]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "18446744073709551615"]]);
// @ts-expect-error Native unsigned configuration callback rejects this literal.
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "18446744073709551616"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "4294967295"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "4294967296"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "9007199254740992"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", "0xffffffffffffffff"]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", 1]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", 9007199254740992]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", 1n]]);
command(git, 'fast-import', [['--quiet'], ["--big-file-threshold", 18446744073709551615n]]);
declare const dynamic: string;
command(git, 'fast-import', [['--max-pack-size', dynamic]]);
declare const invalidUnion: '1k' | '1kb';
// @ts-expect-error One known union member has an invalid unit.
command(git, 'fast-import', [['--max-pack-size', invalidUnion]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--max-pack-size", "9999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999"]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--max-pack-size", "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--max-pack-size", "1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111kb"]]);
command(git, 'fast-import', [["--max-pack-size", "00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001"]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--big-file-threshold", "9999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999"]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--big-file-threshold", "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"]]);
// @ts-expect-error Independently observed native overflow/invalid unit remains known beyond the conversion budget.
command(git, 'fast-import', [["--big-file-threshold", "1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111kb"]]);
command(git, 'fast-import', [["--big-file-threshold", "00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001"]]);

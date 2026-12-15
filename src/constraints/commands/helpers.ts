/** Shared builders for the per-command constraint modules. */
export const git = (file: string) => `https://github.com/git/git/blob/v2.48.0/${file}`;
export const lfs = (command: string) =>
  `https://github.com/git-lfs/git-lfs/blob/v3.6.1/docs/man/git-lfs-${command}.adoc`;
export const contract = 'docs/design/option-constraints.md';
export const active = <const K extends string>(key: K) => ({ key, test: 'active' }) as const;
export const present = <const K extends string>(key: K) => ({ key, test: 'present' }) as const;
export const equal = <const K extends string, const V extends string | boolean>(key: K, value: V) =>
  ({ key, test: 'equals', value }) as const;

/**
 * `--pathspec-file-nul` only changes how `--pathspec-from-file` is read. Git dies with "the option
 * '--pathspec-file-nul' requires '--pathspec-from-file'" when no file is given, and Git 2.55 treats
 * an empty file name as no file. The source pins v2.55.0, the current audit baseline, like the
 * per-command rules that spell out their URL; `git()` above still pins an older tag.
 */
export const pathspecFileNulRequiresFile = <const N extends string>(command: N, file: string) =>
  ({
    id: `${command}.pathspecFileNul-pathspecFromFile`,
    kind: 'requires',
    when: active('pathspecFileNul'),
    required: [{ key: 'pathspecFromFile', test: 'nonempty' }],
    origin: 'git',
    reason: 'NUL-separated pathspecs require a nonempty pathspecFromFile.',
    source: `https://github.com/git/git/blob/v2.55.0/${file}`,
  }) as const;

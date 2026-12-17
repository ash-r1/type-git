import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const registry = JSON.parse(await readFile(new URL('spec/git-string-callbacks.json', root), 'utf8'));
for (const [name, profile] of Object.entries(registry.profiles)) {
  if (!profile.source) throw new Error(`${name}: missing upstream evidence`);
  if (profile.kind === 'byte-character') {
    if (profile.emptyIsNative !== true) throw new Error(`${name}: empty byte-character must remain native-owned`);
  } else if (profile.kind === 'resetting-token-list') {
    if (typeof profile.separator !== 'string' || profile.separator.length !== 1 || typeof profile.reset !== 'string' || !profile.reset || profile.trimAscii !== true || !Array.isArray(profile.ordinary) || !Array.isArray(profile.exclusive) || !profile.ordinary.length || !profile.exclusive.length || [...profile.ordinary, ...profile.exclusive].some(token => typeof token !== 'string' || !token || token === profile.reset || token.includes(profile.separator)) || new Set([...profile.ordinary, ...profile.exclusive]).size !== profile.ordinary.length + profile.exclusive.length) throw new Error(`${name}: invalid resetting token grammar`);
  } else if (profile.kind === 'dirstat-params') {
    if (typeof profile.separator !== 'string' || profile.separator.length !== 1 || profile.allowBare !== true || !Array.isArray(profile.exact) || !profile.exact.length || profile.exact.some(token => typeof token !== 'string' || !token || token.includes(profile.separator)) || new Set(profile.exact).size !== profile.exact.length) throw new Error(`${name}: invalid dirstat grammar`);
  } else if (profile.kind === 'trailing-token-list') {
    if (typeof profile.separator !== 'string' || profile.separator.length !== 1 || !Array.isArray(profile.exact) || !profile.exact.length || profile.exact.some(token => typeof token !== 'string' || !token || token.includes(profile.separator)) || new Set(profile.exact).size !== profile.exact.length) throw new Error(`${name}: invalid trailing token grammar`);
  } else if (profile.kind === 'character-set') {
    if (typeof profile.characters !== 'string' || !profile.characters || [...profile.characters].some(character => character.charCodeAt(0) === 0 || character.charCodeAt(0) >= 128) || new Set(profile.characters).size !== profile.characters.length) throw new Error(`${name}: invalid ASCII character vocabulary`);
  } else if (profile.kind === 'rename-score') {
    if (![1, 2].includes(profile.parts)) throw new Error(`${name}: invalid score field count`);
  } else if (profile.kind === 'first-separator') {
    if (typeof profile.separator !== 'string' || profile.separator.length !== 1 || typeof profile.allowUnseparated !== 'boolean') throw new Error(`${name}: invalid first-separator grammar`);
  } else if (profile.kind === 'alpha-prefix') {
    if (typeof profile.separator !== 'string' || profile.separator.length !== 1 || /[A-Za-z]/.test(profile.separator) || !Array.isArray(profile.allowed) || !profile.allowed.length || profile.allowed.some(value => typeof value !== 'string' || !/^[A-Za-z]+$/.test(value))) throw new Error(`${name}: invalid alpha-prefix grammar`);
  } else if (profile.kind === 'choice') {
    for (const field of ['exact', 'prefixes']) if (!Array.isArray(profile[field]) || profile[field].some(value => typeof value !== 'string' || !value)) throw new Error(`${name}: invalid ${field}`);
    if (profile.allowEmpty !== undefined && profile.allowEmpty !== true) throw new Error(`${name}: allowEmpty must be true when present`);
  } else if (profile.kind === 'text') {
    for (const field of ['blank', 'forbiddenFirst', 'forbidden']) if (typeof profile[field] !== 'string' || [...profile[field]].some(character => character.charCodeAt(0) === 0 || character.charCodeAt(0) >= 128)) throw new Error(`${name}: invalid ${field} characters`);
  } else if (profile.kind === 'token-list') {
    if (!Array.isArray(profile.separators) || !profile.separators.length || profile.separators.some(value => typeof value !== 'string' || value.length !== 1)) throw new Error(`${name}: invalid token separators`);
    if (!Array.isArray(profile.exact) || !profile.exact.length || profile.exact.some(value => typeof value !== 'string' || !value || profile.separators.some(separator => value.includes(separator)))) throw new Error(`${name}: invalid token vocabulary`);
    if (!profile.projection || typeof profile.projection.initial !== 'string' || Object.entries(profile.projection.values).some(([key, value]) => !profile.exact.includes(key) || typeof value !== 'string')) throw new Error(`${name}: invalid token projection`);
  } else if (['lfs-bytes', 'lfs-byte-unit', 'pflag-csv', 'lfs-migrate-ref-list-word', 'lfs-wildmatch-patterns', 'lfs-checkout-pattern'].includes(profile.kind)) {
    if (Object.keys(profile).some((key) => !['kind', 'source'].includes(key))) throw new Error(`${name}: ${profile.kind} takes no parameters`);
  } else throw new Error(`${name}: unknown string grammar`);
}
const source = `// Generated by node scripts/string-callbacks.mjs. Do not edit.\nimport type { StringCallbackProfile } from './string-callback.js';\nexport const STRING_CALLBACKS = ${JSON.stringify(registry.profiles, null, 2)} as const satisfies Record<string, StringCallbackProfile>;\n`;
const result = spawnSync(process.execPath, [require.resolve('@biomejs/biome/bin/biome'), 'format', '--stdin-file-path=src/constraints/string-callbacks.generated.ts'], { input: source, encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr);
const target = new URL('src/constraints/string-callbacks.generated.ts', root);
if (process.argv.includes('--check')) {
  if (await readFile(target, 'utf8') !== result.stdout) throw new Error('String callback profiles are stale');
} else await writeFile(target, result.stdout);

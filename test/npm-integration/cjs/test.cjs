/**
 * CJS Require Integration Test
 *
 * Verifies that the built package can be required correctly in CommonJS environment.
 */

const assert = require('node:assert');
const { spawnSync } = require('node:child_process');

console.log('Testing CJS requires...\n');

// Test 1: Main entry point
console.log('1. Testing main entry point (type-git)...');
const main = require('type-git');
for (const name of ['openRepo', 'init', 'status', 'version', 'checkVersion']) {
  assert(typeof main[name] === 'function', `${name} should be a function of the main entry`);
}
assert.strictEqual(main.createGit, undefined, 'createGit() was removed in 0.11.0');
console.log('   ✓ Main entry point works');

// Test 2: Node adapter entry point
console.log('2. Testing Node adapter (type-git/node)...');
const node = require('type-git/node');
assert(typeof node.createContext === 'function', 'createContext should be a function');
assert(node.node && typeof node.node.exec.spawn === 'function', 'node runtime should be exported');
assert.strictEqual(node.TypeGit, undefined, 'TypeGit was removed in 0.11.0');
assert(typeof node.createNodeAdapters === 'function', 'createNodeAdapters should be a function');
console.log('   ✓ Node adapter entry point works');

// Test 3: Bun adapter entry point
console.log('3. Testing Bun adapter (type-git/bun)...');
const bun = require('type-git/bun');
assert(bun.createBunAdapters, 'createBunAdapters should be exported from bun entry');
assert(typeof bun.createBunAdapters === 'function', 'createBunAdapters should be a function');
console.log('   ✓ Bun adapter entry point works');

// Test 4: Deno adapter entry point
console.log('4. Testing Deno adapter (type-git/deno)...');
const deno = require('type-git/deno');
assert(deno.createDenoAdapters, 'createDenoAdapters should be exported from deno entry');
assert(typeof deno.createDenoAdapters === 'function', 'createDenoAdapters should be a function');
console.log('   ✓ Deno adapter entry point works');

// Test 5: Strict entry point
console.log('5. Testing strict entry point (type-git/strict)...');
const { command } = require('type-git/strict');
assert(typeof command === 'function', 'command should be exported from strict entry');
assert.strictEqual(main.command, undefined, 'command() should only be exported from type-git/strict');
console.log('   ✓ Strict entry point works');

// Test 6: Runtime test - actually use the library
console.log('6. Testing runtime functionality...');
/** Compare packed CommonJS argv execution with native Git, including help status and output. */
async function testRuntime() {
  const git = node.createContext();
  assert.strictEqual(git.command, undefined, 'contexts carry no methods');
  const version = await main.version(git);
  assert(version, 'version() should return a string');
  assert(version.match(/^\d+\.\d+/), 'version should be in semver format');

  for (const value of ['0x10', 16n]) {
    const native = spawnSync('git', ['column', `--width=${value}`, '-h'], {
      encoding: 'utf8', input: '', timeout: 10000,
    });
    assert.strictEqual(native.error, undefined);
    assert.strictEqual(native.signal, null);
    assert([0, 129].includes(native.status), 'Git help must finish normally');
    assert.match(native.stdout + native.stderr, /usage: git column/);
    const actual = await command(git, 'column', [['--width', value], ['-h']]);
    assert.strictEqual(actual.exitCode, native.status);
    assert.strictEqual(actual.stdout, native.stdout);
    assert.strictEqual(actual.stderr, native.stderr);
  }
  await assert.rejects(command(git, 'column', [['--width', 2147483648], ['-h']]), { name: 'GitArgumentError', message: /invalid integer/ });
  console.log(`   ✓ Runtime works (Git version: ${version})`);
  console.log('\n✓ All CJS integration tests passed!\n');
}

testRuntime().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});

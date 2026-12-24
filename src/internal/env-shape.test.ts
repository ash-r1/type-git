import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { GitArgumentError } from '../core/types.js';
import { checkedEnvInheritance } from './env-shape.js';

describe('checkedEnvInheritance', () => {
  it('accepts each documented form and copies arrays and objects', () => {
    const predicate = (name: string): boolean => name === 'PATH';
    expect(checkedEnvInheritance(undefined)).toBeUndefined();
    expect(checkedEnvInheritance(true)).toBe(true);
    expect(checkedEnvInheritance(false)).toBe(false);
    expect(checkedEnvInheritance(predicate)).toBe(predicate);
    const names = ['GIT_SSH_COMMAND'];
    const copy = checkedEnvInheritance(names);
    names.push('SECRET');
    expect(copy).toEqual(['GIT_SSH_COMMAND']);
    const adjustment = { add: ['A'], remove: ['SSH_AUTH_SOCK'] };
    const adjusted = checkedEnvInheritance(adjustment);
    adjustment.remove.pop();
    expect(adjusted).toEqual({ add: ['A'], remove: ['SSH_AUTH_SOCK'] });
    expect(checkedEnvInheritance({})).toEqual({});
  });

  it('reads add and remove from a class instance and from an object of another realm', () => {
    class Policy {
      remove = ['SSH_AUTH_SOCK'];
    }
    expect(checkedEnvInheritance(new Policy())).toEqual({ remove: ['SSH_AUTH_SOCK'] });
    const foreign = runInNewContext("({ add: ['A'], remove: ['B'] })");
    expect(checkedEnvInheritance(foreign)).toEqual({ add: ['A'], remove: ['B'] });
  });

  it.each([
    [null, 'inheritEnv must be a boolean, an array of names, { add, remove } or a function'],
    [1, 'inheritEnv must be a boolean, an array of names, { add, remove } or a function'],
    ['PATH', 'inheritEnv must be a boolean, an array of names, { add, remove } or a function'],
    [[1], 'inheritEnv must be an array of strings'],
    // biome-ignore lint/suspicious/noSparseArray: a hole must be refused like undefined
    [['PATH', , 'HOME'], 'inheritEnv must be an array of strings'],
    [{ add: 'X' }, 'inheritEnv.add must be an array of strings'],
    [{ remove: 'SSH_AUTH_SOCK' }, 'inheritEnv.remove must be an array of strings'],
    [{ adds: ['X'] }, 'inheritEnv has an unknown key: adds (use add or remove)'],
    [
      new Set(['PATH']),
      'inheritEnv must be a boolean, an array of names, { add, remove } or a function',
    ],
    [
      new Map([['GIT_SSH_COMMAND', true]]),
      'inheritEnv must be a boolean, an array of names, { add, remove } or a function',
    ],
  ])('refuses %j', (value, message) => {
    expect(() => checkedEnvInheritance(value)).toThrow(new GitArgumentError(message));
  });
});

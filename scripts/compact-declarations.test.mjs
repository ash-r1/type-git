import { describe, expect, it } from 'vitest';
import { compactDeclaration } from './compact-declarations.mjs';

describe('compactDeclaration', () => {
  it('strips the indentation of declaration and JSDoc lines', () => {
    const text = [
      '/**',
      ' * Summary.',
      ' * @example',
      ' * ```ts',
      ' * if (a) {',
      ' *   b();',
      ' * }',
      ' * ```',
      ' */',
      'declare const spec: {',
      "    readonly argv: readonly ['status'];",
      '    readonly options: {',
      "        readonly '--short': {};",
      '    };',
      '};',
      '',
    ].join('\n');
    expect(compactDeclaration('a.d.ts', text)).toBe(
      [
        '/**',
        '* Summary.',
        '* @example',
        '* ```ts',
        '* if (a) {',
        '*   b();',
        '* }',
        '* ```',
        '*/',
        'declare const spec: {',
        "readonly argv: readonly ['status'];",
        'readonly options: {',
        "readonly '--short': {};",
        '};',
        '};',
        '',
      ].join('\n'),
    );
  });

  it('keeps JSDoc comments whose margin comes from their indentation', () => {
    const opening = '  /** Summary.\n   *   b();\n   */\n  declare const a: 1;\n';
    expect(compactDeclaration('a.d.ts', opening)).toBe(
      '/** Summary.\n   *   b();\n   */\ndeclare const a: 1;\n',
    );
    const unstarred = '  /**\n   * @example\n   foo()\n     bar()\n   */\n  declare const b: 1;\n';
    expect(compactDeclaration('a.d.ts', unstarred)).toBe(
      '/**\n   * @example\n   foo()\n     bar()\n   */\ndeclare const b: 1;\n',
    );
  });

  it('keeps the lines inside template literal types', () => {
    const text = 'type A = `first\n  second ${string}\n    third`;\n  type B = `x\n  y`;\n';
    expect(compactDeclaration('a.d.ts', text)).toBe(
      'type A = `first\n  second ${string}\n    third`;\ntype B = `x\n  y`;\n',
    );
  });
});

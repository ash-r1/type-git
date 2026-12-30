import { describe, expect, it } from 'vitest';
import { slimStrictDeclaration } from './slim-strict-declarations.mjs';

describe('slimStrictDeclaration', () => {
  it('widens the audit literals no type reads, and keeps the rule reasons and ids', () => {
    const text = [
      'declare const commandSpec1: {',
      "readonly argv: readonly ['tag'];",
      'readonly options: {',
      "readonly '--points-at': {",
      'readonly checks: readonly [{',
      "readonly id: 'native.object-name';",
      "readonly kind: 'required';",
      "readonly origin: 'git';",
      "readonly source: 'object-name.c';",
      "readonly reason: 'An empty object name cannot resolve.';",
      '}];',
      '};',
      '};',
      'readonly rules: readonly [{',
      "readonly id: 'cli.tag.list';",
      "readonly source: 'builtin/tag.c';",
      "readonly reason: 'List mode takes no message.';",
      '}];',
      "readonly source: 'builtin/tag.c';",
      'readonly parserExit: {',
      "readonly reason: 'Help exits first.';",
      '};',
      '};',
      'declare const sharedOption2: {',
      "readonly key: 'n';",
      "readonly checks: readonly [{ readonly id: 'a'; readonly source: 'b'; readonly reason: 'c' }];",
      '};',
      "type Other = { readonly source: 'kept'; readonly reason: 'kept' };",
    ].join('\n');
    expect(slimStrictDeclaration('index.d.cts', text)).toBe(
      text
        .replace("readonly id: 'native.object-name';", 'readonly id: string;')
        .replace("readonly source: 'object-name.c';", 'readonly source: string;')
        .replace("readonly reason: 'An empty object name cannot resolve.';", 'readonly reason: string;')
        .replaceAll("readonly source: 'builtin/tag.c';", 'readonly source: string;')
        .replace(
          "readonly id: 'a'; readonly source: 'b'; readonly reason: 'c'",
          'readonly id: string; readonly source: string; readonly reason: string',
        ),
    );
  });
});

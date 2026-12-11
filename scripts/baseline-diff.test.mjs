import { describe, expect, it } from 'vitest';
import { closureImpact, describeFunction, functionChange, renderReport, snapshotDiff } from './baseline-diff.mjs';

const before = `
static int helper(void) { return 0; }
int cmd_x(int argc) {
\tif (argc > 2)
\t\tdie(_("too many"));
\treturn helper();
}
int cmd_y(void) { return 1; }
`;
const after = `
static int helper2(void) { return 0; }
int cmd_x(int argc) {
\tif (argc > 3)
\t\tdie(_("too many arguments"));
\treturn helper2();
}
int cmd_y(void) {
\t/* only a comment and layout changed */
\treturn 1;
}
`;

describe('baseline diff', () => {
  it('reports sites, references and body changes of a closure function', () => {
    const change = functionChange(describeFunction(before, 'cmd_x'), describeFunction(after, 'cmd_x'));
    expect(change).toEqual({
      sitesAdded: ['die: too many arguments'],
      sitesRemoved: ['die: too many'],
      referencesAdded: ['helper2'],
      referencesRemoved: ['helper'],
      bodyChanged: true,
    });
  });

  it('ignores comments and layout', () => {
    expect(functionChange(describeFunction(before, 'cmd_y'), describeFunction(after, 'cmd_y'))).toBeUndefined();
  });

  it('reports a function that the new release no longer defines', () => {
    expect(functionChange(describeFunction(before, 'helper'), describeFunction(after, 'helper'))).toEqual({ missing: 'new' });
    expect(functionChange(describeFunction(before, 'nothing'), describeFunction(after, 'nothing'))).toEqual({ missing: 'both' });
  });

  it('reports a signature change and ignores spacing around punctuation', () => {
    const a = 'int f(int a, int b) {\n\treturn g(a,b);\n}\n';
    expect(functionChange(describeFunction(a, 'f'), describeFunction('int f(int a, int b) { return g(a, b); }', 'f'))).toBeUndefined();
    expect(functionChange(describeFunction(a, 'f'), describeFunction('int f(long a, int b) {\n\treturn g(a,b);\n}\n', 'f'))).toEqual({
      sitesAdded: [], sitesRemoved: [], referencesAdded: [], referencesRemoved: [], bodyChanged: true,
    });
  });

  it('keeps literal spacing, token boundaries and preprocessor conditions', () => {
    const same = (a, b) => functionChange(describeFunction(a, 'f'), describeFunction(b, 'f')) === undefined;
    expect(same('int f(void) { return s("a  b"); }', 'int f(void) { return s("a b"); }')).toBe(false);
    expect(same('int f(void) { return s("a\\\n b"); }', 'int f(void) { return s("a\\\n  b"); }')).toBe(false);
    expect(same('int f(int a, int b) { return a++ + b; }', 'int f(int a, int b) { return a + ++b; }')).toBe(false);
    expect(
      same('int f(void) {\n#ifdef X\n\treturn 1;\n#endif\n\treturn 0;\n}\n', 'int f(void) {\n#ifndef X\n\treturn 1;\n#endif\n\treturn 0;\n}\n'),
    ).toBe(false);
    expect(same('int f(void) { return x+1e+5; }', 'int f(void)\n{\n\treturn x + 1e+5;\n}\n')).toBe(true);
  });

  it('reports a changed callback of an option', () => {
    const side = (callback) => ({
      'git-option-tables': { files: [{ file: 'a.c', tables: [{ name: 't', options: [{ long: 'x', kind: 'OPTION_CALLBACK', fields: { callback } }] }] }] },
      'git-numeric-options': { options: [] },
      'git-revision-options': { options: {} },
      'command-inventory': { commands: [] },
    });
    const snap = { old: side('parse_a'), new: side('parse_b') };
    expect(snapshotDiff((s, n) => snap[s][n]).optionTables).toEqual([
      { table: 'a.c##t', added: [], removed: [], changed: ['x||OPTION_CALLBACK'] },
    ]);
  });

  it('keeps repeated tables of one function and revision detached values', () => {
    const table = (opts) => ({ name: 'cp_extra', function: 'run', options: opts.map((long) => ({ long, kind: 'OPTION_SET_INT' })) });
    const side = (first, detached) => ({
      'git-option-tables': { files: [{ file: 's.c', tables: [table(first), table(['reference'])] }] },
      'git-numeric-options': { options: [] },
      'git-revision-options': { options: { '--x': { forms: ['value'], ...(detached ? { detachedValue: true } : {}), sources: ['r.c:f'] } } },
      'command-inventory': { commands: [] },
    });
    const snap = { old: side(['ff'], true), new: side(['ff', 'ff2'], false) };
    const diff = snapshotDiff((s, n) => snap[s][n]);
    expect(diff.optionTables).toEqual([{ table: 's.c#run#cp_extra', added: ['ff2||OPTION_SET_INT'], removed: [], changed: [] }]);
    expect(diff.revisionOptions.changed).toEqual(['--x']);
  });

  it('keeps same-named tables of different functions apart', () => {
    const table = (fn, opts) => ({ name: 'options', function: fn, options: opts.map((long) => ({ long, kind: 'OPTION_SET_INT' })) });
    const side = (first) => ({
      'git-option-tables': { files: [{ file: 's.c', tables: [table('push', first), table('pop', ['q'])] }] },
      'git-numeric-options': { options: [] },
      'git-revision-options': { options: {} },
      'command-inventory': { commands: [] },
    });
    const snap = { old: side(['a']), new: side(['a', 'b']) };
    expect(snapshotDiff((s, n) => snap[s][n]).optionTables).toEqual([
      { table: 's.c#push#options', added: ['b||OPTION_SET_INT'], removed: [], changed: [] },
    ]);
  });

  it('maps changed functions to scopes and keeps unchanged scopes as carry-over candidates', () => {
    const audit = {
      facets: [],
      commands: {
        x: { closure: { git: '1.0.0', sources: { 'x.c': ['cmd_x'] }, obligations: [] } },
        y: { closure: { git: '1.0.0', sources: { 'x.c': ['cmd_y'] }, obligations: [] } },
      },
    };
    const report = closureImpact(audit, '1.0.0', () => before, () => after);
    expect(Object.keys(report.functions)).toEqual(['x.c:cmd_x']);
    expect(report.scopes.map((s) => [s.scope, s.changedFunctions])).toEqual([
      ['x', ['x.c:cmd_x']],
      ['y', []],
    ]);
    expect(renderReport({ from: '1.0.0', to: '1.1.0', ...report })).toContain('# Git 1.0.0 -> 1.1.0');
  });

  it('compares option tables and the other snapshots', () => {
    const snap = {
      old: {
        'git-option-tables': { files: [{ file: 'a.c', tables: [{ name: 't', options: [{ long: 'x', kind: 'OPTION_SET_INT' }] }] }] },
        'git-numeric-options': { options: [] },
        'git-revision-options': { options: { '--a': { forms: ['flag'] } } },
        'command-inventory': { commands: [{ command: 'a', classification: 'documented' }] },
      },
      new: {
        'git-option-tables': { files: [{ file: 'a.c', tables: [{ name: 't', options: [{ long: 'x', kind: 'OPTION_SET_INT' }, { long: 'y', kind: 'OPTION_SET_INT' }] }] }] },
        'git-numeric-options': { options: [] },
        'git-revision-options': { options: { '--a': { forms: ['flag'] }, '--b': { forms: ['flag'] } } },
        'command-inventory': { commands: [{ command: 'a', classification: 'documented' }, { command: 'b', classification: 'documented' }] },
      },
    };
    const diff = snapshotDiff((side, name) => snap[side][name]);
    expect(diff.optionTables).toEqual([{ table: 'a.c##t', added: ['y||OPTION_SET_INT'], removed: [], changed: [] }]);
    expect(diff.revisionOptions.added).toEqual(['--b']);
    expect(diff.commands.added).toEqual(['b']);
  });
});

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
    expect(diff.optionTables).toEqual([{ table: 'a.c#t', added: ['y||OPTION_SET_INT'], removed: [], changed: [] }]);
    expect(diff.revisionOptions.added).toEqual(['--b']);
    expect(diff.commands.added).toEqual(['b']);
  });
});

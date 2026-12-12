import { describe, expect, it } from 'vitest';
import { checkClosureShape, closureSourceProblems, completionGaps, REQUIRED_KINDS } from './audit-completion.mjs';
import {
  goFunctions,
  goImports,
  goPackageFunctions,
  goReferencedFunctions,
  goRefusalSites,
  goRefusingMethods,
  goViews,
} from './refusal-sites.mjs';

const SOURCE = `package commands

// Exit("in a comment")
func demoCommand(cmd *cobra.Command, args []string) {
	requireStdin(tr.Tr.Get("needs stdin"))
	if len(args) == 0 {
		Print("usage: demo")
		ExitWithCode(1)
	}
	if jsonFlag {
		Exit(tr.Tr.Get("--json option can't be combined with arguments"))
	}
	msg := "Exit(not a call)"
	_ = msg
	if err := run(); err != nil {
		LoggedError(err, tr.Tr.GetN("one file", "%d files", 2, 2))
		ExitWithError(err)
	}
	raw := \`{ brace in a raw string\`
	_ = raw
}

func (c *client) send() error {
	Panic(nil, "never")
	return nil
}

func init() {
	RegisterCommand("demo", demoCommand, func(cmd *cobra.Command) {
		cmd.Args = cobra.MatchAll(cobra.ExactArgs(1), cobra.OnlyValidArgs)
	})
}

func run() error { return nil }

func requireStdin(msg string) {
	os.Exit(2)
}
`;
const PACKAGE = goPackageFunctions([SOURCE, 'package commands\n\nfunc RegisterCommand() {\n}\n\nfunc Print() {\n}\n']);

describe('Git LFS (Go) refusal site extraction', () => {
  it('finds top-level functions and methods, braces in literals ignored', () => {
    expect([...goFunctions(goViews(SOURCE).scan).keys()]).toEqual(['demoCommand', 'client.send', 'init', 'run', 'requireStdin']);
  });

  it('lists the refusal calls of one function in source order, skipping comments and literals', () => {
    expect(goRefusalSites(SOURCE, 'demoCommand').map(({ call, text }) => [call, text])).toEqual([
      ['ExitWithCode', 'exit 1 after usage: demo'],
      ['Exit', "--json option can't be combined with arguments"],
      ['LoggedError', 'one file|%d files'],
      ['ExitWithError', '<err>'],
    ]);
  });

  it('records cobra argument validators, called or passed as values, and os.Exit', () => {
    expect(goRefusalSites(SOURCE, 'init').map(({ text }) => text)).toEqual(['ExactArgs(1)', 'OnlyValidArgs']);
    expect(goRefusalSites(SOURCE, 'requireStdin').map(({ text }) => text)).toEqual(['exit 2']);
    expect(goRefusalSites(SOURCE, 'client.send').map(({ call, text }) => [call, text])).toEqual([['Panic', 'never']]);
  });

  it('lists package functions a function calls or passes by name, without the output sinks', () => {
    expect(goReferencedFunctions(SOURCE, 'demoCommand', PACKAGE)).toEqual(['requireStdin', 'run']);
    expect(goReferencedFunctions(SOURCE, 'init', PACKAGE)).toEqual(['RegisterCommand', 'demoCommand']);
  });

  it('parses generic functions, multi-line results, one-liners and type braces in signatures', () => {
    const source = [
      'package commands',
      '',
      'func Map[T any, U comparable](in []T) map[U]T {',
      '\tExit("generic")',
      '\treturn nil',
      '}',
      '',
      'func (s *set[K]) keys() []K { return nil }',
      '',
      'func multi(a int) (',
      '\tn int, err error) {',
      '\tExit("multi")',
      '\treturn',
      '}',
      '',
      'func one() { if y { Exit("d1") }; Exit("d2") }',
      '',
      'func typed(v interface{}, s struct{ a int }) func() {',
      '\tExit("typed")',
      '\treturn nil',
      '}',
      '',
    ].join('\n');
    expect([...goFunctions(goViews(source).scan).keys()]).toEqual(['Map', 'set.keys', 'multi', 'one', 'typed']);
    expect(goRefusalSites(source, 'one').map(({ text }) => text)).toEqual(['d1', 'd2']);
    expect(goRefusalSites(source, 'multi').map(({ text }) => text)).toEqual(['multi']);
    expect(goRefusalSites(source, 'typed').map(({ text }) => text)).toEqual(['typed']);
  });

  it('throws on a func declaration it cannot parse instead of skipping it', () => {
    expect(() => goFunctions(goViews('package x\n\nfunc external(a int)\n').scan)).toThrow(/line 3: no body/);
    expect(() => goFunctions(goViews('package x\n\nfunc f() {\n}\n\nfunc f() {\n}\n').scan)).toThrow(/twice/);
  });

  it('records NoArgs by value, ExactValidArgs, builtin panic, and gives repeated labels ordinals', () => {
    const source = [
      'package commands',
      '',
      'func init() {',
      '\tRegisterCommand("a", aCommand, func(cmd *cobra.Command) {',
      '\t\tcmd.Args = cobra.NoArgs',
      '\t\tcmd.Args = cobra.ExactValidArgs(1)',
      '\t})',
      '}',
      '',
      'func aCommand(cmd *cobra.Command, args []string) {',
      '\tif a {',
      '\t\tError("first")',
      '\t\tExitWithCode(1)',
      '\t}',
      '\tif b {',
      '\t\tError("second")',
      '\t\tExitWithCode(1)',
      '\t}',
      '\tif c {',
      '\t\tExitWithError(err)',
      '\t}',
      '\tExitWithError(err)',
      '\tpanic("unreachable")',
      '}',
      '',
    ].join('\n');
    expect(goRefusalSites(source, 'init').map(({ text }) => text)).toEqual(['NoArgs', 'ExactValidArgs(1)']);
    expect(goRefusalSites(source, 'aCommand').map(({ call, text }) => [call, text])).toEqual([
      ['ExitWithCode', 'exit 1 after first'],
      ['ExitWithCode', 'exit 1 after second'],
      ['ExitWithError', '<err>'],
      ['ExitWithError', '<err> #2'],
      ['panic', 'unreachable'],
    ]);
  });

  it('skips an ordinal whose label a literal already takes', () => {
    const source = 'package commands\n\nfunc f() {\n\tExit("x")\n\tExit("x")\n\tExit("x #2")\n}\n';
    expect(goRefusalSites(source, 'f').map(({ text }) => text)).toEqual(['x', 'x #3', 'x #2']);
  });

  it('references refusing package methods through selectors, not imports or struct keys', () => {
    const source = [
      'package commands',
      '',
      'import (',
      '\t"github.com/git-lfs/git-lfs/v3/tr"',
      '\tlog "github.com/rubyist/tracerx"',
      ')',
      '',
      'func pushCommand(cmd *cobra.Command, args []string) {',
      '\tctx := newUploadContext()',
      '\tctx.ReportErrors()',
      '\tnewHelper().Close()',
      '\ttr.Tr.ReportErrors("x")',
      '\tlog.Close()',
      '\t_ = &cobra.Command{Run: helper}',
      '}',
      '',
      'func (c *uploadContext) ReportErrors() {',
      '\tExitWithCode(2)',
      '}',
      '',
      'func (c *uploadContext) Close() {',
      '\tc.flush()',
      '}',
      '',
      'func (c *uploadContext) flush() {',
      '\tExit("flush failed")',
      '}',
      '',
      'func (q *quiet) Close() {',
      '}',
      '',
      'func newUploadContext() *uploadContext { return nil }',
      '',
      'func newHelper() *quiet { return nil }',
      '',
      'func helper() {}',
      '',
      'func Run() {}',
      '',
    ].join('\n');
    expect([...goImports(source)].sort()).toEqual(['log', 'tr']);
    const known = goPackageFunctions([source]);
    const refusing = goRefusingMethods([source]);
    expect([...refusing].sort()).toEqual(['uploadContext.Close', 'uploadContext.ReportErrors', 'uploadContext.flush']);
    expect(goReferencedFunctions(source, 'pushCommand', known, refusing)).toEqual([
      'helper',
      'newHelper',
      'newUploadContext',
      'uploadContext.Close',
      'uploadContext.ReportErrors',
    ]);
    expect(goReferencedFunctions(source, 'pushCommand', known)).toContain('quiet.Close');
  });

  it('refuses a missing function', () => {
    expect(() => goRefusalSites(SOURCE, 'absent')).toThrow(/absent/);
  });
});

describe('Git LFS closures', () => {
  const closure = () => ({
    lfs: '3.8.0',
    entry: 'demoCommand',
    sources: { 'commands/command_demo.go': ['demoCommand'], 'commands/commands.go': ['requireStdin'] },
    obligations: [
      { id: 'json', kind: 'refusal', sites: ['demoCommand: --json'], disposition: 'modeled', summary: 's', evidence: ['test/x.json'] },
      { id: 'stdin', kind: 'refusal', sites: ['requireStdin: exit 2'], disposition: 'delegated', basis: 'terminal', summary: 's', reason: 'r' },
      ...REQUIRED_KINDS.map((kind) => ({ id: kind, kind, disposition: 'delegated', basis: 'configuration', summary: 's', reason: 'r' })),
    ],
  });
  const snapshot = {
    files: {
      'commands/command_demo.go': { sha256: 'a', functions: { demoCommand: { sites: [{ call: 'Exit', text: '--json' }], references: ['requireStdin'] } } },
      'commands/commands.go': { sha256: 'b', functions: { requireStdin: { sites: [{ call: 'os.Exit', text: 'exit 2' }], references: [] } } },
    },
  };
  const pinned = new Map([['commands/command_demo.go', 'a'], ['commands/commands.go', 'b']]);

  it('names exactly one of a Git or a Git LFS version', () => {
    expect(() => checkClosureShape('x', closure(), {})).not.toThrow();
    expect(() => checkClosureShape('x', { ...closure(), git: '2.55.0' }, {})).toThrow(/exactly one/);
    expect(() => checkClosureShape('x', { ...closure(), lfs: undefined }, {})).toThrow(/exactly one/);
  });

  it('closes package references with a function listed for any file of the closure', () => {
    expect(closureSourceProblems(closure(), snapshot, pinned)).toEqual([]);
    const c = closure();
    c.sources = { 'commands/command_demo.go': ['demoCommand'] };
    c.obligations = c.obligations.filter((o) => o.id !== 'stdin');
    expect(closureSourceProblems(c, snapshot, pinned)).toEqual([
      'demoCommand references requireStdin, which is neither listed nor waived',
    ]);
  });

  it('measures an LFS closure against the Git LFS baseline', () => {
    const record = { evidence: { a: ['x'] }, closure: closure() };
    const options = { facets: ['a'], baseline: '2.55.0', lfsBaseline: '3.8.0' };
    expect(completionGaps(record, options)).toEqual([]);
    expect(completionGaps(record, { ...options, lfsBaseline: '3.9.0' })).toEqual(['closure-baseline']);
  });
});

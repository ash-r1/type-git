import { describe, expect, it } from 'vitest';
import { checkClosureShape, closureSourceProblems, completionGaps, REQUIRED_KINDS } from './audit-completion.mjs';
import { goFunctions, goPackageFunctions, goReferencedFunctions, goRefusalSites, goViews } from './refusal-sites.mjs';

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
      ['ExitWithCode', 'exit 1'],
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

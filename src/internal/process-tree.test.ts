import { describe, expect, it } from 'vitest';
import {
  groupDescendants,
  isGitBackgroundProcess,
  type ProcessEntry,
  parseProcStat,
  parsePsTable,
  signalWithGroupDescendants,
} from './process-tree.js';

describe('parseProcStat', () => {
  it('reads pid, ppid and pgrp after the command name', () => {
    expect(parseProcStat('4242 (git) S 4200 4100 4100 0 -1 4194304 ...\n')).toEqual({
      pid: 4242,
      ppid: 4200,
      pgid: 4100,
    });
  });

  it('reads past a command name with spaces and parentheses', () => {
    expect(parseProcStat('77 (a) S 1 2 (b)) R 70 60 60 0 -1\n')).toEqual({
      pid: 77,
      ppid: 70,
      pgid: 60,
    });
  });

  it('accepts ppid 0 and refuses malformed rows', () => {
    expect(parseProcStat('1 (init) S 0 1 1 0')).toEqual({ pid: 1, ppid: 0, pgid: 1 });
    expect(parseProcStat('')).toBeUndefined();
    expect(parseProcStat('x (git) S 1 2 2')).toBeUndefined();
    expect(parseProcStat('5 (git) S 1')).toBeUndefined();
    expect(parseProcStat('5 git S 1 2 2')).toBeUndefined();
  });
});

describe('parsePsTable', () => {
  it('reads the command line after the numbers, split on whitespace', () => {
    expect(
      parsePsTable('  7  1  7 /usr/bin/git  credential-cache--daemon /tmp/s\n 8 7 7 \n'),
    ).toEqual([
      { pid: 7, ppid: 1, pgid: 7, argv: ['/usr/bin/git', 'credential-cache--daemon', '/tmp/s'] },
      { pid: 8, ppid: 7, pgid: 7 },
    ]);
  });

  it('reads three numbers per line and skips the rest', () => {
    expect(parsePsTable('    1     0     1\n  300   1  300\nPID PPID PGID\n 5 4\n\n')).toEqual([
      { pid: 1, ppid: 0, pgid: 1 },
      { pid: 300, ppid: 1, pgid: 300 },
    ]);
  });
});

describe('isGitBackgroundProcess', () => {
  it('recognizes the daemons Git starts to outlive the command', () => {
    for (const argv of [
      ['git', 'fsmonitor--daemon', 'run', '--detach', '--ipc-threads=8'],
      ['/usr/libexec/git-core/git', 'credential-cache--daemon', '/home/u/.cache/git/socket'],
      ['/usr/libexec/git-core/git-credential-cache--daemon', '/tmp/s'],
    ]) {
      expect(isGitBackgroundProcess(argv, false)).toBe(true);
      expect(isGitBackgroundProcess(argv, true)).toBe(true);
    }
  });

  it('recognizes a detached maintenance run only on Windows', () => {
    const argv = ['git', 'maintenance', 'run', '--auto', '--no-quiet', '--detach'];
    expect(isGitBackgroundProcess(argv, false)).toBe(false);
    expect(isGitBackgroundProcess(argv, true)).toBe(true);
    expect(isGitBackgroundProcess(['C:\\Git\\mingw64\\bin\\GIT.EXE', ...argv.slice(1)], true)).toBe(
      true,
    );
    expect(isGitBackgroundProcess(['git', 'maintenance', 'run', '--no-detach'], true)).toBe(false);
    expect(isGitBackgroundProcess(['git', 'maintenance', 'start', '--detach'], true)).toBe(false);
  });

  it('leaves out everything else', () => {
    for (const argv of [
      [],
      ['git'],
      ['git', 'fetch', 'fsmonitor--daemon'],
      ['git', '-c', 'x=y', 'fsmonitor--daemon'],
      ['git-remote-https', 'origin', 'https://example.com/fsmonitor--daemon'],
      ['sh', 'fsmonitor--daemon'],
      ['/opt/notgit', 'credential-cache--daemon'],
      ['GIT', 'fsmonitor--daemon'],
    ]) {
      expect(isGitBackgroundProcess(argv, false)).toBe(false);
    }
    expect(isGitBackgroundProcess(['git.exe', 'fsmonitor--daemon'], false)).toBe(false);
  });
});

describe('groupDescendants', () => {
  // 100 is the caller (group 100); 200 is Git; 300 and 400 are its helpers; 500 left the group
  // (a daemon) and 600 is its child; 700 is an unrelated process in the caller's group.
  const table: ProcessEntry[] = [
    { pid: 100, ppid: 1, pgid: 100 },
    { pid: 200, ppid: 100, pgid: 100 },
    { pid: 300, ppid: 200, pgid: 100 },
    { pid: 400, ppid: 300, pgid: 100 },
    { pid: 500, ppid: 200, pgid: 500 },
    { pid: 600, ppid: 500, pgid: 100 },
    { pid: 700, ppid: 100, pgid: 100 },
  ];

  it('finds the descendants in the group, parents first, and nothing past one that left it', () => {
    expect(groupDescendants(200, 100, table)).toEqual([300, 400]);
  });

  it('finds nothing for a pid that is not a child of the caller, or is not listed', () => {
    expect(groupDescendants(300, 100, table)).toEqual([]);
    expect(groupDescendants(999, 100, table)).toEqual([]);
  });

  it("leaves out Git's background processes and their descendants", () => {
    const withDaemon: ProcessEntry[] = [
      ...table,
      { pid: 800, ppid: 200, pgid: 100, argv: ['git', 'credential-cache--daemon', '/tmp/s'] },
      { pid: 801, ppid: 800, pgid: 100, argv: ['sleep', '1'] },
      { pid: 900, ppid: 300, pgid: 100 },
    ];
    expect(groupDescendants(200, 100, withDaemon)).toEqual([300, 400, 900]);
    // A reader for the command lines the table does not hold; one it cannot read is signalled.
    const argvOf = (entry: ProcessEntry): readonly string[] | undefined => {
      if (entry.pid === 400) {
        throw new Error('gone');
      }
      return entry.pid === 900 ? ['git', 'fsmonitor--daemon', 'run'] : entry.argv;
    };
    expect(groupDescendants(200, 100, withDaemon, argvOf)).toEqual([300, 400]);
  });

  it('recognizes a background process at a program path that ps split on its spaces', () => {
    const withDaemon: ProcessEntry[] = [
      { pid: 200, ppid: 100, pgid: 100 },
      {
        pid: 300,
        ppid: 200,
        pgid: 100,
        argv: ['/Applications/Git', 'Client.app/bin/git', 'credential-cache--daemon', '/tmp/s'],
      },
      { pid: 301, ppid: 300, pgid: 100, argv: ['sleep', '1'] },
      { pid: 400, ppid: 200, pgid: 100, argv: ['/opt/My', 'Tools/git-remote-https', 'origin'] },
    ];
    expect(groupDescendants(200, 100, withDaemon)).toEqual([400]);
  });

  it('stops on a cycle', () => {
    const cyclic: ProcessEntry[] = [
      { pid: 2, ppid: 1, pgid: 1 },
      { pid: 3, ppid: 4, pgid: 1 },
      { pid: 4, ppid: 3, pgid: 1 },
      { pid: 5, ppid: 2, pgid: 1 },
      { pid: 3, ppid: 5, pgid: 1 },
    ];
    expect(groupDescendants(2, 1, cyclic)).toEqual([5, 3, 4]);
  });
});

describe('signalWithGroupDescendants', () => {
  const table: ProcessEntry[] = [
    { pid: 20, ppid: 10, pgid: 10 },
    { pid: 30, ppid: 20, pgid: 10 },
    { pid: 40, ppid: 30, pgid: 10 },
  ];

  it('reads the table before it signals the child, then signals the descendants', () => {
    const calls: string[] = [];
    signalWithGroupDescendants({
      pid: 20,
      running: true,
      parentPid: 10,
      readTable: () => {
        calls.push('read');
        return table;
      },
      signalChild: () => calls.push('child'),
      signalPid: (pid) => {
        calls.push(String(pid));
        if (pid === 30) {
          throw new Error('ESRCH');
        }
      },
    });
    expect(calls).toEqual(['read', 'child', '30', '40']);
  });

  it('signals only the child when it has been reaped, has no pid, or the table cannot be read', () => {
    for (const options of [
      { pid: 20, running: false, readTable: () => table },
      { pid: undefined, running: true, readTable: () => table },
      { pid: 20, running: true, readTable: () => undefined },
      {
        pid: 20,
        running: true,
        readTable: (): never => {
          throw new Error('EACCES');
        },
      },
    ]) {
      const calls: string[] = [];
      let reads = 0;
      signalWithGroupDescendants({
        ...options,
        parentPid: 10,
        readTable: () => {
          reads += 1;
          return options.readTable();
        },
        signalChild: () => calls.push('child'),
        signalPid: (pid) => calls.push(String(pid)),
      });
      expect(calls).toEqual(['child']);
      expect(reads).toBe(options.running && options.pid !== undefined ? 1 : 0);
    }
  });
});

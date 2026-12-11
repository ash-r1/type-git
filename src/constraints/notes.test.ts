import { describe, expect, it } from 'vitest';
import { expandNotesRef, validNotesRef } from './notes.js';

describe('notes ref expansion (Git 2.55.0 notes.c:expand_notes_ref)', () => {
  it('prefixes refs/notes/ unless the name already starts with refs/notes/ or notes/', () => {
    expect(expandNotesRef('commits')).toBe('refs/notes/commits');
    expect(expandNotesRef('notes/x')).toBe('refs/notes/x');
    expect(expandNotesRef('refs/notes/x')).toBe('refs/notes/x');
    expect(expandNotesRef('refs/heads/x')).toBe('refs/notes/refs/heads/x');
    expect(expandNotesRef('')).toBe('refs/notes/');
  });

  it('accepts a --ref only when its expansion is a valid ref name', () => {
    for (const ref of [undefined, 'commits', 'notes/x', 'refs/notes/x', 'refs/heads/x', '-x']) {
      expect(validNotesRef(ref), String(ref)).toBe(true);
    }
    for (const ref of ['', 'a..b', 'x/', 'x.lock', 'refs/notes/', 'a b', 'x@{1}']) {
      expect(validNotesRef(ref), ref).toBe(false);
    }
  });
});

/**
 * Notes ref handling of Git 2.55.0 builtin/notes.c that depends on argv alone.
 */
import { validRefnameFormat } from './refname.js';

/** notes.c:expand_notes_ref, which cmd_notes applies to --ref before exporting GIT_NOTES_REF. */
export function expandNotesRef(ref: string): string {
  if (ref.startsWith('refs/notes/')) {
    return ref;
  }
  return ref.startsWith('notes/') ? `refs/${ref}` : `refs/notes/${ref}`;
}

/**
 * type-git restriction for the subcommands that write notes: a --ref whose expansion is not a
 * valid ref name. Reading resolves the ref with repo_get_oid_treeish, so revision syntax such as
 * commits@{1} can be read, but refs_update_ref refuses the name ("refusing to update ref with bad
 * name"), so add, append, edit, copy, remove, prune and merge either fail or change nothing.
 */
export function validNotesRef(value: unknown): boolean {
  return (
    value === undefined || (typeof value === 'string' && validRefnameFormat(expandNotesRef(value)))
  );
}

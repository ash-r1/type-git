/**
 * Operand checks of Git 2.55.0 builtin/reflog.c that depend on argv alone.
 */
import { validRefnameFormat } from './refname.js';

/** refs.c:is_root_ref: [A-Z_-] only, not a pseudo ref, ending in _HEAD or an irregular root ref. */
export function isRootRef(refname: string): boolean {
  if (!/^[A-Z_-]*$/.test(refname) || refname === 'FETCH_HEAD' || refname === 'MERGE_HEAD') {
    return false;
  }
  return (
    refname.endsWith('_HEAD') ||
    [
      'HEAD',
      'AUTO_MERGE',
      'BISECT_EXPECTED_REV',
      'NOTES_MERGE_PARTIAL',
      'NOTES_MERGE_REF',
      'MERGE_AUTOSTASH',
    ].includes(refname)
  );
}

/**
 * hex.c:get_oid_hex_algop reads exactly the hash's hex digits and ignores what follows. Both
 * supported hashes need at least 40, so a word whose first 40 characters are not all hex digits
 * is refused in every repository; the remaining digits a SHA-256 repository needs are left to Git.
 */
export function oidHexPrefix(word: string): boolean {
  return /^[0-9A-Fa-f]{40}/.test(word);
}

/**
 * cmd_reflog_write: argc != 4 is usage (an arity rule); the ref must be a root ref or pass
 * check_refname_format with no flags ("invalid reference name"); the old and new object IDs must
 * parse as hex ("invalid old/new object ID"). Whether the objects exist is repository state.
 */
export function validReflogWriteOperands(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 4) {
    return true;
  }
  const [ref, oldOid, newOid] = value as unknown[];
  return (
    typeof ref === 'string' &&
    typeof oldOid === 'string' &&
    typeof newOid === 'string' &&
    (isRootRef(ref) || validRefnameFormat(ref)) &&
    oidHexPrefix(oldOid) &&
    oidHexPrefix(newOid)
  );
}

/**
 * reflog.c:reflog_delete reports "not a reflog" for a word without "@{", and "no reflog for" when
 * nothing precedes the first "@{": refs.c:repo_dwim_log expands an empty name only to "", "refs/",
 * "refs/tags/", "refs/heads/", "refs/remotes/" and "refs/remotes//HEAD", none of which can have
 * a reflog.
 */
export function validReflogSelector(value: unknown): boolean {
  return typeof value === 'string' && value.indexOf('@{') > 0;
}

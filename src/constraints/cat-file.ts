/**
 * Git 2.55.0 builtin/cat-file.c value languages that argv alone decides: the batch output
 * format (expand_format with mark_query, run before any object is read), the object filters
 * that cat-file supports, and object names that name a path for --textconv and --filters.
 */

/** expand_atom: the placeholders that cat-file knows. */
const BATCH_ATOMS = new Set([
  'objectname',
  'objecttype',
  'objectsize',
  'objectsize:disk',
  'rest',
  'deltabase',
  'objectmode',
]);

/**
 * expand_format: "%%" is a literal percent, '%' not followed by '(' stays literal, and every
 * "%(" needs a ')' closing a known atom; otherwise strbuf_expand_bad_format dies. A batch
 * option without a value uses the default format, which is valid.
 */
export function validCatFileBatchFormat(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  let index = value.indexOf('%');
  while (index >= 0) {
    const next = value[index + 1];
    if (next === '%') {
      index = value.indexOf('%', index + 2);
      continue;
    }
    if (next !== '(') {
      index = value.indexOf('%', index + 1);
      continue;
    }
    const end = value.indexOf(')', index + 2);
    if (end < 0 || !BATCH_ATOMS.has(value.slice(index + 2, end))) {
      return false;
    }
    index = value.indexOf('%', end + 1);
  }
  return true;
}

/**
 * cmd_cat_file accepts only the blob:none, blob:limit and object:type filters; tree, sparse and
 * combine filters (two --filter options combine) are refused with "objects filter not
 * supported". The grammar of the filter itself is checked by the object-filter parser.
 */
export function catFileFilterSupported(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  return (
    value === 'blob:none' || value.startsWith('blob:limit=') || value.startsWith('object:type=')
  );
}

/**
 * get_oid_with_context_1 with GET_OID_REQUIRE_PATH: a name that get_oid_1 resolves dies because
 * no path is given, and a name that it does not resolve fails unless it names a path, either
 * from the index (a leading ':') or after a ':' outside "@{...}" and "^{...}". A name with no such
 * ':' is therefore refused in every repository.
 */
export function objectNameHasPath(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  if (value.startsWith(':')) {
    return true;
  }
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if ((char === '@' || char === '^') && value[index + 1] === '{') {
      index += 1;
      depth += 1;
    } else if (depth > 0 && char === '}') {
      depth -= 1;
    } else if (depth === 0 && char === ':') {
      return true;
    }
  }
  return false;
}

/**
 * cat_one_file resolves names with GET_OID_ONLY_TO_DIE, which skips the ":/<text>" commit
 * search, so a name with a leading ':' (after an optional stage ":0:" to ":3:") is an index
 * path. The index never holds an empty path or one that starts with '/', so such a name is
 * refused in every repository.
 */
export function catFileIndexNameCanResolve(value: unknown): boolean {
  if (typeof value !== 'string' || !value.startsWith(':')) {
    return true;
  }
  let path = value.slice(1);
  if (/^[0-3]:/.test(path)) {
    path = path.slice(2);
  }
  return path !== '' && !path.startsWith('/');
}

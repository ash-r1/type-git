/**
 * Values that Git 2.55.0 builtin/commit.c:determine_author_info refuses for a real commit
 * (not for --dry-run or a status format, which return before prepare_to_commit).
 */

/** git-compat-util sane_ctype isspace: space, tab, LF and CR (not VT or FF). */
const GIT_SPACE = /[ \t\n\r]+$/;

/** ident.c crud(): bytes Git strips from both ends of an ident name or email. */
function crud(code: number): boolean {
  return (
    code <= 32 ||
    code === 0x2c ||
    code === 0x3a ||
    code === 0x3b ||
    code === 0x3c ||
    code === 0x3e ||
    code === 0x22 ||
    code === 0x5c ||
    code === 0x27
  );
}

/**
 * An --author value containing '>' is split by ident.c:split_ident_line, which needs a '<'
 * with a '>' after it ("malformed --author parameter"); fmt_ident(IDENT_STRICT) then refuses
 * an empty name ("empty ident name not allowed") and a name of crud only ("name consists
 * only of disallowed characters"). A value without '>' is looked up among existing authors
 * (find_author_by_nickname), which only the repository decides.
 */
export function validCommitAuthor(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  if (!value.includes('>')) {
    return true;
  }
  const open = value.indexOf('<');
  if (open < 0 || value.indexOf('>', open + 1) < 0) {
    return false;
  }
  const name = value.slice(0, open).replace(GIT_SPACE, '');
  // Non-ASCII UTF-16 units encode to bytes >= 0x80, which are not crud.
  return [...name].some((character) => !crud(character.charCodeAt(0)));
}

/**
 * A `git format-patch --from=<ident>` value (Git 2.55.0 builtin/log.c:cmd_format_patch ->
 * ident.c:split_ident_line, "invalid ident line"): the final explicit value needs a '<' with a
 * '>' after it. `--from` without a value takes the committer ident and `--no-from` clears it, so
 * a non-string value is not checked here.
 */
export function validIdentLine(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  const open = value.indexOf('<');
  return open >= 0 && value.indexOf('>', open + 1) >= 0;
}

const DIGIT = /[0-9]/;
const ASCII_WORDS = /[A-Za-z]+/g;
const MONTHS: readonly string[] = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
/**
 * date.c special[], number_name[1..10] and "last": whole words, ASCII case-insensitive. "never"
 * touches too, but resets every field, so it is handled separately below.
 */
const NUMBERS: ReadonlySet<string> = new Set([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'last',
]);
const WORDS: ReadonlySet<string> = new Set([
  ...NUMBERS,
  'yesterday',
  'noon',
  'midnight',
  'tea',
  'pm',
  'am',
  'now',
  'today',
]);

/**
 * builtin/commit.c:parse_force_date refuses --date ("invalid date format") when
 * date.c:parse_date fails and approxidate_careful touches nothing. parse_date_basic needs a
 * digit to set a year, and approxidate_str touches on any digit, so only digit-free text can
 * fail. Its words are runs of ASCII letters (sane_ctype; bytes >= 0x80 separate words); a word
 * touches when it is a month prefix of at least three letters, a special word, one to ten or
 * "last". Units, weekdays, "months" and "years" touch only after a number, which has already
 * touched. date_never ("never", a special word) overwrites every field with the epoch and
 * clears the pending number, a word that does not touch changes nothing and a month name only
 * sets tm_mon (update_tm keeps the 1970 year), so when no word after the last "never" touches
 * other than a month name, the value yields seconds below 100000000, which ident.c refuses in
 * every clock and time zone. Any other touching word after it can move the date, and
 * repeated moves can wrap tm_year past 1973 depending on the clock (eight "ten years", or with
 * the clock at 2026-11-01 seventy-one "jan yesterday"), which is left to Git like the digit
 * case.
 */
export function validCommitDate(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  if (DIGIT.test(value)) {
    return true;
  }
  const words = (value.match(ASCII_WORDS) ?? []).map((word) => word.toLowerCase());
  const touches = (lower: string): boolean =>
    WORDS.has(lower) || (lower.length >= 3 && MONTHS.some((month) => month.startsWith(lower)));
  const month = (lower: string): boolean =>
    lower.length >= 3 && MONTHS.some((name) => name.startsWith(lower));
  const never = words.lastIndexOf('never');
  return never < 0
    ? words.some(touches)
    : words.slice(never + 1).some((word) => touches(word) && !month(word));
}

/**
 * parse-options-cb.c:parse_opt_expiry_date_cb dies ("malformed expiration date") when
 * date.c:parse_expiry_date reports an error. "never", "false", "all" and "now" are taken whole;
 * anything else goes to approxidate_careful, which fails only when parse_date fails (it needs a
 * digit) and approxidate_str touches nothing: no digit and no touching word (see validCommitDate;
 * "never" touches here because nothing later checks the resulting epoch).
 */
export function validExpiryDate(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  if (value === 'false' || value === 'all' || DIGIT.test(value)) {
    return true;
  }
  return (value.match(ASCII_WORDS) ?? []).some((word) => {
    const lower = word.toLowerCase();
    return (
      lower === 'never' ||
      WORDS.has(lower) ||
      (lower.length >= 3 && MONTHS.some((month) => month.startsWith(lower)))
    );
  });
}

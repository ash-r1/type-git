import type { CommandSpec } from './spec.js';

type Item = 'pattern' | 'open' | 'close' | 'and' | 'not';

/**
 * The pattern list of git grep in argv order, as builtin/grep.c builds it: -e adds a pattern,
 * ( and ) add parentheses, --and and --not add operators (--or is a no-op), and only when the list
 * is still empty after option parsing does the first operand become the pattern (`positional`).
 * Returns `undefined` when an -f file contributes patterns and nothing else does, so only the
 * file's content decides whether the first operand is read as the pattern. With -f and any other
 * list item (-e, parentheses, --and, --not) the operand is never the pattern, and `expression` is
 * false because the file's lines join the expression.
 */
export function grepPatternList(
  spec: CommandSpec,
  args: readonly unknown[],
  firstOperand: string | undefined,
): { items: Item[]; positional: boolean; expression: boolean } | undefined {
  const items: Item[] = [];
  let fromFile = false;
  for (const token of args) {
    if (!Array.isArray(token) || typeof token[0] !== 'string') {
      continue;
    }
    const key = spec.options[token[0]]?.key;
    if (key === 'pattern-files') {
      fromFile = true;
    }
    if (key === 'patterns') {
      items.push('pattern');
    } else if (key === '(') {
      items.push('open');
    } else if (key === ')') {
      items.push('close');
    } else if (key === 'and') {
      items.push('and');
    } else if (key === 'not') {
      items.push('not');
    }
  }
  if (fromFile) {
    return items.length === 0 ? undefined : { items, positional: false, expression: false };
  }
  const positional = items.length === 0 && firstOperand !== undefined;
  if (positional) {
    items.push('pattern');
  }
  return { items, positional, expression: true };
}

/**
 * Compile a grep pattern list as grep.c:compile_grep_patterns does and return the diagnostic Git
 * dies with, or `undefined` when the expression is accepted. Regex compilation is not checked.
 */
export function grepPatternExpressionProblem(items: readonly Item[]): string | undefined {
  // An empty list is "no pattern given", which the cli.grep.pattern rule reports.
  if (items.length === 0) {
    return undefined;
  }
  let position = 0;
  const peek = (): Item | undefined => items[position];
  class Refusal extends Error {}
  const refuse = (message: string): never => {
    throw new Refusal(message);
  };
  // Each function returns whether it built an expression node, mirroring a NULL result in C.
  const atom = (): boolean => {
    const item = peek();
    if (item === 'pattern') {
      position += 1;
      return true;
    }
    if (item === 'open') {
      position += 1;
      const inner = or();
      if (peek() !== 'close') {
        refuse('unmatched ( for expression group');
      }
      position += 1;
      return inner;
    }
    return false;
  };
  const not = (): boolean => {
    if (peek() !== 'not') {
      return atom();
    }
    if (position + 1 >= items.length) {
      refuse('--not not followed by pattern expression');
    }
    position += 1;
    if (!not()) {
      refuse('--not followed by non pattern expression');
    }
    return true;
  };
  const and = (): boolean => {
    const left = not();
    if (peek() !== 'and') {
      return left;
    }
    if (!left) {
      refuse('--and not preceded by pattern expression');
    }
    if (position + 1 >= items.length) {
      refuse('--and not followed by pattern expression');
    }
    position += 1;
    if (!and()) {
      refuse('--and not followed by pattern expression');
    }
    return true;
  };
  const or = (): boolean => {
    const left = and();
    const next = peek();
    if (left && next !== undefined && next !== 'close') {
      if (!or()) {
        refuse(`not a pattern expression ${next}`);
      }
      return true;
    }
    return left;
  };
  try {
    or();
    if (position < items.length) {
      refuse('incomplete pattern expression group');
    }
    return undefined;
  } catch (error) {
    if (error instanceof Refusal) {
      return error.message;
    }
    throw error;
  }
}

/**
 * The words cmd_grep reads as revisions and paths. `words` are the operands as Git sees them,
 * with a separator token written as `--` in its place. When no -e or -f pattern was given,
 * builtin/grep.c skips a leading `--` and takes the next word as the pattern.
 */
export function grepRevisionWords(
  words: readonly string[],
  patternFromOperand: boolean,
): readonly string[] {
  if (!patternFromOperand) {
    return words;
  }
  return (words[0] === '--' ? words.slice(1) : words).slice(1);
}

/**
 * Check the words after the pattern as cmd_grep reads them: before a `--` they are revisions,
 * which --no-index and --untracked refuse, after it pathspecs, and an empty word is refused in
 * either place (it never resolves as a revision, fails verify_filename, or is an empty pathspec).
 */
export function grepOperandProblem(
  words: readonly string[],
  withoutRevisions: boolean,
): string | undefined {
  if (words.includes('')) {
    return 'an empty word is neither a revision nor a valid pathspec';
  }
  if (withoutRevisions && words.indexOf('--') > 0) {
    return '--no-index or --untracked cannot be used with revs';
  }
  return undefined;
}

/**
 * cmd_grep skips a `--` before a positional pattern, takes the next word as the pattern and the
 * first later `--` as its revision/path separator. Report a `--` operand word read as that
 * separator: only the typed separator at `typedSeparator` may be it. The builder applies this
 * after a typed --end-of-options, where it already refuses a `--` word before the pattern.
 */
export function grepSeparatorProblem(
  words: readonly string[],
  patternFromOperand: boolean,
  typedSeparator: number | undefined,
): string | undefined {
  const start = patternFromOperand ? (words[0] === '--' ? 2 : 1) : 0;
  const separator = words.indexOf('--', start);
  return separator >= 0 && separator !== typedSeparator
    ? 'Git reads this -- word after --end-of-options as its revision/path separator; spell it ["--"]'
    : undefined;
}

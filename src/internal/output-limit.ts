import { GitError } from '../core/types.js';

/**
 * The longest string V8 (Node.js, Deno) can build on 64-bit platforms: 2^29 - 24 UTF-16 code
 * units. Appending past it throws "RangeError: Invalid string length".
 */
export const V8_MAX_STRING_LENGTH = 2 ** 29 - 24;

/** The error for text output longer than a JavaScript string can hold. */
export function outputTooLarge(limit: number, stderr: string): GitError {
  return new GitError(
    'OutputTooLarge',
    `Git wrote more than ${limit} characters to stdout, more than a JavaScript string can hold; ` +
      "narrow the command, or read it as bytes with command() from type-git/strict and { stdout: 'bytes' }",
    { stderr },
  );
}

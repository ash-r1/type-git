/**
 * type-git/legacy - commands that newer Git splits into clearer ones.
 *
 * `checkout` does the work of both `switch` (branches) and `restore` (files). Prefer
 * `git.switch()` and `git.restore()` from the main entry; this entry keeps `checkout` for code
 * that needs its exact behaviour.
 */

export { checkout } from '../functions/checkout.js';

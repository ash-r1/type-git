# Security Policy

## Supported versions

type-git is still before 1.0. Security fixes are released only for the latest published version on
npm. Please upgrade to the latest version before reporting a problem.

## Reporting a vulnerability

Please do not open a public issue, pull request, or discussion for a security problem.

Report it privately through GitHub instead:

1. Open the [Security tab](https://github.com/ash-r1/type-git/security) of this repository.
2. Choose **Report a vulnerability**.
3. Describe the problem, the affected version, and the smallest call that reproduces it.

The report is visible only to the maintainers. We will reply in the report, and we will credit you
in the release notes if you wish.

## Scope

type-git builds the argument list for the `git` executable and runs it. Reports are in scope when
type-git itself lets a value cross a boundary its documentation promises, for example:

- a value passed to a typed function being read by Git as an option or as a different argument;
- a value that type-git documents as hidden appearing in a `GitError` or an audit event.

Behavior that comes from Git itself, from the user's Git configuration, or from a repository the
caller chose to open is generally out of scope, unless type-git changes how Git would treat it.

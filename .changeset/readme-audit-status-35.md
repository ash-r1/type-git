---
"type-git": patch
---

Update the README audit status: `cherry-pick` and `revert` are now audited against Git 2.55.0, so 35 of 428 strict command scopes are audited. A new test checks the README's audit counts and audited command list against `docs/design/command-coverage.md`, so a PR that completes an audit also updates the README.

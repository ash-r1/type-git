---
'type-git': patch
---

Classify more ssh server refusals. `GitError.isRetryable()` no longer reports them as retryable network failures, because Git's trailing `fatal: Could not read from remote repository.` line no longer decides their category.

These refusals are now `auth`, so `needsAuthentication()` is true:

- GitHub's read-only deploy key (`ERROR: The key you are authenticating with has been marked as read only.`)
- GitLab's `You are not allowed to push code to this project.`, the matching download and upload messages, and its read-only deploy key (`This deploy key does not have write access to this project.`)
- Bitbucket Cloud's `repository access denied.`, with or without the older `conq: ` prefix

These missing or hidden repositories are now `unknown`:

- GitLab's `A repository for this project does not exist yet.` and `You can't push code to an archived project.`
- Bitbucket Cloud's `The requested repository either does not exist or you do not have access.`
- Bitbucket Data Center's `The requested repository does not exist, or you do not have permission to access it.`

A GitLab pre-receive rejection for protected branches is unchanged.

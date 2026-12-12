---
'type-git': patch
---

Classify more ssh server refusals that retrying cannot fix. The refusals of older GitLab releases, whose gitlab-shell printed them after a `GitLab: ` prefix (`GitLab: The project you were looking for could not be found.`, `GitLab: You are not allowed to push code to this project.` and the rest), now get the same category as the current wording. Azure DevOps' `TF401019: The Git repository with name or identifier … does not exist or you do not have permissions …` is now `unknown`, like the other hosts' missing-repository messages. Both were classified as `network` before, so `isRetryable()` returned `true`.

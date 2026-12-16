---
"type-git": patch
---

A credential `provider` now gets `request.oauthRefreshToken`, the refresh token that an earlier helper returned with an expired password (Git 2.41 and later), and `request.capabilities`, what Git can accept in the answer (Git 2.46 and later). When the capabilities include `'authtype'`, the provider may return `{ authtype, credential }`, such as `{ authtype: 'Bearer', credential: accessToken }`, with an optional `ephemeral` flag, `passwordExpiry` and `oauthRefreshToken`, and Git sends `Authorization: <authtype> <credential>`. A scheme answer for a request without that capability (older Git, or a Git LFS that does not offer it) or with an invalid scheme name or credential fails the command with `GitArgumentError`. `onAuthFailure` is also called when Git rejects a scheme credential. The new answer shape is exported as `SchemeCredential`, and the user name and password shape as `PasswordCredential`.

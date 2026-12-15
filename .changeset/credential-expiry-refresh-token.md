---
"type-git": patch
---

A credential `provider` can return `passwordExpiry` and `oauthRefreshToken`, sent to Git as `password_expiry_utc` and `oauth_refresh_token`. Git 2.41 and later skip an expired password and ask the next helper; Git 2.40 and later pass the refresh token to storage helpers. An expiry at or before 1970 is sent as 1, because Git reads 0 as "never expires".

The provider's answer is read once, so a getter cannot pass validation and then return another value, and a `Date` from another realm is accepted as `passwordExpiry`.

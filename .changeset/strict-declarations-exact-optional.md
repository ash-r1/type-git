---
'type-git': patch
---

Fix five TS2344 errors in the `type-git/strict` declarations that a project saw with `exactOptionalPropertyTypes` and `skipLibCheck: false`: the optional keys of the command specification and grammar context types now accept `undefined`, which those keys hold after `Omit` and intersections under that setting. Nothing changes without the setting. The npm integration test now also type-checks the packaged declarations themselves under the strictest settings.

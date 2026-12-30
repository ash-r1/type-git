---
'type-git': patch
---

`clone` accepts `local: 'no'`, which passes `--no-local`, as `prune: 'no'` and the other `'no'`
values do. Git then fetches the objects of a local path over the transport and writes them into a
pack, without hard links, as for a `file://` URL: `depth` and the other shallow options apply,
`filter` is sent to the source (which needs `uploadpack.allowFilter`), and `noHardlinks` and
`shared` have no effect (Git accepts them and ignores them). `local: false`
and leaving `local` out still pass nothing and keep Git's default copy of the object directory.

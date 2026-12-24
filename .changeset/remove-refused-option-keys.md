---
"type-git": minor
---

The option keys that every call refused are removed from the option types, so they no longer show up in completion: `getUrl` and `symref` (`lsRemote`), `verbose` (`status`), `stat`, `shortstat`, `nameOnly` and `nameStatus` (`log`), `multiple` (`fetch`), `interactive` and `patch` (`add`), `dryRun` and `reeditMessage` (`commit`), `noIndex` (`diff`), `noVerify` (`cherryPick`, `revert`), `interactive` (`rebase`), `porcelain` (`lfsStatus`), `debug` and `nameOnly` (`lfsLsFiles`) and `nameOnly` (`configList`), as well as `include` and `exclude` (`lfsCheckout`), `object`, `top`, `unit` and `pointers` (`lfsMigrateImport`) and `above`, `top`, `unit`, `pointers` and `fixup` (`lfsMigrateExport`), which only other modes support. A caller that still passes one, for example from untyped code, gets `GitArgumentError` as before. Use `raw()` for these outputs.

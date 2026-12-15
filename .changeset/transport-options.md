---
"type-git": patch
---

Add the remaining transport options of `fetch`, `pull` and `clone`. `fetch` gains `serverOption`, `negotiationTip` and `autoMaintenance`; `pull` gains `refmap`, `showForcedUpdates`, `serverOption` and `negotiationTip`; `clone` gains `revision` (Git 2.49+), `refFormat`, `serverOption` and `bundleUri`. Server options with a line feed and empty negotiation tips are refused, `refmap` requires a refspec (`fetch`) or branch (`pull`) as Git does, `revision` cannot be combined with `branch` or `mirror`, and `bundleUri` cannot be combined with `depth`, `shallowSince` or `shallowExclude`. `fetch({ refmap: '' })` now passes `--refmap=` (keep remote-tracking refs unchanged) instead of dropping it, and `showForcedUpdates: true` now passes `--show-forced-updates`.

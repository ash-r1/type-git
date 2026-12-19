---
"type-git": patch
---

Add the remaining transport options of `fetch`, `pull` and `clone`. `fetch` gains `serverOption`, `negotiationTip` and `autoMaintenance`; `pull` gains `refmap`, `showForcedUpdates`, `serverOption` and `negotiationTip` (the last two from Git 2.27); `clone` gains `revision` (Git 2.49+), `refFormat`, `serverOption` and `bundleUri`. Server options need protocol v2 (Git exits with an error otherwise); server options with a line feed, empty negotiation tips and an empty `revision` or `bundleUri` are refused, `refmap` requires a refspec (`fetch`) or branch (`pull`) as Git does, `revision` cannot be combined with `branch` or `mirror`, and `bundleUri` cannot be combined with `depth`, `shallowSince` or `shallowExclude`. `fetch({ refmap: '' })` now passes `--refmap=` (keep remote-tracking refs unchanged) instead of dropping it, and `showForcedUpdates: true` now passes `--show-forced-updates`.

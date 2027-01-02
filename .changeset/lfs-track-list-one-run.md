---
"type-git": patch
---

`lfsTrackList()` runs the text listing (`git lfs track`) only when Git LFS rejects `--json` as an unknown flag (before 3.2). Behavior change: any other failure of `git lfs track --json`, such as a broken Git config, is now thrown from that first run instead of starting `git lfs track` a second time and throwing its error. With Git LFS 3.2 or later the call now always starts one process.

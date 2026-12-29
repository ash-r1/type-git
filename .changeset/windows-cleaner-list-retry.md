---
'type-git': patch
---

On Windows, the adapters end the descendants of a stopped command (such as Git's remote helper after an aborted fetch) more reliably: the process listing they use now tries up to three times, for up to 20 seconds each, instead of giving up after one 10-second attempt. The first listing after WMI starts, as on a machine that has just booted, can take longer than that or fail, and the descendants were then left running.

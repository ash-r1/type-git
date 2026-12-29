---
'type-git': patch
---

On Windows, the adapters end the descendants of a stopped command (such as Git's remote helper after an aborted fetch) more reliably: the process listing they use now tries up to three times, for up to 20 seconds each, a second apart, instead of giving up after one 10-second attempt. The listing can be slow or fail, for example while the WMI process provider starts or the machine is busy, and the descendants were then left running.

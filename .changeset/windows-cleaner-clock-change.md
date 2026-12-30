---
'type-git': patch
---

On Windows, a change of the wall clock while a command ran (more than a second, as a time sync can make) no longer stops the adapters from ending the descendants of that command when it is aborted or killed; they used to start nothing then. Set forward, they take the processes created in either of the two time ranges the change can have left; set back, those created between the start and the stop by the clock, so that the children of another process that held the same pid are still left running. Either way they take only the command's own children, as a clock set back (also as one of several changes) breaks the order of the creation times, which then can no longer tell its grandchildren from processes of another holder of their parent's pid.

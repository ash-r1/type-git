---
'type-git': patch
---

On Windows, a change of the wall clock while a command ran (more than a second, as a time sync can make) no longer stops the adapters from ending the descendants of that command when it is aborted or killed. They used to start nothing in that case. They now take the processes created in either of the two time ranges the change can have left, and still take a process stamped before the start or after the stop only when it is Git (none when the clock was set back by more than a minute), so an unrelated process that holds a reused pid is not ended.

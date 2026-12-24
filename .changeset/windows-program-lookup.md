---
"type-git": patch
---

On Windows, a Git or companion program configured by name only (the default `git`) is now resolved against `PATH` before it is spawned with a repository working directory, so the program found on `PATH` runs regardless of the files in the repository directory. If the name is not found on `PATH`, the process is spawned without the repository working directory. Errors and audit events still report the program as configured. Other platforms and program paths that contain a directory are unchanged.

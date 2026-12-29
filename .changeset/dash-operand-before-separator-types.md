---
"type-git": patch
---

Strict `command()` types now refuse an operand object that starts with a dash before `["--"]` in the priority and audited mid-frequency commands, which the runtime already refuses. The types refuse only the plainest lists: exactly one literal operand starts with a dash, it is not a short option cluster with `h`, no option value starts with a dash or is the next word, and no help or other parser exit appears. Every other list, including a non-literal or template word, is still left to the runtime check.

---
'type-git': patch
---

`type-git/strict`: more refused argument lists name their cause in the type error, instead of the
general "a word out of place, …" reason. The error names an option value that the option refuses
(with the values or range it takes), a second option that selects another mode, a bare `--contains`,
`--merged`, `--points-at` (and their negations) of `branch` or `tag` followed by another word, an
option word after `--end-of-options`, and, for a command such as `config` that also dispatches
subcommands, the rule of the words it parses itself. The legacy `config` actions now say how many
operands each takes, in the type error and in the runtime `GitArgumentError`. Which argument
lists are accepted is unchanged.

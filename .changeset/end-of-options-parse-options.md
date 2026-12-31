---
"type-git": patch
---

strict `command()` now accepts `--end-of-options` in every command whose options Git reads with
`parse_options`, such as `show-ref`, `for-each-ref`, `ls-tree`, `cat-file`, `merge-base`,
`remote remove`, `fsmonitor--daemon` and the `refs`, `notes`, `reflog` and `sparse-checkout` subcommands. Git stops
reading options there and takes the later words as operands, even when they start with a dash,
so strict does the same. Before, strict refused the marker in these commands as an unknown
option. A later `--` is an operand word in most of them and is spelled `{ operand: '--' }`; where
the command reads it as its separator (`hook run`, `check-attr`, `range-diff`, `bundle create`,
`fast-export` and other revision walkers), it is spelled `['--']`. `bundle create` also takes
one more marker after its file (`bundle create <file> --end-of-options <rev>`), which Git's
revision parser reads there. `submodule absorbgitdirs` accepts the marker too, since Git hands
its words to `parse_options`. A parent that requires a subcommand, such as `bundle`, `hook`,
`commit-graph` or `multi-pack-index`, still refuses the marker before it, since Git then has
no subcommand to run. Commands with their own argument loop, such as the other
`submodule` subcommands, `bisect`, `mailsplit` and `stash store`, still refuse the marker, as Git
does.

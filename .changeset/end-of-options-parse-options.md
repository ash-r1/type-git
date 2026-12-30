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
`fast-export` and other revision walkers), it is spelled `['--']`. Commands with
their own argument loop, such as `submodule`, `bisect`, `mailsplit` and `stash store`, still
refuse the marker, as Git does.

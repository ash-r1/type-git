---
"type-git": patch
---

Check `rev-parse --parseopt` and `rev-parse --sq-quote` against Git 2.55.0 and close their audits. The strict `command('rev-parse --parseopt', …)` still requires `--` as the first word after the options, except for help: it now accepts `--help-all` beside `-h` and `--help`, and `--git-completion-helper` and `--git-completion-helper-all` when either is the only word (beside other words, `--` included, Git reports an unknown option unless an earlier help word has already exited). Words after `--` are passed through as operands, because Git parses them against the option specification read from stdin. `command('rev-parse --sq-quote', …)` accepts any words, including an empty word, `--` and `-h`, as Git quotes them all. A native corpus of 724 Git outcomes checks each option word with twenty-four tails, and ordered pairs of option words with the separator alone and with one argument after it.

---
"type-git": patch
---

Check `rev-parse --parseopt` and `rev-parse --sq-quote` against Git 2.55.0 and close their audits. The strict `command('rev-parse --parseopt', …)` now accepts `--help-all`, `--git-completion-helper` and `--git-completion-helper-all`, which Git handles in its first option pass, and still requires `--` as the first word after the options. Words after `--` are passed through as operands, because Git parses them against the option specification read from stdin. `command('rev-parse --sq-quote', …)` accepts any words, including an empty word, `--` and `-h`, as Git quotes them all. A native corpus of 633 Git outcomes checks each option word with twenty tails, and ordered pairs of option words with the separator alone and with one argument after it.

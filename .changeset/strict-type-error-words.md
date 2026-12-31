---
'type-git': patch
---

Strict `command()`: the compile-time error of a refused literal argument list names the first word
that is not one of the command's words (`unknown option -n5`, with the tuples to write when Git
would read it as an option with its value attached), an option given without its value, or a flag
given a value, instead of comparing the word with an unrelated option. A reporting overload, reached
only after every other overload refused the call, gives this error; what is accepted is unchanged.

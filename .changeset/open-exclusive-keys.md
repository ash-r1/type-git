---
'type-git': patch
---

The internal option-rule types expand an exclusive rule whose keys are an open list (such as `readonly ('a' | 'b')[]` or a tuple with a rest element) on its own, with every key it names. The combined expansion used for fixed key lists had dropped the keys after a rest element and refused valid options for open lists. The command catalogue uses fixed key lists, so the option types of the public functions do not change.

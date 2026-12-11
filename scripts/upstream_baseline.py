"""The pinned Git baseline shared by the upstream importers.

The baseline of record is `baselines.git` in spec/upstream/command-inventory.json. Importers
refuse a source tree of any other version, so a baseline change starts with
`node scripts/import-command-inventory.mjs <git> <lfs> <cobra> --rebaseline`.
"""
import json
from pathlib import Path


def git_baseline():
    inventory = Path(__file__).resolve().parent.parent / 'spec/upstream/command-inventory.json'
    return json.loads(inventory.read_text())['baselines']['git']


def require_git_source(root):
    """Return the baseline after checking that `root` is a source tree of that release."""
    expected = git_baseline()
    versions = [line for line in (Path(root) / 'GIT-VERSION-GEN').read_text().splitlines()
                if line.startswith('DEF_VER=')]
    if versions != [f'DEF_VER=v{expected}']:
        raise ValueError(f'Expected Git {expected} source tree')
    return expected

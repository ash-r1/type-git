import { describe, expect, it } from 'vitest';
import { shellReferencedFunctions, shellRefusalSites } from './refusal-sites.mjs';

const SCRIPT = `#!/bin/sh
usage () {
	echo "usage" >&2
	exit 1
}

cmd_demo()
{
	while test $# -ne 0
	do
		case "$1" in
		-b|--branch)
			case "$2" in '') usage ;; esac
			branch=$2
			shift
			;;
		--) shift; break ;;
		-*)
			usage
			;;
		*)
			break
			;;
		esac
		shift
	done
	if test $# -gt 1
	then
		usage
	else
		helper "$@"
	fi
	test -n "$branch" || die "$(eval_gettext "no branch '\\$1'")"
	# usage in a comment is not a site; neither is "usage" in quotes
	echo "usage"
}

helper () {
	:
}

while test $# != 0
do
	case "$1" in
	demo) command=$1 ;;
	-*)
		usage
		;;
	esac
	shift
done
if test -z "$command"
then
	usage
fi
"cmd_$command" "$@"
`;

describe('shellRefusalSites', () => {
  it('labels usage calls by their case arm, inline empty-value check or condition', () => {
    const sites = shellRefusalSites(SCRIPT, 'cmd_demo').map(({ call, text }) => `${call}: ${text}`);
    expect(sites).toEqual([
      'usage: -b|--branch: empty value',
      'usage: -*',
      'usage: if test $# -gt 1',
      "die: no branch '\\$1'",
    ]);
  });

  it('reads the top-level code as main and ignores function bodies', () => {
    const sites = shellRefusalSites(SCRIPT, 'main').map(({ call, text }) => `${call}: ${text}`);
    expect(sites).toEqual(['usage: -*', 'usage: if test -z "$command"']);
  });

  it('reports exit statuses', () => {
    expect(shellRefusalSites(SCRIPT, 'usage').map(({ text }) => text)).toEqual(['exit 1']);
  });

  it('lists same-file functions a body calls by name', () => {
    expect(shellReferencedFunctions(SCRIPT, 'cmd_demo')).toEqual(['helper', 'usage']);
    expect(shellReferencedFunctions(SCRIPT, 'main')).toEqual(['usage']);
  });
});

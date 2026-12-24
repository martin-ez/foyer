"""Reads how the flows went from Maestro's JUnit reports, given in the order they were tried.

`failed` prints the files of flows whose last try failed, `summary` a Markdown list of them all."""

import sys
import xml.etree.ElementTree as ElementTree
from pathlib import Path


def read_tries(reports):
    tries = {}
    for report in filter(Path.exists, map(Path, reports)):
        for flow in ElementTree.parse(report).iter("testcase"):
            failure = flow.findtext("failure")
            reason = None if failure is None else " ".join(failure.split())
            tries.setdefault((flow.get("name"), flow.get("file")), []).append(reason)
    return tries


def describe(name, reasons):
    *earlier, last = reasons
    if last is not None:
        return f"- **Failed:** {name} (`{last}`)"
    if earlier:
        return f"- **Passed on another try:** {name} (`{earlier[-1]}`)"
    return f"- **Passed:** {name}"


def main():
    what, *reports = sys.argv[1:]
    tries = read_tries(reports)
    if what == "failed":
        print("\n".join(file for (_, file), reasons in tries.items() if reasons[-1] is not None))
    else:
        print("\n".join(describe(name, reasons) for (name, _), reasons in tries.items()))


main()

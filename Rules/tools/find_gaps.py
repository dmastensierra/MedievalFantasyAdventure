"""Report headings in the rules source that have no content under them yet.

A heading counts as a gap only if it has neither body text nor any
sub-headings, so a chapter title followed straight by its first section is
not flagged.

Usage:
    python find_gaps.py Rules/src
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


def find_gaps(src_dir: Path) -> list[tuple[Path, int, str]]:
    gaps = []
    for path in sorted(src_dir.glob("*.md")):
        lines = path.read_text(encoding="utf-8").splitlines()
        headings = [
            (i, m.group(1), m.group(2))
            for i, line in enumerate(lines)
            if (m := HEADING.match(line))
        ]
        for n, (index, hashes, title) in enumerate(headings):
            end = headings[n + 1][0] if n + 1 < len(headings) else len(lines)
            has_text = any(line.strip() for line in lines[index + 1 : end])
            has_child = n + 1 < len(headings) and len(headings[n + 1][1]) > len(hashes)
            if not has_text and not has_child:
                gaps.append((path, index + 1, f"{hashes} {title}"))
    return gaps


def main(argv: list[str]) -> int:
    src_dir = Path(argv[0]) if argv else Path("Rules/src")
    if not src_dir.is_dir():
        print(f"not a directory: {src_dir}", file=sys.stderr)
        return 2

    gaps = find_gaps(src_dir)
    for path, line, title in gaps:
        print(f"{path.as_posix()}:{line}: {title}")
    print(f"\n{len(gaps)} unwritten section(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

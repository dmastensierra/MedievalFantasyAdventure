"""One-time split of Rules/src/rules.raw.md into per-chapter source files.

Kept in the repository so the split is reproducible and reviewable, not
because it needs to run again. Each level-1 heading becomes its own file
under Rules/src/; anything before the first heading becomes
00-frontmatter.md.

Usage (from the repository root):
    python Rules/tools/split_raw.py Rules/src/rules.raw.md Rules/src
"""

from __future__ import annotations

import re
import sys
import unicodedata
from pathlib import Path

HEADING = re.compile(r"^#\s+(.+?)\s*$")


def slugify(title: str) -> str:
    text = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    text = re.sub(r"[^\w\s-]", "", text).strip().lower()
    return re.sub(r"[\s_-]+", "-", text)


def split(raw_path: Path, out_dir: Path) -> list[Path]:
    lines = raw_path.read_text(encoding="utf-8").splitlines()

    chapters: list[tuple[str, list[str]]] = [("Frontmatter", [])]
    for line in lines:
        match = HEADING.match(line)
        if match:
            chapters.append((match.group(1), [line]))
        else:
            chapters[-1][1].append(line)

    # Drop the frontmatter bucket if the document opened with a heading.
    if not any(line.strip() for line in chapters[0][1]):
        chapters.pop(0)
        start = 1
    else:
        start = 0

    out_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for index, (title, body) in enumerate(chapters, start=start):
        text = "\n".join(body).strip("\n")
        path = out_dir / f"{index:02d}-{slugify(title)}.md"
        path.write_text(text + "\n", encoding="utf-8", newline="\n")
        written.append(path)
    return written


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    for path in split(Path(argv[0]), Path(argv[1])):
        print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

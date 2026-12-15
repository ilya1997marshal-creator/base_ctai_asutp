"""Local use only: python -B tools/export_ranges.py PDF_FOLDER OUTSIDE_REPO/block1-ranges.json

Requires PyMuPDF. Layouts are specific to the four reviewed block 1 documents.
Recheck boundaries and counts before adding another revision.
"""
import argparse
from bisect import bisect_right
import json
from pathlib import Path

import pymupdf


# Section, cover text, PDF page count, last signal page (inclusive), row count.
DOCUMENTS = [
    ("ЭЧ", "сигналов ЭЧ", 37, 36, 881),
    ("ОБС-1", "ОБС1", 68, 66, 1048),
    ("КА-1", "КА1", 126, 125, 1743),
    ("ТА-1", "ТА1", 80, 78, 1317),
]
HEADINGS = ["Min", "Max", "L3/L2", "L1", "H1", "H2/H3"]


def project(source, page, cells):
    """Keep the original cell text. In 17-column tables there is no signal kind."""
    if len(cells) not in (17, 19) or not cells[0].isdigit() or not cells[1]:
        raise ValueError(f"Некорректная строка: источник {source}, стр. {page}")
    extra = int(len(cells) == 19)
    unit = 4 + extra
    return [source, page, *cells[:4], cells[4] if extra else "",
            *cells[unit:unit + 4], *cells[unit + 5:unit + 9], cells[-1]]


def cell_text(words):
    lines = []
    for y, x, text in sorted(words):
        if not lines or y - line_y > 3:
            line_y = y
            lines.append([])
        lines[-1].append((x, text))
    return "\n".join(" ".join(t for _, t in sorted(line)) for line in lines)


def read_cells(words, cuts, edges):
    grid = [[[] for _ in range(len(cuts) + 1)] for _ in edges[1:]]
    for x0, y0, x1, y1, word, *_ in words:
        x, y = (x0 + x1) / 2, (y0 + y1) / 2
        if 54 < x < 1170 and edges[0] < y < edges[-1]:
            # PyMuPDF can turn adjacent numbers into a single token. A glyph
            # may overhang its box slightly; reject crossings beyond one point.
            cut = bisect_right(cuts, x0 + 1)
            if cut < len(cuts) and cuts[cut] < x1 - 1:
                # The only merged cells in these sheets span L3/L2 and L1.
                if len(cuts) != 18 or cut != 10 or word not in ("Уставки", "плавающие"):
                    raise ValueError(f"Текст пересекает границу столбцов {cut + 1} и {cut + 2}")
                grid[bisect_right(edges, y) - 1][cut].append((y, x, word))
                continue
            grid[bisect_right(edges, y) - 1][bisect_right(cuts, x)].append((y, x, word))
    return [[cell_text(c) for c in row] for row in grid]


def table(page, previous):
    words = page.get_text("words")
    # Pages continuing a table without a repeated header use the preceding centres.
    top, centres = 0, previous
    for x, y, _, _, word, *_ in words:
        if word != "1" or not 55 <= x < 73:
            continue
        labels = sorted((x0, (x0 + x1) / 2, t) for x0, y0, x1, _, t, *_ in words
                        if x0 > 50 and abs(y0 - y) < 2.5 and t.isdecimal())
        if len(labels) < 17:
            continue
        if len(labels) not in (17, 19) or [int(t) for _, _, t in labels] != list(range(1, len(labels) + 1)):
            raise ValueError("Нарушена нумерация столбцов")
        centres = [mid for _, mid, _ in labels]
        top = y + 4
        break
    if not centres:
        raise ValueError("Нет заголовка таблицы")

    boxes = [path["rect"] for path in page.get_drawings()]
    # Use the ruled grid, not line breaks: most names and some limits wrap.
    edges = sorted({round(r.y0, 1) for r in boxes if r.height < 1.6 and r.x0 < 74
                    and r.x1 >= 79 and top < r.y0 < 787})
    if len(edges) < 2:
        raise ValueError("Нет границ строк")
    y = (edges[0] + edges[1]) / 2
    lines = {round(r.x0, 1) for r in boxes if r.width < 1.6 and r.y0 < y < r.y1}
    cuts = sorted(x for x in lines if centres[0] < x < centres[-1])
    if len(cuts) != len(centres) - 1 or not all(a < x < b for a, x, b in zip(centres, cuts, centres[1:])):
        raise ValueError("Неверные границы столбцов")
    if top:
        positions = {w: bisect_right(cuts, (x + x1) / 2)
                     for x, y, x1, _, w, *_ in words if y < top and w in HEADINGS}
        start = 6 if len(centres) == 19 else 5
        if [positions.get(w) for w in HEADINGS] != [start + i for i in (0, 1, 4, 5, 6, 7)]:
            raise ValueError("Изменился порядок граф диапазона или уставок")
    return read_cells(words, cuts, edges), centres


def export(folder):
    sources, rows = [], []
    files = [p for p in folder.glob("*.pdf") if not p.name.startswith("._")]
    if len(files) != len(DOCUMENTS):
        raise ValueError("Ожидаются четыре PDF ЭБ1")
    for path in sorted(files):
        with pymupdf.open(path) as doc:
            cover = doc[0].get_text()
            match = next((profile for profile in DOCUMENTS
                          if profile[2] == len(doc) and profile[1] in cover), None)
            if not match or any(s["section"] == match[0] for s in sources):
                raise ValueError(f"Неизвестный или повторный документ: {path.name}")
            section, _, pages, last, expected = match
            before, previous = len(rows), None
            for number in range(3, last + 1):
                try:
                    cells, previous = table(doc[number - 1], previous)
                    rows.extend(project(len(sources), number, row) for row in cells)
                except ValueError as error:
                    raise ValueError(f"{section}, стр. {number}: {error}") from error
            if len(rows) - before != expected:
                raise ValueError(f"{section}: не совпадает количество строк")
            sources.append(dict(name=path.name, section=section, pages=pages, count=expected))
    return dict(version=1, block=1, sources=sources, rows=rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    dest = args.output.resolve()
    if dest.suffix.lower() != ".json" or dest.is_relative_to(Path(__file__).resolve().parents[1]):
        parser.error("Сохраните файл .json вне папки сайта")
    data = export(args.folder)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("x", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, separators=(",", ":"))
    print(f'{len(data["rows"])} строк, {len({r[3] for r in data["rows"]})} KKS, {dest.stat().st_size} байт')

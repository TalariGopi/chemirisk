"""Build data/references.csv, the registry behind the Sources and references page.

One row per citation key used in the parameter table. Sources, in priority order:
  1. data/sources/chemirisk_references.ris   the project bibliography
  2. data/sources/literature_index.csv       the index of PDFs held for the project
  3. data/sources/new_references.csv         citations added when the data gaps were filled
  4. data/sources/review_reference_map.json  links collected during an external review
  5. data/sources/paperpile.csv              the project's Paperpile library, matched by author and year
  6. data/references_manual.csv              entries entered by hand; these win over all others

    python scripts/build_references.py
"""
import csv, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "sources"
reg = {}


def short(authors, year):
    names = [a.split(",")[0].strip() for a in authors if a.strip()]
    if not names:
        return ""
    who = names[0] if len(names) == 1 else (names[0] + " and " + names[1] if len(names) == 2 else names[0] + " et al.")
    return "%s (%s)" % (who, year)


def put(key, label, citation, url, origin):
    key = key.strip()
    if key and key not in reg:
        reg[key] = {"citekey": key, "label": label, "citation": citation, "url": url, "origin": origin}


# 1. RIS
rec = {}
for line in (SRC / "chemirisk_references.ris").read_text(encoding="utf-8-sig").splitlines():
    m = re.match(r"^([A-Z][A-Z0-9])  - ?(.*)$", line)
    if not m:
        continue
    tag, val = m.group(1), m.group(2).strip()
    if tag == "ER":
        key = next((n.split(":", 1)[1].strip() for n in rec.get("N1", []) if n.lower().startswith("citekey")), "")
        au, yr = rec.get("AU", []), (rec.get("PY", [""])[0])[:4]
        doi = rec.get("DO", [""])[0]
        cite = "%s (%s). %s. %s%s." % ("; ".join(au), yr, rec.get("TI", [""])[0].rstrip("."), rec.get("JO", rec.get("T2", [""]))[0],
                                       (" " + rec["VL"][0] + (":" + rec["SP"][0] if "SP" in rec else "")) if "VL" in rec else "")
        put(key, short(au, yr), cite, "https://doi.org/" + doi if doi else rec.get("UR", [""])[0], "project bibliography")
        rec = {}
    else:
        rec.setdefault(tag, []).append(val)

# 2. literature index
for r in csv.DictReader(open(SRC / "literature_index.csv", encoding="utf-8")):
    lab = "%s (%s)" % (r["first_author"], r["year"]) if r["first_author"] else ""
    put(r["citekey"], lab, "%s (%s). %s. %s." % (r["first_author"], r["year"], r["title"], r["journal"]),
        "https://doi.org/" + r["doi"] if r["doi"] else "", "project PDF library")

# 3. gap-filling references
for r in csv.DictReader(open(SRC / "new_references.csv", encoding="utf-8-sig")):
    m = re.match(r"^(.*?)\((\d{4})", r["citation"])
    lab = ""
    if m:
        first = re.split(r"[ ,]", m.group(1).strip())[0]
        lab = "%s%s (%s)" % (first, " et al." if ("," in m.group(1) or "et al" in m.group(1)) else "", m.group(2))
    put(r["citekey"], lab, r["citation"], "https://doi.org/" + r["doi"] if r.get("doi") else "", "gap-filling search")

# 4. project librarys
rev = json.loads((SRC / "review_reference_map.json").read_text(encoding="utf-8"))
refs = rev["references"]
for row in rev["rows"]:
    for k in row.get("links", []):
        if k in refs:
            put(row["originalKey"], "", refs[k][0], refs[k][1], "project library")

# 5. the user's Paperpile library, matched by author and year
pp = SRC / "paperpile.csv"
if pp.exists():
    for r in csv.DictReader(open(pp, encoding="utf-8")):
        reg[r["citekey"]] = dict(r)

# 6. hand-checked entries
man = ROOT / "data" / "references_manual.csv"
if man.exists():
    for r in csv.DictReader(open(man, encoding="utf-8")):
        reg[r["citekey"]] = dict(r)

for v in reg.values():
    if not v["label"]:
        m = re.match(r"^([A-Za-z]+?)(\d{4})", v["citekey"])
        v["label"] = "%s %s" % (m.group(1), m.group(2)) if m else v["citekey"]
    if not re.match(r"^https://", v["url"] or ""):
        v["url"] = ""

out = ROOT / "data" / "references.csv"
with open(out, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, ["citekey", "label", "citation", "url", "origin"])
    w.writeheader()
    for k in sorted(reg, key=str.lower):
        w.writerow(reg[k])
print("wrote %s: %d references" % (out.name, len(reg)))

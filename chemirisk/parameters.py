"""Parameter table with enforced provenance.

The rule, from the project brief: every value used in the tool must be
referenced to a publication, and that same publication is cited in the paper.
This module enforces it rather than documenting it. A parameter whose source is
missing or marked PENDING cannot be used: `require` raises, and the interface
shows the combination as unavailable with the list of what is missing.

That is deliberate. The published version of CheMiRisk reported numbers whose
provenance could not be reconstructed, and that is what the reviewers found.
A tool that refuses to run is recoverable; a tool that invents a default is not.
"""
from __future__ import annotations
import csv, re
from dataclasses import dataclass
from pathlib import Path
from .distributions import Distribution, parse as parse_dist

PENDING = "PENDING"
ASSUMPTION = "ASSUMPTION"
OVERLAY = "parameters_update.csv"
DATA = Path(__file__).resolve().parent.parent / "data"


class MissingSource(LookupError):
    """Raised when a required parameter has no publication behind it."""


class MissingParameter(LookupError):
    """Raised when a parameter is not in the table at all."""


@dataclass(frozen=True)
class Parameter:
    hazard: str
    food: str
    stage: str
    name: str
    raw_value: str
    units: str
    source: str
    page: str
    read_level: str
    notes: str

    @property
    def is_sourced(self) -> bool:
        s = (self.source or "").strip()
        return bool(s) and not s.upper().startswith(PENDING)

    @property
    def is_assumption(self) -> bool:
        """An assumption is usable but is never presented as a citation."""
        return (self.source or "").strip().upper().startswith(ASSUMPTION)

    @property
    def citekey(self) -> str:
        if self.is_assumption:
            return "Assumption"
        return self.source.split(":", 1)[-1] if ":" in self.source else self.source

    @property
    def basis(self) -> str:
        """For an assumption, the short stated basis; empty for a citation."""
        return self.source.split(":", 1)[-1].strip() if self.is_assumption else ""

    def value(self) -> Distribution:
        return parse_dist(self.raw_value)

    def cite(self) -> str:
        if self.is_assumption:
            return "Assumption: " + self.basis
        bits = [self.citekey]
        if self.page: bits.append(self.page)
        return " ".join(bits)


class ParameterTable:
    def __init__(self, rows):
        self.rows = list(rows)

    @staticmethod
    def _read(path):
        with open(path, newline="", encoding="utf-8") as f:
            return [Parameter(
                hazard=r["hazard"], food=r["food"], stage=r["stage"],
                name=r["parameter"], raw_value=r["value_or_distribution"],
                units=r["units"], source=r["source_citekey"],
                page=r.get("page_or_table", ""), read_level=r.get("read_level", ""),
                notes=r.get("notes", "")) for r in csv.DictReader(f)]

    @classmethod
    def load(cls, path=None, overlay=True):
        """Load the base table, then lay the update file over it.

        A row in `parameters_update.csv` replaces the base row with the same
        hazard, food and parameter, and is appended if there is none. The base
        file is never edited, so each change stays traceable to the file that
        made it. Pass `overlay=False` for the base table alone.
        """
        path = Path(path) if path else DATA / "parameters.csv"
        rows = cls._read(path)
        over = path.parent / OVERLAY
        if overlay and over.exists():
            index = {(p.hazard, p.food, p.name): i for i, p in enumerate(rows)}
            for p in cls._read(over):
                k = (p.hazard, p.food, p.name)
                if k in index:
                    rows[index[k]] = p
                else:
                    index[k] = len(rows)
                    rows.append(p)
        return cls(rows)

    def _match(self, hazard, food, name):
        exact, wild = [], []
        for p in self.rows:
            if p.name != name: continue
            h_ok = p.hazard in (hazard, "*")
            f_ok = p.food in (food, "*")
            if not (h_ok and f_ok): continue
            (exact if p.hazard == hazard and p.food == food else wild).append(p)
        return exact + wild

    def get(self, hazard, food, name) -> Parameter:
        hits = self._match(hazard, food, name)
        if not hits:
            raise MissingParameter(
                f"no parameter {name!r} for {hazard} in {food}")
        return hits[0]

    def require(self, hazard, food, name) -> Parameter:
        """Get a parameter, refusing if it has no publication behind it."""
        p = self.get(hazard, food, name)
        if not p.is_sourced:
            raise MissingSource(
                f"{name} for {hazard} in {food} has no published source "
                f"(marked {p.source!r}). Supply a reference before using it, or "
                f"enter a value in the interface and record its source there.")
        return p

    def audit(self, hazard=None, food=None):
        """What is missing, so the interface can say so before a run."""
        rows = [p for p in self.rows
                if (hazard is None or p.hazard in (hazard, "*"))
                and (food is None or p.food in (food, "*"))]
        missing = [p for p in rows if not p.is_sourced]
        return {
            "total": len(rows),
            "sourced": len(rows) - len(missing),
            "unsourced": len(missing),
            "blocking": sorted({f"{p.name} ({p.hazard}/{p.food})" for p in missing}),
            "pending_groups": sorted({p.source for p in missing}),
        }

    def can_run(self, hazard, food, required_names) -> tuple[bool, list]:
        problems = []
        for n in required_names:
            try:
                self.require(hazard, food, n)
            except (MissingSource, MissingParameter) as e:
                problems.append(str(e))
        return (not problems), problems

    def bibliography(self, hazard=None, food=None):
        """Every citekey the tool actually used, for the paper's reference list
        and for the exported report."""
        rows = [p for p in self.rows
                if (hazard is None or p.hazard in (hazard, "*"))
                and (food is None or p.food in (food, "*"))]
        return sorted({p.citekey for p in rows
                       if p.is_sourced and not p.is_assumption})

    def assumptions(self):
        """Every value that rests on a stated assumption, not a citation."""
        return [p for p in self.rows if p.is_assumption]

    def provenance_report(self, hazard, food, names):
        """One row per parameter actually used: value, units, source, read level.
        This is what gets written into every exported report, so a reader can
        trace any number in the output back to its publication."""
        out = []
        for n in names:
            try:
                p = self.require(hazard, food, n)
            except (MissingSource, MissingParameter):
                continue
            out.append({"parameter": p.name, "value": p.raw_value,
                        "units": p.units, "source": p.cite(),
                        "read_level": p.read_level, "notes": p.notes,
                        "assumption": p.is_assumption})
        return out

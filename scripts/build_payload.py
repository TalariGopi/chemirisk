"""Bundle the model for the browser.

The interface runs the same Python package as the tests. This script copies
the package, the data tables and the browser entry point into one JSON file,
web/payload.json, which the page unpacks into its in-browser file system.
Run it after any change to chemirisk/, data/ or web/app.py:

    python scripts/build_payload.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
files = sorted(ROOT.glob("chemirisk/*.py")) + [
    ROOT / "data" / "parameters.csv",
    ROOT / "data" / "parameters_update.csv",
    ROOT / "data" / "feed_occurrence.csv",
    ROOT / "data" / "feed_occurrence_withheld.csv",
]
payload = {f.relative_to(ROOT).as_posix(): f.read_text(encoding="utf-8") for f in files}
payload["app.py"] = (ROOT / "web" / "app.py").read_text(encoding="utf-8")
out = ROOT / "web" / "payload.json"
out.write_text(json.dumps(payload), encoding="utf-8")
print("wrote %s: %d files, %d bytes" % (out.name, len(payload), out.stat().st_size))

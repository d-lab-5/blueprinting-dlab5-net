#!/usr/bin/env python3
"""Validate Turtle files against the bp-core shapes with pySHACL.

    validate-shacl.py <data.ttl> [<data.ttl> ...]

Prints one JSON object per line per file: {"file", "conforms", "violations":
[{"focus", "shape", "path", "value", "message"}]}. Exit status is 0 whether or
not the data conforms: the caller decides what a violation means. A shapes or
ontology file that does not parse is exit status 2.

The ontology is passed as the ontology graph with RDFS inference, so sh:class
sees subclasses: a Device is a DeploymentNode is an ActiveElement.
"""
import json
import sys
from pathlib import Path

from pyshacl import validate
from rdflib import Graph, Namespace, RDF

ROOT = Path(__file__).resolve().parent.parent
CORE = ROOT / "ontology" / "core"
SH = Namespace("http://www.w3.org/ns/shacl#")

try:
    shapes = Graph().parse(CORE / "bp-core-shapes.ttl")
    ont = Graph().parse(CORE / "bp-core.ttl")
except Exception as e:  # noqa: BLE001
    print(f"cannot parse bp-core: {e}", file=sys.stderr)
    sys.exit(2)

for path in sys.argv[1:]:
    data = Graph().parse(path)
    conforms, report, _ = validate(
        data, shacl_graph=shapes, ont_graph=ont, inference="rdfs",
        advanced=True, allow_warnings=True,
    )
    violations = []
    for r in report.subjects(RDF.type, SH.ValidationResult):
        get = lambda p: report.value(r, p)  # noqa: E731
        violations.append({
            "focus": str(get(SH.focusNode)),
            "shape": str(get(SH.sourceShape)),
            "path": str(get(SH.resultPath)) if get(SH.resultPath) else None,
            "value": str(get(SH.value)) if get(SH.value) else None,
            "message": str(get(SH.resultMessage)) if get(SH.resultMessage) else None,
        })
    print(json.dumps({"file": path, "conforms": bool(conforms), "violations": violations}))

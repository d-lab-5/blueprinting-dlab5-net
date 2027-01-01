#!/usr/bin/env python3
"""Proves the operating-model ontology does its job (ADR-0017). Offline.

    npm run verify:operating-model

  1. Every om: term in use is defined, and every public term exists in its
     published vocabulary. The core mentions neither bp-core nor ArchiMate.
  2. The invented example passes every rule, with the one warning expected.
  3. Every wrong example is refused for exactly the reasons it names, and
     every rule has at least one. A rule nothing breaks proves nothing.
  4. The ten questions give the expected answers, which were written by hand.
  5. The committed picture is the one this graph generates.

With --write-cases <file>, also writes every wrong example as a complete graph,
which verify:portfolio-rules and verify:portfolio give to the save function.

pySHACL comes from .venv (`npm run setup:python`).
"""
import json
import re
import sys
from pathlib import Path

try:
    from pyshacl import validate
    from rdflib import RDF, RDFS, Graph, Namespace, URIRef
except ModuleNotFoundError as e:
    sys.exit(f"{e}. Run `npm run setup:python`, or set BP_PYTHON.")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from importlib import import_module  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OM_DIR = ROOT / "ontology" / "operating-model"
OM = "https://blueprinting.dlab5.net/ns/om#"
SH = Namespace("http://www.w3.org/ns/shacl#")
failed = 0
UNKNOWN_TERM = "Only terms that this version defines may be used."


def check(ok, text, details=()):
    global failed
    print(("PASS " if ok else "FAIL ") + text)
    if not ok:
        failed += 1
        for d in details:
            print(f"     {d}")


ontology = Graph().parse(OM_DIR / "operating-model.ttl")
shapes = Graph().parse(OM_DIR / "operating-model-shapes.ttl")
example_file = OM_DIR / "example" / "garden-network.ttl"
example = Graph().parse(example_file)
questions = {p.stem: p.read_text() for p in sorted((OM_DIR / "questions").glob("*.rq"))}
wrong_text = (OM_DIR / "example" / "wrong-examples.ru").read_text()

# -- 1. terms ----------------------------------------------------------------
public = json.loads((OM_DIR / "public-terms.json").read_text())
prefixes = {"prov": "http://www.w3.org/ns/prov#", "org": "http://www.w3.org/ns/org#",
            "skos": "http://www.w3.org/2004/02/skos/core#", "dcat": "http://www.w3.org/ns/dcat#",
            "dcterms": "http://purl.org/dc/terms/"}
defined = {str(s) for s in ontology.subjects(RDF.type) if str(s).startswith(OM)}
shape_names = {str(s) for s in shapes.subjects(RDF.type, SH.NodeShape)}
used = {str(t) for g in (ontology, shapes, example) for triple in g for t in triple if isinstance(t, URIRef)}
# Without comments and strings, where a prefixed name is only prose.
text = re.sub(r'"[^"]*"|^#.*$', "", "\n".join([wrong_text, *questions.values()]), flags=re.M)
used |= {OM + n for n in re.findall(r"\bom:(\w+)", text)}
for prefix, iri in prefixes.items():
    used |= {iri + n for n in re.findall(rf"\b{prefix}:(\w+)", text)}
unknown = sorted(u for u in used if u.startswith(OM) and u not in defined | shape_names | {OM})
for iri in prefixes.values():
    known = set(public[iri]["terms"])
    unknown += sorted(u for u in used if u.startswith(iri) and u != iri and u[len(iri):] not in known)
check(not unknown, "every term in use is defined", unknown)
foreign = sorted(u for u in used if u.startswith("https://blueprinting.dlab5.net/ns#") or "archimate" in u or "gufo" in u)
check(not foreign, "the core depends on neither bp-core, gUFO nor ArchiMate", foreign)
undescribed = sorted(d for d in defined if not any(
    (URIRef(d), p, None) in ontology for p in (RDFS.label, URIRef(prefixes["skos"] + "prefLabel"))))
check(not undescribed, "every term has a name", undescribed)


# -- 2. and 3. rules ---------------------------------------------------------
def messages(graph):
    """Messages of the violations and of the warnings a graph raises."""
    _, report, _ = validate(graph, shacl_graph=shapes, ont_graph=ontology, inference="none", advanced=True)
    found = {SH.Violation: set(), SH.Warning: set()}
    # Only the results of the report itself, not the nested sh:detail ones.
    for r in report.objects(None, SH.result):
        found[report.value(r, SH.resultSeverity)].add(str(report.value(r, SH.resultMessage)))
    # The one rule that is not a shape: a misspelt term would be stored and
    # never read, and SHACL cannot say "nothing else" across all subjects.
    if any(isinstance(t, URIRef) and str(t).startswith(OM) and str(t) not in defined for q in graph for t in q):
        found[SH.Violation].add(UNKNOWN_TERM)
    return found[SH.Violation], found[SH.Warning]


refused, warned = messages(example)
check(not refused, "the example passes every rule", refused)
check(warned == {"This key result only counts output."}, "the example raises the one expected warning", warned)

HEADER = ('PREFIX om: <' + OM + '>\nPREFIX ex: <https://example.org/om/>\nPREFIX rdfs: <' + str(RDFS) + '>\n'
          'PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n'
          + "".join(f"PREFIX {p}: <{i}>\n" for p, i in prefixes.items()))
covered, bad, cases = set(), [], []
for entry in wrong_text.split("\n\n"):
    lines = entry.strip().splitlines()
    expected = {line[3:] for line in lines if line.startswith("#! ")}
    update = "\n".join(line for line in lines if not line.startswith("#"))
    if not expected:
        continue
    graph = Graph()
    for triple in example:
        graph.add(triple)
    # A deletion that matches nothing would test nothing.
    for operation in update.split(" ;\n"):
        before = len(graph)
        graph.update(HEADER + operation)
        if len(graph) == before:
            bad.append(f"changes nothing: {operation}")
    actual, _ = messages(graph)
    cases.append({"refusedBecause": sorted(expected), "turtle": graph.serialize(format="turtle")})
    covered |= expected
    if actual != expected:
        bad.append(f"{update}\n       expected {sorted(expected)}\n       got      {sorted(actual)}")
check(not bad, f"{len(cases)} wrong examples are refused, each for its own reason", bad)

rules = {str(m) for s, m in shapes.subject_objects(SH.message)
         if shapes.value(s, SH.severity) != SH.Warning} | {UNKNOWN_TERM}
check(rules == covered, f"each of the {len(rules)} rules has a wrong example", sorted(rules ^ covered))

# -- 4. questions ------------------------------------------------------------
expected = json.loads((OM_DIR / "example" / "expected-answers.json").read_text())
today = expected.pop("today")
check(set(expected) == set(questions), "every question has expected answers", set(expected) ^ set(questions))
everything = example + ontology
for name, query in questions.items():
    rows = [[None if v is None else str(v) for v in row] for row in everything.query(query.replace("TODAY", today))]
    check(rows == expected.get(name), f"question {name}", [f"got {r}" for r in rows])

# -- 5. picture --------------------------------------------------------------
picture = import_module("render-outcome-tree").render(example_file)
committed = OM_DIR / "example" / "outcome-tree.svg"
check(committed.exists() and committed.read_text() == picture, "the committed picture matches the graph",
      ["run scripts/render-outcome-tree.py"])

# The same wrong examples as complete files, for whoever else enforces the rules.
if len(sys.argv) == 3 and sys.argv[1] == "--write-cases":
    Path(sys.argv[2]).write_text(json.dumps(cases))

print(f"\n{failed} check(s) failed" if failed else "\noperating model verified")
sys.exit(1 if failed else 0)

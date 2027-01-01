#!/usr/bin/env python3
"""Pin the term names of the public vocabularies the operating model uses.

    pin-vocabularies.py <directory>

Reads the files named below, downloaded by hand from their publishers (the W3C
server refuses Python's own client; curl or a browser works), and writes the names it defines,
with the SHA-256 of the file they came from, to
ontology/operating-model/public-terms.json. verify:operating-model checks every
public term we use against that list, so a misspelt or removed term is caught.
Names only: no definition is copied, and nothing is imported at run time.
"""
import hashlib
import json
import sys
from pathlib import Path

from rdflib import Graph, URIRef

OUT = Path(__file__).resolve().parent.parent / "ontology" / "operating-model" / "public-terms.json"
SOURCES = {
    "http://www.w3.org/ns/prov#": ("https://www.w3.org/ns/prov-o.ttl", "prov.ttl", "turtle"),
    "http://www.w3.org/ns/org#": ("https://www.w3.org/ns/org.ttl", "org.ttl", "turtle"),
    "http://www.w3.org/2004/02/skos/core#": ("https://www.w3.org/2009/08/skos-reference/skos.rdf", "skos.rdf", "xml"),
    "http://www.w3.org/ns/dcat#": ("https://www.w3.org/ns/dcat3.ttl", "dcat.ttl", "turtle"),
    "http://purl.org/dc/terms/": (
        "https://www.dublincore.org/specifications/dublin-core/dcmi-terms/dublin_core_terms.ttl", "dcterms.ttl", "turtle"),
}

result = {}
for namespace, (url, name, fmt) in SOURCES.items():
    data = (Path(sys.argv[1]) / name).read_bytes()
    graph = Graph().parse(data=data, format=fmt)
    terms = sorted({str(s)[len(namespace):] for s, _, _ in graph.triples((None, None, None))
                    if isinstance(s, URIRef) and str(s).startswith(namespace)} - {""})
    if len(terms) < 20:
        raise SystemExit(f"{url} defines only {len(terms)} terms; not pinning that")
    result[namespace] = {"source": url, "sha256": hashlib.sha256(data).hexdigest(), "terms": terms}
OUT.write_text(json.dumps(result, indent=1) + "\n")
print(", ".join(f"{k}: {len(v['terms'])}" for k, v in result.items()))

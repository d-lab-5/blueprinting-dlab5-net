# Ontologies

`core/` is Blueprinting's own language, bp-core, and its SHACL shapes. See
`core/README.md` and ADR-0016. The rest of this file is about `upstream/`.

# ArchiMate ontology

The ArchiMate 3.2 metamodel as OWL, plus the machine-readable relationship
matrix. Until ADR-0016 it was the semantic backbone of the platform; it is now
kept for the ArchiMate exchange adapter and for `verify:bp-core`, which checks
the bp-core shapes against its matrix. The metamodel is generated from it
until the second pull request of slice 1 moves generation to bp-core.

## What is here

| File | What it is |
|---|---|
| `upstream/archimate.ttl` | The OWL ontology — 61 element classes and 11 relationship classes, each carrying `rdfs:label`, `rdfs:comment` and its layer via `rdfs:subClassOf archimate:<Layer>`. |
| `upstream/relationships.xml` | Appendix B of the specification as data: for every ordered pair of element types, which relationships are permitted, with **UPPERCASE = direct** and **lowercase = derived**. |
| `upstream/LICENSE` | Apache-2.0. |
| `upstream/.pinned-commit` | The upstream commit this copy was taken from. |

## Why it is vendored rather than a submodule

`packages/metamodel` is **generated** from these files by
`scripts/gen-metamodel.mjs`, and the generated TypeScript is committed. Amplify
Hosting therefore needs neither these files nor an RDF toolchain at build time,
and a build can never drift because upstream moved. Vendoring a pinned copy
also keeps the provenance visible in the diff, which a submodule pointer does
not.

## Re-pinning

```bash
node scripts/update-ontology.mjs        # fetches HEAD, rewrites .pinned-commit
npm run gen:metamodel                   # regenerate
npm test -w @dlab5/archimate-metamodel  # the matrix assertions must still hold
git diff packages/metamodel/src/generated   # review what the upgrade changed
```

Treat a change to the generated matrix as a semantic change, not a dependency
bump: it can make a previously valid model invalid.

## Not vendored (yet)

The upstream `validation/` SHACL shapes and `derivation/` rule files. The
shapes use RDF-Star for relationship metadata, which the JavaScript SHACL
engines handle poorly. The relationship matrix plus zod schemas cover the
common modelling errors at no cost; full SHACL validation is deferred until the
models are large enough to need it.

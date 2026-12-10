# bp-core

Blueprinting's own modelling language (ADR-0016). Every definition here is
written for Blueprinting; nothing is quoted from a specification.

The two Turtle files are **CC-BY-4.0** (see `LICENSE` here), unlike the rest
of the repository, which is GPL-3.0-or-later.

| File | What it is |
|---|---|
| `bp-core.ttl` | The vocabulary: 50 element classes typed with gUFO, the categories the shapes reason over, 11 relationship properties, the realm and access-mode SKOS schemes, and the bookkeeping terms (`bp:Relationship`, `bp:Property`, `bp:languageVersion`). |
| `bp-core-shapes.ttl` | SHACL shapes: which elements may be connected by which relationship, which classes need a realm, and what every element and relationship description must carry. They replace the ArchiMate relationship matrix. |

## Where the words come from

| Source | Used for | How |
|---|---|---|
| [C4](https://c4model.com/) | SoftwareSystem, Container, Component, DeploymentNode | names and levels of zoom |
| [gUFO](http://purl.org/nemo/gufo#) | what kind of thing each class is | `rdf:type gufo:Kind` etc. and `rdfs:subClassOf gufo:Object` etc. |
| [PROV-O](https://www.w3.org/TR/prov-o/) | Actor, WorkPackage, Deliverable, Artifact, Assessment, Decision | `rdfs:subClassOf` |
| [ORG](https://www.w3.org/TR/vocab-org/) | Organisation | `rdfs:subClassOf org:Organization` |
| [SKOS](https://www.w3.org/TR/skos-reference/) | realms, access modes | concept schemes |
| [DCAT 3](https://www.w3.org/TR/vocab-dcat-3/) | a blueprint as a dataset | `bp:Blueprint rdfs:subClassOf dcat:Dataset` |
| Dublin Core, RDFS | id, name, description | `dcterms:identifier`, `rdfs:label`, `dcterms:description` |

All are referenced by IRI; none is vendored.

## Validating a model

```bash
npm run setup:python                       # once: .venv with pySHACL
.venv/bin/pyshacl -s ontology/core/bp-core-shapes.ttl -e ontology/core/bp-core.ttl -i rdfs model.ttl
npm run verify:bp-core                     # the shapes against every committed model, the ArchiMate matrix and the generated one
```

The ontology must be given as the ontology graph with RDFS inference, so that
`sh:class bp:ActiveElement` accepts a Container.

## Changing a rule

Every relationship rule has the same form (see the header of
`bp-core-shapes.ttl`), because the metamodel generator reads it directly.
After a change, `verify:bp-core` must still pass: every directly permitted
ArchiMate relationship stays permitted, the negative fixtures stay
refused, and the matrix `npm run gen:metamodel` computes agrees with pySHACL. If a change is meant to refuse something real models do, that is a
language change: say so in an ADR and migrate the models.

## ArchiMate

ArchiMate 3.2 is an exchange format, handled by `packages/exchange`. Its
mapping to bp-core is `packages/core/src/archimate/mapping.ts`, names only;
the Turtle reader uses it too, to migrate a legacy file as it reads it. `ontology/upstream/` is kept for that adapter and for
`verify:bp-core`, which checks the shapes against its matrix.

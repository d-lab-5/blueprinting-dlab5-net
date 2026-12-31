# ADR-0016 — Blueprinting speaks bp-core; ArchiMate is an adapter

- Status: accepted (slice 1, both parts); supersedes ADR-0004 and ADR-0008
- Date: 2026-12-10

## Context

Blueprinting was built on ArchiMate 3.2 (ADR-0004): the metamodel, the
editor, Blockly, the MCP tools and every stored product are typed with
`archimate:` terms, and the relationship rules are the specification's
Appendix B matrix as published in the Apache-2.0 ontology we vendor.

Three things changed.

1. **Blueprinting's job grew.** It is to become the second brain that
   produces and maintains the OVS and DHC ontology implementations and
   D-LAB-5's patterns, practices, templates and skills. Its own domain is
   engineering knowledge: software structure, decisions, assessments,
   patterns, plans, and where they came from. ArchiMate covers the structure
   and the plan well, decisions and provenance not at all, and patterns only
   as a `Grouping` by convention.
2. **The language is heavy and not ours.** Sixty element types, eleven
   relationships and a 3,600-line matrix, of which this platform's seven
   models use about twenty types. ArchiMate 4 (ADR-0008) restructures the
   language and has no machine-readable source; the copy we read is not
   redistributable. The language is licensed by The Open Group, while the
   builder is open source and its outputs may be commercial.
3. **The rest of the stack speaks W3C.** The ontology engine standardises on
   RDF, SHACL and PROV-O. The domain stacks have their own communities (OVS on
   schema.org, DHC on Brick and REC) and none of them imports ArchiMate.

The principle the person set for all three stacks: the best ontology is the
one that speaks its application domain's language. Blueprinting's domain is
software and engineering knowledge, and the open languages there are C4 for
structure, gUFO for what kind of thing something is, and the W3C
vocabularies for agents, provenance, controlled lists and catalogues.

## Decision

**bp-core is Blueprinting's modelling language.** It lives in
`ontology/core/`:

- `bp-core.ttl` — 50 element classes (plus the categories the shapes reason
  over) and 11 relationship properties in the existing
  `bp:` namespace, every definition written for Blueprinting. C4 supplies the
  software terms (SoftwareSystem, Container, Component, DeploymentNode).
  Motivation terms (Principle, Constraint, Assessment, Goal, and the new
  Decision) and plan terms (WorkPackage, Deliverable, Milestone, TargetState,
  Gap) keep the platform's existing work expressible. Pattern is a first-class
  sub-kind of Grouping. Each class is typed with gUFO (Kind, SubKind,
  Category, EventType, SituationType) and aligned to PROV-O, ORG and DCAT
  where they apply. Identity, name and description use `dcterms:identifier`,
  `rdfs:label` and `dcterms:description`.
- **Realm instead of per-layer duplicates.** Process, Function, Interaction,
  Event, Service, Interface, Collaboration and InformationObject carry a
  `bp:realm` (business, application, technology; plus physical for Network)
  from a SKOS concept scheme. This is the direction ArchiMate 4 took with its
  Common domain, and it is what keeps the mapping lossless.
- `bp-core-shapes.ttl` — SHACL shapes that replace the Appendix B matrix as
  the source of which connections are allowed. Rules work on categories
  (active, behaviour, information, strategy, motivation, intent, change,
  composite), all in one regular form the metamodel generator can read
  without a SHACL engine. Specialisation is the one SPARQL constraint.

**ArchiMate becomes an adapter in `packages/exchange`.** The mapping table
(`src/archimate/bp-core-mapping.ts`) holds type and relationship names only,
never specification text. It is total over the 60 ArchiMate 3.2 element types
and 11 relationships and injective once the realm is counted, so a model that
arrives from Archi and leaves again is unchanged. bp-core classes with no
ArchiMate word (Person, Organisation, SoftwareSystem, Component, Decision,
Pattern) export as their nearest type with a `bp-core:type` property that the
importer reads back.

**Products move by transfer bundle (ADR-0010).** `scripts/migrate-to-bp-core.mjs`
rewrites a bundle's `model.ttl`: types, realm, the type segment of each IRI
(ids are never changed), predicates and the language stamp, which becomes
`bp-core/0.1`. It refuses rather than drops any `archimate:` term it does not
know, and refuses two elements that would land on one IRI.

**Slice 1 ships in two pull requests**, because the second one changes what
the live site reads and writes:

1. *First* (PR #6), additive only: the ontology, the shapes, the mapping,
   the migration transform, and `verify:bp-core`. Nothing the deployed site
   imported changed.
2. *Second*: `gen-metamodel.mjs` reads bp-core, the shapes and the overlay,
   keeping the generated TypeScript interface (`ELEMENTS`, `isAllowed`,
   `allowedTargets`, `CONVENTIONS`) so the site, Blockly and MCP change as
   little as possible. The Turtle reader and writer speak bp-core and migrate
   an ArchiMate-stamped file as they read it. The overlay annotates bp-core
   classes. The `archimate_*` MCP tools are `metamodel_*`. The OEF exporter
   and importer go through the mapping, which moved to
   `packages/core/src/archimate/` because the reader needs it. `bundle:import`
   accepts a migrated bundle with no `model.xml`. The committed models under
   `docs/` are bp-core. Then the live products are exported, migrated, dry-run
   imported and imported, with the person's credentials and go-ahead.

**An element kind is a class and a realm.** bp-core has one `bp:Process`
with a `bp:realm`, where ArchiMate had three process types. The editor, the
palette, Blockly and the MCP tools still need one name per thing a person
picks, so the generator produces *kinds*: a realm-qualified class becomes
realm plus class (`BusinessProcess`, `ApplicationInformationObject`,
`TechnologyNetwork`), any other class keeps its own name (`Container`,
`WorkPackage`). Fifty classes give sixty-seven kinds. The layer a kind is drawn
in is its realm, or the overlay's `bp:paletteGroup` for a class without one, so
the layer colours and palette groups are unchanged.

**The generator evaluates the shapes itself.** The shapes are written in one
regular form (`sh:targetSubjectsOf`, `sh:or` of subject groups, `sh:class` and
`sh:node`, one SPARQL rule for `specializes`) so `gen-metamodel.mjs` can build
the matrix without a SHACL engine. That is a second reading of the shapes, and
`verify:bp-core` proves it agrees with pySHACL on every (kind, relationship,
kind) cell. A shape written outside that form fails the generator loudly.

## Consequences

**No model that was valid becomes invalid.** `npm run verify:bp-core`
builds a fixture from the ArchiMate matrix and requires every one of the
5,702 *directly* permitted relationships, mapped into bp-core, to pass the
shapes. It also requires every committed model (bp-core since the second part) and
the legacy ArchiMate fixture, once migrated, to conform, and requires nine deliberately wrong models to be refused, so a shape
that accepts everything cannot pass. Derived relationships are not required:
394 of 4,782 are refused, almost all flow, serving and triggering chains that
ArchiMate derives across categories. bp-core is stricter there on purpose,
and the check lists them with `--verbose`.

**The rules are coarser than the matrix.** A category-level rule allows some
pairs Appendix B did not, for example a Container serving a Capability. That
is the trade: fifty lines of shapes a person can read and change, against a
matrix nobody here can derive or defend. Tighten a rule when a real model
shows it is too loose, and add the case to the negative fixtures.

**No `rdfs:domain` or `rdfs:range` on relationship properties.** Under RDFS
inference a range would type a wrongly connected object instead of letting a
shape reject it; that is how "a container accesses a process" first passed.
Shapes are the one place connection rules live.

**IRIs change, ids do not.** An instance IRI embeds its type
(`…/<slug>/ApplicationComponent/x` → `…/<slug>/Container/x`), so every
migrated element gets a new IRI. Nothing outside a product's own file points
at its IRIs today; everything else joins on the id. Two ArchiMate types that
now share a class (a business and an application process with the same id)
would collide, and the migration refuses that rather than merging them.

**ApplicationComponent becomes Container by default.** It is the closest C4
level for what the current models call components (a backend, a function, a
generator). Some are really software systems, some are tools on the radar;
re-typing them is a modelling decision made per product after the move, not
something a migration should guess.

**SHACL needs Python.** pySHACL is the engine the ontology engine uses, and
the JavaScript engines handle SPARQL constraints poorly. `npm run
setup:python` installs it into `.venv`; without it `verify:bp-core` runs the
migration checks and skips the SHACL ones with a reason, as `verify:archi`
does without Archi. The generated metamodel keeps the site free of any RDF or
SHACL dependency at runtime.

**ADR-0004 and ADR-0008 are superseded.** The generation principle of
ADR-0004 survives (one generated module is the only place the language enters
the code), but its source is now `ontology/core/`. ADR-0008's open question,
how to move to ArchiMate 4, becomes a question for the adapter: a second
mapping table, once a machine-readable ArchiMate 4 exists. ADR-0007's overlay
stays: conventions are still annotations in a separate file, now over
bp-core.

**Licence: CC-BY-4.0 for the ontology, GPL for the code.** The owner chose
this on 2026-12-10. `bp-core.ttl` and `bp-core-shapes.ttl` carry
`dcterms:license` CC-BY-4.0, with the terms in `ontology/core/LICENSE` and an
entry in `NOTICE`; everything else stays GPL-3.0-or-later. A vocabulary is data
that models are written in, and copyleft on it would reach into every
blueprint, including commercial OVS and DHC work. CC-BY-4.0 is also what gUFO
uses. No third-party ontology file is vendored: gUFO, PROV-O, ORG, SKOS and
DCAT are referenced by IRI.

**Old files keep working without a flag day.** Because the reader migrates
on read, a product still stored as ArchiMate Turtle opens, validates and
exports as before, and becomes bp-core the first time it is saved. The bulk
migration through transfer bundles is then a tidy-up with a dry run, not a
precondition for deploying the code. The cost is that the mapping is loaded by
every reader; it is a table, and small.

**Some names stay ArchiMate for now.** The npm packages are still
`@dlab5/archimate-*` and the MCP server still registers as `archimate`,
because every client that added the server did so by that name. Renaming them
is a separate, mechanical change with its own notice to MCP users.

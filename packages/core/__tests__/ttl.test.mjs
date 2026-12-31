import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { LANGUAGE_VERSION } from "@dlab5/archimate-metamodel";
import {
  UnknownModelLanguageError,
  emptyModel,
  hasErrors,
  parseAbox,
  serializeAbox,
  slugifyId,
  uniqueId,
  validateModel,
} from "../dist/index.js";

/** A small but complete Layer 7 model: every field exercised at least once. */
const roadmap = {
  projectSlug: "blueprinting",
  elements: [
    {
      id: "p0",
      type: "TargetState",
      name: "P0 Empty Repo",
      documentation: "Two commits and a README.",
      properties: { startDate: "2026-08-23", status: "done" },
    },
    {
      id: "p1",
      type: "TargetState",
      name: "P1 Authenticated Shell",
      properties: { startDate: "2026-08-23", endDate: "2026-08-24" },
    },
    {
      id: "wp1",
      type: "WorkPackage",
      name: "Foundation",
      documentation: "Gatsby shell on an Amplify Gen 2 backend.",
      properties: { startDate: "2026-08-23", endDate: "2026-08-24" },
    },
    {
      id: "d1",
      type: "Deliverable",
      name: "Deployed authenticated shell",
      properties: {},
    },
    {
      id: "golive",
      type: "Milestone",
      name: "stage goes green",
      properties: { startDate: "2026-08-24" },
    },
  ],
  relationships: [
    {
      id: "r1",
      type: "realizes",
      source: "wp1",
      target: "d1",
      name: "produces",
      properties: { confidence: "high" },
    },
    { id: "r2", type: "triggers", source: "wp1", target: "golive", properties: {} },
    { id: "r3", type: "realizes", source: "d1", target: "p1", properties: {} },
  ],
};

test("a model survives a serialize/parse round trip", async () => {
  const ttl = await serializeAbox(roadmap);
  const back = parseAbox(ttl, "blueprinting");

  assert.equal(back.projectSlug, "blueprinting");
  assert.equal(back.elements.length, roadmap.elements.length);
  assert.equal(back.relationships.length, roadmap.relationships.length);

  const sortById = (a, b) => a.id.localeCompare(b.id);
  assert.deepEqual(
    back.elements.slice().sort(sortById),
    roadmap.elements
      .slice()
      .sort(sortById)
      .map((e) => ({ documentation: undefined, ...e })),
  );

  for (const original of roadmap.relationships) {
    const got = back.relationships.find((r) => r.id === original.id);
    assert.ok(got, `relationship ${original.id} survived`);
    assert.equal(got.type, original.type);
    assert.equal(got.source, original.source);
    assert.equal(got.target, original.target);
    assert.deepEqual(got.properties, original.properties);
    assert.equal(got.name, original.name);
  }
});

test("serialisation is byte-stable, so a no-op edit is not a diff", async () => {
  const once = await serializeAbox(roadmap);
  const twice = await serializeAbox(parseAbox(once, "blueprinting"));
  assert.equal(once, twice);

  // Property order in the input must not change the output either — an ETag
  // precondition would otherwise reject a save that changed nothing.
  const reordered = {
    ...roadmap,
    elements: roadmap.elements
      .slice()
      .reverse()
      .map((e) => ({
        ...e,
        properties: Object.fromEntries(Object.entries(e.properties).reverse()),
      })),
  };
  assert.equal(await serializeAbox(reordered), once);
});

test("the output is real Turtle in bp-core, with no ArchiMate term", async () => {
  const ttl = await serializeAbox(roadmap);
  assert.match(ttl, /@prefix bp: <https:\/\/blueprinting\.dlab5\.net\/ns#>/);
  assert.doesNotMatch(ttl, /purl\.org\/archimate/);
  // The plain triple any consumer reads.
  assert.match(ttl, /bp:realizes/);
  // Types are written as their real class IRIs, not strings.
  assert.match(ttl, /a bp:WorkPackage/);
  assert.match(ttl, /a bp:TargetState/);
  // Id and name use Dublin Core and RDFS.
  assert.match(ttl, /dcterms:identifier "wp1"/);
  assert.match(ttl, /rdfs:label "/);
  // Scheduling data rides on properties, which round-trip into Archi through
  // the Open Exchange format.
  assert.match(ttl, /bp:propertyKey "startDate"/);
});

test("a realm-qualified kind is written as its class plus a realm, and read back", async () => {
  const m = {
    projectSlug: "demo",
    elements: [{ id: "order", type: "BusinessProcess", name: "Take an order", properties: {} }],
    relationships: [],
  };
  const ttl = await serializeAbox(m);
  assert.match(ttl, /\/i\/demo\/Process\/order> a bp:Process/);
  assert.match(ttl, /bp:realm bp:BusinessRealm/);
  assert.equal(parseAbox(ttl, "demo").elements[0].type, "BusinessProcess");
});

test("a file still in ArchiMate 3.2 is read through the adapter, and says so", async () => {
  const legacy = readFileSync(
    new URL("./fixtures/legacy-archimate-roadmap.ttl", import.meta.url),
    "utf8"
  );
  const m = parseAbox(legacy, "blueprinting");
  assert.equal(m.migratedFrom, "ArchiMate 3.2");
  assert.equal(m.languageVersion, LANGUAGE_VERSION);
  assert.ok(m.elements.some((e) => e.type === "TargetState"));
  assert.ok(m.elements.some((e) => e.type === "Milestone"));
  assert.ok(m.relationships.some((r) => r.type === "realizes"));
  // Saving writes bp-core, which reads back as the same model.
  const again = parseAbox(await serializeAbox(m), "blueprinting");
  assert.equal(again.migratedFrom, undefined);
  assert.deepEqual(again.elements, m.elements);
  assert.deepEqual(again.relationships, m.relationships);
});

test("a file without relationship descriptors still round-trips", async () => {
  // Exactly what an external tool or a hand edit would produce: plain triples,
  // no descriptors. Relationships must survive, with generated ids.
  const plain = `
    @prefix bp: <https://blueprinting.dlab5.net/ns#> .
    @prefix dcterms: <http://purl.org/dc/terms/> .
    @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

    <https://blueprinting.dlab5.net/i/demo/WorkPackage/wp1>
        a bp:WorkPackage ;
        dcterms:identifier "wp1" ;
        rdfs:label "Foundation" ;
        bp:realizes <https://blueprinting.dlab5.net/i/demo/Deliverable/d1> .

    <https://blueprinting.dlab5.net/i/demo/Deliverable/d1>
        a bp:Deliverable ;
        dcterms:identifier "d1" ;
        rdfs:label "Shell" .
  `;
  const model = parseAbox(plain, "demo");
  assert.equal(model.elements.length, 2);
  assert.equal(model.relationships.length, 1);
  assert.equal(model.relationships[0].type, "realizes");
  assert.equal(model.relationships[0].source, "wp1");
  assert.equal(model.relationships[0].target, "d1");
  assert.equal(model.relationships[0].id, "wp1-realizes-d1");

  // And re-serialising it produces a file that parses back the same way.
  const back = parseAbox(await serializeAbox(model), "demo");
  assert.deepEqual(back.relationships, model.relationships);
});

test("a descriptor with no matching triple is ignored", async () => {
  // The plain triple is authoritative (ADR-0005). A stale descriptor left
  // behind by a bad edit must not conjure a relationship that is not asserted.
  const stale = `
    @prefix archimate: <https://purl.org/archimate#> .
    @prefix bp: <https://blueprinting.dlab5.net/ns#> .

    <https://blueprinting.dlab5.net/i/demo/WorkPackage/wp1>
        a archimate:WorkPackage ; archimate:identifier "wp1" .
    <https://blueprinting.dlab5.net/i/demo/Deliverable/d1>
        a archimate:Deliverable ; archimate:identifier "d1" .

    <https://blueprinting.dlab5.net/i/demo/realization/ghost>
        a archimate:Relationship ;
        archimate:identifier "ghost" ;
        bp:relationshipType archimate:realization ;
        bp:source <https://blueprinting.dlab5.net/i/demo/WorkPackage/wp1> ;
        bp:target <https://blueprinting.dlab5.net/i/demo/Deliverable/d1> .
  `;
  assert.equal(parseAbox(stale, "demo").relationships.length, 0);
});

test("an empty model round-trips", async () => {
  const model = emptyModel("demo");
  const back = parseAbox(await serializeAbox(model), "demo");
  // The parsed model gains the language version the writer stamped on it.
  assert.deepEqual(back, { ...model, languageVersion: LANGUAGE_VERSION });
});

test("every model is stamped with the language version it conforms to", async () => {
  const ttl = await serializeAbox(roadmap);
  assert.match(ttl, /bp:languageVersion "bp-core\/0\.1"/);
  assert.equal(parseAbox(ttl, "blueprinting").languageVersion, "bp-core/0.1");
});

test("a model keeps the version it was authored against", async () => {
  // The point of stamping. A file written under one edition of the language
  // must not silently become a file claiming a different one just because the
  // platform has moved on — an export has to be able to name the real one.
  const older = { ...roadmap, languageVersion: "bp-core/0.0" };
  const ttl = await serializeAbox(older);
  assert.match(ttl, /bp:languageVersion "bp-core\/0\.0"/);
  assert.equal(parseAbox(ttl, "blueprinting").languageVersion, "bp-core/0.0");
});

test("an unstamped file is read, not refused", async () => {
  // Files written before stamping existed, or by Archi, or by hand.
  const plain = `
    @prefix archimate: <https://purl.org/archimate#> .
    <https://blueprinting.dlab5.net/i/demo/WorkPackage/wp1>
        a archimate:WorkPackage ;
        archimate:identifier "wp1" ;
        archimate:name "Foundation" .
  `;
  const model = parseAbox(plain, "demo");
  assert.equal(model.elements.length, 1);
  assert.equal(model.languageVersion, LANGUAGE_VERSION);
});

/* -- files this build cannot read in full --------------------------------- */

const element = (cls) => `
  @prefix bp: <https://blueprinting.dlab5.net/ns#> .
  @prefix dcterms: <http://purl.org/dc/terms/> .
  @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
  <https://blueprinting.dlab5.net/i/demo/${cls}/g1>
      a bp:${cls} ; dcterms:identifier "g1" ; rdfs:label "One" .
`;
const stamp = (version) => `
  <https://blueprinting.dlab5.net/i/demo/model>
      <https://blueprinting.dlab5.net/ns#languageVersion> "${version}" .
`;

test("a newer or unknown language is refused, never read in part", () => {
  // Read in part, the next save would replace the real model with what was
  // left of it, and the ETag would match.
  for (const version of ["bp-core/0.2", "bp-core/1.0", "something-else/1"]) {
    assert.throws(
      () => parseAbox(element("Goal") + stamp(version), "demo"),
      UnknownModelLanguageError,
      version
    );
  }
});

test("our own version is read, stamped or not", () => {
  for (const ttl of [element("Goal") + stamp(LANGUAGE_VERSION), element("Goal")]) {
    assert.equal(parseAbox(ttl, "demo").elements.length, 1);
  }
  assert.deepEqual(parseAbox(stamp(LANGUAGE_VERSION), "demo").elements, []);
});

test("an element this build has no class for is refused, not dropped", () => {
  assert.throws(() => parseAbox(element("Wormhole"), "demo"), /bp:Wormhole/);
  // A process needs a realm to be a kind at all.
  assert.throws(() => parseAbox(element("Process"), "demo"), /with no realm/);
});

test("Turtle that is not a model at all is refused", () => {
  const other = `<https://example.org/a> <https://example.org/b> "c" .`;
  assert.throws(() => parseAbox(other, "demo"), UnknownModelLanguageError);
});

test("an empty file is an empty model, not another language", () => {
  assert.deepEqual(parseAbox("", "demo").elements, []);
});

/* -- validation ----------------------------------------------------------- */

test("a well-formed model validates clean of errors", () => {
  const findings = validateModel(roadmap);
  assert.equal(hasErrors(findings), false, JSON.stringify(findings, null, 2));
});

test("a relationship ArchiMate forbids is an error", () => {
  const bad = {
    ...roadmap,
    relationships: [
      ...roadmap.relationships,
      { id: "bad", type: "composedOf", source: "d1", target: "wp1", properties: {} },
    ],
  };
  const findings = validateModel(bad);
  assert.ok(hasErrors(findings));
  assert.ok(findings.some((f) => f.code === "forbidden-relationship"));
});

test("a dangling endpoint is an error, and does not reach the writer", async () => {
  const bad = {
    ...roadmap,
    relationships: [
      ...roadmap.relationships,
      { id: "orphan", type: "realizes", source: "wp1", target: "nope", properties: {} },
    ],
  };
  const findings = validateModel(bad);
  assert.ok(findings.some((f) => f.code === "dangling-target"));

  // Serialising must not emit a broken graph for it.
  const back = parseAbox(await serializeAbox(bad), "blueprinting");
  assert.ok(!back.relationships.some((r) => r.id === "orphan"));
});

test("duplicate ids are errors", () => {
  const dup = {
    ...roadmap,
    elements: [...roadmap.elements, { ...roadmap.elements[0] }],
  };
  assert.ok(
    validateModel(dup).some((f) => f.code === "duplicate-element-id")
  );
});

test("an unknown element type is rejected by the schema", () => {
  const bogus = {
    ...roadmap,
    elements: [
      ...roadmap.elements,
      { id: "x", type: "Wormhole", name: "x", properties: {} },
    ],
  };
  const findings = validateModel(bogus);
  assert.ok(hasErrors(findings));
  assert.ok(findings.some((f) => f.code === "schema"));
});

test("ids are constrained to what an IRI segment can hold", () => {
  assert.equal(slugifyId("Work Package 1"), "work-package-1");
  assert.equal(slugifyId("a/b"), "a-b");
  assert.equal(slugifyId("!!!"), "x");
  assert.equal(uniqueId("wp", ["wp"]), "wp-2");
  assert.equal(uniqueId("wp", ["wp", "wp-2"]), "wp-3");
});

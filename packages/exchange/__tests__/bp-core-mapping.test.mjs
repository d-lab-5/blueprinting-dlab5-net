import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { ELEMENTS, RELATIONSHIP_TYPE_IDS } from "@dlab5/archimate-metamodel";
import {
  ARCHIMATE_TO_BP_CORE,
  BP_CORE_ONLY,
  MigrationError,
  kindForArchimate,
  archimateRelationshipFor,
  archimateTypeFor,
  bpCorePropertyFor,
  bpCoreTypeFor,
  migrateArchimateTurtle,
} from "../dist/index.js";

// The 60 ArchiMate 3.2 element types and 11 relationships, from the vendored
// matrix rather than from the metamodel, which is bp-core now.
const XML = readFileSync(new URL("../../../ontology/upstream/relationships.xml", import.meta.url), "utf8");
const ELEMENT_TYPE_IDS = [...new Set([...XML.matchAll(/concept="(\w+)"/g)].map((m) => m[1]))].filter((c) => c !== "Relationship");
const AM_RELATIONSHIPS = ["access", "aggregation", "assignment", "association", "composition", "flow",
  "influence", "realization", "serving", "specialization", "triggering"];

/**
 * The mapping is the only thing standing between a model that went out to
 * Archi and the same model coming back. These assert the properties that make
 * a round trip lossless, against the metamodel rather than a list typed here.
 */

const BP_CORE = readFileSync(new URL("../../../ontology/core/bp-core.ttl", import.meta.url), "utf8");
const declared = (cls) => new RegExp(`^bp:${cls} a owl:Class`, "m").test(BP_CORE);
const declaredProperty = (p) => new RegExp(`^bp:${p} a owl:ObjectProperty`, "m").test(BP_CORE);

test("every ArchiMate element type maps to a bp-core class that exists", () => {
  assert.equal(ELEMENT_TYPE_IDS.length, 60);
  for (const id of ELEMENT_TYPE_IDS) {
    const t = bpCoreTypeFor(id);
    assert.ok(t, `${id} has no bp-core mapping`);
    assert.ok(declared(t.cls), `bp:${t.cls} (for ${id}) is not declared in bp-core.ttl`);
  }
  assert.equal(Object.keys(ARCHIMATE_TO_BP_CORE).length, 60, "the mapping names a type the metamodel does not have");
});

test("the mapping is injective once the realm is counted", () => {
  const seen = new Map();
  for (const [am, t] of Object.entries(ARCHIMATE_TO_BP_CORE)) {
    const key = `${t.cls}@${t.realm ?? ""}`;
    assert.ok(!seen.has(key), `${am} and ${seen.get(key)} both map to ${key}`);
    seen.set(key, am);
  }
});

test("ArchiMate → bp-core → ArchiMate is the identity on element types", () => {
  for (const id of ELEMENT_TYPE_IDS) {
    const t = bpCoreTypeFor(id);
    assert.equal(archimateTypeFor(t.cls, t.realm), id);
  }
});

test("bp-core classes with no ArchiMate counterpart still export, and exist", () => {
  for (const [cls, am] of Object.entries(BP_CORE_ONLY)) {
    assert.ok(declared(cls), `bp:${cls} is not declared`);
    assert.equal(archimateTypeFor(cls), am);
    assert.ok(ELEMENT_TYPE_IDS.includes(am));
  }
});

test("every ArchiMate element type lands on a kind the metamodel has", () => {
  for (const id of ELEMENT_TYPE_IDS) {
    const kind = kindForArchimate(id);
    assert.ok(ELEMENTS[kind], `${id} -> ${kind}, which is not an element kind`);
  }
});

test("every relationship type maps both ways to a declared bp-core property", () => {
  assert.equal(RELATIONSHIP_TYPE_IDS.length, 11);
  for (const id of AM_RELATIONSHIPS) {
    const p = bpCorePropertyFor(id);
    assert.ok(p, `${id} has no bp-core property`);
    assert.ok(declaredProperty(p), `bp:${p} is not declared`);
    assert.equal(archimateRelationshipFor(p), id);
  }
});

test("bp-core.ttl carries no ArchiMate namespace", () => {
  assert.ok(!BP_CORE.includes("purl.org/archimate"));
});

const SMALL = `@prefix archimate: <https://purl.org/archimate#>.
@prefix bp: <https://blueprinting.dlab5.net/ns#>.
<https://blueprinting.dlab5.net/i/p-x/model> bp:languageVersion "3.2".
<https://blueprinting.dlab5.net/i/p-x/ApplicationComponent/web> a archimate:ApplicationComponent;
  archimate:identifier "web"; archimate:name "Web app";
  archimate:hasProperty _:p-e-web-0;
  archimate:serving <https://blueprinting.dlab5.net/i/p-x/BusinessProcess/order>.
_:p-e-web-0 a archimate:Property; archimate:propertyKey "radarRing"; archimate:propertyValue "adopt".
<https://blueprinting.dlab5.net/i/p-x/BusinessProcess/order> a archimate:BusinessProcess;
  archimate:identifier "order"; archimate:name "Take an order"; bp:owner "shop team".
<https://blueprinting.dlab5.net/i/p-x/serving/r1> a archimate:Relationship;
  archimate:identifier "r1";
  bp:relationshipType archimate:serving;
  bp:source <https://blueprinting.dlab5.net/i/p-x/ApplicationComponent/web>;
  bp:target <https://blueprinting.dlab5.net/i/p-x/BusinessProcess/order>.
`;

test("migration rewrites types, IRIs, predicates and the language stamp", async () => {
  const { turtle, report } = await migrateArchimateTurtle(SMALL);
  assert.ok(!turtle.includes("purl.org/archimate"));
  assert.match(turtle, /<https:\/\/blueprinting\.dlab5\.net\/i\/p-x\/Container\/web> a bp:Container/);
  assert.match(turtle, /i\/p-x\/Process\/order> a bp:Process/);
  assert.match(turtle, /bp:realm bp:BusinessRealm/);
  assert.match(turtle, /bp:serves <https:\/\/blueprinting\.dlab5\.net\/i\/p-x\/Process\/order>/);
  assert.match(turtle, /i\/p-x\/serves\/r1> a bp:Relationship/);
  assert.match(turtle, /bp:relationshipType bp:serves/);
  assert.match(turtle, /bp:languageVersion "bp-core\/0\.1"/);
  assert.match(turtle, /rdfs:label "Take an order"/);
  assert.match(turtle, /dcterms:identifier "web"/);
  assert.match(turtle, /bp:propertyKey "radarRing"/);
  // Terms from other namespaces ride along on the renamed subject.
  assert.match(turtle, /bp:owner "shop team"/);
  assert.equal(report.elements, 2);
  assert.equal(report.relationships, 1);
  assert.equal(report.from, "3.2");
});

test("migration is deterministic", async () => {
  const a = await migrateArchimateTurtle(SMALL);
  const b = await migrateArchimateTurtle(SMALL);
  assert.equal(a.turtle, b.turtle);
});

test("an ArchiMate term the migration does not know is an error, not a loss", async () => {
  const bad = SMALL.replace('archimate:name "Web app"', 'archimate:name "Web app"; archimate:viewpoint "x"');
  await assert.rejects(migrateArchimateTurtle(bad), MigrationError);
});

test("two elements that would land on one IRI are refused", async () => {
  const clash = SMALL + `<https://blueprinting.dlab5.net/i/p-x/ApplicationProcess/order> a archimate:ApplicationProcess;
  archimate:identifier "order"; archimate:name "Order (app)".\n`;
  await assert.rejects(migrateArchimateTurtle(clash), /would both become/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  ELEMENTS,
  ELEMENT_TYPE_IDS,
  RELATIONSHIP_TYPE_IDS,
  LAYER_ORDER,
  LANGUAGE_VERSION,
  MATRIX,
  allowedRelationships,
  allowedTargets,
  elementsByLayer,
  elementsGroupedByLayer,
  isAllowed,
  isDerived,
  isElementType,
  isRelationshipType,
  layerOf,
} from "../dist/index.js";

/*
 * These assertions state what bp-core says (ontology/core/, ADR-0016), not
 * what a previous run of the generator emitted. If a change to the ontology or
 * its shapes breaks one, the language changed and that needs a decision — do
 * not "fix" the test to match the new output.
 */

test("the language is bp-core", () => {
  assert.equal(LANGUAGE_VERSION, "bp-core/0.1");
  for (const e of Object.values(ELEMENTS)) {
    assert.match(e.iri, /^https:\/\/blueprinting\.dlab5\.net\/ns#/);
  }
});

test("50 classes become 67 kinds: realm-qualified classes once per realm", () => {
  assert.equal(new Set(Object.values(ELEMENTS).map((e) => e.cls)).size, 50);
  assert.equal(ELEMENT_TYPE_IDS.length, 67);
  for (const cls of ["Process", "Function", "Interaction", "Event", "Service", "Interface", "Collaboration"]) {
    const realms = Object.values(ELEMENTS).filter((e) => e.cls === cls).map((e) => e.realm).sort();
    assert.deepEqual(realms, ["application", "business", "technology"], cls);
  }
  for (const cls of ["InformationObject", "Agreement"]) {
    const realms = Object.values(ELEMENTS).filter((e) => e.cls === cls).map((e) => e.realm).sort();
    assert.deepEqual(realms, ["application", "business"], cls);
  }
  assert.deepEqual(
    Object.values(ELEMENTS).filter((e) => e.cls === "Network").map((e) => e.id).sort(),
    ["PhysicalNetwork", "TechnologyNetwork"]
  );
  // A kind with a realm sits in its realm's palette group.
  for (const e of Object.values(ELEMENTS)) {
    if (e.realm) assert.equal(e.layer, e.realm, e.id);
  }
});

test("C4's software levels and the new motivation terms are kinds", () => {
  for (const id of ["SoftwareSystem", "Container", "Component", "DeploymentNode", "Decision", "Pattern"]) {
    assert.ok(isElementType(id), id);
  }
  assert.equal(layerOf("Container"), "application");
  assert.equal(layerOf("Decision"), "motivation");
});

test("the change group holds exactly the five plan kinds", () => {
  assert.deepEqual(
    elementsByLayer("implementation").map((e) => e.id).sort(),
    ["Deliverable", "Gap", "Milestone", "TargetState", "WorkPackage"]
  );
});

test("the eleven relationships are bp-core's", () => {
  assert.deepEqual(RELATIONSHIP_TYPE_IDS.slice().sort(), [
    "accesses",
    "aggregates",
    "composedOf",
    "flowsTo",
    "influences",
    "performs",
    "realizes",
    "relatesTo",
    "serves",
    "specializes",
    "triggers",
  ]);
  assert.ok(isRelationshipType("realizes"));
  assert.ok(!isRelationshipType("realization"));
});

test("groups come out in order and none is empty", () => {
  const groups = elementsGroupedByLayer();
  assert.deepEqual(groups.map((g) => g.layer), LAYER_ORDER.filter((l) => elementsByLayer(l).length));
  for (const g of groups) assert.ok(g.elements.length > 0);
});

/* -- rules, as the shapes state them --------------------------------------- */

test("the plan: a work package realises a deliverable, which realises a target state", () => {
  assert.ok(isAllowed("WorkPackage", "realizes", "Deliverable"));
  assert.ok(isAllowed("Deliverable", "realizes", "TargetState"));
  assert.ok(isAllowed("WorkPackage", "triggers", "WorkPackage"));
  assert.ok(isAllowed("WorkPackage", "triggers", "Milestone"));
  // Direction matters.
  assert.ok(!isAllowed("Deliverable", "triggers", "WorkPackage"));
});

test("stakeholders, drivers and assessments are never realised outside the plan", () => {
  for (const t of ["Stakeholder", "Driver", "Assessment"]) {
    assert.ok(!isAllowed("Container", "realizes", t), t);
    assert.ok(!isAllowed("BusinessProcess", "realizes", t), t);
  }
  assert.ok(isAllowed("Container", "realizes", "Requirement"));
  assert.ok(isAllowed("Container", "realizes", "Decision"));
});

test("influence lands on a motivation element and nowhere else", () => {
  assert.ok(isAllowed("Driver", "influences", "Goal"));
  assert.ok(isAllowed("Container", "influences", "Requirement"));
  assert.ok(!isAllowed("Goal", "influences", "Container"));
});

test("only an active element performs, and what is accessed is information", () => {
  assert.ok(isAllowed("Actor", "performs", "Role"));
  assert.ok(isAllowed("Container", "performs", "ApplicationFunction"));
  assert.ok(isAllowed("DeploymentNode", "performs", "Artifact"));
  assert.ok(!isAllowed("Goal", "performs", "BusinessProcess"));
  assert.ok(isAllowed("ApplicationProcess", "accesses", "ApplicationInformationObject"));
  assert.ok(!isAllowed("Container", "accesses", "ApplicationProcess"));
});

test("a part is the same kind of thing as its whole", () => {
  assert.ok(isAllowed("SoftwareSystem", "composedOf", "Container"));
  assert.ok(isAllowed("Container", "composedOf", "Component"));
  assert.ok(!isAllowed("WorkPackage", "composedOf", "Goal"));
});

test("specialisation needs the same class, or one a sub-class of the other", () => {
  assert.ok(isAllowed("Container", "specializes", "Container"));
  assert.ok(isAllowed("Device", "specializes", "DeploymentNode"));
  assert.ok(isAllowed("BusinessAgreement", "specializes", "BusinessInformationObject"));
  assert.ok(!isAllowed("Container", "specializes", "Goal"));
});

test("a grouping takes part in any relationship, in either direction", () => {
  for (const r of RELATIONSHIP_TYPE_IDS) {
    for (const k of ["Container", "Goal", "WorkPackage", "BusinessProcess"]) {
      assert.ok(isAllowed("Grouping", r, k), `Grouping ${r} ${k}`);
      assert.ok(isAllowed(k, r, "Grouping"), `${k} ${r} Grouping`);
    }
  }
});

test("relatesTo is always allowed, and nothing is derived", () => {
  for (const s of ELEMENT_TYPE_IDS) {
    for (const t of ELEMENT_TYPE_IDS) {
      assert.ok(isAllowed(s, "relatesTo", t));
      for (const r of allowedRelationships(s, t)) assert.ok(!isDerived(s, r, t));
    }
  }
  for (const row of Object.values(MATRIX)) {
    for (const letters of Object.values(row)) assert.equal(letters, letters.toUpperCase());
  }
});

test("allowedTargets agrees with isAllowed", () => {
  for (const t of allowedTargets("WorkPackage", "realizes")) {
    assert.ok(isAllowed("WorkPackage", "realizes", t));
  }
});

/* -- no valid ArchiMate model becomes invalid ------------------------------ */

test("every relationship ArchiMate 3.2 permits directly is permitted in bp-core", async () => {
  // The ArchiMate matrix stays in ontology/upstream/ for the adapter. Read it
  // here, map each direct cell through the adapter's table, and require the
  // generated matrix to allow it: the same promise verify:bp-core checks with
  // a real SHACL engine.
  const { kindForArchimate, bpCorePropertyFor } = await import("@dlab5/blueprint-core");
  const xml = readFileSync(new URL("../../../ontology/upstream/relationships.xml", import.meta.url), "utf8");
  const letters = { a: "access", c: "composition", f: "flow", g: "aggregation", i: "assignment",
    n: "influence", o: "association", r: "realization", s: "specialization", t: "triggering", v: "serving" };
  let source = null;
  let checked = 0;
  const refused = [];
  for (const line of xml.split("\n")) {
    const s = line.match(/<source concept="(\w+)"/);
    if (s) source = s[1];
    const t = line.match(/<target concept="(\w+)" relations="(\w*)"/);
    if (!t || !source) continue;
    const from = kindForArchimate(source);
    const to = kindForArchimate(t[1]);
    if (!from || !to) continue;
    for (const ch of t[2]) {
      if (ch === ch.toLowerCase()) continue; // derived
      const rel = bpCorePropertyFor(letters[ch.toLowerCase()]);
      checked++;
      if (!isAllowed(from, rel, to)) refused.push(`${source} ${rel} ${t[1]}`);
    }
  }
  assert.equal(checked, 5702);
  assert.deepEqual(refused, []);
});

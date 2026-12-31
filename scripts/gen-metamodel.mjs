#!/usr/bin/env node
/**
 * Generates packages/metamodel/src/generated/* from bp-core (ADR-0016).
 *
 * Three inputs:
 *
 *   ontology/core/bp-core.ttl              the language: which classes exist,
 *                                          what they are called and mean, and
 *                                          which category each belongs to.
 *   ontology/core/bp-core-shapes.ttl       the rules: which classes need a
 *                                          realm, and which relationships may
 *                                          connect which classes.
 *   ontology/overlay/blueprinting-app-metadata.ttl
 *                                          this platform's conventions over the
 *                                          language (ADR-0007).
 *
 * The output is committed, so Amplify Hosting never runs this script and the
 * deployed app needs neither the ontology nor an RDF or SHACL toolchain.
 *
 * ── Element kinds ──────────────────────────────────────────────────────────
 *
 * What a palette offers is an element KIND: a bp-core class, plus a realm for
 * the classes that need one. Process in the business realm is the kind
 * "BusinessProcess"; Container needs no realm and is the kind "Container".
 * A kind id is what the rest of the code calls an element type.
 *
 * ── The matrix ─────────────────────────────────────────────────────────────
 *
 * MATRIX[source][target] is computed by evaluating the shapes for every pair
 * of kinds. The shapes are written in one regular form (see the header of
 * bp-core-shapes.ttl), so evaluating them needs only the class hierarchy, not
 * a SHACL engine. `verify:bp-core` checks the same shapes with pySHACL, so a
 * disagreement between this evaluator and a real engine would show there.
 * bp-core has no derived relationships: every letter is uppercase.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Parser, Store } = require("n3");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IN_CORE = resolve(ROOT, "ontology/core/bp-core.ttl");
const IN_SHAPES = resolve(ROOT, "ontology/core/bp-core-shapes.ttl");
const IN_OVERLAY = resolve(ROOT, "ontology/overlay/blueprinting-app-metadata.ttl");
const OUT_DIR = resolve(ROOT, "packages/metamodel/src/generated");

const BP = "https://blueprinting.dlab5.net/ns#";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const RDFS = "http://www.w3.org/2000/01/rdf-schema#";
const OWL = "http://www.w3.org/2002/07/owl#";
const SH = "http://www.w3.org/ns/shacl#";
const GUFO = "http://purl.org/nemo/gufo#";

/* -------------------------------------------------------------------------- *
 * Load
 * -------------------------------------------------------------------------- */

const load = (path) => {
  const store = new Store();
  store.addQuads(new Parser().parse(readFileSync(path, "utf8")));
  return store;
};
const core = load(IN_CORE);
const shapes = load(IN_SHAPES);
const overlayTtl = readFileSync(IN_OVERLAY, "utf8");

const one = (store, s, p) => store.getObjects(s, p, null)[0];
const all = (store, s, p) => store.getObjects(s, p, null);
const local = (iri) => (iri.startsWith(BP) ? iri.slice(BP.length) : null);
const enLiteral = (store, s, p) => {
  const lits = all(store, s, p).filter((o) => o.termType === "Literal");
  return (lits.find((l) => l.language === "en") ?? lits[0])?.value;
};

/** An RDF list as an array of terms. */
function list(store, head) {
  const out = [];
  let node = head;
  while (node && node.value !== `${RDF}nil`) {
    out.push(one(store, node, `${RDF}first`));
    node = one(store, node, `${RDF}rest`);
  }
  return out;
}

const LANGUAGE_VERSION = enLiteral(core, `https://blueprinting.dlab5.net/ns/core`, `${BP}languageVersion`);
const CORE_VERSION = enLiteral(core, `https://blueprinting.dlab5.net/ns/core`, `${OWL}versionInfo`);
if (!LANGUAGE_VERSION) throw new Error("bp-core.ttl does not declare bp:languageVersion");

/* -------------------------------------------------------------------------- *
 * Classes
 * -------------------------------------------------------------------------- */

const classes = new Set(
  core.getSubjects(`${RDF}type`, `${OWL}Class`, null).map((s) => local(s.value)).filter(Boolean)
);
const supers = {};
for (const c of classes) {
  supers[c] = all(core, BP + c, `${RDFS}subClassOf`)
    .map((o) => local(o.value))
    .filter(Boolean);
}
/** The class itself and every bp: class above it. */
function closure(c, out = new Set()) {
  if (out.has(c)) return out;
  out.add(c);
  for (const s of supers[c] ?? []) closure(s, out);
  return out;
}

const CONCRETE_META = new Set(["Kind", "SubKind", "EventType", "SituationType"].map((m) => GUFO + m));
const concrete = [...classes]
  .filter((c) => closure(c).has("Element"))
  .filter((c) => all(core, BP + c, `${RDF}type`).some((t) => CONCRETE_META.has(t.value)))
  .sort();

/* -------------------------------------------------------------------------- *
 * Realms, from the shapes that require one
 * -------------------------------------------------------------------------- */

const REALMS = {
  [`${BP}BusinessRealm`]: "business",
  [`${BP}ApplicationRealm`]: "application",
  [`${BP}TechnologyRealm`]: "technology",
  [`${BP}PhysicalRealm`]: "physical",
};

/** class -> realms it may take, for every class a realm shape targets. */
const realmsOf = {};
for (const shape of shapes.getSubjects(`${SH}targetClass`, null, null)) {
  for (const prop of all(shapes, shape, `${SH}property`)) {
    if (one(shapes, prop, `${SH}path`)?.value !== `${BP}realm`) continue;
    const inList = one(shapes, prop, `${SH}in`);
    if (!inList) continue;
    const realms = list(shapes, inList).map((t) => REALMS[t.value]);
    for (const target of all(shapes, shape, `${SH}targetClass`)) {
      const c = local(target.value);
      if (c && c !== "Element") realmsOf[c] = realms;
    }
  }
}
/** Realms for a class: its own shape's, or the nearest superclass's. */
function realmsFor(c) {
  for (const k of closure(c)) if (realmsOf[k]) return realmsOf[k];
  return null;
}

/* -------------------------------------------------------------------------- *
 * Kinds
 * -------------------------------------------------------------------------- */

const LAYER_ORDER = [
  "motivation",
  "strategy",
  "business",
  "application",
  "technology",
  "physical",
  "implementation",
  "composite",
];

/**
 * Palette groups. The ids are kept from the ArchiMate era because the layer
 * colours hang off them (CLAUDE.md, house conventions), and a reader used to
 * Archi still reads the same colour as the same kind of thing.
 */
const LAYER_LABELS = {
  motivation: "Motivation",
  strategy: "Strategy",
  business: "Business",
  application: "Application",
  technology: "Technology",
  physical: "Physical",
  implementation: "Change",
  composite: "Composite",
};

const ASPECT_BY_CATEGORY = [
  ["ActiveElement", "ActiveStructure"],
  ["BehaviourElement", "Behaviour"],
  ["InformationElement", "PassiveStructure"],
  ["MotivationElement", "Motivation"],
  ["StrategyElement", "Strategy"],
  ["ChangeElement", "Change"],
  ["CompositeElement", "Composite"],
];

const paletteGroup = {};
for (const m of overlayTtl.matchAll(/^bp:([A-Za-z]+)\s+bp:paletteGroup\s+"([a-z]+)"\s*\.\s*$/gm)) {
  paletteGroup[m[1]] = m[2];
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

const kinds = {};
for (const cls of concrete) {
  const label = enLiteral(core, BP + cls, `${RDFS}label`) ?? cls;
  const comment = enLiteral(core, BP + cls, `${RDFS}comment`) ?? "";
  const up = closure(cls);
  const aspect = ASPECT_BY_CATEGORY.find(([c]) => up.has(c))?.[1] ?? null;
  const realms = realmsFor(cls);
  // gUFO says whether instances happen (events, processes, work) or exist
  // (objects, dispositions, situations). A sequence diagram draws the former.
  const occurrent = [...up].some((c) =>
    all(core, BP + c, `${RDFS}subClassOf`).some((o) => o.value === `${GUFO}Event`)
  );
  if (realms) {
    for (const realm of realms) {
      const id = `${cap(realm)}${cls}`;
      kinds[id] = {
        id,
        label: `${cap(realm)} ${label.toLowerCase()}`,
        comment,
        layer: realm,
        aspect,
        occurrent,
        cls,
        realm,
        iri: BP + cls,
      };
    }
  } else {
    const layer = paletteGroup[cls];
    if (!layer) throw new Error(`bp:${cls} has no realm and no bp:paletteGroup in the overlay`);
    kinds[cls] = { id: cls, label, comment, layer, aspect, occurrent, cls, realm: null, iri: BP + cls };
  }
}
for (const c of Object.keys(paletteGroup)) {
  if (!concrete.includes(c)) throw new Error(`the overlay gives a palette group to bp:${c}, which is not an element class`);
}

/* -------------------------------------------------------------------------- *
 * Relationships
 * -------------------------------------------------------------------------- */

/** The letters the compact matrix encoding uses, one per relationship. */
const LETTER_TO_RELATIONSHIP = {
  a: "accesses",
  c: "composedOf",
  f: "flowsTo",
  g: "aggregates",
  i: "performs",
  n: "influences",
  o: "relatesTo",
  r: "realizes",
  s: "specializes",
  t: "triggers",
  v: "serves",
};

// The relationship properties are the ones a relationship description may
// name, which RelationshipShape lists.
const relShape = BP + "RelationshipShape";
const relTypeProp = all(shapes, relShape, `${SH}property`).find(
  (p) => one(shapes, p, `${SH}path`)?.value === `${BP}relationshipType`
);
const relationshipIds = list(shapes, one(shapes, relTypeProp, `${SH}in`)).map((t) => local(t.value));

const relationships = {};
for (const id of relationshipIds) {
  relationships[id] = {
    id,
    label: enLiteral(core, BP + id, `${RDFS}label`) ?? id,
    comment: enLiteral(core, BP + id, `${RDFS}comment`) ?? "",
    iri: BP + id,
  };
}
const letterOf = Object.fromEntries(Object.entries(LETTER_TO_RELATIONSHIP).map(([l, r]) => [r, l]));
for (const id of relationshipIds) {
  if (!letterOf[id]) throw new Error(`relationship bp:${id} has no matrix letter`);
}

/* -------------------------------------------------------------------------- *
 * Shape evaluation
 * -------------------------------------------------------------------------- */

/** Does a node of kind `k` conform to node shape `node` (sh:class / sh:or / sh:node only)? */
function conforms(k, node) {
  const up = closure(kinds[k].cls);
  const c = one(shapes, node, `${SH}class`);
  if (c && !up.has(local(c.value))) return false;
  const n = one(shapes, node, `${SH}node`);
  if (n && !conforms(k, n)) return false;
  const or = one(shapes, node, `${SH}or`);
  if (or && !list(shapes, or).some((alt) => conforms(k, alt))) return false;
  return true;
}

/** Object constraint of a property shape on `rel`, or null when it has none. */
function objectConstraint(node, rel) {
  const p = all(shapes, node, `${SH}property`).find(
    (q) => one(shapes, q, `${SH}path`)?.value === BP + rel
  );
  return p ?? null;
}

/**
 * May `source --rel--> target`? Mirrors the SHACL semantics for a subject with
 * exactly one object of the target kind.
 */
function allowed(source, rel, target) {
  if (rel === "relatesTo") return true;
  const shape = shapes.getSubjects(`${SH}targetSubjectsOf`, BP + rel, null)[0];
  if (!shape) throw new Error(`no shape targets subjects of bp:${rel}`);

  if (rel === "specializes") {
    // The one SPARQL constraint: same class, or one a sub-class of the other.
    // Groupings are exempt.
    const s = kinds[source].cls;
    const t = kinds[target].cls;
    if (closure(s).has("Grouping") || closure(t).has("Grouping")) return true;
    const own = (c) => new Set([...closure(c)]);
    const sUp = own(s);
    const tUp = own(t);
    return [...tUp].every((x) => sUp.has(x)) || [...sUp].every((x) => tUp.has(x));
  }

  // A property shape directly on the node shape applies to every subject.
  const direct = objectConstraint(shape, rel);
  if (direct && !conforms(target, direct)) return false;

  const or = one(shapes, shape, `${SH}or`);
  if (!or) return true;
  return list(shapes, or).some((alt) => {
    const c = one(shapes, alt, `${SH}class`);
    if (c && !closure(kinds[source].cls).has(local(c.value))) return false;
    const objects = objectConstraint(alt, rel);
    return objects ? conforms(target, objects) : true;
  });
}

const kindIds = Object.keys(kinds).sort();
const matrix = {};
for (const s of kindIds) {
  for (const t of kindIds) {
    const letters = relationshipIds
      .filter((r) => allowed(s, r, t))
      .map((r) => letterOf[r].toUpperCase())
      .sort()
      .join("");
    if (letters) (matrix[s] ??= {})[t] = letters;
  }
}

/* -------------------------------------------------------------------------- *
 * Overlay
 * -------------------------------------------------------------------------- */

function quotedList(body, predicate) {
  const m = body.match(new RegExp(`${predicate}\\s*\\(([^)]*)\\)`));
  if (!m) return undefined;
  return [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
}
const oneOf = (body, pred) => {
  const m = body.match(new RegExp(`${pred}\\s+"((?:[^"\\\\]|\\\\.)*)"`));
  return m ? m[1].replace(/\\"/g, '"').replace(/\\n/g, "\n") : undefined;
};

function parseOverlay(ttl) {
  const annotations = {}; // bp-core class -> { radarEligible?, schedulable?, labels }
  const conventions = {};
  const blocks = [...ttl.matchAll(/^bp:([A-Za-z]+)\s+([\s\S]*?)\s\.\s*$/gm)];
  for (const [, name, body] of blocks) {
    if (/^[A-Z]/.test(name)) {
      const entry = (annotations[name] ??= { labels: {} });
      for (const flag of ["radarEligible", "schedulable"]) {
        if (new RegExp(`bp:${flag}\\s+true`).test(body)) entry[flag] = true;
      }
      for (const m of body.matchAll(/rdfs:label\s+"([^"]*)"@([a-z]{2})/g)) {
        if (m[2] !== "en") entry.labels[m[2]] = m[1];
      }
      continue;
    }
    const key = body.match(/bp:propertyKey\s+"([^"]*)"/)?.[1];
    if (!key) continue;
    conventions[name] = {
      term: name,
      propertyKey: key,
      values: quotedList(body, "sh:in"),
      defaultValue: body.match(/sh:defaultValue\s+"([^"]*)"/)?.[1],
      appliesTo: quotedList(body, "bp:appliesTo"),
      label: oneOf(body, "rdfs:label"),
      comment: oneOf(body, "rdfs:comment"),
    };
  }
  return { annotations, conventions };
}

const { annotations, conventions } = parseOverlay(overlayTtl);
for (const name of Object.keys(annotations)) {
  if (!concrete.includes(name)) {
    throw new Error(`the overlay annotates bp:${name}, which is not a bp-core element class`);
  }
}
for (const c of Object.values(conventions)) {
  for (const k of c.appliesTo ?? []) {
    if (!kinds[k]) throw new Error(`bp:${c.term} applies to "${k}", which is not an element kind`);
  }
}
if (Object.keys(conventions).length === 0) {
  throw new Error("the overlay declared no conventions; check the parser");
}

/** Kinds whose class carries an overlay flag. */
const flagged = (flag) =>
  kindIds.filter((k) => annotations[kinds[k].cls]?.[flag]);

/* -------------------------------------------------------------------------- *
 * Emit
 * -------------------------------------------------------------------------- */

const banner = `// GENERATED FILE — DO NOT EDIT.
//
// Produced by scripts/gen-metamodel.mjs from ontology/core/ (bp-core
// ${CORE_VERSION}). To change anything here, change the ontology, its shapes or
// the overlay, and run \`npm run gen:metamodel\`.
`;
const lit = (v) => JSON.stringify(v);

function emitElements() {
  const entries = kindIds
    .map((k) => kinds[k])
    .map(
      (e) =>
        `  ${e.id}: {\n` +
        `    id: ${lit(e.id)},\n` +
        `    label: ${lit(e.label)},\n` +
        `    comment: ${lit(e.comment)},\n` +
        `    layer: ${lit(e.layer)},\n` +
        `    aspect: ${lit(e.aspect)},\n` +
        `    occurrent: ${lit(e.occurrent)},\n` +
        `    cls: ${lit(e.cls)},\n` +
        `    realm: ${lit(e.realm)},\n` +
        `    iri: ${lit(e.iri)},\n` +
        `  },`
    )
    .join("\n");

  return `${banner}
export const LAYER_ORDER = ${lit(LAYER_ORDER)} as const;

/** A palette group: a realm, or the group the overlay gives a class. */
export type LayerId = (typeof LAYER_ORDER)[number];

export const LAYER_LABELS: Record<LayerId, string> = ${JSON.stringify(LAYER_LABELS, null, 2)};

export type Realm = "business" | "application" | "technology" | "physical";

export interface ElementType {
  /** The element kind, e.g. "Container" or "BusinessProcess". */
  readonly id: string;
  readonly label: string;
  /** bp-core's definition of the class. */
  readonly comment: string;
  /** Palette group, which also decides the colour. */
  readonly layer: LayerId;
  /** "ActiveStructure", "Behaviour", "PassiveStructure", "Motivation", ... */
  readonly aspect: string | null;
  /** True when the class is a gUFO event: something that happens. */
  readonly occurrent: boolean;
  /** The bp-core class, e.g. "Process". */
  readonly cls: string;
  /** The realm, for the classes that need one. */
  readonly realm: Realm | null;
  /** IRI of the bp-core class. */
  readonly iri: string;
}

export const ELEMENTS = {
${entries}
} as const satisfies Record<string, ElementType>;

export type ElementTypeId = keyof typeof ELEMENTS;
`;
}

function emitRelationships() {
  const entries = relationshipIds
    .slice()
    .sort()
    .map((id) => relationships[id])
    .map(
      (r) =>
        `  ${r.id}: {\n` +
        `    id: ${lit(r.id)},\n` +
        `    label: ${lit(r.label)},\n` +
        `    comment: ${lit(r.comment)},\n` +
        `    iri: ${lit(r.iri)},\n` +
        `  },`
    )
    .join("\n");

  return `${banner}
export interface RelationshipType {
  /** The bp-core property's local name, e.g. "realizes". */
  readonly id: string;
  readonly label: string;
  readonly comment: string;
  readonly iri: string;
}

export const RELATIONSHIPS = {
${entries}
} as const satisfies Record<string, RelationshipType>;

export type RelationshipTypeId = keyof typeof RELATIONSHIPS;

/** The single-letter codes the matrix uses. */
export const LETTER_TO_RELATIONSHIP: Record<string, RelationshipTypeId> = ${JSON.stringify(
    LETTER_TO_RELATIONSHIP,
    null,
    2
  )};
`;
}

function emitMatrix() {
  const rows = Object.keys(matrix)
    .sort()
    .map((src) => {
      const cells = Object.keys(matrix[src])
        .sort()
        .map((tgt) => `    ${tgt}: ${lit(matrix[src][tgt])},`)
        .join("\n");
      return `  ${src}: {\n${cells}\n  },`;
    })
    .join("\n");

  return `${banner}
/**
 * MATRIX[source][target] is the set of relationships the bp-core shapes
 * permit from one element kind to another, one letter each (see
 * LETTER_TO_RELATIONSHIP). Computed from ontology/core/bp-core-shapes.ttl.
 * bp-core has no derived relationships, so every letter is uppercase.
 */
export const MATRIX: Record<string, Record<string, string>> = {
${rows}
};
`;
}

function emitOverlay() {
  const conventionEntries = Object.values(conventions)
    .sort((a, b) => a.term.localeCompare(b.term))
    .map(
      (c) =>
        `  ${c.term}: {\n` +
        `    term: ${lit(c.term)},\n` +
        `    propertyKey: ${lit(c.propertyKey)},\n` +
        `    label: ${lit(c.label ?? c.term)},\n` +
        `    comment: ${lit(c.comment ?? "")},\n` +
        `    values: ${c.values ? lit(c.values) : "null"},\n` +
        `    defaultValue: ${lit(c.defaultValue ?? null)},\n` +
        `    appliesTo: ${c.appliesTo ? lit(c.appliesTo) : "null"},\n` +
        `  },`
    )
    .join("\n");

  const labels = kindIds
    .filter((k) => Object.keys(annotations[kinds[k].cls]?.labels ?? {}).length > 0)
    .map((k) => `  ${k}: ${JSON.stringify(annotations[kinds[k].cls].labels)},`)
    .join("\n");

  return `${banner}
/**
 * Platform conventions, declared in ontology/overlay/ and emitted here.
 *
 * These are NOT part of bp-core: they are what this platform layers on top of
 * it. Keeping them in the ontology rather than in TypeScript means one place
 * declares them and one place changes them. See ADR-0007.
 */
export interface Convention {
  /** Term local name in the bp: namespace. */
  readonly term: string;
  /** Key used when stored as a bp:Property on an element. */
  readonly propertyKey: string;
  readonly label: string;
  readonly comment: string;
  /** Permitted values from sh:in, or null when the value is free text. */
  readonly values: readonly string[] | null;
  readonly defaultValue: string | null;
  /** Element kinds this convention is meaningful on, or null for all of them. */
  readonly appliesTo: readonly string[] | null;
}

/**
 * The language version every model written today is stamped with, so a
 * reader can tell a bp-core model from an ArchiMate one.
 */
export const LANGUAGE_VERSION = ${lit(LANGUAGE_VERSION)};

export const CONVENTIONS = {
${conventionEntries}
} as const satisfies Record<string, Convention>;

export type ConventionId = keyof typeof CONVENTIONS;

/** Element kinds that name something a team can adopt or hold. */
export const RADAR_ELIGIBLE_TYPES = ${lit(flagged("radarEligible"))} as const;

/** Element kinds the roadmap Gantt places on a timeline. */
export const SCHEDULABLE_TYPES = ${lit(flagged("schedulable"))} as const;

/** Translated element labels, by element kind then language tag. */
export const ELEMENT_LABELS_I18N: Record<string, Record<string, string>> = {
${labels}
};
`;
}

/* -------------------------------------------------------------------------- */

// Fail loudly rather than emit a plausible but wrong metamodel.
if (concrete.length !== 50) throw new Error(`expected 50 bp-core element classes, found ${concrete.length}`);
if (relationshipIds.length !== 11) throw new Error(`expected 11 relationships, found ${relationshipIds.length}`);

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(`${OUT_DIR}/elements.ts`, emitElements());
writeFileSync(`${OUT_DIR}/relationships.ts`, emitRelationships());
writeFileSync(`${OUT_DIR}/matrix.ts`, emitMatrix());
writeFileSync(`${OUT_DIR}/overlay.ts`, emitOverlay());

const byLayer = {};
for (const k of Object.values(kinds)) byLayer[k.layer] = (byLayer[k.layer] ?? 0) + 1;
console.log(`bp-core ${CORE_VERSION} (${LANGUAGE_VERSION})`);
console.log(`  ${concrete.length} element classes, ${kindIds.length} element kinds`);
for (const layer of LAYER_ORDER) {
  if (byLayer[layer]) console.log(`    ${layer.padEnd(15)} ${byLayer[layer]}`);
}
console.log(`  ${relationshipIds.length} relationship types`);
console.log(`  ${Object.values(matrix).reduce((n, r) => n + Object.keys(r).length, 0)} permitted kind pairs`);
console.log(`overlay`);
console.log(`  ${Object.keys(conventions).length} conventions`);
console.log(`  ${Object.keys(annotations).length} annotated classes`);

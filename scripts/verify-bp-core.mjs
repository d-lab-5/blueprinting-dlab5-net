#!/usr/bin/env node
/**
 * Proves the bp-core shapes do the job the ArchiMate matrix did (ADR-0016).
 *
 *   npm run verify:bp-core
 *
 * Five checks, all offline:
 *
 *   1. Every committed model (docs/**\/*.ttl) conforms to the shapes, and the
 *      legacy ArchiMate fixture migrates and then conforms too. These are real models with real
 *      relationships; a shape that rejects one of them is wrong, or the model is.
 *   2. Every relationship the ArchiMate 3.2 matrix permits DIRECTLY, mapped
 *      into bp-core, is permitted by the shapes. So no model that was valid
 *      before the move becomes invalid because of it. Derived relationships are
 *      counted and listed, not required: bp-core is deliberately stricter there.
 *   3. Models that must fail do fail: a stakeholder that is "realised", a
 *      process with no realm, an influence that lands on a container. Shapes
 *      that accept everything would pass checks 1 and 2.
 *   4. Migration is deterministic: the same input gives the same bytes.
 *   5. The matrix the metamodel generator computes from the shapes agrees
 *      with pySHACL on every (kind, relationship, kind) cell.
 *
 * SHACL runs in pySHACL (the engine the ontology engine standardises on), from
 * the repository's .venv: `npm run setup:python` installs it. Without it the
 * SHACL checks skip with a reason, as verify:archi does without Archi.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import {
  ARCHIMATE_RELATIONSHIP_TO_BP_CORE,
  ARCHIMATE_TO_BP_CORE,
  REALM_IRI,
  migrateArchimateTurtle,
} from "@dlab5/archimate-exchange";
import {
  ELEMENTS,
  ELEMENT_TYPE_IDS,
  RELATIONSHIP_TYPE_IDS,
  isAllowed,
} from "@dlab5/archimate-metamodel";

const ROOT = new URL("..", import.meta.url).pathname;
const PY = process.env.BP_PYTHON ?? join(ROOT, ".venv", "bin", "python");
const BP = "https://blueprinting.dlab5.net/ns#";
const work = mkdtempSync(join(tmpdir(), "bp-core-"));
let failed = 0;
const fail = (msg) => {
  failed++;
  console.log(`FAIL ${msg}`);
};
const pass = (msg) => console.log(`PASS ${msg}`);

/* -- models ---------------------------------------------------------------- */

// The committed models are bp-core now and are validated as they are. The one
// legacy ArchiMate file kept as a test fixture still has to migrate, because
// that is the path a product exported before the move takes.
const models = [];
const collect = (dir) => {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (entry.name.endsWith(".ttl")) models.push({ path, ttl: readFileSync(path, "utf8") });
  }
};
collect(join(ROOT, "docs"));
collect(join(ROOT, "packages", "core", "__tests__", "fixtures"));

const checked = [];
let legacy = 0;
for (const { path, ttl } of models) {
  if (!ttl.includes("https://purl.org/archimate#")) {
    checked.push(path);
    continue;
  }
  legacy++;
  const a = await migrateArchimateTurtle(ttl);
  const b = await migrateArchimateTurtle(ttl);
  const out = join(work, basename(path));
  writeFileSync(out, a.turtle);
  checked.push(out);
  if (a.turtle !== b.turtle) fail(`${basename(path)}: migration is not deterministic`);
  if (a.turtle.includes("purl.org/archimate")) fail(`${basename(path)}: archimate: term left`);
}
const docsLegacy = models.filter((m) => m.path.includes("/docs/") && m.ttl.includes("https://purl.org/archimate#"));
if (docsLegacy.length) fail(`${docsLegacy.length} committed model(s) under docs/ are still ArchiMate: npm run migrate:bp-core`);
pass(`${models.length - legacy} bp-core models found; ${legacy} legacy ArchiMate model(s) migrate, deterministically`);

/* -- matrix fixture -------------------------------------------------------- */

const xml = readFileSync(join(ROOT, "ontology", "upstream", "relationships.xml"), "utf8");
const letters = {
  a: "access", c: "composition", f: "flow", g: "aggregation", i: "assignment",
  n: "influence", o: "association", r: "realization", s: "specialization",
  t: "triggering", v: "serving",
};
const cells = [];
let source = null;
for (const line of xml.split("\n")) {
  const s = line.match(/<source concept="(\w+)"/);
  if (s) source = s[1];
  const t = line.match(/<target concept="(\w+)" relations="(\w*)"/);
  if (t && source) {
    for (const ch of t[2]) {
      cells.push({ source, target: t[1], rel: letters[ch.toLowerCase()], direct: ch !== ch.toLowerCase() });
    }
  }
}

const node = (name, am) => {
  const t = ARCHIMATE_TO_BP_CORE[am];
  const iri = `<https://example.org/m/${name}>`;
  let s = `${iri} a <${BP}${t.cls}> ; <http://purl.org/dc/terms/identifier> "${name}" ; <http://www.w3.org/2000/01/rdf-schema#label> "${name}"`;
  if (t.realm) s += ` ; <${BP}realm> <${REALM_IRI[t.realm]}>`;
  return { iri, decl: s + " .\n" };
};

const fixture = [];
const byIri = new Map();
const mappable = cells.filter((c) => ARCHIMATE_TO_BP_CORE[c.source] && ARCHIMATE_TO_BP_CORE[c.target]);
mappable.forEach((c, i) => {
  const s = node(`s${i}`, c.source);
  const o = node(`o${i}`, c.target);
  fixture.push(s.decl, o.decl, `${s.iri} <${BP}${ARCHIMATE_RELATIONSHIP_TO_BP_CORE[c.rel]}> ${o.iri} .\n`);
  byIri.set(`https://example.org/m/s${i}`, c);
});
const matrixFile = join(work, "matrix.ttl");
writeFileSync(matrixFile, fixture.join(""));

/* -- the generated matrix ------------------------------------------------- */

// The metamodel evaluates the shapes itself (scripts/gen-metamodel.mjs), so
// the editor and the MCP tools can answer without a SHACL engine. That
// evaluator is a second reading of the shapes; this proves it reads them as
// pySHACL does, for every kind, every relationship and every kind.
const kindNode = (name, k) => {
  const e = ELEMENTS[k];
  const iri = `<https://example.org/k/${name}>`;
  let s = `${iri} a <${BP}${e.cls}> ; <http://purl.org/dc/terms/identifier> "${name}" ; <http://www.w3.org/2000/01/rdf-schema#label> "${name}"`;
  if (e.realm) s += ` ; <${BP}realm> <${REALM_IRI[e.realm]}>`;
  return { iri, decl: s + " .\n" };
};
const kindCells = new Map();
const kindFixture = [];
let n = 0;
for (const s of ELEMENT_TYPE_IDS) {
  for (const r of RELATIONSHIP_TYPE_IDS) {
    for (const o of ELEMENT_TYPE_IDS) {
      const a = kindNode(`s${n}`, s);
      const b = kindNode(`o${n}`, o);
      kindFixture.push(a.decl, b.decl, `${a.iri} <${BP}${r}> ${b.iri} .\n`);
      kindCells.set(`https://example.org/k/s${n}`, { s, r, o, allowed: isAllowed(s, r, o) });
      n++;
    }
  }
}
const kindsFile = join(work, "kinds.ttl");
writeFileSync(kindsFile, kindFixture.join(""));

/* -- negative fixtures ----------------------------------------------------- */

const el = (n, cls, realm) =>
  `<https://example.org/n/${n}> a <${BP}${cls}> ; <http://purl.org/dc/terms/identifier> "${n}" ; <http://www.w3.org/2000/01/rdf-schema#label> "${n}"` +
  (realm ? ` ; <${BP}realm> <${REALM_IRI[realm]}>` : "") + " .\n";
const rel = (a, p, b) => `<https://example.org/n/${a}> <${BP}${p}> <https://example.org/n/${b}> .\n`;
const negatives = {
  "a stakeholder is realised": el("c", "Container") + el("s", "Stakeholder") + rel("c", "realizes", "s"),
  "a process has no realm": el("p", "Process"),
  "influence lands on a container": el("g", "Goal") + el("c", "Container") + rel("g", "influences", "c"),
  "a goal performs a process": el("g", "Goal") + el("p", "Process", "business") + rel("g", "performs", "p"),
  "a container accesses a process": el("c", "Container") + el("p", "Process", "application") + rel("c", "accesses", "p"),
  "a work package is composed of a goal": el("w", "WorkPackage") + el("g", "Goal") + rel("w", "composedOf", "g"),
  "a container specialises a goal": el("c", "Container") + el("g", "Goal") + rel("c", "specializes", "g"),
  "an element has no id": `<https://example.org/n/x> a <${BP}Goal> ; <http://www.w3.org/2000/01/rdf-schema#label> "x" .\n`,
  "a network is in the business realm": el("n", "Network", "business"),
};
const negFiles = Object.entries(negatives).map(([name, ttl], i) => {
  const f = join(work, `negative-${i}.ttl`);
  writeFileSync(f, ttl);
  return { name, f };
});

/* -- run SHACL ------------------------------------------------------------- */

let shacl = existsSync(PY);
if (shacl) {
  try {
    execFileSync(PY, ["-c", "import pyshacl"], { stdio: "ignore" });
  } catch {
    shacl = false;
  }
}
if (!shacl) {
  console.log(`SKIP SHACL checks: no pySHACL at ${PY}. Run \`npm run setup:python\`, or set BP_PYTHON.`);
  process.exit(failed ? 1 : 0);
}

const results = new Map(
  execFileSync(PY, [join(ROOT, "scripts", "validate-shacl.py"), ...checked, matrixFile, kindsFile, ...negFiles.map((n) => n.f)], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  })
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .map((r) => [r.file, r])
);

for (const f of checked) {
  const r = results.get(f);
  if (r.conforms) pass(`${basename(f)} conforms to bp-core`);
  else {
    fail(`${basename(f)}: ${r.violations.length} violations`);
    for (const v of r.violations.slice(0, 10)) console.log(`     ${v.focus} ${v.message ?? v.shape}`);
  }
}

const refused = new Set(
  results.get(matrixFile).violations.map((v) => v.focus).filter((f) => byIri.has(f))
);
const refusedDirect = [];
const refusedDerived = [];
for (const iri of refused) {
  const c = byIri.get(iri);
  (c.direct ? refusedDirect : refusedDerived).push(`${c.source} -${c.rel}-> ${c.target}`);
}
const direct = mappable.filter((c) => c.direct).length;
if (refusedDirect.length) {
  fail(`${refusedDirect.length} of ${direct} direct ArchiMate relationships are refused by bp-core`);
  for (const r of refusedDirect.sort()) console.log(`     ${r}`);
} else {
  pass(`all ${direct} direct ArchiMate relationships are permitted by bp-core`);
}
console.log(
  `INFO ${refusedDerived.length} of ${mappable.length - direct} derived ArchiMate relationships are refused by bp-core` +
    (process.argv.includes("--verbose") ? ":\n     " + refusedDerived.sort().join("\n     ") : " (--verbose lists them)")
);

const shaclRefused = new Set(results.get(kindsFile).violations.map((v) => v.focus));
const disagree = [];
for (const [iri, c] of kindCells) {
  const shaclAllows = !shaclRefused.has(iri);
  if (shaclAllows !== c.allowed) {
    disagree.push(`${c.s} -${c.r}-> ${c.o}: metamodel ${c.allowed ? "allows" : "refuses"}, SHACL ${shaclAllows ? "allows" : "refuses"}`);
  }
}
if (disagree.length) {
  fail(`the generated matrix disagrees with pySHACL on ${disagree.length} of ${kindCells.size} cells`);
  for (const d of disagree.slice(0, 20)) console.log(`     ${d}`);
} else {
  pass(`the generated matrix agrees with pySHACL on all ${kindCells.size} cells`);
}

for (const { name, f } of negFiles) {
  if (results.get(f).conforms) fail(`accepted, but must be refused: ${name}`);
  else pass(`refused: ${name}`);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nbp-core verified");
process.exit(failed ? 1 : 0);

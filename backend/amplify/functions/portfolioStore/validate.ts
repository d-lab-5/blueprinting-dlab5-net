import { Parser, Store, type Quad } from "n3";
import SHACLValidator from "rdf-validate-shacl";

import { ONTOLOGY, SHAPES } from "./rules.generated";

/**
 * The rules of the operating model (ADR-0017), applied before anything is
 * stored. They are the SHACL shapes in ontology/operating-model/, not a second
 * version written in TypeScript; verify:portfolio-rules proves that this engine
 * refuses the same wrong examples as pySHACL, for the same reasons.
 */

const OM = "https://blueprinting.dlab5.net/ns/om#";
const SH = "http://www.w3.org/ns/shacl#";
const LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

// Text/Turtle only: no named graphs, no quoted triples.
const parse = (ttl: string): Quad[] => new Parser({ format: "text/turtle" }).parse(ttl);

const ontology = parse(ONTOLOGY);
const defined = new Set(ontology.map((q) => q.subject.value));
const validator = new SHACLValidator(new Store(parse(SHAPES)));

export interface Verdict {
  /** Why the graph must not be stored. Empty when it may be. */
  violations: string[];
  /** Worth telling the person, never a reason to refuse. */
  warnings: string[];
}

export async function validatePortfolio(turtle: string): Promise<Verdict> {
  let quads: Quad[];
  try {
    quads = parse(turtle);
  } catch (err) {
    return { violations: [`This is not valid Turtle: ${(err as Error).message}`], warnings: [] };
  }

  const violations = new Set<string>();
  const warnings = new Set<string>();
  const names = new Map(quads.filter((q) => q.predicate.value === LABEL).map((q) => [q.subject.value, q.object.value]));

  // The one rule that is not a shape; see the same check in
  // scripts/verify-operating-model.py.
  for (const q of quads) {
    for (const t of [q.subject, q.predicate, q.object]) {
      if (t.termType === "NamedNode" && t.value.startsWith(OM) && !defined.has(t.value)) {
        violations.add(`Only terms that this version defines may be used. (${t.value.slice(OM.length)})`);
      }
    }
  }

  const report = await validator.validate(new Store([...quads, ...ontology]));
  for (const r of report.results) {
    const focus = r.focusNode?.value;
    const message = r.message[0]?.value ?? `Refused by ${r.sourceShape?.value ?? "a rule"}.`;
    const text = focus && !focus.startsWith(OM) ? `${message} (${names.get(focus) ?? focus})` : message;
    (r.severity?.value === `${SH}Warning` ? warnings : violations).add(text);
  }
  // A report that says no without a reason must not read as a yes.
  if (!report.conforms && !violations.size && !warnings.size) violations.add("Refused, without a stated reason.");

  return { violations: [...violations].sort(), warnings: [...warnings].sort() };
}

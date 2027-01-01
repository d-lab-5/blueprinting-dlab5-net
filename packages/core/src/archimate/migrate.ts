/**
 * Rewrites a blueprint stored in ArchiMate 3.2 terms into bp-core terms.
 *
 * This is the "transform" step of a product transfer bundle (ADR-0010) for the
 * move to bp-core (ADR-0016): export, run this over model.ttl, check, reload.
 * It works on the graph, not on the in-memory model, so that nothing the
 * current reader does not know about — an annotation added by hand, a
 * convention from the overlay — is lost on the way.
 *
 * What changes:
 *   - each element's rdf:type, plus a bp:realm where the class needs one;
 *   - each element's IRI, whose path segment names the type
 *     (…/<slug>/ApplicationComponent/x becomes …/<slug>/Container/x);
 *     the id itself is never changed;
 *   - each relationship predicate and descriptor;
 *   - identifier, name and documentation, which move to dcterms:identifier,
 *     rdfs:label and dcterms:description;
 *   - the property bags, which move from archimate: to bp:;
 *   - the language stamp, from "3.2" to "bp-core/0.1".
 *
 * Anything in another namespace is carried over untouched, on the renamed
 * subject. A term in the archimate: namespace that this does not know is an
 * error, never silently dropped: the output must contain no archimate: IRI.
 */
import { DataFactory, Parser, Writer } from "n3";
import type { Quad, Term } from "n3";
import {
  ARCHIMATE_RELATIONSHIP_TO_BP_CORE,
  BP_NS,
  REALM_IRI,
  bpCoreTypeFor,
} from "./mapping.js";

const { namedNode, quad } = DataFactory;

export const ARCHIMATE_NS = "https://purl.org/archimate#";
export const BP_CORE_LANGUAGE_VERSION = "bp-core/0.1";

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const DCT = "http://purl.org/dc/terms/";

const PREDICATES: Record<string, string> = {
  [`${ARCHIMATE_NS}identifier`]: `${DCT}identifier`,
  [`${ARCHIMATE_NS}name`]: RDFS_LABEL,
  [`${ARCHIMATE_NS}documentation`]: `${DCT}description`,
  [`${ARCHIMATE_NS}hasProperty`]: `${BP_NS}hasProperty`,
  [`${ARCHIMATE_NS}propertyKey`]: `${BP_NS}propertyKey`,
  [`${ARCHIMATE_NS}propertyValue`]: `${BP_NS}propertyValue`,
  ...Object.fromEntries(
    Object.entries(ARCHIMATE_RELATIONSHIP_TO_BP_CORE).map(([am, bp]) => [
      `${ARCHIMATE_NS}${am}`,
      `${BP_NS}${bp}`,
    ])
  ),
};

const CLASSES: Record<string, string> = {
  [`${ARCHIMATE_NS}Property`]: `${BP_NS}Property`,
  [`${ARCHIMATE_NS}Relationship`]: `${BP_NS}Relationship`,
};

export interface MigrationReport {
  readonly elements: number;
  readonly relationships: number;
  /** "ApplicationComponent → Container", with a count. */
  readonly typeChanges: Readonly<Record<string, number>>;
  /** The language version the input declared, if any. */
  readonly from: string | null;
}

export interface MigrationResult {
  readonly turtle: string;
  readonly report: MigrationReport;
}

export class MigrationError extends Error {}

const local = (iri: string, ns: string) =>
  iri.startsWith(ns) ? iri.slice(ns.length) : null;

/** Replace the type segment of …/<Type>/<id> with a new type. */
function retype(iri: string, newType: string): string {
  const idAt = iri.lastIndexOf("/");
  const typeAt = iri.lastIndexOf("/", idAt - 1);
  if (typeAt < 0) {
    throw new MigrationError(`cannot find a type segment in <${iri}>`);
  }
  return `${iri.slice(0, typeAt + 1)}${newType}${iri.slice(idAt)}`;
}

/** True when a graph uses any term in the ArchiMate namespace. */
export function usesArchimate(quads: readonly Quad[]): boolean {
  return quads.some(
    (q) =>
      q.predicate.value.startsWith(ARCHIMATE_NS) ||
      (q.object.termType === "NamedNode" && q.object.value.startsWith(ARCHIMATE_NS))
  );
}

/**
 * The graph-level migration, synchronous, for the Turtle reader. The output
 * quads are sorted, so the same input always gives the same output.
 */
export function migrateArchimateQuads(
  quads: readonly Quad[]
): { quads: Quad[]; report: MigrationReport } {

  const rename = new Map<string, string>();
  const added: Quad[] = [];
  const typeChanges: Record<string, number> = {};
  let elements = 0;
  let relationships = 0;
  let from: string | null = null;

  // Pass 1: decide every new IRI before rewriting anything, because a
  // relationship can be read before the element it points at.
  for (const q of quads) {
    if (q.predicate.value === `${BP_NS}languageVersion`) from = q.object.value;
    if (q.predicate.value !== RDF_TYPE || q.subject.termType !== "NamedNode") {
      continue;
    }
    const amType = local(q.object.value, ARCHIMATE_NS);
    if (!amType) continue;
    if (amType === "Relationship") {
      const relType = quads.find(
        (r) =>
          r.subject.equals(q.subject) &&
          r.predicate.value === `${BP_NS}relationshipType`
      );
      const am = relType && local(relType.object.value, ARCHIMATE_NS);
      const bp = am ? ARCHIMATE_RELATIONSHIP_TO_BP_CORE[am] : undefined;
      if (!bp) {
        throw new MigrationError(
          `relationship <${q.subject.value}> has no relationship type this migration knows`
        );
      }
      rename.set(q.subject.value, retype(q.subject.value, bp));
      relationships++;
      continue;
    }
    const target = bpCoreTypeFor(amType);
    if (!target) continue; // Property, or an unknown term reported in pass 2
    rename.set(q.subject.value, retype(q.subject.value, target.cls));
    elements++;
    const change = `${amType} → ${target.cls}${target.realm ? ` (${target.realm})` : ""}`;
    typeChanges[change] = (typeChanges[change] ?? 0) + 1;
    if (target.realm) {
      added.push(
        quad(
          namedNode(rename.get(q.subject.value)!),
          namedNode(`${BP_NS}realm`),
          namedNode(REALM_IRI[target.realm])
        )
      );
    }
  }

  // Ids are unique within a model, so two old IRIs can only meet at one new
  // IRI if the input was already inconsistent. Refuse rather than merge them.
  const seen = new Map<string, string>();
  for (const [before, after] of rename) {
    const other = seen.get(after);
    if (other) {
      throw new MigrationError(`<${before}> and <${other}> would both become <${after}>`);
    }
    seen.set(after, before);
  }

  const term = <T extends Term>(t: T): T =>
    (t.termType === "NamedNode" && rename.has(t.value)
      ? namedNode(rename.get(t.value)!)
      : t) as T;

  const out: Quad[] = [];
  for (const q of quads) {
    let p = q.predicate.value;
    let o: Term = term(q.object);

    if (p === RDF_TYPE && q.object.termType === "NamedNode") {
      const am = local(q.object.value, ARCHIMATE_NS);
      if (am) {
        const mapped = CLASSES[q.object.value] ?? (bpCoreTypeFor(am) && `${BP_NS}${bpCoreTypeFor(am)!.cls}`);
        if (!mapped) {
          throw new MigrationError(`unknown ArchiMate class archimate:${am}`);
        }
        o = namedNode(mapped);
      }
    } else if (p === `${BP_NS}relationshipType`) {
      const am = local(q.object.value, ARCHIMATE_NS);
      o = namedNode(`${BP_NS}${ARCHIMATE_RELATIONSHIP_TO_BP_CORE[am ?? ""]}`);
    } else if (p === `${BP_NS}languageVersion`) {
      o = DataFactory.literal(BP_CORE_LANGUAGE_VERSION);
    }

    if (p.startsWith(ARCHIMATE_NS)) {
      const mapped = PREDICATES[p];
      if (!mapped) {
        throw new MigrationError(`unknown ArchiMate property <${p}>`);
      }
      p = mapped;
    }

    out.push(quad(term(q.subject), namedNode(p), o as Quad["object"]));
  }
  out.push(...added);

  for (const q of out) {
    for (const t of [q.subject, q.predicate, q.object]) {
      if (t.termType === "NamedNode" && t.value.startsWith(ARCHIMATE_NS)) {
        throw new MigrationError(`archimate: term left in output: <${t.value}>`);
      }
    }
  }

  // Sorted, so that migrating the same input twice gives the same bytes.
  const rank = (q: Quad) => (q.predicate.value === RDF_TYPE ? "0" : "1") + q.predicate.value;
  out.sort(
    (a, b) =>
      (a.subject.termType === "BlankNode" ? 1 : 0) -
        (b.subject.termType === "BlankNode" ? 1 : 0) ||
      a.subject.value.localeCompare(b.subject.value) ||
      rank(a).localeCompare(rank(b)) ||
      a.object.value.localeCompare(b.object.value)
  );

  return { quads: out, report: { elements, relationships, typeChanges, from } };
}

export async function migrateArchimateTurtle(
  turtle: string
): Promise<MigrationResult> {
  // Keep blank-node labels as written. The serializer mints them from the
  // element id, and keeping them keeps the migrated file reviewable as a diff.
  const { quads: out, report } = migrateArchimateQuads(
    new Parser({ blankNodePrefix: "" }).parse(turtle)
  );
  const writer = new Writer({
    prefixes: {
      bp: BP_NS,
      dcterms: DCT,
      rdfs: "http://www.w3.org/2000/01/rdf-schema#",
    },
  });
  writer.addQuads(out);
  const migrated = await new Promise<string>((resolve, reject) =>
    writer.end((err, result) => (err ? reject(err) : resolve(result)))
  );

  return { turtle: migrated, report };
}

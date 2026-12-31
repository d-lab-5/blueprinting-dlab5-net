import { DataFactory, Parser, Store, Writer } from "n3";
import type { Quad, Quad_Object, Quad_Subject } from "n3";
import {
  ELEMENTS,
  LANGUAGE_VERSION,
  isElementType,
  isRelationshipType,
} from "@dlab5/archimate-metamodel";
import type {
  ElementTypeId,
  RelationshipTypeId,
} from "@dlab5/archimate-metamodel";
import {
  BP,
  BP_NS,
  DCT,
  DCT_NS,
  RDFS_LABEL,
  RDFS_NS,
  RDF_TYPE,
  bpIri,
  bpLocalName,
  elementIri,
  idFromIri,
  instanceBase,
  relationshipIri,
  uniqueId,
} from "./iri.js";
import { migrateArchimateQuads, usesArchimate } from "./archimate/migrate.js";
import type { AbElement, AbModel, AbRelationship, Properties } from "./types.js";

const { namedNode, literal, blankNode } = DataFactory;

/* -------------------------------------------------------------------------- *
 * Write
 * -------------------------------------------------------------------------- */

/**
 * Serialises a model to Turtle.
 *
 * Written in bp-core (ADR-0016). Each relationship is written twice, and
 * deliberately so (ADR-0005): the plain `<source> bp:<relationship> <target>`
 * triple is the statement any consumer reads, and a descriptor resource typed
 * `bp:Relationship` carries the identity and metadata a plain triple cannot.
 * RDF-Star would be the obvious way to attach that metadata, but N3.js
 * discards it silently.
 */
export function serializeAbox(model: AbModel): Promise<string> {
  // No `bpi:` prefix is declared. Instance IRIs carry a path — .../<Type>/<id>
  // — and Turtle cannot abbreviate a local name containing "/", so n3 writes
  // them in full regardless. Declaring a prefix nothing uses is just noise.
  const writer = new Writer({
    prefixes: {
      bp: BP_NS,
      dcterms: DCT_NS,
      rdfs: RDFS_NS,
    },
  });

  const propertyQuads = (
    subject: Quad_Subject,
    scope: string,
    properties: Properties
  ) => {
    // Keys are sorted, and blank-node labels are minted from the scope plus a
    // positional index, so a semantically identical model always produces a
    // byte-identical file. Two reasons that matters: the .ttl is reviewed in
    // pull requests, and writes carry an S3 ETag precondition — incidental
    // reordering would surface as a spurious conflict against another editor.
    //
    // The label cannot be derived from the property key: keys are user text
    // and may contain characters a blank-node label cannot. It cannot be left
    // to n3's blankNode() either — that counter is global to the module, not
    // per-writer, so labels drift between calls on the same input.
    const keys = Object.keys(properties).sort();
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const node = blankNode(`p-${scope}-${i}`);
      writer.addQuad(subject, namedNode(BP.hasProperty), node);
      writer.addQuad(node, namedNode(RDF_TYPE), namedNode(BP.Property));
      writer.addQuad(node, namedNode(BP.propertyKey), literal(key));
      writer.addQuad(node, namedNode(BP.propertyValue), literal(properties[key]));
    }
  };

  // The model stamps the language version it conforms to.
  //
  // Without it, a .ttl read back in five years is ambiguous: the element types
  // alone do not say which edition of the language they came from, and an
  // export to a versioned interchange format has nothing to declare. Written on the
  // model resource rather than on each element — it is a property of the
  // document, not of anything in it.
  writer.addQuad(
    namedNode(`${instanceBase(model.projectSlug)}model`),
    namedNode(BP.languageVersion),
    literal(model.languageVersion ?? LANGUAGE_VERSION)
  );

  for (const el of [...model.elements].sort((a, b) => a.id.localeCompare(b.id))) {
    const kind = ELEMENTS[el.type];
    const subject = namedNode(elementIri(model.projectSlug, kind.cls, el.id));
    writer.addQuad(subject, namedNode(RDF_TYPE), namedNode(bpIri(kind.cls)));
    writer.addQuad(subject, namedNode(DCT.identifier), literal(el.id));
    writer.addQuad(subject, namedNode(RDFS_LABEL), literal(el.name));
    if (el.documentation) {
      writer.addQuad(
        subject,
        namedNode(DCT.description),
        literal(el.documentation)
      );
    }
    if (kind.realm) {
      writer.addQuad(subject, namedNode(BP.realm), namedNode(REALM[kind.realm]));
    }
    propertyQuads(subject, `e-${el.id}`, el.properties);
  }

  const elementById = new Map(model.elements.map((e) => [e.id, e]));

  for (const rel of [...model.relationships].sort((a, b) =>
    a.id.localeCompare(b.id)
  )) {
    const source = elementById.get(rel.source);
    const target = elementById.get(rel.target);
    // A relationship with a missing endpoint has no IRI to point at, so it
    // cannot be written as a triple. validateModel reports it as an error;
    // serialising skips it rather than emitting a broken graph.
    if (!source || !target) continue;

    const sourceNode = namedNode(
      elementIri(model.projectSlug, ELEMENTS[source.type].cls, source.id)
    );
    const targetNode = namedNode(
      elementIri(model.projectSlug, ELEMENTS[target.type].cls, target.id)
    );

    writer.addQuad(sourceNode, namedNode(bpIri(rel.type)), targetNode);

    const descriptor = namedNode(
      relationshipIri(model.projectSlug, rel.type, rel.id)
    );
    writer.addQuad(descriptor, namedNode(RDF_TYPE), namedNode(BP.Relationship));
    writer.addQuad(descriptor, namedNode(DCT.identifier), literal(rel.id));
    writer.addQuad(
      descriptor,
      namedNode(BP.relationshipType),
      namedNode(bpIri(rel.type))
    );
    writer.addQuad(descriptor, namedNode(BP.source), sourceNode);
    writer.addQuad(descriptor, namedNode(BP.target), targetNode);
    if (rel.name) {
      writer.addQuad(descriptor, namedNode(RDFS_LABEL), literal(rel.name));
    }
    if (rel.documentation) {
      writer.addQuad(
        descriptor,
        namedNode(DCT.description),
        literal(rel.documentation)
      );
    }
    propertyQuads(descriptor, `r-${rel.id}`, rel.properties);
  }

  return new Promise((resolve, reject) => {
    writer.end((error: Error | null, result: string) =>
      error ? reject(error) : resolve(result)
    );
  });
}

/* -------------------------------------------------------------------------- *
 * Read
 * -------------------------------------------------------------------------- */

function readProperties(store: Store, subject: Quad_Subject): Properties {
  const out: Properties = {};
  for (const q of store.getQuads(subject, namedNode(BP.hasProperty), null, null)) {
    const node = q.object as Quad_Subject;
    const key = store.getObjects(node, namedNode(BP.propertyKey), null)[0];
    const value = store.getObjects(node, namedNode(BP.propertyValue), null)[0];
    if (key && value) out[key.value] = value.value;
  }
  return out;
}

/**
 * The file is a model this build has no reader for.
 *
 * Its own class so a caller can tell it from a Turtle syntax error.
 */
export class UnknownModelLanguageError extends Error {
  constructor(found: string) {
    super(
      `This model is written in a language this version cannot read (${found}). ` +
        `Nothing was changed. Reload the page, or update this tool, and try again.`
    );
    this.name = "UnknownModelLanguageError";
  }
}

/** [major, minor] of a bp-core stamp, or null when it is not one. */
function bpCoreVersion(stamp: string): [number, number] | null {
  const m = stamp.match(/^bp-core\/(\d+)\.(\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Refuses a file stamped with a language newer than this build, or unknown.
 *
 * Skipping what it does not know, the reader below would return a model with
 * less in it than the file holds. The next save then replaces the real model
 * with that remainder, and the ETag precondition does not object, because the
 * file really is the one that was read. Refusing is the only place that loss
 * can be stopped.
 *
 * Runs before migration, which rewrites the stamp. An ArchiMate edition is a
 * bare number ("3.2") and is migrated; bp-core is read up to our own version.
 */
function refuseUnknownVersion(quads: readonly Quad[]): void {
  const [major, minor] = bpCoreVersion(LANGUAGE_VERSION)!;
  for (const q of quads) {
    if (q.predicate.value !== BP.languageVersion) continue;
    const stamp = q.object.value;
    if (/^\d/.test(stamp)) continue;
    const found = bpCoreVersion(stamp);
    const known =
      found &&
      (found[0] < major || (found[0] === major && found[1] <= minor));
    if (!known) throw new UnknownModelLanguageError(stamp);
  }
}

/** Refuses bp-core elements of an unknown class, and files that are no model. */
function refuseUnknownTerms(store: Store): void {
  let isModel = store.countQuads(null, namedNode(BP.languageVersion), null, null) > 0;
  for (const q of store.getQuads(null, namedNode(RDF_TYPE), null, null)) {
    const cls = bpLocalName(q.object.value);
    if (!cls) continue;
    isModel = true;
    if (q.object.value === BP.Property || q.object.value === BP.Relationship) {
      continue;
    }
    const realm = firstLiteral(store, q.subject as Quad_Subject, BP.realm);
    if (!kindOf(cls, realm)) {
      throw new UnknownModelLanguageError(
        `${q.subject.value} is a bp:${cls}${realm ? "" : " with no realm"}`
      );
    }
  }
  if (store.size > 0 && !isModel) {
    throw new UnknownModelLanguageError("no bp-core or ArchiMate terms found");
  }
}

function firstLiteral(
  store: Store,
  subject: Quad_Subject,
  predicate: string
): string | undefined {
  const o: Quad_Object | undefined = store.getObjects(
    subject,
    namedNode(predicate),
    null
  )[0];
  return o?.value;
}

/**
 * Parses a project's Turtle into a model.
 *
 * The plain relationship triple is authoritative and the descriptor is
 * decoration (ADR-0005). A descriptor with no matching triple is ignored; a
 * triple with no descriptor still produces a relationship, with an id derived
 * from its endpoints. That asymmetry is what lets a hand-edited or externally
 * generated file with no descriptors round-trip correctly, just with
 * regenerated ids.
 *
 * A file still in ArchiMate 3.2 terms is migrated on the way in, through the
 * same mapping the bundle migration uses (ADR-0016), and reports
 * `migratedFrom`. Saving it writes bp-core, so a product moves to the new
 * language the first time anyone saves it, and none breaks before then.
 *
 * Throws `UnknownModelLanguageError` for a file it could only read in part,
 * rather than returning less than the file holds.
 */
export function parseAbox(turtle: string, projectSlug: string): AbModel {
  let quads: Quad[] = new Parser().parse(turtle);
  refuseUnknownVersion(quads);
  let migratedFrom: string | undefined;
  if (usesArchimate(quads)) {
    const migrated = migrateArchimateQuads(quads);
    quads = migrated.quads;
    migratedFrom = `ArchiMate ${migrated.report.from ?? "3.2"}`;
  }
  const store = new Store(quads);
  refuseUnknownTerms(store);

  /* -- elements ----------------------------------------------------------- */

  const elements: AbElement[] = [];
  const idByIri = new Map<string, string>();

  for (const q of store.getQuads(null, namedNode(RDF_TYPE), null, null)) {
    const cls = bpLocalName(q.object.value);
    if (!cls) continue;
    const subject = q.subject as Quad_Subject;
    if (idByIri.has(subject.value)) continue;
    const realmIri = firstLiteral(store, subject, BP.realm);
    const kind = kindOf(cls, realmIri);
    if (!kind) continue;

    const id =
      firstLiteral(store, subject, DCT.identifier) ?? idFromIri(subject.value);

    elements.push({
      id,
      type: kind,
      name: firstLiteral(store, subject, RDFS_LABEL) ?? id,
      documentation: firstLiteral(store, subject, DCT.description),
      properties: readProperties(store, subject),
    });
    idByIri.set(subject.value, id);
  }

  /* -- relationship descriptors, indexed by (type, source IRI, target IRI) - */

  interface Descriptor {
    id: string;
    name?: string;
    documentation?: string;
    properties: Properties;
  }
  const descriptors = new Map<string, Descriptor>();
  const key = (type: string, source: string, target: string) =>
    `${type} ${source} ${target}`;

  for (const q of store.getQuads(
    null,
    namedNode(RDF_TYPE),
    namedNode(BP.Relationship),
    null
  )) {
    const subject = q.subject as Quad_Subject;
    const type = bpLocalName(
      firstLiteral(store, subject, BP.relationshipType) ?? ""
    );
    const source = firstLiteral(store, subject, BP.source);
    const target = firstLiteral(store, subject, BP.target);
    if (!type || !source || !target) continue;

    descriptors.set(key(type, source, target), {
      id: firstLiteral(store, subject, DCT.identifier) ?? idFromIri(subject.value),
      name: firstLiteral(store, subject, RDFS_LABEL),
      documentation: firstLiteral(store, subject, DCT.description),
      properties: readProperties(store, subject),
    });
  }

  /* -- relationships, from the plain triples ------------------------------ */

  const relationships: AbRelationship[] = [];
  const usedIds = new Set<string>();

  for (const q of store.getQuads(null, null, null, null)) {
    const local = bpLocalName(q.predicate.value);
    if (!local || !isRelationshipType(local)) continue;

    const sourceId = idByIri.get(q.subject.value);
    const targetId = idByIri.get(q.object.value);
    if (!sourceId || !targetId) continue;

    const descriptor = descriptors.get(
      key(local, q.subject.value, q.object.value)
    );
    const id = uniqueId(
      descriptor ? descriptor.id : `${sourceId}-${local}-${targetId}`,
      usedIds
    );
    usedIds.add(id);

    relationships.push({
      id,
      type: local as RelationshipTypeId,
      source: sourceId,
      target: targetId,
      name: descriptor?.name,
      documentation: descriptor?.documentation,
      properties: descriptor?.properties ?? {},
    });
  }

  elements.sort((a, b) => a.id.localeCompare(b.id));
  relationships.sort((a, b) => a.id.localeCompare(b.id));

  // A file written before stamping existed, or by another tool, has no version.
  // Assume the one this build knows rather than refusing to read it — but
  // record what was actually found, so a caller can tell the two apart.
  const stamped = store.getObjects(
    namedNode(`${instanceBase(projectSlug)}model`),
    namedNode(BP.languageVersion),
    null
  )[0]?.value;

  return {
    projectSlug,
    // A migrated model is a bp-core model now; where it came from is kept
    // separately, so a caller can say so.
    languageVersion: migratedFrom ? LANGUAGE_VERSION : stamped ?? LANGUAGE_VERSION,
    ...(migratedFrom ? { migratedFrom } : {}),
    elements,
    relationships,
  };
}

const REALM: Record<string, string> = {
  business: `${BP_NS}BusinessRealm`,
  application: `${BP_NS}ApplicationRealm`,
  technology: `${BP_NS}TechnologyRealm`,
  physical: `${BP_NS}PhysicalRealm`,
};
const REALM_BY_IRI: Record<string, string> = Object.fromEntries(
  Object.entries(REALM).map(([k, v]) => [v, k])
);

/**
 * The element kind for a bp-core class and realm IRI, or null when the pair
 * names no kind (a category, a bookkeeping class, a missing realm).
 *
 * A Network without a realm is a technology network, which is what the shapes
 * say absence means; any other realm-qualified class without one is not read,
 * rather than guessed.
 */
function kindOf(cls: string, realmIri: string | undefined): ElementTypeId | null {
  if (isElementType(cls)) return cls;
  const realm = realmIri ? REALM_BY_IRI[realmIri] : cls === "Network" ? "technology" : undefined;
  if (!realm) return null;
  const kind = `${realm[0].toUpperCase()}${realm.slice(1)}${cls}`;
  return isElementType(kind) ? kind : null;
}

/**
 * IRI minting.
 *
 * Instance IRIs follow the shape DHC Designer's aboxSerializer.js established
 * — namespace, project, type, id — so a reader who knows one platform's
 * graphs can navigate the other's:
 *
 *   https://blueprinting.dlab5.net/i/<slug>/<Class>/<id>
 *
 * The type segment is the bp-core class ("Process"), not the element kind
 * ("BusinessProcess"): ids are unique within a model, so the realm adds
 * nothing an IRI needs. Everything a model says is in `bp:` (bp-core, ADR-0016)
 * or in Dublin Core and RDFS for id, name and description.
 */
export const BP_NS = "https://blueprinting.dlab5.net/ns#";
export const DCT_NS = "http://purl.org/dc/terms/";
export const RDFS_NS = "http://www.w3.org/2000/01/rdf-schema#";

export const BP = {
  /** Stamped on every model so a reader can name what it conforms to. */
  languageVersion: `${BP_NS}languageVersion`,
  realm: `${BP_NS}realm`,
  hasProperty: `${BP_NS}hasProperty`,
  Property: `${BP_NS}Property`,
  propertyKey: `${BP_NS}propertyKey`,
  propertyValue: `${BP_NS}propertyValue`,
  Relationship: `${BP_NS}Relationship`,
  relationshipType: `${BP_NS}relationshipType`,
  source: `${BP_NS}source`,
  target: `${BP_NS}target`,
} as const;

export const DCT = {
  identifier: `${DCT_NS}identifier`,
  description: `${DCT_NS}description`,
} as const;

export const RDFS_LABEL = `${RDFS_NS}label`;

export const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

export function instanceBase(projectSlug: string): string {
  return `https://blueprinting.dlab5.net/i/${projectSlug}/`;
}

export function elementIri(
  projectSlug: string,
  type: string,
  id: string
): string {
  return `${instanceBase(projectSlug)}${type}/${id}`;
}

export function relationshipIri(
  projectSlug: string,
  type: string,
  id: string
): string {
  return `${instanceBase(projectSlug)}${type}/${id}`;
}

/** IRI of a bp-core term: a class, a relationship property, a realm. */
export function bpIri(localName: string): string {
  return `${BP_NS}${localName}`;
}

/** Local name of a `bp:` term, or null if the IRI is from elsewhere. */
export function bpLocalName(iri: string): string | null {
  return iri.startsWith(BP_NS) ? iri.slice(BP_NS.length) : null;
}

/**
 * Recovers the id from an instance IRI. Ids may not contain "/", which
 * `slugifyId` guarantees, so the last segment is unambiguous.
 */
export function idFromIri(iri: string): string {
  return iri.slice(iri.lastIndexOf("/") + 1);
}

/**
 * Ids appear in IRIs, so they are restricted to characters that need no
 * escaping and cannot introduce a path segment.
 */
export function slugifyId(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "x"
  );
}

/** `slugifyId` plus a numeric suffix if needed to stay unique within `taken`. */
export function uniqueId(value: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = slugifyId(value);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

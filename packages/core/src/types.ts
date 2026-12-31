import type {
  ElementTypeId,
  RelationshipTypeId,
} from "@dlab5/archimate-metamodel";

/**
 * Free key/value properties (`bp:hasProperty`). Scheduling data lives here
 * rather than in bespoke fields, because this is what round-trips through the
 * Open Exchange format into Archi: `startDate`, `endDate`, `status`.
 */
export type Properties = Record<string, string>;

export interface AbElement {
  /** Stable within a project. Appears in the IRI and survives edits. */
  id: string;
  type: ElementTypeId;
  name: string;
  documentation?: string;
  properties: Properties;
}

export interface AbRelationship {
  id: string;
  type: RelationshipTypeId;
  /** Element id, not IRI. */
  source: string;
  /** Element id, not IRI. */
  target: string;
  name?: string;
  documentation?: string;
  properties: Properties;
}

/** One project's ABox: the whole graph, as read from its .ttl. */
export interface AbModel {
  projectSlug: string;
  /**
   * The language version this model conforms to, e.g. "bp-core/0.1".
   *
   * Set from the .ttl when reading and stamped back when writing, so a model
   * keeps the version it was authored against even if the platform later knows
   * others. Absent on a model built in memory; serializeAbox falls back to the
   * build's LANGUAGE_VERSION.
   */
  languageVersion?: string;
  /**
   * Set when the file read was in another language and was migrated on the
   * way in, e.g. "ArchiMate 3.2" (ADR-0016). Never written back.
   */
  migratedFrom?: string;
  elements: AbElement[];
  relationships: AbRelationship[];
}

export function emptyModel(projectSlug: string): AbModel {
  return { projectSlug, elements: [], relationships: [] };
}

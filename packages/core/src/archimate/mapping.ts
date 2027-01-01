/**
 * ArchiMate 3.2 ↔ bp-core: the mapping table of the ArchiMate adapter.
 *
 * Lives in core rather than in packages/exchange because the Turtle reader
 * uses it too: a product still stored in ArchiMate terms is read through this
 * table and saved back as bp-core (ADR-0016), so no product breaks between
 * the deploy and its bulk migration.
 *
 * Blueprinting's own language is bp-core (ADR-0016). ArchiMate is an exchange
 * format at the edge, and this table is the only place the two meet. It holds
 * element and relationship *names* and nothing else — no definitions, no
 * specification text — which is what keeps it clear of The Open Group's
 * licence terms.
 *
 * Forward (ArchiMate → bp-core) is total over the 60 element types and 11
 * relationship types, and injective once the realm is counted: a model that
 * comes in from Archi and goes straight back out is unchanged. Reverse
 * (bp-core → ArchiMate) is defined for every (class, realm) pair the forward
 * map produces, plus the bp-core terms ArchiMate has no word for, which go out
 * as their nearest ArchiMate type and say so in a property.
 */

export const BP_NS = "https://blueprinting.dlab5.net/ns#";

export type Realm = "business" | "application" | "technology" | "physical";

export const REALM_IRI: Record<Realm, string> = {
  business: `${BP_NS}BusinessRealm`,
  application: `${BP_NS}ApplicationRealm`,
  technology: `${BP_NS}TechnologyRealm`,
  physical: `${BP_NS}PhysicalRealm`,
};

export interface BpCoreType {
  /** Local name of the bp-core class, e.g. "Container". */
  readonly cls: string;
  /** The realm, for the classes that need one. */
  readonly realm?: Realm;
}

/** ArchiMate 3.2 element type → bp-core class (and realm). */
export const ARCHIMATE_TO_BP_CORE: Readonly<Record<string, BpCoreType>> = {
  // Motivation
  Stakeholder: { cls: "Stakeholder" },
  Driver: { cls: "Driver" },
  Assessment: { cls: "Assessment" },
  Goal: { cls: "Goal" },
  Outcome: { cls: "Outcome" },
  Principle: { cls: "Principle" },
  Requirement: { cls: "Requirement" },
  Constraint: { cls: "Constraint" },
  Meaning: { cls: "Meaning" },
  Value: { cls: "Value" },
  // Strategy
  Resource: { cls: "Resource" },
  Capability: { cls: "Capability" },
  ValueStream: { cls: "ValueStream" },
  CourseOfAction: { cls: "CourseOfAction" },
  // Business
  BusinessActor: { cls: "Actor" },
  BusinessRole: { cls: "Role" },
  BusinessCollaboration: { cls: "Collaboration", realm: "business" },
  BusinessInterface: { cls: "Interface", realm: "business" },
  BusinessProcess: { cls: "Process", realm: "business" },
  BusinessFunction: { cls: "Function", realm: "business" },
  BusinessInteraction: { cls: "Interaction", realm: "business" },
  BusinessEvent: { cls: "Event", realm: "business" },
  BusinessService: { cls: "Service", realm: "business" },
  BusinessObject: { cls: "InformationObject", realm: "business" },
  Contract: { cls: "Agreement", realm: "business" },
  Representation: { cls: "Representation" },
  Product: { cls: "Offering" },
  // Application
  ApplicationComponent: { cls: "Container" },
  ApplicationCollaboration: { cls: "Collaboration", realm: "application" },
  ApplicationInterface: { cls: "Interface", realm: "application" },
  ApplicationFunction: { cls: "Function", realm: "application" },
  ApplicationInteraction: { cls: "Interaction", realm: "application" },
  ApplicationProcess: { cls: "Process", realm: "application" },
  ApplicationEvent: { cls: "Event", realm: "application" },
  ApplicationService: { cls: "Service", realm: "application" },
  DataObject: { cls: "InformationObject", realm: "application" },
  // Technology
  Node: { cls: "DeploymentNode" },
  Device: { cls: "Device" },
  SystemSoftware: { cls: "SystemSoftware" },
  TechnologyCollaboration: { cls: "Collaboration", realm: "technology" },
  TechnologyInterface: { cls: "Interface", realm: "technology" },
  Path: { cls: "CommunicationPath" },
  CommunicationNetwork: { cls: "Network", realm: "technology" },
  TechnologyFunction: { cls: "Function", realm: "technology" },
  TechnologyProcess: { cls: "Process", realm: "technology" },
  TechnologyInteraction: { cls: "Interaction", realm: "technology" },
  TechnologyEvent: { cls: "Event", realm: "technology" },
  TechnologyService: { cls: "Service", realm: "technology" },
  Artifact: { cls: "Artifact" },
  // Physical
  Equipment: { cls: "Equipment" },
  Facility: { cls: "Facility" },
  DistributionNetwork: { cls: "Network", realm: "physical" },
  Material: { cls: "Material" },
  // Implementation & Migration
  WorkPackage: { cls: "WorkPackage" },
  Deliverable: { cls: "Deliverable" },
  ImplementationEvent: { cls: "Milestone" },
  Plateau: { cls: "TargetState" },
  Gap: { cls: "Gap" },
  // Composite
  Grouping: { cls: "Grouping" },
  Location: { cls: "Location" },
};

/**
 * bp-core classes ArchiMate has no element type for, and the ArchiMate type
 * each is exported as. The exporter records the bp-core class in a property
 * named by BP_CORE_TYPE_PROPERTY so the importer can restore it.
 */
export const BP_CORE_ONLY: Readonly<Record<string, string>> = {
  Person: "BusinessActor",
  Organisation: "BusinessActor",
  SoftwareSystem: "ApplicationComponent",
  Component: "ApplicationComponent",
  Decision: "Assessment",
  Pattern: "Grouping",
};

/** Property key that carries a bp-core class through an ArchiMate file. */
export const BP_CORE_TYPE_PROPERTY = "bp-core:type";

/** ArchiMate 3.2 relationship type (lowercase, as the ontology spells it) → bp-core property. */
export const ARCHIMATE_RELATIONSHIP_TO_BP_CORE: Readonly<Record<string, string>> = {
  composition: "composedOf",
  aggregation: "aggregates",
  assignment: "performs",
  realization: "realizes",
  serving: "serves",
  access: "accesses",
  influence: "influences",
  triggering: "triggers",
  flow: "flowsTo",
  specialization: "specializes",
  association: "relatesTo",
};

function key(t: BpCoreType): string {
  return t.realm ? `${t.cls}@${t.realm}` : t.cls;
}

const REVERSE_ELEMENTS: Record<string, string> = Object.fromEntries(
  Object.entries(ARCHIMATE_TO_BP_CORE).map(([am, bp]) => [key(bp), am])
);

const REVERSE_RELATIONSHIPS: Record<string, string> = Object.fromEntries(
  Object.entries(ARCHIMATE_RELATIONSHIP_TO_BP_CORE).map(([am, bp]) => [bp, am])
);

/** The bp-core class and realm for an ArchiMate element type, or null. */
export function bpCoreTypeFor(archimateType: string): BpCoreType | null {
  return ARCHIMATE_TO_BP_CORE[archimateType] ?? null;
}

/**
 * The ArchiMate element type for a bp-core class and realm, or null when the
 * pair is not one bp-core allows.
 *
 * A Network with no realm is a technology network, which is what the shapes
 * say absence means. A realm-qualified class given without its realm has no
 * single answer and returns null.
 */
export function archimateTypeFor(cls: string, realm?: Realm): string | null {
  const exact = REVERSE_ELEMENTS[key({ cls, realm })];
  if (exact) return exact;
  if (cls === "Network" && !realm) return "CommunicationNetwork";
  if (cls === "Agreement") return "Contract";
  // Classes that carry no realm ignore one given anyway.
  const plain = REVERSE_ELEMENTS[cls];
  if (plain) return plain;
  return BP_CORE_ONLY[cls] ?? null;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * The metamodel's element kind for an ArchiMate type: the bp-core class,
 * prefixed with its realm where it has one ("BusinessProcess", "Container").
 */
export function kindForArchimate(archimateType: string): string | null {
  const t = ARCHIMATE_TO_BP_CORE[archimateType];
  if (!t) return null;
  return t.realm ? `${cap(t.realm)}${t.cls}` : t.cls;
}

export function bpCorePropertyFor(archimateRelationship: string): string | null {
  return ARCHIMATE_RELATIONSHIP_TO_BP_CORE[archimateRelationship] ?? null;
}

export function archimateRelationshipFor(bpCoreProperty: string): string | null {
  return REVERSE_RELATIONSHIPS[bpCoreProperty] ?? null;
}

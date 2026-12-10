// GENERATED FILE — DO NOT EDIT.
//
// Produced by scripts/gen-metamodel.mjs from ontology/core/ (bp-core
// 0.1.0). To change anything here, change the ontology, its shapes or
// the overlay, and run `npm run gen:metamodel`.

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
export const LANGUAGE_VERSION = "bp-core/0.1";

export const CONVENTIONS = {
  cost: {
    term: "cost",
    propertyKey: "cost",
    label: "Cost",
    comment: "Forecast cost of a work package, as a bare number. The currency is a property of the project rather than of each element: a mixed-currency roll-up needs conversion rates and a date to convert on, which is a different feature from the one this serves. Like bp:debt it is an estimate, and rolling it up over sub-packages is arithmetic on estimates — useful for comparison, not for a budget.",
    values: null,
    defaultValue: null,
    appliesTo: ["WorkPackage"],
  },
  debt: {
    term: "debt",
    propertyKey: "debt",
    label: "Technical debt",
    comment: "A number from 0 to 1, where 0 is clean and 1 is unsustainable. Deliberately coarse and deliberately a judgement: it is an architect's assessment for sorting and colouring, not a measurement, and treating it as one would be false precision.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  endDate: {
    term: "endDate",
    propertyKey: "endDate",
    label: "End date",
    comment: "ISO 8601 date. Work packages only — see bp:startDate for why a milestone and a target state do not have one.",
    values: null,
    defaultValue: null,
    appliesTo: ["WorkPackage"],
  },
  instances: {
    term: "instances",
    propertyKey: "instances",
    label: "Instances",
    comment: "The repositories that prove a pattern. Promotion requires a second instance — one instance is a decision, not a pattern — and keeping the evidence in the data is what stops that bar quietly slipping.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  owner: {
    term: "owner",
    propertyKey: "owner",
    label: "Owner",
    comment: "The team accountable for this element. A free-text team name rather than a person: people move, and an element with a former employee's name on it is worse than one with none. bp-core can model this properly as a Role that performs the work, and a mature model should; this property is the pragmatic form for a model that has not drawn its organisation yet.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  radarMoved: {
    term: "radarMoved",
    propertyKey: "radarMoved",
    label: "Radar movement",
    comment: "Movement since the previous radar.",
    values: ["in","out","none"],
    defaultValue: "none",
    appliesTo: null,
  },
  radarRing: {
    term: "radarRing",
    propertyKey: "radarRing",
    label: "Radar ring",
    comment: "Adoption status. Presence of this property is what puts an element on the radar.",
    values: ["adopt","trial","assess","hold"],
    defaultValue: null,
    appliesTo: null,
  },
  reference: {
    term: "reference",
    propertyKey: "reference",
    label: "Reference",
    comment: "Where the detail lives: an ADR path, a Claude Code skill name, or a package. The model says what applies and why; the reference says how.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  sourceDocument: {
    term: "sourceDocument",
    propertyKey: "sourceDocument",
    label: "Source document",
    comment: "The id of the document this element was imported from. Set by intake, and what a later import of the same document matches on to decide whether an element is new, changed, or no longer present. An element without it was drawn by hand and intake will never touch it.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  sourceSection: {
    term: "sourceSection",
    propertyKey: "sourceSection",
    label: "Source section",
    comment: "The slug of the heading this element was written from. A pointer back into the document, so an element's prose can be read in the context it came from. It follows the heading text, so editing a heading changes it — which is why a change to it alone is not treated as a conflict.",
    values: null,
    defaultValue: null,
    appliesTo: null,
  },
  startDate: {
    term: "startDate",
    propertyKey: "startDate",
    label: "Start date",
    comment: "ISO 8601 date. Read by the Layer 7 Gantt. A Milestone carries this and no end date: it is a moment, not a duration. A TargetState carries neither — its date is DERIVED from the work packages that realise it, because a state is reached when the work bringing it about finishes, and storing that separately only creates something to contradict.",
    values: null,
    defaultValue: null,
    appliesTo: ["WorkPackage","Milestone"],
  },
  status: {
    term: "status",
    propertyKey: "status",
    label: "Status",
    comment: "Drives the Gantt bar style. Anything outside this list renders untagged.",
    values: ["planned","in-progress","done","at-risk","open","closed"],
    defaultValue: null,
    appliesTo: null,
  },
} as const satisfies Record<string, Convention>;

export type ConventionId = keyof typeof CONVENTIONS;

/** Element kinds that name something a team can adopt or hold. */
export const RADAR_ELIGIBLE_TYPES = ["ApplicationProcess","ApplicationService","BusinessProcess","BusinessService","Capability","Component","Container","CourseOfAction","DeploymentNode","SoftwareSystem","SystemSoftware","TechnologyProcess","TechnologyService"] as const;

/** Element kinds the roadmap Gantt places on a timeline. */
export const SCHEDULABLE_TYPES = ["Milestone","TargetState","WorkPackage"] as const;

/** Translated element labels, by element kind then language tag. */
export const ELEMENT_LABELS_I18N: Record<string, Record<string, string>> = {
  Capability: {"de":"Fähigkeit"},
  Component: {"de":"Komponente"},
  Container: {"de":"Container"},
  DeploymentNode: {"de":"Deployment-Knoten"},
  Milestone: {"de":"Meilenstein"},
  SystemSoftware: {"de":"Systemsoftware"},
  TargetState: {"de":"Zielzustand"},
  WorkPackage: {"de":"Arbeitspaket"},
};

// GENERATED FILE — DO NOT EDIT.
//
// Produced by scripts/gen-metamodel.mjs from ontology/core/ (bp-core
// 0.1.0). To change anything here, change the ontology, its shapes or
// the overlay, and run `npm run gen:metamodel`.

export interface RelationshipType {
  /** The bp-core property's local name, e.g. "realizes". */
  readonly id: string;
  readonly label: string;
  readonly comment: string;
  readonly iri: string;
}

export const RELATIONSHIPS = {
  accesses: {
    id: "accesses",
    label: "accesses",
    comment: "Behaviour or an active element reads or writes the object, which is information.",
    iri: "https://blueprinting.dlab5.net/ns#accesses",
  },
  aggregates: {
    id: "aggregates",
    label: "aggregates",
    comment: "The subject collects the object, which can also exist on its own or belong to other collections.",
    iri: "https://blueprinting.dlab5.net/ns#aggregates",
  },
  composedOf: {
    id: "composedOf",
    label: "composed of",
    comment: "The object is a part of the subject and does not exist apart from it.",
    iri: "https://blueprinting.dlab5.net/ns#composedOf",
  },
  flowsTo: {
    id: "flowsTo",
    label: "flows to",
    comment: "Something (information, goods, money) passes from the subject to the object.",
    iri: "https://blueprinting.dlab5.net/ns#flowsTo",
  },
  influences: {
    id: "influences",
    label: "influences",
    comment: "The subject pushes the object in some direction, positively or negatively, without fully determining it.",
    iri: "https://blueprinting.dlab5.net/ns#influences",
  },
  performs: {
    id: "performs",
    label: "performs",
    comment: "The subject is the active element that carries out, takes on or hosts the object: an actor takes a role, a container runs a function, a node hosts an artifact.",
    iri: "https://blueprinting.dlab5.net/ns#performs",
  },
  realizes: {
    id: "realizes",
    label: "realizes",
    comment: "The subject is a more concrete thing that makes the object real: code realises a service, a work package realises a deliverable, a deliverable realises a requirement.",
    iri: "https://blueprinting.dlab5.net/ns#realizes",
  },
  relatesTo: {
    id: "relatesTo",
    label: "relates to",
    comment: "Some unnamed relationship holds. The weakest statement the language allows, for when nothing more specific is known yet.",
    iri: "https://blueprinting.dlab5.net/ns#relatesTo",
  },
  serves: {
    id: "serves",
    label: "serves",
    comment: "The subject offers something the object uses. C4's \"uses\", read in the other direction.",
    iri: "https://blueprinting.dlab5.net/ns#serves",
  },
  specializes: {
    id: "specializes",
    label: "specializes",
    comment: "The subject is a particular kind of the object, of the same class.",
    iri: "https://blueprinting.dlab5.net/ns#specializes",
  },
  triggers: {
    id: "triggers",
    label: "triggers",
    comment: "The object starts because the subject happened or finished. Order in time, with cause.",
    iri: "https://blueprinting.dlab5.net/ns#triggers",
  },
} as const satisfies Record<string, RelationshipType>;

export type RelationshipTypeId = keyof typeof RELATIONSHIPS;

/** The single-letter codes the matrix uses. */
export const LETTER_TO_RELATIONSHIP: Record<string, RelationshipTypeId> = {
  "a": "accesses",
  "c": "composedOf",
  "f": "flowsTo",
  "g": "aggregates",
  "i": "performs",
  "n": "influences",
  "o": "relatesTo",
  "r": "realizes",
  "s": "specializes",
  "t": "triggers",
  "v": "serves"
};

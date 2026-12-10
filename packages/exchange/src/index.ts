export { fromOpenExchange, toOpenExchange } from "./oef.js";
export type { OefImportResult, OefOptions } from "./oef.js";
// The ArchiMate ↔ bp-core mapping and the migration live in core, because the
// Turtle reader needs them; re-exported here as the adapter's public face.
export {
  ARCHIMATE_TO_BP_CORE,
  ARCHIMATE_RELATIONSHIP_TO_BP_CORE,
  BP_CORE_ONLY,
  BP_CORE_TYPE_PROPERTY,
  REALM_IRI,
  archimateRelationshipFor,
  archimateTypeFor,
  bpCorePropertyFor,
  bpCoreTypeFor,
  kindForArchimate,
  BP_CORE_LANGUAGE_VERSION,
  MigrationError,
  migrateArchimateTurtle,
} from "@dlab5/blueprint-core";
export type { BpCoreType, Realm, MigrationReport, MigrationResult } from "@dlab5/blueprint-core";

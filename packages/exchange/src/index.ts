export { fromOpenExchange, toOpenExchange } from "./oef.js";
export type { OefImportResult, OefOptions } from "./oef.js";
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
} from "./archimate/bp-core-mapping.js";
export type { BpCoreType, Realm } from "./archimate/bp-core-mapping.js";
export {
  BP_CORE_LANGUAGE_VERSION,
  MigrationError,
  migrateArchimateTurtle,
} from "./archimate/migrate.js";
export type { MigrationReport, MigrationResult } from "./archimate/migrate.js";

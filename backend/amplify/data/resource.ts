import { type ClientSchema, a, defineData } from "@aws-amplify/backend";
import { modelStorageProxy } from "../functions/modelStorageProxy/resource";
import { projectAdmin } from "../functions/projectAdmin/resource";
import { projectRename } from "../functions/projectRename/resource";
import { documentStore } from "../functions/documentStore/resource";
import { documentDelete } from "../functions/documentDelete/resource";
import { apiKeyAdmin } from "../functions/apiKeyAdmin/resource";
import { portfolioGrant } from "../functions/portfolioGrant/resource";
import { portfolioStore } from "../functions/portfolioStore/resource";
import { sharedFiles } from "../functions/sharedFiles/resource";

/**
 * DynamoDB holds *metadata and structural references only*. The ArchiMate ABox
 * itself is a Turtle graph in S3 at `projects/<slug>/abox.ttl`, which is the
 * source of truth — see docs/adr/0003-turtle-in-s3-as-source-of-truth.md.
 *
 * That split is why `ttlKey`, `version` and the lock fields live on Project:
 * they are the coordination record for a file this API does not itself store.
 */
const schema = a.schema({
  /**
   * A blueprint project (a "product", in the spec's terms).
   *
   * `group` names the Cognito group that may read the project and its model,
   * conventionally `bp-<slug>`. The group is created by hand in the Cognito
   * console; nothing here creates it, so a Project row pointing at a
   * non-existent group is simply a project nobody but bp-admins can open.
   *
   * Members get read on the metadata row only. They edit the *model*, which
   * lives in S3 behind modelStorageProxy — not these fields. Creating and
   * renaming projects is an administrative act because it has to be paired
   * with a Cognito group anyway.
   */
  Project: a
    .model({
      slug: a.id().required(),
      name: a.string().required(),
      description: a.string(),
      group: a.string().required(),

      /** S3 key of the ABox, normally `projects/<slug>/abox.ttl`. */
      ttlKey: a.string().required(),

      /**
       * Monotonic counter bumped on every successful model write. Advisory
       * only — correctness comes from the S3 ETag precondition in
       * modelStorageProxy. This exists so the UI can say "you are 3 revisions
       * behind" without fetching the graph.
       */
      version: a.integer().default(0),

      /**
       * Advisory edit lock, ported from the DHC Designer pattern. Considered
       * stale after 30 minutes so a crashed browser cannot park a project
       * forever. It improves the UX of concurrent editing; it does not enforce
       * it.
       */
      lockedBy: a.string(),
      lockedAt: a.datetime(),
    })
    .identifier(["slug"])
    .authorization((allow) => [
      allow.group("bp-admins"),
      allow.groupDefinedIn("group").to(["read"]),
    ]),

  /**
   * A generated view of some slice of a project's model.
   *
   * Views are metadata, not graph: the script itself lives in S3 under
   * `projects/<slug>/views/`, and `selection` records which elements the view
   * covers so it can be regenerated when the model changes.
   */
  View: a
    .model({
      projectSlug: a.string().required(),
      name: a.string().required(),
      /** ArchiMate layer this view renders, e.g. "implementation". */
      layer: a.string().required(),
      engine: a.enum(["mermaid", "d2"]),
      /** S3 key of the generated .mmd / .d2 script. */
      scriptKey: a.string(),
      /** Element ids and layout hints. Shape is engine-specific. */
      selection: a.json(),
      /** Copied from the project so group authorization applies here too. */
      group: a.string().required(),
    })
    .secondaryIndexes((index) => [index("projectSlug")])
    .authorization((allow) => [
      allow.group("bp-admins"),
      allow.groupDefinedIn("group").to(["read"]),
    ]),

  /**
   * A source document held for the record: a report, a plan, an ADR.
   *
   * Intake reads annotated markdown into the model (ADR-0011), but the
   * document itself is evidence rather than architecture, so it is stored
   * beside the model rather than in it. The prose lives in S3; this row is the
   * index — what exists, what it is called, and crucially how far it may
   * travel.
   *
   * `classification` is the load-bearing field, and its axis is WHERE A
   * DOCUMENT MAY GO rather than how secret it is:
   *
   *                    in a bundle   safe in a public repo
   *   confidential          no              no
   *   collaboration        yes              no
   *   shared               yes             yes
   *
   * The middle tier is the one that is easy to leave out and expensive to
   * lack. Sprint notes and working documents have to travel between
   * environments with the product, and must not end up on a public GitHub
   * page — two properties that a two-valued field cannot express at once.
   *
   * **The default is confidential**, and that direction is deliberate. Sharing
   * is opt-in, so a document nobody classified stays put; the other way round,
   * one forgotten field puts commercial terms in a file destined for a public
   * repository.
   */
  Document: a
    .model({
      docId: a.id().required(),
      projectSlug: a.string().required(),
      title: a.string().required(),
      classification: a.enum(["confidential", "collaboration", "shared"]),
      /** `projects/<product>/documents/<docId>/source.md` — never rewritten. */
      sourceKey: a.string().required(),
      /** The annotated working copy, once someone has made one. */
      annotatedKey: a.string(),
      /** Of the source, so a re-upload of the same bytes is recognisable. */
      sha256: a.string(),
      bytes: a.integer(),
      uploadedAt: a.datetime(),
      /** Copied from the product so group authorization applies here too. */
      group: a.string().required(),
    })
    // Composite, so a document id is unique WITHIN a product rather than
    // across all of them. A global docId meant two products could not both
    // hold a "sprint-notes", and that copying a product into another
    // environment failed the moment a document id was already taken —
    // which is exactly what a product copy does.
    .identifier(["projectSlug", "docId"])
    // Members read the index; they do not write rows. Storing a document goes
    // through documentStore and removing one through purgeDocument, because
    // both own S3 objects that a bare row write would leave orphaned — and
    // because a read-only API key (ADR-0012) must not have a second way in.
    .authorization((allow) => [
      allow.group("bp-admins"),
      allow.groupDefinedIn("group").to(["read"]),
    ]),

  /** What modelStorageProxy hands back for both reads and writes. */
  ModelAccess: a.customType({
    /** Pre-signed GET. Absent on writes and when no model exists yet. */
    url: a.string(),
    /** Current ETag — the token a subsequent write must present. */
    etag: a.string(),
    exists: a.boolean().required(),
    key: a.string().required(),
  }),

  /**
   * Hands back a short-lived pre-signed GET for the project's abox.ttl.
   *
   * `allow.authenticated()` is not the access check. The real check is inside
   * the function, which compares the caller's Cognito groups against the
   * project's own group — see ADR-0003 for why it cannot live in
   * defineStorage.
   */
  requestModelReadUrl: a
    .mutation()
    .arguments({ projectSlug: a.string().required() })
    .returns(a.ref("ModelAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(modelStorageProxy)),

  /**
   * Writes the project's abox.ttl under an S3 precondition.
   *
   * The write goes through the function rather than a pre-signed PUT so the
   * precondition cannot be dropped or altered by the caller. Pass the `etag`
   * from the read; pass `expectAbsent` for a project's first ever save.
   * Unconditional writes are refused.
   */
  /** What provisionProject returns. Not the Project model — this is a Lambda. */
  CreatedProject: a.customType({
    slug: a.string().required(),
    name: a.string().required(),
    description: a.string(),
    group: a.string().required(),
    ttlKey: a.string().required(),
  }),

  /**
   * Creates a project row AND its Cognito group, together.
   *
   * Named `provisionProject`, not `createProject`: `a.model("Project")` already
   * generates a `createProject` mutation, and redeclaring it fails the CDK
   * assembly with "Object type extension 'Mutation' cannot redeclare field".
   * The generated one still exists and writes a bare row — this is the one to
   * call, because a row without its group is a project nobody can open.
   *
   * `allow.authenticated()` is not the access check — the bp-admins check is
   * inside the function, alongside the Cognito calls that need admin
   * permissions the browser must never hold. A project row without its group
   * is a project nobody but an administrator can open, so the two are created
   * in one place or not at all.
   */
  provisionProject: a
    .mutation()
    .arguments({
      slug: a.string().required(),
      name: a.string().required(),
      description: a.string(),
    })
    .returns(a.ref("CreatedProject"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(projectAdmin)),

  /**
   * Renames a product, and keeps its Cognito group description in step.
   *
   * The generated `updateProject` can change these same two fields, and is
   * still there. This exists because the group's description is the only thing
   * in the Cognito console that says which product an opaque `bp-p-…` group
   * belongs to (ADR-0009), and updating it needs permissions the browser must
   * never hold.
   *
   * The id is not an argument. It is the partition key; re-identifying a
   * product is an export and a reload (ADR-0010), not an update.
   */
  renameProject: a
    .mutation()
    .arguments({
      slug: a.string().required(),
      name: a.string().required(),
      description: a.string(),
    })
    .returns(a.ref("CreatedProject"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(projectRename)),

  /** What documentStore hands back for both reads and writes. */
  DocumentAccess: a.customType({
    docId: a.string().required(),
    key: a.string().required(),
    /** Pre-signed GET. Absent on writes and when the document is not there. */
    url: a.string(),
    exists: a.boolean().required(),
    classification: a.string().required(),
  }),

  /**
   * Stores a document, or its annotated working copy.
   *
   * `classification` defaults to confidential inside the function, not here:
   * an omitted argument must mean "do not share", and a default in the schema
   * would be easy to read as advisory.
   */
  saveDocument: a
    .mutation()
    .arguments({
      projectSlug: a.string().required(),
      docId: a.string().required(),
      markdown: a.string().required(),
      title: a.string(),
      classification: a.string(),
      kind: a.string(),
    })
    .returns(a.ref("DocumentAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(documentStore)),

  requestDocumentReadUrl: a
    .mutation()
    .arguments({
      projectSlug: a.string().required(),
      docId: a.string().required(),
      kind: a.string(),
    })
    .returns(a.ref("DocumentAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(documentStore)),

  /**
   * Removes a document: its S3 objects AND its row, together.
   *
   * Named `purgeDocument`, not `deleteDocument`, for the same reason
   * `provisionProject` is not `createProject`: `a.model("Document")` already
   * generates a `deleteDocument`, and redeclaring it fails the CDK assembly
   * with "Object type extension 'Mutation' cannot redeclare field". The
   * generated one still exists and removes the row only — leaving the markdown
   * orphaned in the bucket — so this is the one to call.
   *
   * Its own function, not a branch in documentStore: the arguments are the
   * same as requestDocumentReadUrl's, and AppSync does not populate
   * `event.info.fieldName` for these handlers. It also holds s3:DeleteObject
   * and not s3:PutObject, which documentStore has the reverse of.
   */
  purgeDocument: a
    .mutation()
    .arguments({
      projectSlug: a.string().required(),
      docId: a.string().required(),
    })
    .returns(a.boolean())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(documentDelete)),

  /**
   * A product's shared working files: the project-docs store (ADR-0013),
   * which claude.ai and Claude Code write through its MCP server. Read-only
   * here, under the same group check as the product's own documents.
   */
  SharedFile: a.customType({
    /** Relative to the product, e.g. `le-bosc/ontology/perma-core.ttl`. */
    path: a.string().required(),
    size: a.integer().required(),
    lastModified: a.string().required(),
  }),

  /** `available` is false where this environment has no project-docs stack. */
  SharedFileList: a.customType({
    available: a.boolean().required(),
    files: a.ref("SharedFile").array().required(),
    truncated: a.boolean().required(),
  }),

  SharedFileContent: a.customType({
    path: a.string().required(),
    content: a.string().required(),
    size: a.integer().required(),
    lastModified: a.string().required(),
  }),

  listSharedFiles: a
    .mutation()
    .arguments({ projectSlug: a.string().required() })
    .returns(a.ref("SharedFileList"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(sharedFiles)),

  /** Same function as listSharedFiles, told apart by `path`. */
  readSharedFile: a
    .mutation()
    .arguments({
      projectSlug: a.string().required(),
      path: a.string().required(),
    })
    .returns(a.ref("SharedFileContent"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(sharedFiles)),

  /**
   * One API key, as its owner may see it — which never includes the key.
   *
   * `secret` is populated exactly once, by createApiKey, and is the only time
   * the key exists anywhere but in the caller's hands. Nothing can ask for it
   * again, because only its hash was stored.
   */
  ApiKeyView: a.customType({
    keyId: a.string().required(),
    name: a.string().required(),
    scope: a.string().required(),
    createdAt: a.string().required(),
    expiresAt: a.string().required(),
    lastUsedAt: a.string(),
    revokedAt: a.string(),
    /** "read" or "write" when the management team granted it, else absent. */
    portfolioAccess: a.string(),
    secret: a.string(),
  }),

  /**
   * Mints a key. Read-only unless `scope: "write"` is asked for.
   *
   * Not a model, so there is no generated CRUD over a row holding a key hash.
   * All three of these share one function, dispatched on their arguments —
   * create has a name, revoke has a keyId, list has neither — because AppSync
   * does not populate `event.info.fieldName` for these handlers.
   */
  createApiKey: a
    .mutation()
    .arguments({
      name: a.string().required(),
      scope: a.string(),
      days: a.integer(),
    })
    .returns(a.ref("ApiKeyView").array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(apiKeyAdmin)),

  listApiKeys: a
    .mutation()
    .arguments({})
    .returns(a.ref("ApiKeyView").array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(apiKeyAdmin)),

  revokeApiKey: a
    .mutation()
    .arguments({ keyId: a.string().required() })
    .returns(a.ref("ApiKeyView").array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(apiKeyAdmin)),

  saveModel: a
    .mutation()
    .arguments({
      projectSlug: a.string().required(),
      turtle: a.string().required(),
      etag: a.string(),
      expectAbsent: a.boolean(),
    })
    .returns(a.ref("ModelAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(modelStorageProxy)),

  /* -- the portfolio graph (ADR-0017) ------------------------------------- */

  PortfolioAccess: a.customType({
    /** Pre-signed GET, valid for a minute. Only on reads. */
    url: a.string(),
    etag: a.string(),
    exists: a.boolean().required(),
    /** Rules that were not broken but are worth a look. Only on writes. */
    warnings: a.string().array(),
  }),

  /**
   * The outcome tree across all products. `allow.authenticated()` is not the
   * access check: the function admits the management team, and an agent only
   * if it presents a key they granted.
   */
  requestPortfolioReadUrl: a
    .mutation()
    .arguments({ agentKey: a.string() })
    .returns(a.ref("PortfolioAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(portfolioStore)),

  /** Refuses a graph that breaks a rule, whoever sends it. */
  savePortfolio: a
    .mutation()
    .arguments({
      turtle: a.string().required(),
      etag: a.string(),
      expectAbsent: a.boolean(),
      agentKey: a.string(),
    })
    .returns(a.ref("PortfolioAccess"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(portfolioStore)),

  PortfolioGrant: a.customType({
    keyId: a.string().required(),
    /** The name its owner gave the key: which agent this is. */
    name: a.string().required(),
    access: a.string().required(),
  }),

  /** `access` is read, write or none. Management team only, never a key. */
  grantPortfolioAccess: a
    .mutation()
    .arguments({ keyId: a.string().required(), access: a.string().required() })
    .returns(a.ref("PortfolioGrant"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(portfolioGrant)),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    // No guest, no API key: the spec puts the whole platform behind Cognito
    // and the landing page is the sign-in page.
    defaultAuthorizationMode: "userPool",
  },
});

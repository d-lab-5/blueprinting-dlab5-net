# CLAUDE.md — D-LAB-5 Blueprinting Platform

Guidance for Claude Code working in this repository.

## What this is

`blueprinting.dlab5.net` — engineering governance and architecture planning
over a **bp-core semantic model** (ADR-0016; ArchiMate 3.2 until then, and
still the exchange format with Archi). Three dimensions of one blueprint:

- **Technology Radar** — the *state*: what is adopted, trialled, assessed, held.
- **Architecture diagrams** — the *structure*: how services actually interact.
- **Tactical roadmaps** — the *schedule*: when the blocks reach production.

The platform is being built starting from the change layer (work packages,
deliverables, milestones, target states; ArchiMate's Layer 7) so that **the first blueprint stored in the platform is the plan for
building the platform**. `packages/core/src/seed/platform-roadmap.ttl` is that
model. Keep it current — it is documentation and test fixture at once.

> **This repository is public.** Read `SECURITY.md` before committing anything.
> Never commit `amplify_outputs.json`, AWS account IDs or ARNs, `.env` files, or
> real names, emails and hostnames in seed models.

## Layout

```
backend/          Amplify Gen 2 backend. NOT an npm workspace — see ADR-0001.
packages/metamodel/  bp-core as TypeScript. Generated from ontology/core; ADR-0004, ADR-0016.
packages/core/    ABox model, Turtle I/O, validation. Pure TS, no React, no AWS.
packages/site/    The Gatsby 5 app (@dlab5/blueprint-site).
ontology/core/    bp-core: the platform's own language and its SHACL shapes. ADR-0016.
ontology/operating-model/  The core: outcomes, accountability, limits. Enforced by
                  the portfolioStore function; no page yet. ADR-0017; METHOD.md says how an ontology is built.
ontology/         Pinned Apache-2.0 copy of the ArchiMate OWL/SHACL ontology,
                  now used only by the ArchiMate adapter and verify:bp-core.
docs/adr/         Architecture Decision Records. Read these first.
docs/audits/      Security audit reports, YYYY-MM-DD-audit.md.
mcp/project-docs/ Remote MCP document store (Python, SAM). Own stack; ADR-0013.
```

Planned packages, added when their work package starts, not scaffolded empty:
`react`, `exchange` (Archi Open Exchange XML), `blockly`, `mcp`.

## Commands

```bash
npm ci && npm --prefix backend install   # backend: install, never ci — amplify.yml says why
npm --prefix backend run sandbox:once   # deploy a personal AWS sandbox + sync outputs
npm run backend:sync-outputs        # copies amplify_outputs.json into the site
npm run dev:web                     # http://localhost:8000
npm run build                       # must pass with NO amplify_outputs.json
npm run backend:typecheck
npm test                            # metamodel assertions

npm run gen:metamodel               # regenerate from ontology/core/ and the overlay
npm run verify:bp-core              # shapes vs committed models, the ArchiMate matrix and the generated one
npm run verify:operating-model       # the core ontology: rules, wrong examples, ten questions
npm run gen:portfolio-rules          # copy those rules into the save function; after any change
npm run verify:portfolio-rules       # the save function agrees with pySHACL, offline
npm run verify:portfolio             # access and refusals, live; personal sandbox ONLY
npm run migrate:bp-core -- --bundle <dir> [--dry-run]   # ArchiMate 3.2 bundle → bp-core

BP_USER=… BP_PASSWORD=… npm run verify:auth          # ADR-0002 invariants, live
BP_USER=… BP_PASSWORD=… npm run verify:model-store   # ADR-0003 invariants, live
BP_USER=… BP_PASSWORD=… npm run seed                 # the platform's own roadmap
BP_USER=… BP_PASSWORD=… npm run export -- --project <slug> [--format ttl|oef]

npm run verify:archi                # round-trip through Archi itself

npm run gen:sap-landscape           # regenerate docs/knowledge/sap-landscape.ttl
scripts/sync-sap-skills.sh          # refresh the vendored SAP skills
scripts/setup-sap-diagrams.sh       # the draw.io toolchain, at a pinned commit
npm run verify:sap-diagrams         # the toolchain end to end; renders if draw.io is installed
npm run gen:skills-catalog          # regenerate docs/skills-catalog.md
npm run gen:platform-model          # model this workstation and the pipeline (not committed)
npm run check:gpl                   # dependency licences, before any relicensing

BP_USER=… BP_PASSWORD=… npm run bundle:export -- --product <id> --out <dir>
BP_USER=… BP_PASSWORD=… npm run bundle:import -- --in <dir> [--reid] [--dry-run]
BP_USER=… BP_PASSWORD=… npm run verify:bundle   # the whole round trip, live
BP_USER=… BP_PASSWORD=… npm run verify:documents # the document store, live
BP_USER=… BP_PASSWORD=… npm run verify:api-keys  # scopes and refusals, live

(cd mcp/project-docs && .venv/bin/python -m pytest -q tests)   # project-docs store
(cd mcp/project-docs && sam build && sam deploy)               # see its README

npm run build:mcp-hosted            # bundle the hosted MCP server (packages/mcp/hosted)
BP_USER=… BP_PASSWORD=… npm run verify:mcp-hosted  # hosted MCP over HTTP, scratch keys
BP_USER=… BP_PASSWORD=… node scripts/merge-models.mjs --into <id> --from a.ttl [--dry-run]

npm run setup:python                # once: a venv for the MCP client check
npm run verify:mcp-client           # drives the MCP server over stdio, from Python
```

The MCP server takes `BP_USER`/`BP_PASSWORD`, or **`BP_REFRESH_TOKEN`** for a
server running where nobody can type a password. The refresh token carries the
user's own identity and groups, so every authorization check downstream behaves
exactly as it does in the app — but it IS the account for thirty days, not a
scoped key. Revoke it with Cognito's `RevokeToken`; signing out of the app
revokes it too, which is worth knowing in both directions.

**The modelling language is bp-core** (ADR-0016): C4-style terms typed with
gUFO, PROV-O, SKOS and DCAT, in `ontology/core/`, with SHACL shapes in place of
the Appendix B matrix. The metamodel is generated from the ontology and the
shapes; `gen-metamodel` evaluates the shapes itself so the app needs no SHACL
engine, and `verify:bp-core` proves that evaluation agrees with pySHACL on
every cell. ArchiMate lives only in the mapping, `packages/core/src/archimate/`,
used by the Open Exchange adapter and by the reader: **a legacy ArchiMate
Turtle file is migrated as it is read**, so a live product keeps working before
it is migrated and is written back as bp-core on its next save. An element kind
is a class plus, for behaviour and some structure, a realm: `BusinessProcess`
is `bp:Process` with `bp:realm` business. The MCP tools that describe the
language are `metamodel_*`; the package names (`@dlab5/archimate-*`) and the
server name `archimate` are unchanged for now, because MCP clients register by
that name.
Write bp-core definitions yourself; never copy ArchiMate specification text.
The shapes carry no `rdfs:domain`/`rdfs:range` on relationships on purpose:
under RDFS inference a range types a wrong object instead of refusing it.

`verify:mcp-client` is the only thing that exercises the MCP **protocol**.
Everything else calls `tool.run(args)` directly, which skips the stdio framing,
the registration and the zod-to-JSON-Schema conversion. It is Python against
the official SDK deliberately: a second implementation in another language
cannot share our misunderstandings. Without credentials it verifies the
degraded, metamodel-only path, which is a feature rather than a lesser run.

`verify:archi` drives a real Archi installation: it imports our Open Exchange
export, re-exports it, and compares. Schema validity says a document matches
the XSD; it does not say Archi will open it or that anything survives. Install
Archi from archimatetool.com — a user-local unpack under `~/opt/Archi` is
enough — and the check skips cleanly when it is absent.

A **product transfer bundle** is how a product moves between environments and
how structural changes are made: export, transform the files, reload. Four
files — `MANIFEST.json`, `product.json`, `model.ttl`, `model.xml` — with the
Turtle authoritative and the XML re-derived and compared on import. `--reid`
mints a fresh id, which is how a re-identification happens; DynamoDB cannot
update a primary key, so there is no in-place path. ADR-0010.

`verify:bundle` exports a real product, imports it under a minted id, exports
THAT, and compares the Turtle byte for byte. Going back out through S3 is the
point: an exporter and an importer that agree with each other prove nothing.
It creates and deletes a scratch product and its Cognito group.

**This repository is GPL-3.0-or-later.** It was MIT until the SAP skills were
brought in: they are GPL-3.0, which cannot be included in an MIT work, and the
licence changed rather than the skills being kept out. `NOTICE` lists every
source. All 1329 dependencies were checked for GPL compatibility first.

The forty SAP skills live in `.claude/skills/` and are committed, each keeping
its own front matter; `scripts/sync-sap-skills.sh` refreshes them.
`docs/knowledge/sap-landscape.ttl` was written *from* them rather than copied
out of them — which SAP products exist is fact, and each element cites the
skill it was learned from. The draw.io skill is MIT plus Apache-2.0 and is
fetched rather than vendored: 20 MB is too much to commit, and `vendor/NOTICE`
records the terms.

`verify:sap-diagrams` covers the toolchain in three layers: the description
written from a model is unit-tested in `packages/mcp`; the scaffolder,
validator and scorer are exercised for real; and the diagram is rendered to PNG
**only if draw.io desktop is installed**, skipping with an explanation when it
is not — as `verify:archi` does for Archi. That third layer is the one that
decides whether a diagram is any good, and no assertion can stand in for it.

The diagram tools **scaffold, check and score; they do not finish a diagram**.
An unedited scaffold is a byte-for-byte copy of an SAP reference template and
scores 100/100 against it for that reason, so the tools say so outright rather
than leave a perfect score to be misread.

An **API key** is a Cognito credential, not an API-level one: it authenticates
through custom auth and yields an ordinary session carrying its owner's groups,
minus `bp-admins`. So every authorization rule downstream is untouched, and a
key can never do something its owner could not. Read-only is the default and is
enforced in three places — the app client the key authenticated against, the
`bp:scope` claim the five writing Lambdas check, and the group strip that closes
the generated-mutation route. ADR-0012.

**Never pass an app client id to a function as an environment variable.** The
clients live in the auth stack, which already references the trigger functions,
so the reference closes a CloudFormation cycle — ADR-0006, and it cost a build.
`preTokenGeneration` resolves them by name at runtime instead.

A product also holds **documents** — reports, plans, decision records — beside
its model. They are evidence about an architecture rather than part of one, so
they live in S3 under `projects/<id>/documents/` with a `Document` row as the
index. `classification` decides how far one travels: `shared` goes with the
model, `confidential` never leaves in an export and comes out only as a local
download. **Unclassified means confidential** — sharing is a decision someone
makes. A document whose text matches a credential shape is refused outright,
and a stored source is never rewritten.

`verify:documents` proves those four promises against a real backend, because
each of them is something the UI claims and only the Lambda can keep.

`verify:model-store` creates a scratch project, proves the authorization
boundary and the ETag conflict against real AWS, then deletes it. Both live
checks target whatever `backend/amplify_outputs.json` points at — for the
deployed branch, regenerate it first with
`cd backend && npx ampx generate outputs --app-id <id> --branch stage`.

`verify:auth` drives the real `aws-amplify/auth` client through the same
sequence `AuthGate` uses — `signIn`, the new-password challenge,
`confirmSignIn`, `fetchAuthSession`, `cognito:groups` — against whatever
backend `backend/amplify_outputs.json` points at. Add `--new-password '…'` for
an account still in `FORCE_CHANGE_PASSWORD`. Run it after any change to
`auth/resource.ts`, `backend.ts` or `AuthGate.tsx`.

Regeneration must be a no-op on a clean tree:

```bash
npm run gen:metamodel && git diff --exit-code packages/metamodel/src/generated
```

## Non-obvious constraints

These are things that will bite. Each is load-bearing and has cost someone time.

1. **`backend/` must not become an npm workspace.** Gatsby needs graphql 16 and
   the Amplify data construct needs graphql 15; one hoisted tree cannot satisfy
   both. ADR-0001.
2. **`graphql: ^16` is a direct dependency of `packages/site` on purpose.**
   `aws-amplify` v6 drags in graphql 15 transitively. Whichever npm hoists to
   the root is what `graphql-compose` resolves, and if 15 wins, `gatsby build`
   dies in `buildSchema` with *"Cannot create as TypeComposer …
   GraphQLScalarType(Date)"*. Naming it makes 16 win deterministically. Do not
   "clean up" that dependency.
3. **`AuthGate` is mounted in `gatsby-ssr` as well as `gatsby-browser`**, via
   one shared `src/wrap-page-element.tsx`. Leaving it out of SSR breaks the
   build, because page components call `useSession()` and Gatsby would render
   them directly. The gate short-circuits on `typeof window === "undefined"`.
   ADR-0002.
4. **Amplify is configured in `gatsby-browser` only, never in `gatsby-ssr`.**
   `src/lib/amplify.ts` uses `require`, not `import … with { type: "json" }`,
   which Gatsby's Babel pipeline rejects. The missing-file warning during a
   build with no outputs is expected and handled.
5. **The build must succeed without `amplify_outputs.json`.** A frontend-only
   rebuild has no backend phase. `amplify.yml` tolerates the copy failing.
6. **Per-project Cognito groups are `bp-<slug>`, created by hand.** They cannot
   be declared in `defineAuth` (a deploy per project) and cannot be referenced
   from `defineStorage` (rules are static at deploy time). That is exactly why
   S3 goes through a proxy Lambda. ADR-0002, ADR-0003.
7. **Adding a user to a group does not change their existing tokens.** Call
   `fetchAuthSession({ forceRefresh: true })` after a group change.
8. **The ABox is Turtle in S3, not DynamoDB rows.** DynamoDB holds the `Project`
   pointer row and `View` metadata only. Writes are whole-file, so they carry an
   S3 `If-Match` ETag precondition — that, not the advisory lock, is the
   correctness mechanism. ADR-0003.
9. **`GATSBY_`-prefixed environment variables are public.** They are inlined
   into the bundle.
10. **Local dev needs raised inotify limits.** Gatsby exhausts the default and
    dies with `ENOSPC: System limit for number of file watchers reached`;
    `sudo sysctl -w fs.inotify.max_user_watches=524288 fs.inotify.max_user_instances=1024`.
    Amplify's build container is unaffected.
11. **`packages/metamodel/src/generated/` is committed, and is generated.** Never
    hand-edit it, and never hard-code an element type, layer or relationship
    rule anywhere else — that module is the only place the modelling
    language enters the codebase. ADR-0004, ADR-0016.
12. **Client-only routes need an Amplify Hosting rewrite, which lives outside
    this repo.** `/p/*` is a `matchPath` route, so no file exists at
    `/p/<slug>/`. The catch-all rule serves the right HTML but returns 404,
    which needs an explicit 200 rewrite *ahead* of it — order matters:

    ```
    /p/<*>  ->  /p/index.html   200
    /<*>    ->  /index.html     404-200
    ```

    Adding another client-only route means adding another rule. There is no
    file in the repository that captures this; it is app configuration, set
    with `aws amplify update-app --custom-rules`.
13. **The Amplify client in `packages/site` is deliberately untyped.**
    Importing `Schema` from `backend/amplify/data/resource` would pull
    `@aws-amplify/backend` — and graphql 15 — into the site's TypeScript
    program, undoing constraint 1. The result shapes in `src/lib/data.ts` are
    hand-written for that reason and must be kept in step with
    `data/resource.ts` by hand. Check with:
    `npx tsc --noEmit -p packages/site/tsconfig.json --listFiles | grep -c '@aws-amplify/backend/'` — must be 0.
14. **A change to `global.css` needs a clean build to appear.** `npm run build`
    reuses the cached stylesheet and emits the *identical* content hash, so the
    page renders with the old CSS and the edit looks like it did nothing. This
    has cost time twice. Before building after a stylesheet change:

    ```bash
    rm -rf packages/site/.cache packages/site/public && npm run build
    ```

    Confirm the change actually shipped rather than trusting the build:
    `grep -ro "bp-your-class{[^}]*}" packages/site/public/*.css`. More than one
    `styles.*.css` in `public/` is the symptom.
15. **Deploy a reader before the writer that needs it.** `parseAbox` refuses a
    file it cannot read in full. It used to return an empty model, and
    the next save would have replaced the real one with it, with a matching
    ETag. The site and the hosted MCP server deploy separately, so a change to
    the stored format goes to both as a reader first, then as a writer.

**`mcp/project-docs/` is a second, separate document store**, for working
files shared between claude.ai and Claude Code: Python, its own SAM stack,
reachable over HTTPS with a bearer key. A space is a product id, read from the
Project table, which is never written. It is not an npm workspace and not part
of the Amplify app. `samconfig.toml` is gitignored because it carries the Web
Adapter layer ARN and the table name. The MCP Python SDK there is **v2**:
`MCPServer`, not `FastMCP`. The app shows a product's shared files read-only
on its Documents page through the `sharedFiles` function, which finds the
bucket via the `/project-docs-mcp/bucket-name` SSM parameter at runtime.
ADR-0013.

**The blueprint MCP is also hosted** (`packages/mcp/hosted`, SAM stack
`blueprint-mcp`), for claude.ai and any client that would rather hold a URL and
a key. Each request's `Authorization: Bearer bp_…` becomes its owner's Cognito
session, and every call goes to AppSync with that token: per request, never per
process. `src/data.ts` must stay free of Amplify for that reason. ADR-0014.

**Merge model files with `merge-models`, never `seed --merge`.** Model files
number relationships `r1…rN`; `seed --merge` matches by id and drops them.

## Before pushing

`.claude/skills/dlab5-git-push/SKILL.md` is the gate: which checks to run for
what changed, the documentation each kind of change obliges you to update, the
secret sweep a public repository needs, and the cleanup audit a live check
needs. It runs **on push, not on every commit** — the checks are slow and some
are live, and making commits expensive is how commits stop being made.

**`main` refuses a direct push.** A ruleset with no bypass allows only a pull
request, merged as a merge commit; `stage` refuses force pushes and deletion.
The same rulesets are on every public repository that deploys. ADR-0015.

`docs/skills-catalog.md` lists every skill; regenerate it rather than editing.
Skills for every D-LAB-5 repository are not copied here: `.claude/settings.json`
enables them as plugins from the d-lab-5 catalogue (d-lab-5/agent-skills), and
this repository's own, `dlab5-cloud-edge-blueprint`, lives in `plugin/`.

## House conventions

- **TypeScript**, npm workspaces, Node 22 (`.nvmrc`).
- Package split follows `d-lab-5/gatsby-techradar`: a pure-TS `core` with no
  React, a presentational `react`, a thin `site`.
- Plain CSS with custom-property tokens in `packages/site/src/styles/tokens.css`.
  No Tailwind, no CSS-in-JS. **The ArchiMate layer colours are not free
  choices** — they are the standard pastels Archi uses, so a Blockly block, a
  D2 node and a legend swatch all agree with what a reader sees in Archi.
- One shell component. The DHC Portal ended up with two and the seam still shows.
- **A product's id is minted, never derived from its name.** `p-` plus ten
  characters, from `mintProductId()`. Names change; ids cannot, because the id
  is the DynamoDB partition key, the Cognito group and the S3 prefix are
  computed from it, and every IRI in the model embeds it. **Never show an id
  where a name belongs** — `verify:ui` asserts no product page renders its own
  id as text. The settings panel is the one exception, and it is asserted too,
  so that the first assertion cannot pass by the panel failing to render.
  ADR-0009.
- **A blueprint belongs to a *Product*, and the code calls it a `Project`.**
  The interface says Product everywhere a person reads it; the schema, the
  GraphQL API, the MCP tool names, the `/p/<slug>/` route and the `bp-<slug>`
  Cognito groups all still say project. That split is deliberate — renaming
  the data model would be a migration across six live groups and every stored
  row, for a word. Do not "fix" one side to match the other without doing all
  of it.
- Record decisions as ADRs in `docs/adr/`, numbered, with the *consequences*
  section actually filled in.
- Commits: see the `git-commit` skill. `stage` is the integration branch; `main`
  is only updated by a promotion PR.

## Related repos worth reading before inventing something

| Repo | Why |
|---|---|
| `~/D-LAB-5/atmanyoga-fullstack` | The topology this repo copies: workspace + non-workspace backend, `amplify.yml`, SSR-safe Amplify config, Cognito sign-in with the new-password challenge. |
| `d-lab-5/gatsby-techradar` (GitHub) | The package split, and the Tech Radar itself for WP9. |
| `~/digitalhomeCloud/digitalhome-cloud-darkfactory` | `repos/core/amplify/` for Gen 2 patterns and the storage-proxy Lambda; `repos/core/blockly/` and `repos/designer/src/blockly/` for the Blockly-as-ontology-editor patterns; `repos/modeler/src/utils/blocklyGenerator.js` for generating blocks from a T-Box. Skills: `dhc-amplify-gen2`, `dhc-security-audit`. |
| `AlbertoDMendoza/archimate_ontology` | Apache-2.0. `ontology/archimate.ttl` and `derivation/relationships.xml` — the machine-readable ArchiMate 3.2 relationship matrix the metamodel is generated from. |

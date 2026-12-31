# ADR-0017 — The operating model is the core, and only management sees all of it

- Status: accepted for the two decisions below; the ontology is still open
- Date: 2026-12-31
- Amends: ADR-0016 (bp-core becomes the architecture module)

## Context

Blueprinting is to orchestrate the work on every D-LAB-5 product. Its graph
describes how software and plans are built (bp-core, ADR-0016). It does not say
which outcome the work serves, who is accountable, or what a team of agents
may do alone.

That knowledge spans products, while storage and access are per product: one
Turtle file, one Cognito group (ADR-0002, ADR-0003). A graph over all products
shows objectives, gaps and limits that members of one product should not see by
default. So it needs an access rule of its own, decided before anything is
stored.

## Decision

**1. The operating model is the core.** The outcome tree, the outcome loop,
teams and control form the core of the graph. bp-core is the architecture
module and may point to the core; the core never depends on bp-core or
ArchiMate. ArchiMate and diagrams are views, generated from the graph.

**2. Only the management team may see the whole outcome tree.**

- The portfolio graph has its own access group, `portfolio-managers`, separate
  from every product group. The name does not start with `bp-`, because
  `bp-<slug>` is what creating a product makes, and no product may ever create
  or match this group.
- The platform owner is its first member.
- Being in a product group, or in all of them, gives no access to it.
- An agent has no access unless the management team grants it. The grant names
  the agent, and whether it may read or also write.

## Consequences

**`bp-admins` must not open the portfolio graph.** Today that group passes
every product check in `modelStorageProxy` and in `shared/product-access.ts`,
and the storage rules give it `projects/*` directly. The portfolio graph
therefore needs its own check without that exception, and its own storage
prefix outside `projects/`. An administrator who should see it joins the group.

**An API key must not inherit this access.** A key carries its owner's groups
minus `bp-admins` (ADR-0012), so a manager's key would open the portfolio graph
to whatever agent holds it, with nobody having granted anything.
`preTokenGeneration` must remove `portfolio-managers` from key sessions too,
and add access back only for a key with a recorded grant.

**An agent signed in as a person cannot be told apart.** An MCP server started
with a manager's password or refresh token gets the same `web` scope as the
site. Until such sessions can be distinguished, the MCP servers must refuse the
portfolio graph unless they run on a granted key. That is a rule in our client,
not a boundary, and it needs a real answer before real content is stored.

**Product pages must not leak the tree.** A product graph may point to a value
stream by IRI. Its members see that IRI, so it must be opaque (ADR-0009), and
names from the portfolio graph are shown only to its group.

**Whoever administers the AWS account can still read the bucket.** This
decision governs the application, not the account.

**Proof, not intention.** Storage is done when a live check shows all of these
refused: a product member, a `bp-admins` member outside the group, and a
manager's key without a grant. It must also show a granted key passing, and
failing again once the grant is removed.

## Still open

- The ontology, its shapes and the example data, with the alternatives that
  were rejected. They complete this ADR.
- Where a grant is recorded, and whether it expires.
- Whether product members see their own branch of the tree. Until that is
  decided, they see none of it.

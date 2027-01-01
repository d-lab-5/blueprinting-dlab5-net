# ADR-0017 — The operating model is the core, and only management sees all of it

- Status: decisions 1 and 2 accepted; decisions 3 to 5 proposed, awaiting the owner
- Date: 2026-12-31, extended 2027-01-01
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

**3. Blueprinting is the method and the structure for building ontologies and
graphs. Domains are independent.** A domain keeps its own ontology, graph,
releases and approvals, and works without Blueprinting. Blueprinting registers
the outcome it serves, its accountable person, the ontology version in use, the
result of each step of the method, and a link. It may release with a failed
step; the failure stays visible. The core names no domain, so a new one needs
no change to it.

**4. Public terms are used directly where they fit exactly; our own only fill
gaps.** PROV-O for people, software agents, decisions' time and evidence; ORG
for teams, memberships and roles; DCAT for ontology versions; SKOS for lists.
The `om:` namespace holds the rest. Nothing is imported at run time: a check
compares every public term with the names its vocabulary publishes. bp-core
wrapped public terms in classes of its own; the core does not.

**5. The ontology is `ontology/operating-model/`.** It has its own shapes file,
because the metamodel generator reads bp-core's shapes in one fixed form. It is
accepted by ten questions with expected answers, and by wrong examples, at
least one for every rule. `npm run verify:operating-model` runs them all.

## Alternatives rejected

- **Extend bp-core.** It divides the world into structure, behaviour and
  motivation, which describes software. Accountability and limits would become
  more element types in a diagram language, and the core would depend on a
  module that is meant to be replaceable.
- **Stay with ArchiMate.** It has no software agent, limit, measurement over
  time or approval, and it was left for good reasons in ADR-0016.
- **Import the public vocabularies whole.** Their domain and range statements
  would relabel wrong data instead of refusing it, and their changes would
  become ours.
- **One shared ontology for all domains.** Every change would need everyone's
  agreement, and the domains already have vocabularies of their own.
- **Store the kind of a team, and its gaps.** Both follow from other facts, and
  a stored copy can contradict them.

Left out because no question needs them yet: products as a separate term,
inputs of a loop, costs, and proposals.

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

**The save function needs the rules in a language it can run.** They are SHACL,
checked with Python; the save function is TypeScript. Only one rule needs
SPARQL, to keep that choice open. Whatever enforces them must refuse the same
wrong examples for the same reasons, so those files are the contract.

**A type is required.** Rules are chosen by type, so something without a known
type would escape them all. Anything described with core terms must have exactly
one known type. New types therefore need a new version of the rules.

**A number can still be a bad measure.** The author says whether a key result
measures an outcome or only output. The graph can warn about the second, not
detect a wrong claim.

**bp-core cannot point to the tree yet.** Linking an architecture model to a
value stream needs a term in bp-core, and a reader for it first.

## Still open

- Approval of decisions 3 to 5 and of the ontology itself.
- The licence of the new ontology. Until decided it is GPL-3.0-or-later like
  the repository; bp-core is CC-BY-4.0.
- Where a grant is recorded, and whether it expires.
- Whether product members see their own branch of the tree. Until that is
  decided, they see none of it.

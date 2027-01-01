# ADR-0017 — The operating model is the core, and only management sees all of it

- Status: accepted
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
licensed CC-BY-4.0 like bp-core, so a domain can use it freely. It is
accepted by ten questions with expected answers, and by wrong examples, at
least one for every rule. `npm run verify:operating-model` runs them all.

**6. Storage checks the person and the content.** The graph is one Turtle file,
`portfolio/operating-model.ttl`, reached only through the `portfolioStore`
function. A save is refused unless it passes every rule, whoever sends it, and
carries an ETag as a product model does. The function runs the same SHACL
files, copied in by `npm run gen:portfolio-rules`, in a JavaScript engine.

**7. A grant to an agent sits on its API key.** A member of the management
team, signed in, sets read, write or none with `grantPortfolioAccess`. The
grant names the agent, because a key has a name, and ends with the key, at the
latest after a year. The agent presents its key with each call and the grant is
looked up each time, so taking it back works at once rather than when a token
expires. Any person's key can be granted access; a read-only key stays
read-only.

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
- **Put the grant into the sign-in token.** It would outlive its removal by up
  to an hour, and the trigger that writes tokens does not know which key was
  used.
- **Rewrite the rules in TypeScript.** Two versions of the same rules would drift.
- **An engine with SPARQL.** It brought 400 packages for a single rule, which
  plain SHACL can also express.

Left out because no question needs them yet: products as a separate term,
inputs of a loop, costs, and proposals.

## Consequences

**`bp-admins` must not open the portfolio graph.** That group passes
every product check in `modelStorageProxy` and in `shared/product-access.ts`,
and the storage rules give it `projects/*` directly. The portfolio graph
therefore has its own check without that exception, and its own storage
prefix outside `projects/`. An administrator who should see it joins the group.

**An API key does not inherit this access.** A key carries its owner's groups
minus `bp-admins` (ADR-0012), so a manager's key would open the portfolio graph
to whatever agent holds it, with nobody having granted anything.
`preTokenGeneration` therefore removes `portfolio-managers` from key sessions
too.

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

**Proof, not intention.** `npm run verify:portfolio` shows in a sandbox that a
product member, a `bp-admins` member and a manager's key without a grant are
refused, that a granted key passes and fails again once the grant is removed,
and that every wrong example is refused by the API itself.

**Two engines read one set of rules.** pySHACL decides what is right;
`npm run verify:portfolio-rules` proves that the engine in the function refuses
the same wrong examples for the same reasons. A new kind of shape can be
understood by one and not the other, so a new rule is not done until both
agree. One rule is not a shape, and exists in both places: undefined `om:`
terms are refused.

**Only the management team's group opens the graph, and no function can add
someone to it.** People are added by hand. Whoever may administer the user pool
can therefore add themselves, as with the bucket above.

**The key travels in the request.** Presenting it per call means it appears in
the arguments of a GraphQL request. Field-level logging of AppSync must stay
off, or keys would be written to a log.

**No MCP server offers the graph yet.** A server signed in as a manager with a
password cannot be told from that person, so a tool for it must require a key.

**A type is required.** Rules are chosen by type, so something without a known
type would escape them all. Anything described with core terms must have exactly
one known type. New types therefore need a new version of the rules.

**A number can still be a bad measure.** The author says whether a key result
measures an outcome or only output. The graph can warn about the second, not
detect a wrong claim.

**bp-core cannot point to the tree yet.** Linking an architecture model to a
value stream needs a term in bp-core, and a reader for it first.

## Still open

- Whether product members see their own branch of the tree. Until that is
  decided, they see none of it.

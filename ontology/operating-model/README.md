# The operating model

The core of Blueprinting's graph (ADR-0017): which outcome work serves, who
answers for it, what a team may do alone, and how far each ontology has come.

| File | What it is |
|---|---|
| `operating-model.ttl` | The terms we had to define ourselves, prefix `om:`. |
| `operating-model-shapes.ttl` | What a graph may say, as SHACL. One message per rule. |
| `questions/*.rq` | The ten questions the graph must answer, as SPARQL. `TODAY` is replaced by a date. |
| `example/garden-network.ttl` | An invented example that passes every rule. |
| `example/wrong-examples.ru` | At least one defect per rule, each with the reason it is refused. |
| `example/expected-answers.json` | The ten answers, written by hand. |
| `example/outcome-tree.svg` | The example's tree, generated from the graph. |
| `public-terms.json` | The names defined by the public vocabularies, for checking spelling. |
| `METHOD.md` | How an ontology is built here. |

```bash
npm run setup:python             # once
npm run verify:operating-model   # everything above, offline
```

The ontology and its shapes are **CC-BY-4.0** (see `LICENSE` here); the scripts
that read them are GPL-3.0-or-later like the repository.

## Words that are easy to confuse

- **Outcome loop** is the standing cycle of a value stream. A piece of delivery
  work with a start and an end is an *output* inside it.
- **Value stream** is a node of the tree with a person and outcomes. It is not
  `bp:ValueStream`, which is a sequence of stages.
- **Domain** is an independent field of knowledge with its own ontology. What a
  value stream is mainly there for is its **focus**.
- **Team** has no kind. Whether it is people, agents or both follows from its
  members, so the two can never disagree.

## What is calculated, not stored

Gaps, overdue reviews, the kind of a team, and who is accountable for a team
of software agents. Storing them would create a second answer.

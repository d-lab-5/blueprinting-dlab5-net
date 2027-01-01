# How an ontology is built

Seven steps, and a decision between testing and release. A person or a
software agent may do a step; only a person decides.

| Step | Result | Passed when |
|---|---|---|
| 1. Questions | The questions the graph must answer | The people who need the answers agree with the list |
| 2. Terms | Public terms where they fit exactly, own terms for the gaps | Every term helps answer a question |
| 3. Rules | SHACL shapes, one message per rule | Each rule can be explained in one sentence |
| 4. Example | Invented data | It passes every rule |
| 5. Test | Expected answers, and a wrong example per rule | Every question is answered, every wrong example refused |
| *Approval* | A decision by a named person, for the digest of these files | It names its evidence |
| 6. Release | Published under a version number | The published bytes have the approved digest |
| 7. Learn | What real use showed | The next version, or none, is chosen |

- A domain owns its ontology and decides on its own releases. It may release
  with a failed step; the register then shows the failure.
- If a file changes after approval, the approval no longer applies.
- Terms are added or deprecated, never given a new meaning.
- A reader ships before the writer that needs it, and refuses a version it
  does not know.

## The first ontology built this way: this one

| Step | State |
|---|---|
| Questions | Ten, in `questions/` |
| Terms | `operating-model.ttl`, version 0.1.0 |
| Rules | `operating-model-shapes.ttl` |
| Example | `example/garden-network.ttl` |
| Test | `npm run verify:operating-model` |
| *Approval* | Approved by the owner on 2027-01-01, before any use |
| Release | Open |
| Learn | Open |

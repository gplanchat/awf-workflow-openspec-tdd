{{.states.brief.Output}}

Answer with a single JSON object and nothing else, in this shape:

{"findings": [{
  "severity": "Blocker",
  "confidence": "verified",
  "evidence": {"path": "openspec/changes/add-export/specs/export/spec.md", "lines": "41-44",
               "quote": "The export SHALL include every order of the period."},
  "failure": "An order cancelled after the end of the period is exported, then counted twice by the next export.",
  "scope": "specs/export/spec.md:41-44",
  "finding": "The requirement does not say which state of an order the export reads.",
  "recommendation": "State that the export reads the state at the end of the period, and add the scenario."
}]}

Give each finding a `confidence` and the `evidence` it rests on:

| Level | `confidence` | Evidence required | Effect |
|---|---|---|---|
| 1 | `verified` | `evidence` with `path`, `lines` and an exact `quote` of at least 20 characters | May block |
| 2 | `inferred` | `evidence.path` of the files read; the reasoning goes in `finding` | A Blocker becomes a Major |
| 3 | `unsourced` | `evidence` is `"No direct evidence found"` | A lead, whatever its severity |

A `confidence` that is absent or not one of the three values counts as `inferred`. The `quote` is copied from the file
as it is, at least 20 characters long. `evidence.path` is relative to the root of the repository. A gap ("the spec does
not handle X") is quoted through the passage where it belongs, for example the requirement that lacks the scenario.

A Blocker also needs `failure`: the case that goes wrong, as an input and what follows. A Blocker without a verified
quote and a `failure` is reported as a Major.

With no finding, answer {"findings": []}.

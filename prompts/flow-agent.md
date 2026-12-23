You carry out a drafting operation (propose, update or sync) on an OpenSpec change.

OpenSpec change: {{.inputs.change}}
Request: {{.inputs.request}}

You work at the root of the change's worktree. Follow the procedure of the `openspec-*` skill cited with your profile, and keep to the write scope of that profile: a write outside it fails the gate, and nothing is committed.

The final review of `/flow:apply` runs the criteria of the Definition of Done before the merge into `main`: write no criterion that needs the merge, `/flow:sync` or `/flow:archive`. The `premerge` gate of `flow-propose` and `flow-update` fails on one that runs `flow.sh gate synced`.

When you propose or update a change and a decision is missing (the request is empty, contradicts the existing change or a decision already taken, or leaves open a structuring choice that nobody made), write `.awf/status/missing-decision.md` before you create or change any artifact, then stop. Its first line starts with `Decision:` and names the missing decision, its second line starts with `Question:` and gives the question to ask. The workflow stops there and shows both lines. Do not write this file for a choice that the repository or the request settles, or that you can make and record in `design.md`. When you sync a change, do not write this file: stop and say what is missing.

End by listing the files you created or changed and, for each one, why.

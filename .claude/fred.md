Tracker: GitHub Issues in martin-ez/foyer
Statuses: the issue's built-in GitHub status, not a label. Inbox is Backlog, Needs decision is Draft, Ready is Todo, Dropped is Not planned or Duplicate; the others have the same name
Source: a `source:user` or `source:agent` label
Blockers: GitHub's native "blocked by" issue dependency (REST `POST /repos/martin-ez/foyer/issues/{number}/dependencies/blocked_by` with the blocking issue's `issue_id`; `GET` on the same path lists them)
Done: the pull request description says "Closes #N", with the keyword before every issue; squash-merging into `main` closes each one as completed
Never assign an issue before it is Ready: GitHub moves an assigned Backlog issue to Todo
Background research is kept outside the repository; never commit it.

# Issue tracker: GitHub (`Torikh42/RentSafe-ai-be`)

Backend issues and specs for `RentSafe-ai-be` live as GitHub Issues in `Torikh42/RentSafe-ai-be`. Use `github-mcp-server` (`issue_write`, `issue_read`, `list_issues`, `search_issues`, `add_issue_comment`, `sub_issue_write`) or the `gh` CLI when available.

## Conventions

- **Target repository**: `owner: "Torikh42"`, `repo: "RentSafe-ai-be"`.
- **Check duplicates first**: call `list_issues` or `search_issues` before `issue_write`.
- **Create an issue**: `issue_write` (`method: "create"`, `type: "Task" | "Feature" | "Bug"`).
- **Sub-issues**: `sub_issue_write` (`method: "add"`, `issue_number`, `sub_issue_id`) using the numeric database ID.
- **Cross-repo work**: link companion frontend issues in `Torikh42/RentSafe-ai-fe#<N>`.

## Pull requests as a triage surface

**PRs as a request surface: no.**

## When a skill says "publish to the issue tracker"

Create a GitHub issue in `Torikh42/RentSafe-ai-be`.

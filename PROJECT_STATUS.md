# Cave website shared project status

Read this file with docs/CHANGE_SAFETY.md before editing. Update it at the end of each task. GitHub and verified deployment metadata take precedence over stale chat history.

## Coordination
- Active task: none; shared safety documentation completed.
- Release owner: none; claim and coordinate ownership before the next release.
- Other work: check open PRs/branches before starting a new task; their contents have not been audited in this documentation task.

## Latest change
- 2026-12-03: Added AGENTS.md and CLAUDE.md entry points, shared safety workflow, and mandatory app handoff guidance.
- Scope: documentation only; no website application, Mindbody, Klaviyo, or app settings changed.
- Verification: documentation diff review and git diff --check. No new application behavior to test.
- App impact: No app change needed; future website changes must provide a matching app handoff prompt.

## Last known website baseline
- Git main at start of this task: 312de2a (five-class pack website expiration caption set to one month; ten-class pack remains two months).
- That earlier task changed website captions only, not Mindbody expiration settings.
- Prior production verification from that task: dpl_ETZB4G9jYNEwhjnCtSAouZHAb6Qi, custom domain www.cavemodernpilates.com. This is historical, not a fresh deployment check.
- Confirm the current production Git SHA before the next application release.

## Release record
- This documentation task: commit and push to GitHub; no separate manual Vercel deployment requested. Git-connected projects may deploy automatically on main updates.
- GitHub branch protection / required checks: not configured or verified by this task.

## Future update checklist
Record task/owner, base commit, changed files and behavior, checks with results, deployment SHA/ID and live checks (if applicable), external settings changed, pending issues, and app handoff requirements. Clear the active task when finished.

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
- GitHub main branch protection enabled and read back on 2026-12-03: PR required, Website tests and Website build required specifically from GitHub Actions (app 15368), branch must be current with main, admin enforcement on, force pushes/deletions off, conversation resolution required. No independent reviewer is required (single-owner workflow).

## Future update checklist
Record task/owner, base commit, changed files and behavior, checks with results, deployment SHA/ID and live checks (if applicable), external settings changed, pending issues, and app handoff requirements. Clear the active task when finished.

## Required CI setup — 2026-12-03
- Added .github/workflows/website-checks.yml: npm ci + npm test and npm ci + npm run build on PRs to main and pushes to main, Node 22, read-only permissions, bounded timeouts.
- Local baseline: 238 tests passed. GitHub Actions run 47046937163 passed Website tests (21s) and Website build (18s) on commit 5ee5063. PR #25 installs the workflow; final documentation changes must also pass before merge.
- Direct Vercel deployments are outside GitHub branch protection; use Git-connected releases only. Admins can change repository settings, so these rules are not tamper-proof.
- No app change needed: repository release safeguards only.

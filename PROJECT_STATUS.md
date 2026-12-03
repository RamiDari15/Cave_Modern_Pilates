# Cave website shared project status

Read this file with docs/CHANGE_SAFETY.md before editing. Update it at the end of each task. GitHub and verified deployment metadata take precedence over stale chat history.

## Coordination
- Active task: client class milestones on /account (Claude, PR from claude/project-thread-8cllwy), waiting on Rami's review.
- Release owner: none; claim and coordinate ownership before the next release.
- Other work: check open PRs/branches before starting a new task; their contents have not been audited in this documentation task.

## Client class milestones on /account — 2026-12-03 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-8cllwy, based on main 94efb72. Rami must approve before merge.
- New "Your Milestones" card on /account: total classes taken (animated count-up), next-goal ring, gold progress bar from the last milestone to the next, a sliding milestone ladder (up to 2 reached, the next goal, 2 after, then an open-ended "And beyond" step so it never looks capped at 200) with reached dates, "your 25th class is booked for ..." when the milestone class is already booked, and a banner plus one-time confetti (per device) for a milestone reached in the last 14 days. Respects reduced-motion.
- Client ladder: 10, 25, 50, 100, 150, 200, then every 50 (src/milestones.js CLIENT_MILESTONES). Matches the Klaviyo 10/25/50/100 milestone emails. The staff /front-desk ladder (5, 10, 25, 50, 75, 100, every 25) is unchanged.
- Data: GET /api/client/milestones (signed-in only, new Vercel wrapper api/client/milestones.js). Reuses the front desk counting rule (Mindbody /client/clientvisits minus cancelled, late-cancelled and missed; studio time America/Chicago) and its 10-minute per-client visit cache. Loaded separately so it never slows the rest of the account page; on failure the card says the count is unavailable.
- Checks: npm test 243/243 pass (5 new in tests/client-milestones.test.mjs, mocked Mindbody); npm run build passes. Browser check with mocked API on the built site at 1280px and 390px: 0, 23, 25 (recent) and 212 classes, no console errors, no horizontal scroll.
- Count rule spot-checked read-only against Mindbody staff visit history on 2026-12-03 for 3 clients (50, 92 and 10 in the 11/30 front desk snapshot): Mindbody showed 51, 94 and 11 classes signed in through 12/2 with late cancels excluded, which matches the snapshot plus the classes since. Not verified: the live endpoint on the Vercel preview. Spot-check 2-3 clients against Mindbody on the preview before merging.
- App impact: matching app change suggested (handoff prompt in the PR).

## Earlier change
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

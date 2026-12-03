# Website change safety and app handoff

## Before editing
- Confirm the repository remote and current branch. GitHub is the shared source of truth.
- Read AGENTS.md, CLAUDE.md, PROJECT_STATUS.md, and any applicable directory instructions.
- Inspect git status, fetch origin, and compare your branch with the current remote main. Fast-forward a clean main checkout; reconcile a feature branch with current main without losing work.
- Preserve all uncommitted work and other contributors' changes. Never reset, clean, overwrite, or force-push to resolve a mismatch without explicit authorization.
- Inspect open pull requests and current deployment metadata when relevant. A different chat may have work that is not merged. Do not assume its changes are absent or obsolete.
- Use a separate branch for application changes. Avoid concurrent edits to the same files. Only one release owner may merge/deploy at a time; record the active work and owner in PROJECT_STATUS.md. This note is coordination, not an atomic lock.

## Implement and verify
- Keep changes scoped to the request; preserve existing design, assets, pricing, booking, and account behavior outside that scope.
- For application changes, run npm test and npm run build. Investigate failures; do not bypass them to publish. For documentation-only changes, review the diff and run git diff --check.
- Test affected user journeys on a preview before production. Check desktop and mobile layouts, links, validation, signed-in/out behavior, and relevant API error paths.
- For checkout changes, confirm product identity, displayed and server-quoted amounts, promo handling, and eligibility. Never charge a real card or make a live booking just to test without explicit authorization.
- Use test accounts for profile or messaging tests; obtain authorization for actual sends and restore temporary changes. Never print credentials or commit secrets.
- Verify membership rules against Mindbody and distinguish display-only changes from actual backend entitlement, expiration, or billing changes. Do not silently change Mindbody for a caption-only request.
- Avoid repeated API requests: use bounded retries, caching, deduplication, and existing refresh intervals. Do not add uncontrolled polling.
- A successful build or mock test is not proof of live end-to-end success. Report exactly what was and was not tested.

## Publish safely
- Main is protected: use a pull request, wait for Website tests and Website build to pass on the up-to-date branch, and resolve review conversations. Do not disable protection, bypass checks, or use direct Vercel deployment to evade a failure.
- Respect the user's current merge/deployment authorization. Prepare a reviewable result before asking for any missing approval.
- Fetch again before release; account for new remote commits and rerun affected checks if the code changes.
- Commit and push every deployed source change to the connected Git repository. Deploy through the Git connection; do not publish an uncommitted local tree directly to Vercel.
- Confirm the correct Vercel team, project, environment, and custom domain. Never infer success just because git push worked.
- Verify that the production deployment is READY and its Git SHA matches the intended tested commit, then smoke-test the actual custom domain. Record deployment ID/URL, SHA, checks, and limitations.
- Identify the prior working deployment before release. If a regression appears, investigate and use an authorized rollback to that known version rather than layering unverified fixes.
- Documentation rules do not enforce branch protection or guarantee zero bugs. Do not claim required CI, review protection, or automatic rollback is enabled unless verified in GitHub/Vercel.

## Finish and hand off
- Update PROJECT_STATUS.md with completed changes, tests, outstanding issues, active work, and external system changes. Label unverified historical facts clearly; never claim a live check that was not performed.
- Every website change must include a ready-to-copy app handoff prompt in the final response. Identify changed pages/features, exact text/prices/dates/time zone, business rules, assets, API/data contracts, and acceptance checks that the app needs to match. Include the commit or PR and known limitations.
- If the change has no app impact, explicitly say “No app change needed” and explain why. Do not invent app work for website-only maintenance.
- The handoff is documentation, not permission to modify or release the app. Do not assume an app repository or native app behavior without inspecting it.
- Summarize what changed, testing results, deployment status, and material limitations. Leave a clear starting point for the next assistant.

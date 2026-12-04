# Cave website shared project status

Read this file with docs/CHANGE_SAFETY.md before editing. Update it at the end of each task. GitHub and verified deployment metadata take precedence over stale chat history.

## Coordination
- Active task: none from the autopay booking work (PR #29 merged and live).
- Release owner: none; claim and coordinate ownership before the next release.
- Other work: check open PRs/branches before starting a new task; their contents have not been audited in this documentation task.

## Autopay members can book past their current pass — 2026-12-04 (PR #29, merged)
- Owner: Claude, branch claude/project-thread-51ikup, based on main fae5c22. Rami said "merge it" (2026-12-04); squash-merged as fedd87b.
- Release: before merge, GitHub's latest Production deployments (projects stet and xwqh) were fae5c22 = main. After merge, Production deployments 8297472926 (stet) and 8297468269 (xwqh) for fedd87b reported success. Live checks on www.cavemodernpilates.com: /, /schedule, /pricing, /black-friday, /class-packs, /account, /challenge, /challenge?practice=1, /front-desk, /about, /contact all 200 with correct titles; /api/mindbody/classes (134 classes), /api/pricing/catalog, /api/leaderboard, /api/auth/status, /api/client/milestones all 200. No real booking made. Live JS bundle hashes depend on env vars, so the SHA match comes from GitHub deployment records.
- Mindbody (Rami signed in and approved, 2026-12-04): Client Unpaid Scheduling Restrictions was already "Allow Clients with AutoPays Only" with "Limit unpaid bookings to client's contract allowance" checked. The real gap: "Unpaid online signups" was off on every class schedule. Claude turned it on for the class schedules in Settings > Classic Setup > Manage Schedules (not the free class, ID 57). Nothing else changed.
- Problem (2026-12-04): Founding Members Unlimited passes run 5th to 5th and the next pass only exists after the autopay runs. Members booking Dec 6 classes on Dec 4 were told to pay on the site, the Cave app and the Mindbody app (e.g. Bayan Jaber: pass 11/05-12/05, autopay 12/05).
- Change (server/api.mjs): booking sends RequirePayment=false with no ClientServiceId only when all hold: the class is not covered by the client's current pass, the client has a contract with AutopayStatus "Active" and an upcoming autopay dated today..class date, and the class is within 7 days (AUTOPAY_UNPAID_BOOKING_DAYS). Everyone else keeps the old require-payment behavior. Contract autopay fields come from /client/clientcontracts (AutopayStatus, UpcomingAutopayEvents.ScheduleDate).
- Requires Mindbody: Client Unpaid Scheduling Restrictions = "Allow Clients with AutoPays Only" (Settings > Services > Class and Course Options > Booking & Sign-in Policies) and "Unpaid online signups" on each class schedule. New class schedules must also have "Unpaid online signups" checked.
- Checks: npm test 254/254 (8 new in tests/autopay-unpaid-booking.test.mjs, mocked Mindbody: autopay member past pass, inactive/suspended/no autopay, valid class pack, pass still covering, more than 7 days, before autopay date; 3 of them fail without the change). npm run build passes. Not tested live: no real booking was made; the AutopayStatus/UpcomingAutopayEvents field names follow Mindbody's v6 docs and were not read back from the live API.
- App impact: matching change needed if the Cave app books through its own code (prompt in the PR).

## Challenge practice board and members-only rule — 2026-12-03 (PR #27)
- Branch claude/project-thread-l6t56k; Rami approved merging #26 and #27 together (2026-12-03). Merged after #26 (1f37bed).
  - `/challenge?practice=1`: member leaderboard scored with the real Dec 6–20 rules on the last 30 days of real classes, any phase, own cache, "Practice run" note, noindex, not linked.
  - `/api/leaderboard?practice=1&audit=1` (`&format=csv`): front desk session only; per client Mindbody ID, name, member, position, points, reformer/stretch classes, no-shows, late cancels, visits; plus unscored class names. Without `practice=1` it breaks down the real board.
  - Checks: npm test 240/240, npm run build pass; GitHub Website tests + Website build pass; local render of practice page (desktop/phone, mocked API).
  - Mindbody check (2026-12-03, read-only, Rami's signed-in Chrome) of the live `/challenge?preview=1` board (same counting code, window Nov 20–Dec 3): classes held 56 = Mindbody schedule 56; reformer classes 388 = Mindbody signed-in total 388; Yasmian R. 9, Anahi H. 8, Nadeen R. 8, Neveen H. 7 all match visit histories (Yasmian's "Absent" on 11/25 correctly took 1 point).
  - Vercel preview of PR #27 (real Mindbody data, 2026-12-03): /challenge?practice=1 loads, window Nov 4–Dec 3, 139 classes, 889 reformer attendances, 80 members ranked; Neveen H. 14 matches her Mindbody visit history.
  - Rami decided 2026-12-03: intro clients are not members for the member leaderboard. Commit 2a0b380: Active clients are checked with /client/activeclientmemberships (cached 30 min); intro/newbie/new client/first time/starter/trial plans are ignored; intro clients keep Countdown progress. A failed lookup falls back to Mindbody Active status and logs [leaderboard]. npm test 241/241, build pass. Preview check (commit with request.clientId fix + public memberCheck counts): practice board memberCheck active 80, members 80, failed 0, so lookups work and no current Active client is intro-only (Yasmian R. bought an Unlimited 3-month contract on 11/29). Cold practice build ~32 s (139 rosters + 80 membership lookups), then cached.
  - Rami's "21 classes" question (2026-12-03): Jenine M. 21 points = 18 reformer days + 3 same-day stretch (22 Mindbody visits incl. a duplicate 11/05 stretch); Neveen H. 14 points = 14 reformer classes. Points, not classes, are shown.
  - App: No app change needed (website-only staff tools).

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

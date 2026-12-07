# Cave website shared project status

Read this file with docs/CHANGE_SAFETY.md before editing. Update it at the end of each task. GitHub and verified deployment metadata take precedence over stale chat history.

## Coordination
- Active task: one class per day except Cave Stretch (claude/project-thread-ewdoxr), PR open, waiting on Rami's review. Also: turn on Vercel Web Analytics (claude/project-thread-409xq1), PR open, waiting on Rami's review. Also: confirm step before unbooking (claude/project-thread-3wh38h), PR open, waiting on Rami's review. Also: faster /challenge leaderboard + locked final results + auto-retire (claude/project-thread-ec5pu3, PR #36), PR open, waiting on Rami's review. Waitlist fix (claude/project-thread-d05rdm) merged as 71864b0.
- Release owner: none; claim and coordinate ownership before the next release.
- Other work: check open PRs/branches before starting a new task; their contents have not been audited in this documentation task.

## One class per day, except Cave Stretch — 2026-12-07 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-ewdoxr, based on main 235fca3. Rami must approve before merge.
- Ask (studio owner via Rami, 2026-12-07): new clients are double booking; only Cave Stretch should allow it. Live schedule check (Dec 7-31, 133 classes) found no classes that overlap in time, and booking the same class twice was already blocked, so "double booking" was read as booking two classes on the same day.
- Mindbody: its only related switch is Settings > Services > Class and Course Options > Booking & Sign-in Policies > "Duplicate/Overlapping Client Reservation/Sign-Ins" (business/consumer mode). It is studio-wide, covers same-class/overlapping reservations only, and cannot exempt one class type, so it cannot express this rule. Not changed by Claude.
- Change: book-class and /api/classes/book (server/api.mjs bookClassOnce) now block a non-Stretch class when the client already has an active (not cancelled, not waitlisted) non-Stretch class that studio day, including earlier that day; 409 code ONE_CLASS_PER_DAY with "You're already booked in <class> at <time> that day. You can book one class per day. Cave Stretch is the only class you can add on the same day." Stretch can always be added and never blocks. Joining a waitlist is blocked the same way (Mindbody auto-adds from waitlists). Visit names come from the client schedule; missing names are looked up from that day's classes. Book-guest now refuses a guest email that matches the member's own account (would book the member twice). Helpers in src/bookingGuard.js.
- Not covered: bookings made at the front desk or in Mindbody's own apps/consumer site; being on a waitlist does not block booking another class that day, so a later auto-add can still create two classes.
- Checks: npm test 281/281 (new tests/one-class-per-day.test.mjs). npm run build passes. Built /schedule with mocked API at 1280px and 390px: booking a 2nd class shows the message under the class, no page errors. Not tested live: no real booking made.

## Vercel Web Analytics — 2026-12-07 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-409xq1, based on main e2ab6e7. Rami asked for it (2026-12-07) after a stats check showed the site has no visitor analytics: Vercel Analytics on cave-modern-pilates-stet showed 0 / "Get Started" (the xwqh project only shows Vercel demo data). Until now the only traffic numbers were the Meta pixel (page views only, 28-day limit) and Vercel CDN request counts (include bots).
- Change: added @vercel/analytics 2.0.1; new src/vercelAnalytics.js injects /_vercel/insights/script.js once in production builds from App's tracking effect in src/main.jsx (all pages except /front-desk, which has its own entry). beforeSend strips every query value except utm_* tags, so sign-in codes or emails never reach analytics. Privacy policy (Advertising and analytics) gained one sentence about Vercel Web Analytics (no cookies).
- Still needed after merge: Web Analytics must be enabled on the Vercel project (Project > Analytics > Enable) or the script 404s harmlessly. Data starts from the first deploy with both in place; Pro plan includes a monthly event allowance, extra events are billed by Vercel.
- Checks: npm test 270/270 (new tests/vercel-analytics.test.mjs: URL scrubbing, production-only, loads once). npm run build passes. Built site served locally with a stub insights script at 1280px (/) and 390px (/schedule?code=abc&utm_source=ig, /pricing): script tag present once, stub loaded, URL scrubbed to /schedule?utm_source=ig, no page errors. Not verified live (needs deploy + Vercel toggle).

## Confirm before unbooking — 2026-12-07 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-3wh38h, based on main 5ad5058. Rami must approve before merge.
- Problem (Rami, 2026-12-07): many clients were cancelling their class bookings by accident with one tap of "Unbook".
- Change (src/main.jsx schedule, new src/cancelConfirm.js, src/styles.css): "Unbook", "Unbook Guest" and "Remove Waitlist" on /schedule now open a dialog ("Cancel your spot in <class> on <date> at <time>?") with "Keep my spot" (default focus) and "Cancel my spot". Nothing is sent to Mindbody until the client confirms; Escape, X, or tapping outside keeps the booking. If the class starts within 12 hours (studio time), the dialog shows the late-cancel note ($20 fee unless an unlimited member has a monthly waiver left, link to policies) and the button reads "Late cancel". /account only lists bookings and has no unbook button, so nothing changed there. API calls and server code unchanged.
- Checks: npm test 268/268 (new tests/cancel-confirm.test.mjs: Chicago-time hours, 12-hour boundary, copy). npm run build passes. Built site with mocked API at 1280px and 390px: Keep, Escape, and backdrop each close with 0 cancel calls; confirming sends exactly one call. A React hook-order crash found during this test was fixed before commit. Not tested live: no real booking was cancelled.

## Lock final challenge results and retire the page 24 h after — 2026-12-07 (PR #36, not merged)
- Owner: Claude, same branch/PR as the faster leaderboard below. Rami asked (2026-12-07): lock the results, show final standings for 24 hours after the final day, then remove the Countdown page and every mention of it.
- Lock (server/leaderboard.mjs + new server/challengeResultsStore.mjs): the first board built after Dec 20 23:59:59 studio time is saved to Supabase table challenge_final_results (new migration supabase/migrations/20261207030000_create_challenge_final_results.sql; RLS on, service role only) and served from then on with no Mindbody calls. Later membership changes or Mindbody visit edits cannot change it. If the table is missing or Supabase fails, the board is rebuilt as before (unlocked) and logs [leaderboard]. The table must be created in Supabase before Dec 21; not applied yet.
- Timeline (studio time): live through Dec 20; "Final standings" Dec 21 00:00 to 23:59 (note reads "Final results", no catch-up refetches); from Dec 22 00:00 the API returns 410 {status:"closed"} for the public board and ?mine=1, the nav tab is hidden, /challenge and /leaderboard send visitors to the home page, and an open page redirects home at the switch. Staff ?audit=1 still returns the locked breakdown (for handing out prizes).
- Not automatic: public/sitemap.xml still lists /challenge and the code/HTML stubs remain; a cleanup PR after Dec 22 should delete them.
- Checks: npm test 264/264 (new tests/leaderboard-final-lock.test.mjs: status dates, lock survives membership loss + roster edit on a new instance with no Mindbody calls, 410 after close, staff audit from lock, no-store and failing-store fallbacks). npm run build passes. Built site with mocked API and fake clock: Dec 7 nav shows Cave Countdown; Dec 21 10:00 and 23:30 (390px) show Final standings + "Final results"; Dec 22 /challenge and /leaderboard land on / with no Countdown tab; a page open at Dec 21 23:59:50 redirects home after midnight.

## Faster /challenge leaderboard loads — 2026-12-07 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-ec5pu3, based on main 71864b0. Rami must approve before merge.
- Measured live 2026-12-07 01:13 UTC (Rami's desktop browser): /api/leaderboard?phase=live CDN HIT ~40 ms, MISS (full rebuild: Mindbody token, classes, every class roster, member lookups) ~3.0 s with only 3 classes held. Rebuild time grows with the number of classes (the 30-day practice board, 139 classes, took ~32 s cold). The CDN copy lived at most ~3 min, so the first visitor after each 3 minutes waited for a full rebuild.
- Change: server/leaderboard.mjs publicCacheControl() keeps the same fresh window (remaining part of the 3-minute server cache) and adds stale-while-revalidate=3600 and stale-if-error=3600, dropping must-revalidate. Vercel's CDN then answers at once with the last snapshot and rebuilds in the background. Nov 19 commit e3966bb had removed stale-while-revalidate for freshness; to keep that accuracy the page (src/leaderboard.jsx + new src/leaderboardFreshness.js) now reads the snapshot's age from server clocks (Date header minus updatedAt, plus Age) and, if it is older than 3.5 min, shows it with "updating now" and fetches again after 4/8/15/30 s (bounded) until it gets the fresh one. Personal rank (?mine=1) is fetched once the board is fresh. Scoring, members-only rule, hiding 0-point members, and the 3-minute poll are unchanged.
- Checks: npm test 259/259 (new tests/leaderboard-freshness.test.mjs; one existing cache-header assertion updated). npm run build passes. Built page with mocked API at 1280px: 40-minute-old snapshot shown at ~0.2 s with "updating now", fresh board shown at ~4.5 s, then "refreshes every few minutes". Not yet verified on the live CDN (needs deploy): expect x-vercel-cache STALE then HIT.
- App impact: none unless the app reads /api/leaderboard; if it does, it should treat snapshots older than ~3.5 min as behind and refetch shortly.

## Fix "class could not be found" when joining a waitlist — 2026-12-06 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-d05rdm, based on main f10d7c9. Rami must approve before merge.
- Problem (2026-12-06, client text + staff): joining a waitlist on the website failed with "This class could not be found. Please refresh the schedule." for classes on Dec 11/12; staff said nobody could waitlist all week.
- Cause: /api/mindbody/join-waitlist re-reads the class with Mindbody /class/classes using only request.classIds. Mindbody defaults StartDateTime and EndDateTime to today when they are omitted (v6 GetClassesRequest docs), so any class not on today's date came back empty. Booking was not affected because it already retries with the class date.
- Change (server/api.mjs): the waitlist lookup now sends a date range of yesterday through 90 days ahead in studio time (classLookupDateRange). No frontend change; the capacity, pricing-option, schedule-release and cancelled checks are unchanged.
- Checks: npm test 256/256 (new tests/waitlist-future-class.test.mjs mocks Mindbody's today-only default; it fails without the fix and passes with it). npm run build passes. Not tested live: no real waitlist entry was made.
- Mindbody (not changed by Claude): auto-moving waitlisted clients into class until 1 hour before start is a Mindbody setting (Settings > Services > Class and Course Options > Booking & Sign-in Policies: Late Cancellation Window Automation = Continue Auto-add, Waitlist Lock Window = 60 minutes). The website does not move clients itself.
- App impact: if the Cave app looks up a class by ID alone before waitlisting, it has the same bug (prompt in the PR).

## Remove Mindbody attendance note from /challenge — 2026-12-06 (PR #32, not merged)
- Owner: Claude, branch claude/project-thread-2a9a3m, based on main 9e06df0. Rami must approve before merge.
- Rami asked (2026-12-06) to remove "Points appear after completed attendance is recorded in Mindbody." shown under "The challenge is on" while the live board has no scores yet. Removed from src/leaderboard.jsx; the kicker, rule cards and board are unchanged.
- Checks: npm test 255/255, npm run build pass. Local render of the built page with a mocked empty live board at 1280px and 390px: line gone, rest of page intact.
- App impact: only if the app shows the same note on its empty leaderboard (remove it there too).

## Hide members at 0 points from the challenge leaderboard — 2026-12-06 (PR #31, merged)
- Owner: Claude, branch claude/project-thread-2a9a3m, based on main fedd87b. Rami asked to merge (2026-12-06 05:16 UTC); squash-merged as 9e06df0.
- Deploy: Vercel Production deployments for 9e06df0 succeeded on both Git-connected projects (cave-modern-pilates-stet, cave-modern-pilates-xwqh). Live check on www.cavemodernpilates.com 05:19 UTC: /challenge still upcoming (0 leaders); practice board rebuilt after deploy shows 79 members on the board vs 81 before (2 members at 0 or below now hidden), lowest shown score 5, memberCheck 81/81, 0 failed.
- Ask (Rami, 2026-12-05): members are auto-enrolled, but anyone at 0 classes must not appear on the public /challenge board.
- Before: the board only ever listed members with a scored visit, so members who never came were already off it. Gap: a member with only a no-show (-1), only stretch (0), or a class plus a no-show (net 0) was still listed with 0 or negative points.
- Change (server/leaderboard.mjs): the public ranking keeps only members with points > 0. Applies to /api/leaderboard leaders, rankings, participants and ?mine=1 (a hidden member gets position null). Countdown progress, totals and the staff ?audit=1 breakdown are unchanged.
- Checks: npm test 255/255 (new test: stretch-only and net-zero members absent from the public JSON; two existing tests updated because a -1 no-show member is now hidden). npm run build passes.
- Live check before the change (2026-12-06 ~03:30 UTC, Rami's desktop browser): /challenge status upcoming, 0 leaders; live CSS and milestones chunk hashes match a build of main (main JS hash differs only through Vercel VITE_ tracking env vars). Practice board: 81 members, none at 0 or below in the top 50.
- App impact: matching change needed only if the Cave app scores the leaderboard itself (prompt in the PR).

## Autopay members can book past their current pass — 2026-12-04 (PR open, not merged)
- Owner: Claude, branch claude/project-thread-51ikup, based on main fae5c22. Rami must approve before merge.
- Problem (2026-12-04): Founding Members Unlimited passes run 5th to 5th and the next pass only exists after the autopay runs. Members booking Dec 6 classes on Dec 4 were told to pay on the site, the Cave app and the Mindbody app (e.g. Bayan Jaber: pass 11/05-12/05, autopay 12/05).
- Change (server/api.mjs): booking sends RequirePayment=false with no ClientServiceId only when all hold: the class is not covered by the client's current pass, the client has a contract with AutopayStatus "Active" and an upcoming autopay dated today..class date, and the class is within 7 days (AUTOPAY_UNPAID_BOOKING_DAYS). Everyone else keeps the old require-payment behavior. Contract autopay fields come from /client/clientcontracts (AutopayStatus, UpcomingAutopayEvents.ScheduleDate).
- Requires Mindbody: Settings > Services > Class and Course Options > Booking & Sign-in Policies > Client Unpaid Scheduling Restrictions = "Allow Clients with AutoPays Only", and "Unpaid online signups" checked on each class schedule. Not changed by Claude; Rami to switch. Without it Mindbody rejects these bookings with an error (no charge).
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

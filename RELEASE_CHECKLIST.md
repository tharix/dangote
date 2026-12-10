# Release checklist

Use this checklist before publishing a production change.

## Local validation

- [x] Work from a focused branch or pull request. _(Direct push to `main` was rejected by repository rules on 2026-12-10; the change went onto branch `chore/release-validation-2026-12-10` for pull request #19, merged 2026-12-10 as `8f5e588`. Release-closeout work is on `feature/release-closeout-2026-12-10`.)_
- [x] Run `npm test`. _(55/55 pass, 2026-12-10, including the standards evidence status test.)_
- [x] Run `npm run check`. _(Pass, 2026-12-10; includes `scripts/check-cloud-schema.mjs` app/schema/RLS consistency guard.)_
- [x] Run `npm run test:browser` and confirm every browser integration test passes. _(31 passed, 2026-12-10, including icon-subset, lazy-PDF and offline service-worker regressions.)_
- [x] Manually exercise the affected workflow in a local static server. _(Scripted Playwright walkthrough, 22/22 checks pass, 2026-12-10 — includes the offline pilot: student saves → submits → instructor approves with comment.)_
- [x] Export and restore a backup with sample data, including an empty project list. _(Sample backup restored after full wipe; empty backup exported/restored with 0 projects intact.)_
- [x] Generate the unified engineering PDF and inspect its sections and circuit page. _(7-page PDF generated; section contents — project, circuit, standards — verified by text extraction. Screenshots captured but not visually inspected in this environment.)_
- [x] Confirm the standards-review record round-trips with project saves/revisions and reports without claiming app-verified compliance. _(Present in unified report JSON and full backup; restored project intact after backup restore.)_
- [ ] Treat the project owner's 2026-11-11 standards review as self-reported; record exact controlled editions, Nigerian adoption/legal basis, reviewer authorization/scope, and calculation-by-calculation evidence before any compliance claim or formula change. _(Still open — see README. Public-source re-check 2026-12-10 corroborates edition existence/admin use only. The app now lists still-required evidence per record (`standardsEvidenceStatus`); external evidence is still required.)_
- [ ] Confirm controlled editions/adoption and reviewer evidence for the newly supplied IEC 60364-6, surge-protection, and motor references; resolve the still-unspecified load-diversity basis and motor-feeder/protection basis against applicable Nigerian requirements. _(Still open. IEC 60364-6:2016 and motor/surge editions were supplied unverified with the 2026-11-11 crosswalk; controlled editions, Nigerian adoption, load-diversity and motor-feeder/protection bases remain unresolved.)_
- [x] Confirm no electrical sizing formula is described as standards-compliant without documented qualified review. _(Grep of UI copy: only training-only / not-certified disclaimers.)_
- [x] Check keyboard focus, reduced-motion behavior, and mobile layout. _(Reduced-motion emulated; 390px viewport: no horizontal overflow; Tab reaches skip link; menu toggle visible.)_
- [x] Confirm the language selector (EN/HA/YO/IG) translates navigation and headings and persists across reloads. _(HA/YO/IG persist after reload, no raw i18n keys; EN restored.)_
- [x] Confirm the Explainable Model trains from user examples and shows per-feature contributions without implying a fault confirmation. _(Covered by core tests + browser suite, green 2026-12-10.)_
- [x] Confirm the Fault Challenge grades, streak and best score persist, and the Transformer/UPS and Arc Flash modules show the "study required / verify" caveats. _(Covered by browser suite, green 2026-12-10.)_
- [x] Confirm no credentials, generated files, or external runtime dependencies were added. _(Dead Supabase anon key removed from `supabase-config.js` at HEAD — it remains in git history, commit `426463f`; no new dependencies; the 2026-12-10 closeout added none either — Font Awesome subsetting and test tooling only.)_

## Review and merge

- [x] Update the relevant documentation and tests. _(Docs updated: README cloud status, standards re-check and closeout notes, this checklist, `CHANGELOG.md`. Tests added for the closeout changes; the blank-config offline path was already covered.)_
- [x] Obtain the required CODEOWNER review. _(Owner is @tharix; PR #19 merged 2026-12-10 as `8f5e588`.)_
- [x] Confirm the quality workflow is green. _(Quality checks run 48507225218 succeeded on this branch, 2026-12-10.)_
- [x] Confirm the deployment workflow is green. _(Live GitHub Pages site verified 2026-12-10 serving the post-PR #19 build with cloud disabled; release-closeout changes pending their own deployment.)_
- [ ] If cloud features are enabled, apply and verify the Supabase schema/RLS on a test project first. _(Cloud currently disabled: configured project host is NXDOMAIN as of 2026-12-10 and no Supabase credentials are available here to restore it. Schema audit: RLS enabled on all 5 tables, 13 policies defined in `supabase/schema.sql`. `scripts/check-cloud-schema.mjs` in `npm run check` now guards app/table/RPC/RLS consistency; the hosted project itself remains unavailable.)_
- [x] Merge only after the pull request checks pass. _(PR #19 merged after Quality run 48507225218 went green.)_

## Production verification

- [x] Open the GitHub Pages URL after deployment. _(https://tharix.github.io/dangote/ opened 2026-12-10; dashboard renders and cloud shows the offline status.)_
- [x] Check the browser console for errors. _(Live site and local dist build: zero console/page errors, 2026-12-10.)_
- [x] Verify offline behavior when the network is unavailable. _(New dist build verified offline including PDF export, 2026-12-10; the still-deployed SW v2 fails first-session offline reload — fixed by SW v3 precache/`clients.claim()`/`ignoreSearch` in the pending closeout deployment. Playwright offline regression test added.)_
- [x] Record the release commit in the team change log. _(`CHANGELOG.md` records release commit `8f5e588`.)_

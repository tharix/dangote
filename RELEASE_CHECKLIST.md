# Release checklist

Use this checklist before publishing a production change.

## Local validation

- [ ] Work from a focused branch or pull request. _(Direct push to `main` was rejected by repository rules on 2026-12-10; the change went onto branch `chore/release-validation-2026-12-10` for pull request.)_
- [x] Run `npm test`. _(54/54 pass, 2026-12-10.)_
- [x] Run `npm run check`. _(Pass, 2026-12-10.)_
- [x] Run `npm run test:browser` and confirm every browser integration test passes. _(29 passed, 2026-12-10.)_
- [x] Manually exercise the affected workflow in a local static server. _(Scripted Playwright walkthrough, 22/22 checks pass, 2026-12-10 — includes the offline pilot: student saves → submits → instructor approves with comment.)_
- [x] Export and restore a backup with sample data, including an empty project list. _(Sample backup restored after full wipe; empty backup exported/restored with 0 projects intact.)_
- [x] Generate the unified engineering PDF and inspect its sections and circuit page. _(7-page PDF generated; section contents — project, circuit, standards — verified by text extraction. Screenshots captured but not visually inspected in this environment.)_
- [x] Confirm the standards-review record round-trips with project saves/revisions and reports without claiming app-verified compliance. _(Present in unified report JSON and full backup; restored project intact after backup restore.)_
- [ ] Treat the project owner's 2026-11-11 standards review as self-reported; record exact controlled editions, Nigerian adoption/legal basis, reviewer authorization/scope, and calculation-by-calculation evidence before any compliance claim or formula change. _(Still open — see README. Public-source re-check 2026-12-10 corroborates edition existence/admin use only.)_
- [ ] Confirm controlled editions/adoption and reviewer evidence for the newly supplied IEC 60364-6, surge-protection, and motor references; resolve the still-unspecified load-diversity basis and motor-feeder/protection basis against applicable Nigerian requirements. _(Still open.)_
- [x] Confirm no electrical sizing formula is described as standards-compliant without documented qualified review. _(Grep of UI copy: only training-only / not-certified disclaimers.)_
- [x] Check keyboard focus, reduced-motion behavior, and mobile layout. _(Reduced-motion emulated; 390px viewport: no horizontal overflow; Tab reaches skip link; menu toggle visible.)_
- [x] Confirm the language selector (EN/HA/YO/IG) translates navigation and headings and persists across reloads. _(HA/YO/IG persist after reload, no raw i18n keys; EN restored.)_
- [x] Confirm the Explainable Model trains from user examples and shows per-feature contributions without implying a fault confirmation. _(Covered by core tests + browser suite, green 2026-12-10.)_
- [x] Confirm the Fault Challenge grades, streak and best score persist, and the Transformer/UPS and Arc Flash modules show the "study required / verify" caveats. _(Covered by browser suite, green 2026-12-10.)_
- [x] Confirm no credentials, generated files, or external runtime dependencies were added. _(Dead Supabase anon key removed from `supabase-config.js` at HEAD — it remains in git history, commit `426463f`; no new dependencies.)_

## Review and merge

- [x] Update the relevant documentation and tests. _(Docs updated: README cloud status + 2026-12-10 standards re-check, this checklist. No test-code change needed — the blank-config offline path was already covered by tests.)_
- [ ] Obtain the required CODEOWNER review. _(Owner is @tharix; pending the pull request for branch `chore/release-validation-2026-12-10`.)_
- [x] Confirm the quality workflow is green. _(Quality checks run 48507225218 succeeded on this branch, 2026-12-10.)_
- [ ] Confirm the deployment workflow is green.
- [ ] If cloud features are enabled, apply and verify the Supabase schema/RLS on a test project first. _(Cloud currently disabled: configured project host is NXDOMAIN as of 2026-12-10 and no Supabase credentials are available here to restore it. Schema audit: RLS enabled on all 5 tables, 13 policies defined in `supabase/schema.sql`.)_
- [ ] Merge only after the pull request checks pass.

## Production verification

- [ ] Open the GitHub Pages URL after deployment.
- [ ] Check the browser console for errors.
- [ ] Verify offline behavior when the network is unavailable.
- [ ] Record the release commit in the team change log.

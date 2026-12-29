# Release checklist

Use this checklist before publishing a production change.

## Local validation

- [x] Work from a focused branch or pull request. _(Direct push to `main` was rejected by repository rules on 2026-12-10; the change went onto branch `chore/release-validation-2026-12-10` for pull request #19, merged 2026-12-10 as `8f5e588`. Release-closeout work merged as PR #20 (`e0f0f06`), the toolchain upgrade as PR #21 (`409bfb5`), and training features as PR #22 (`3380bc4`); `main` is now `3380bc4`.)_
- [x] Run `npm test`. _(67/67 pass, 2026-12-29, including the standards evidence status tests, the training-features core tests, and 3 new certificate-helper tests.)_
- [x] Run `npm run check`. _(Pass, 2026-12-10; includes `scripts/check-cloud-schema.mjs` app/schema/RLS consistency guard.)_
- [x] Run `npm run test:browser` and confirm every browser integration test passes. _(39 passed, 2026-12-29, including icon-subset, lazy-PDF, offline service-worker, assessment, fault-drill, review-queue, share-link, CSV-import, photo-attachment and certificates-module tests.)_
- [x] Manually exercise the affected workflow in a local static server. _(Scripted Playwright walkthrough, 22/22 checks pass, 2026-12-10 — includes the offline pilot: student saves → submits → instructor approves with comment.)_
- [x] Export and restore a backup with sample data, including an empty project list. _(Sample backup restored after full wipe; empty backup exported/restored with 0 projects intact.)_
- [x] Generate the unified engineering PDF and inspect its sections and circuit page. _(7-page PDF generated; section contents — project, circuit, standards — verified by text extraction. Screenshots captured but not visually inspected in this environment.)_
- [x] Confirm the standards-review record round-trips with project saves/revisions and reports without claiming app-verified compliance. _(Present in unified report JSON and full backup; restored project intact after backup restore.)_
- [ ] Treat the project owner's 2026-11-11 standards review as self-reported; record exact controlled editions, Nigerian adoption/legal basis, reviewer authorization/scope, and calculation-by-calculation evidence before any compliance claim or formula change. _(Still open — see README. Public-source re-check 2026-12-10 corroborates edition existence/admin use only. The app now lists still-required evidence per record (`standardsEvidenceStatus`); external evidence is still required. To close: a qualified reviewer completes the Design &amp; Compliance standards-review record with controlled editions, adoption basis, authorization reference and per-topic outcomes until the app reports no missing evidence; only then revisit any sizing formula, behind tests.)_
- [ ] Confirm controlled editions/adoption and reviewer evidence for the newly supplied IEC 60364-6, surge-protection, and motor references; resolve the still-unspecified load-diversity basis and motor-feeder/protection basis against applicable Nigerian requirements. _(Still open. IEC 60364-6:2016 and motor/surge editions were supplied unverified with the 2026-11-11 crosswalk; controlled editions, Nigerian adoption, load-diversity and motor-feeder/protection bases remain unresolved. To close: supply the controlled texts and adoption instruments for the reviewer named above to assess against.)_
- [x] Confirm no electrical sizing formula is described as standards-compliant without documented qualified review. _(Grep of UI copy: only training-only / not-certified disclaimers.)_
- [x] Check keyboard focus, reduced-motion behavior, and mobile layout. _(Reduced-motion emulated; 390px viewport: no horizontal overflow; Tab reaches skip link; menu toggle visible.)_
- [x] Confirm the language selector (EN/HA/YO/IG) translates navigation and headings and persists across reloads. _(HA/YO/IG persist after reload, no raw i18n keys; EN restored.)_
- [x] Confirm the Explainable Model trains from user examples and shows per-feature contributions without implying a fault confirmation. _(Covered by core tests + browser suite, green 2026-12-10.)_
- [x] Confirm the Fault Challenge grades, streak and best score persist, and the Transformer/UPS and Arc Flash modules show the "study required / verify" caveats. _(Covered by browser suite, green 2026-12-10.)_
- [x] Confirm the Certificates module generates a PDF for completed milestones and persists/issue tracking works. _(Browser suite 39/39, 2026-12-29; PDF uses the lazy-loaded vendor jsPDF and works offline.)_
- [x] Confirm no credentials, generated files, or external runtime dependencies were added. _(Dead Supabase anon key removed from `supabase-config.js` at HEAD — it remains in git history, commit `426463f`; no new dependencies; the 2026-12-10 closeout added none either — Font Awesome subsetting and test tooling only.)_

## Review and merge

- [x] Update the relevant documentation and tests. _(Docs updated: README cloud status, standards re-check and closeout notes, this checklist, `CHANGELOG.md`. Tests added for the closeout changes; the blank-config offline path was already covered.)_
- [x] Obtain the required CODEOWNER review. _(Owner is @tharix; PR #19 merged 2026-12-10 as `8f5e588`.)_
- [x] Confirm the quality workflow is green. _(Quality checks run 48507225218 succeeded on this branch, 2026-12-10; PR #22 checks green before merge.)_
- [x] Confirm the deployment workflow is green. _(Live GitHub Pages site verified 2026-12-10 serving the PR #22 build (`3380bc4`) with cloud disabled; service worker `de-academy-v4` confirmed live.)_
- [ ] If cloud features are enabled, apply and verify the Supabase schema/RLS on a test project first. _(Cloud currently disabled: configured project host is NXDOMAIN as of 2026-12-10 and no Supabase credentials are available here to restore it. Schema audit: RLS enabled on all 5 tables, 13 policies defined in `supabase/schema.sql`. `scripts/check-cloud-schema.mjs` in `npm run check` now guards app/table/RPC/RLS consistency; the hosted project itself remains unavailable. To close: restore/create the Supabase project, apply `supabase/schema.sql` in the SQL editor, put the public project URL and anon key (never a service-role key) in `supabase-config.js`, verify sign-in and project submit/review on a test account, then re-run this checklist with cloud enabled. `npm run check:cloud-config` (also part of `npm run check`) validates restored values: blank offline config passes; NXDOMAIN hosts, non-https (non-loopback) URLs, malformed keys and any non-anon/service-role key fail.)_
- [x] Merge only after the pull request checks pass. _(PR #19 merged after Quality run 48507225218 went green.)_

## Production verification

- [x] Open the GitHub Pages URL after deployment. _(https://tharix.github.io/dangote/ opened 2026-12-10; dashboard renders and cloud shows the offline status.)_
- [x] Check the browser console for errors. _(Live site and local dist build: zero console/page errors, 2026-12-10.)_
- [x] Verify offline behavior when the network is unavailable. _(Service worker v4 verified live 2026-12-10: dist precache filenames, `clients.claim()`, `ignoreSearch` matching and jsPDF precached, so first-session offline reload works; covered by the Playwright offline regression test in the 37-test suite.)_
- [x] Record the release commit in the team change log. _(`CHANGELOG.md` records the current release commit `3380bc4` (PR #22), with PR #20/#21 entries.)_

# Change log

## Unreleased — release closeout (2026-12-10)

Changes on `feature/release-closeout-2026-12-10`, pending pull request and deployment. The currently deployed release is commit `8f5e588` (merge of PR #19, 2026-12-10).

- Font Awesome subset to the 79 solid / 3 regular icons actually used (`scripts/subset-fontawesome.py`; re-run after adding icons, requires `fonttools` + `brotli`). Dist size 1194.5 KB -> 944.2 KB of the tightened 1000 KB budget (`scripts/check-size.mjs`); jsPDF remains lazy-loaded.
- Service worker v3: precache list now matches built filenames in `dist/` (rewritten by `scripts/build.mjs`), jsPDF precached for offline PDF export, `clients.claim()` on activate, and `ignoreSearch` cache matching so versioned (`?v=`) assets use the precache. Registration now also allowed on loopback http so offline behaviour is testable locally; Playwright gained an offline regression test.
- Cloud: `scripts/check-cloud-schema.mjs` (run by `npm run check`) verifies every table/RPC the app calls exists in `supabase/schema.sql` with RLS enabled and that no service-role reference ships in browser code. Cloud remains disabled (project NXDOMAIN); offline-only mode unchanged.
- Standards: shared `standardsEvidenceStatus` core helper lists still-required evidence (basis, reviewer record, unresolved topics) in the Installation module status and unified reports. Bookkeeping only — no compliance claim; the external evidence items in `RELEASE_CHECKLIST.md` remain open.
- ml-service: `retrain.py --data recordings.json` trains from labelled field recordings with machine/run group-wise holdout (windows from one acquisition run never span train/test) and records field provenance in the metrics JSON; synthetic mode unchanged. `GET /content/status` reports provider configuration presence without values, and the Lessons studio explains missing configuration. No field dataset or provider has been supplied, so industrial validation and AI drafting remain blocked on those inputs.
- Validation (2026-12-10): node tests 55/55, Playwright 31/31, ml-service tests 30/30, `npm run check`/`build`/`check:size` green; production verification passed against the local dist build (offline including PDF export) and the live site loads the deployed release without console errors.

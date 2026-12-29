# Change log

## 2026-12-29 — completion certificates (PR #26, merged `4913b0e`, deployed)

- New **Certificates** module (`js/56-certificates.js`): generates PDF certificates via the existing lazy-loaded jsPDF for completed lessons, fault drills, PLC challenges, PLC/troubleshooting/station/electronics diagnostics, and assessments scoring >=80%. Milestones are collected and sorted newest first; issued certificates are stored locally (`dangote-academy-certificates`, capped 200) and remembered in the gallery for Download. Each certificate shows student, milestone type, grade (Distinction/Merit/Pass) and date, fully offline.
- Bilingual: `nav.certificates` and `cer.*` keys added to the EN/HA/YO/IG packs; the Certificates module appears in the nav and opens with an empty-state message before any milestone is complete.
- Wiring: 9th js part in `dist/`, `node --check` coverage, `initCertificates()` + `moduleRenderers.certificates` in `60-init.js`, script cache-bust bumped, script size budget 325 -> 335 KB (actual 330.8 KB).
- Validation (2026-12-29): node tests 67/67 (3 new certificate helpers), Playwright 39/39 (new certificates module + translation test), `npm run check`/`build`/`check:size` green; Pages deployment verified live (root 200, SW v5).

## 2026-12-10 — training features (PR #22, merged `3380bc4`, deployed)

- New Assessments &amp; Drills module (`js/55-features.js`): timed 10-question/10-minute knowledge check with explanations, auto-submit on timeout and offline score history; five fault-finding drills (open, short, earth leakage, reversed polarity, loose connection) that load a template circuit in the Circuit Builder with the fault injected and score the diagnosis from virtual meter evidence.
- Dashboard daily review queue: not-started/in-progress lessons and scenarios first, then completed items untouched for 7 days; mark-reviewed snoozes for 7 days (local review log).
- Project share links: URL-safe base64 `?project=` bundle with a size guard; validated with `validateProjectWorkspace` on load and only replaces a same-name project after confirmation. JSON file export remains for large projects.
- Load-schedule CSV import (`parseLoadScheduleCsv` in `core.js`): headed or positional rows, quoted fields, `,`/`;`/tab delimiters, range-checked with per-row errors, 200-row cap, downloadable template.
- Photo attachments on project and fault-diagnosis records: compressed on-device (FileReader data URLs respecting the CSP `img-src`, max 1024px JPEG), stored in IndexedDB, never leaving the device.
- Service worker `de-academy-v4` precaches `js/55-features.js`; Font Awesome subset regenerated from full 6.5.2 (82 solid icons) for the new icons; size budgets raised to measured levels (script.min 320 KB, core.min 40 KB; dist 980.4/1000 KB).
- Validation (2026-12-10): node tests 64/64 (9 new for the core helpers), Playwright 37/37 (6 new), ml-service 30/30, `npm run check`/`build`/`check:size` green; Pages deployment verified live (root 200, SW v4).

## 2026-12-10 — toolchain upgrade (PR #21, merged `409bfb5`)

- `@playwright/test` 1.65.0 -> 1.65.2 (esbuild already latest); GitHub Actions Node 20 (EOL) -> 24 LTS in CI and deploy workflows, deploy `setup-node` v7 with npm cache.
- `ml-service/requirements.txt` pinned to tested ranges with ceilings so CI installs the tested lines.
- Shipped assets byte-identical, so no service-worker bump for this release.
- Validation: node 55/55, Playwright 31/31 on the new browser, ml-service 30/30.

## 2026-12-10 — release closeout (PR #20, merged `e0f0f06`, deployed)

Font Awesome subsetting, SW v3 dist precache fix, size-budget guards, cloud schema guard, ml-service field-data retrain path, `/content/status`, and the standards evidence tracker. The section below was written while the work was pending; all of it shipped in PR #20.

- Font Awesome subset to the 79 solid / 3 regular icons actually used (`scripts/subset-fontawesome.py`; re-run after adding icons, requires `fonttools` + `brotli`). Dist size 1194.5 KB -> 944.2 KB of the tightened 1000 KB budget (`scripts/check-size.mjs`); jsPDF remains lazy-loaded.
- Service worker v3: precache list now matches built filenames in `dist/` (rewritten by `scripts/build.mjs`), jsPDF precached for offline PDF export, `clients.claim()` on activate, and `ignoreSearch` cache matching so versioned (`?v=`) assets use the precache. Registration now also allowed on loopback http so offline behaviour is testable locally; Playwright gained an offline regression test.
- Cloud: `scripts/check-cloud-schema.mjs` (run by `npm run check`) verifies every table/RPC the app calls exists in `supabase/schema.sql` with RLS enabled and that no service-role reference ships in browser code. Cloud remains disabled (project NXDOMAIN); offline-only mode unchanged.
- Standards: shared `standardsEvidenceStatus` core helper lists still-required evidence (basis, reviewer record, unresolved topics) in the Installation module status and unified reports. Bookkeeping only — no compliance claim; the external evidence items in `RELEASE_CHECKLIST.md` remain open.
- ml-service: `retrain.py --data recordings.json` trains from labelled field recordings with machine/run group-wise holdout (windows from one acquisition run never span train/test) and records field provenance in the metrics JSON; synthetic mode unchanged. `GET /content/status` reports provider configuration presence without values, and the Lessons studio explains missing configuration. No field dataset or provider has been supplied, so industrial validation and AI drafting remain blocked on those inputs.
- Validation (2026-12-10): node tests 55/55, Playwright 31/31, ml-service tests 30/30, `npm run check`/`build`/`check:size` green; production verification passed against the local dist build (offline including PDF export) and the live site loads the deployed release without console errors.

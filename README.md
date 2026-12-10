# Dangote Electrical Academy

Static, offline-capable training workspace for electrical load sizing, load schedules, BOQs, component selection, low-voltage electronics design, circuit simulation, and troubleshooting exercises.

The current browser experience remains usable offline. Optional Supabase sign-in, cohort membership, cloud project submission, instructor review, and a class dashboard are implemented but inactive until a Supabase project is configured. Apply the reviewed SQL in [supabase/schema.sql](./supabase/schema.sql), then set the project URL and public anon key in [supabase-config.js](./supabase-config.js). Never place a service-role key in the browser app.

To find a workspace section quickly, use **Find a tool** in the top bar or press **Ctrl+K** (**Cmd+K** on macOS), then search by name.

## Development

The application has no build step required for local development. Serve the project directory with any static web server:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000/`.

To produce a minified, deploy-ready site (minified JS/CSS plus a rewritten `index.html`) run:

```powershell
npm ci
npm run build
```

The output is written to `dist/`, which is what the Pages deployment publishes.

From the parent workspace, open `Dangote-Electrical-Academy.code-workspace` to work in the active repository without including local history, archived prototypes, or bundled runtimes in the Explorer.

## Tests

The pure calculation module has Node.js tests:

```powershell
npm test
```

Syntax checks:

```powershell
npm run check
```

There is also a dependency-free browser test page at `tests/browser-test.html`.
Run its integration checks in Chromium with:

```powershell
npm ci
npx playwright install chromium
npm run test:browser
```

The CI workflow runs these browser checks in addition to the Node.js tests and
syntax checks.

## Offline support

Runtime libraries are vendored under `assets/vendor/`. The application does not require a network connection after checkout.
The dashboard summarizes projects, lesson progress, troubleshooting, and BOQ lines saved in the current browser; it does not display fabricated organization-wide activity.

## Experimental AI fault diagnosis

The Fault Diagnosis AI module uses the optional local FastAPI service in `ml-service/`. Start it from the repository root with Python and the service dependencies installed:

```powershell
python -m pip install -r ml-service/requirements.txt
python -m uvicorn app.main:app --app-dir ml-service --host 127.0.0.1 --port 8001
```

Open the app and choose **Fault Diagnosis AI**. The browser sends all four sensor channels (current, voltage, vibration, and temperature) only to the local service at `127.0.0.1:8001` or `localhost:8001`. The bundled Random Forest model and its training examples use synthetic data; reported confidence, anomaly score, and feature importance are not validated industrial findings. Do not use this prototype to make operating, maintenance, protection, or safety decisions. Deployment for industrial use requires representative, labeled field data, sensor-specific sampling and calibration, independent validation, and review by qualified personnel.

### Field-data readiness

The current `ml-service/retrain.py` generates synthetic examples; it does not train on or validate industrial measurements. Synthetic training now generates each channel at its declared sampling rate and shares feature extraction with inference. Do not interpret its random holdout metrics as field performance. Before extending training to field data, collect authorized, de-identified recordings with confirmed labels, machine/run identifiers, operating and load conditions, sensor units, calibration status, and sampling rates for each channel. Keep windows from the same machine and acquisition run in one split to prevent train/test leakage, and have qualified domain experts define the label taxonomy and independently review validation results. `ml-service/retrain.py --data recordings.json` now loads labelled field recordings (each with `machine_id`, `run_id`, `label`, per-channel `sampling_rates` at the declared service rates, and `channels`), cuts aligned 2 s windows, and splits by machine/run group (`GroupShuffleSplit`) so one acquisition run never spans train/test; invalid files are rejected with specific errors and the metrics JSON records `training_data_source: "field"` with recording/window/group counts. `python retrain.py --make-template recordings.json` writes a minimal valid file whose placeholder sine-wave channels you replace with real recordings, and `python retrain.py --check-data recordings.json` validates a dataset (declared rates, supported labels, minimum channel lengths, at least two classes and machine/run groups, feasible group split) and prints a JSON summary without training. No representative labeled field dataset has been supplied yet, so industrial model validation remains blocked.

## AI-assisted learning content

The Lessons module includes an instructor content studio that drafts objectives, key concepts, simulator-based activities, and a quiz from source notes the instructor supplies. It uses the same local `ml-service`; the content endpoint is disabled until an OpenAI-compatible chat-completions provider and model are configured on the service host. Set the values in the service process environment (do not put provider keys in browser code or commit them):

```powershell
$env:AI_API_BASE_URL = "https://your-provider.example/v1"
$env:AI_API_KEY = "your-secret-key"
$env:AI_MODEL = "your-configured-model"
python -m uvicorn app.main:app --app-dir ml-service --host 127.0.0.1 --port 8001
```

For a local Windows setup with Ollama, install Ollama, start its app, and pull a model:

```powershell
winget install --id Ollama.Ollama -e
ollama pull qwen3:4b
ollama list
$env:AI_API_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AI_MODEL = "qwen3:4b"
python -m pip install -r ml-service\requirements.txt
python -m uvicorn app.main:app --app-dir ml-service --host 127.0.0.1 --port 8001
```

Ollama must remain running in the background. The project service settings above apply only to that PowerShell process; set them again after opening a new terminal. No provider API key is required for local Ollama. On this CPU-only test machine, a complete draft took about four minutes; allow several minutes for local inference.

The provider must support the OpenAI-compatible `/chat/completions` endpoint and JSON response mode. Local providers can use a loopback HTTP URL; remote providers must use HTTPS. The browser sends the selected topic, learning area, level, and instructor-entered source notes to the local service, which forwards those values to the configured provider. Do not submit learner records or confidential material. The studio probes `GET /content/status` when it initialises and explains when the provider is not configured or cannot be confirmed; that endpoint reports only which settings are missing, never their values.

### Optional local course reference library

The instructor can opt into passages retrieved from a local index. Build it explicitly from the OneDrive course folders; indexing is not performed at service startup:

```powershell
$env:DA_ADV_REFERENCE_DIR = "C:\Users\Muhammed.Tunde\OneDrive - Dangote Industries Limited\D-VDM_academy\DA_adv"
$env:EE_NOTES_REFERENCE_DIR = "C:\Users\Muhammed.Tunde\OneDrive - Dangote Industries Limited\e_&_e-notes"
$env:COURSE_REFERENCE_INDEX = Join-Path $PWD "ml-service\data\course_sources.sqlite"
python ml-service\app\course_library.py --source-dir $env:DA_ADV_REFERENCE_DIR --source-dir $env:EE_NOTES_REFERENCE_DIR --index-path $env:COURSE_REFERENCE_INDEX
```

The indexer accepts multiple source folders and extracts text from PDF, DOCX, PPTX/PPTM, XLSX, and HTML files (up to 100 MB each). It does not OCR scans or index images, video, audio, legacy binary PowerPoint, or other unsupported formats. Encrypted, oversized, malformed, and textless files are reported and skipped. Citations are prefixed with the source-folder name (for example `DA_adv/...` or `e_&_e-notes/...`) and include a page, slide, sheet, or section/paragraph locator. Catalog and cover files stay in the local index but are not offered as lesson sources. The SQLite index is local, ignored by Git, and can be rebuilt after course materials change. The instructor-content checkbox retrieves up to four matching passages for the requested topic, limited by the open source-note slots; exact duplicate passages are collapsed across copied files.

Indexed course passages are sent to the configured model only when its base URL is loopback (`localhost`, `127.0.0.1`, or `::1`), such as local Ollama. Requests that combine indexed passages with a hosted provider are rejected before contacting that provider. Manually entered source notes continue to follow the configured provider path. Review retrieved passages and generated citations against the original course file before approving a pack.

Provider output is schema-checked before it is returned. New activities must declare a text-only conceptual mode; the service rejects listed hands-on electrical actions, quiz options that are textually identical, out-of-range citation numbers, and claims with no keyword overlap in their cited source text. Keyword overlap is only a relevance heuristic: it does not establish that a source entails a claim, check calculations, or determine that one quiz answer is uniquely correct. In the preview, instructors must explicitly review each activity's mode and instructions, each lesson claim/citation, and every quiz answer, explanation, citation, and single-correct-answer choice before approval. Packs remain editable drafts until approved. Approval adds packs to Lessons on that browser only; full-device backups include approved packs, and training-review exports include quiz results. The app does not publish to other devices or provide server-side role authorization. Model output may be incomplete or incorrect: instructors must verify every claim and citation against current authoritative source material before use. This feature does not browse or independently verify sources. Generated activities are restricted to text-only conceptual exercises and are not field-work, installation, maintenance, or safety instructions.

Run the local AI content quality and service regression tests from PowerShell with:

```powershell
$env:PYTHONPATH = "$PWD\ml-service"
python -m unittest discover -s ml-service\tests -v
```

These tests verify schema constraints, safety-action rejection, citation-number and keyword-overlap checks, and instructor review gating; they do not prove model-generated facts are correct.

## Circuit builder

The circuit builder supports AC mains, 12 V batteries, and a 5 V bench-supply model; MCB/RCD/fuse protection; isolators, switches, timers, relays and contactors; junctions and transformer symbols; and lamp, socket, motor, resistor, capacitor, diode, LED, and transistor parts. Enable **Connect components**, choose a conductor (line, phases A/B/C, neutral, or protective earth), then select the visible output and input terminals to create a wire. Adjustable component properties include resistor, capacitor, diode, LED, fuse, transformer-ratio, and motor training values; these values persist with circuit diagrams and project revisions. Junctions expose an input and two branch outputs for simple parallel circuits. Validation requires exactly one source, a connected topology, protection on the line/phase path to a load, and an earth-leakage path with an RCD when that fault is selected. An LED exercise also requires a battery or 5 V bench source and a resistor on a line-conductor path to the LED. Use **Validate circuit** to check source, protection, load, terminal wiring, conductor, and connectivity requirements. Diagrams can be saved locally, loaded, exported as JSON, and imported from JSON. Simulation reports illustrative voltage, current, power, and estimated energy for the training circuit. Existing version-1 diagrams remain importable and are upgraded when restored.

The dashboard provides a suggested Learn → Draw → Explore → Diagnose route. The Circuit Builder includes a labeled, offline protected-lamp schematic, a left-to-right connection sequence, and the live drag-and-connect workbench. The Electronics Lab includes its own labeled LED/resistor diagram and symbol key. The interface uses brown for line/phase, blue for neutral/return, green-yellow for protective earth, amber for caution, green for safe/complete, and red for faults. These are illustrative IEC-style cues; verify the locally applicable wiring color codes. Schematic examples are simplified classroom illustrations, not installation drawings.

Undo/redo is available for diagram edits, and fault modes simulate open circuits, short circuits, earth leakage, loose connections, reversed LED polarity, and component failure for classroom troubleshooting exercises. A simulation trend plot graphs the estimated voltage, current, or power against elapsed run time. Junction branches use separate branch A and branch B terminals, and validation rejects invalid or duplicated destination terminals.

The protected-lamp walkthrough checks each component and connection in sequence without replacing the learner's canvas. Virtual multimeter readings use the simplified simulator's values; continuity reports only whether the classroom topology validates and requires the simulation to be stopped. The oscilloscope displays idealized AC, DC, or no-signal traces. Neither instrument represents physical probes or measured equipment, and these displays must never guide live electrical work.

## Additional learning labs

The learning paths connect existing lessons with five classroom activities: verification evidence review, a protection-rating concept check, a saved single-line diagram sequence, a motor starter state simulator, and a basic off-grid PV/battery energy estimate. Single-line practice and verification checklist state are saved locally and included in workspace backup data.

These activities are deliberately limited learning aids. The verification checklist is not a field-test procedure or compliance certificate; the protection comparison does not establish coordination or selectivity; the single-line builder is not a construction drawing; the motor starter has no physical I/O or safety functions; and renewable estimates omit site and equipment design factors. Do not use any of their outputs to design, test, install, or operate real electrical systems.

## Extended engineering modules

- **Design & Compliance** — power-factor correction capacitor sizing, earth-fault loop impedance (`Zs`) check against the disconnection limit, and a ten-step inspection & test schedule (IEC 60364-6) exportable to CSV or PDF.
- **Arc Flash & Safety** — flags shock and arc-flash hazards from working voltage and available fault current, and states that incident energy and the arc-flash boundary require an IEEE 1584 / NFPA 70E study. It deliberately does not compute an incident-energy number.
- **Energy & Drives** — total harmonic distortion (THD) guideline check, variable-speed-drive energy savings vs. throttling, a PV array + battery autonomy estimate, EV charging demand vs. supply, and genset rating with motor-start margin.
- **Transformer & UPS sizing** — distribution-transformer rating with ambient, altitude, harmonic and future-growth factors, and UPS/battery-bank sizing for a target autonomy.
- **Explainable signal model** — a transparent, on-device nearest-centroid classifier. You supply labelled examples (or load the synthetic demo set), train the model, then classify a new signal and see ranked per-feature contributions. It complements the optional local diagnosis service and never invents engineering data.
- **Fault-injection challenge** — qualitative fault scenarios with a safest-response choice, scoring, accuracy, streak and a persisted best score.
- **Training modes (Assessments &amp; Drills)** — a timed 10-question knowledge check (10 minutes) with explanations and an offline score history (attempts, best and average), plus scenario fault-finding drills that load a circuit in the Circuit Builder with a hidden injected fault (open circuit, short circuit, earth leakage, reversed polarity, loose connection) for the learner to diagnose from virtual meter readings, with attempt tracking.
- **Review queue, sharing and field evidence** — the dashboard surfaces a daily review queue (not-started, in-progress and 7-day-due items from lessons and scenarios, markable as reviewed); projects can be shared as a copyable link (small projects) or the existing JSON export; photos attach to projects and the fault-diagnosis record, compressed and stored only on the device; and load schedules bulk-import from CSV (circuit, kW, qty, power factor, diversity, phase) with a downloadable template.

## Accessibility, offline and internationalisation

Dark mode (persisted), a PWA manifest and service worker for offline use, and a language selector (English, Hausa, Yoruba, Igbo) that translates navigation and module headings with an English fallback. Yoruba and Igbo use ASCII transliteration for offline font safety.

## PLC simulator

The PLC Simulator includes editable ladder-logic examples for a seal-in motor starter, an interlocked conveyor, a tank pump, and analog level control. Toggle simulated digital inputs and scaled 0–100% analog inputs; edit NO/NC contacts, analog comparisons, output coils and setpoints; add series contacts, parallel branches, rungs, TON timers, and CTU counters. Run a single scan or a continuous scan loop to observe the I/O image, timer/counter states, a rung-by-rung scan explanation, and digital output trend. Training faults can force a digital input on/off or inhibit an output channel. Three ladder challenges run defined test sequences against the current program, and three evidence-led troubleshooting cases record attempts and completion offline.

PLC programs are saved on-device and can be exported/imported as JSON. They are also included in named project saves, project revisions and comparisons, project import/export, review submissions, unified engineering reports, and training review exports. PLC challenge and troubleshooting progress appears in the dashboard and learner summary.

This is a browser-based teaching model, not a PLC IDE, target runtime, safety controller, or commissioning tool. Its scan timing and I/O are illustrative only. Never use it to design, test, commission, bypass, or operate real machinery or safety functions.

Three guided electronics projects cover a current-limited 5 V LED indicator, an instructor-reviewed RC timing monitor, and a datasheet-based low-voltage transistor load switch. They are supervised classroom activities only. Use isolated current-limited DC supplies at or below 24 V, de-energize before changing wiring, and never connect these projects to mains or industrial equipment.

## Engineering calculator

Cable sizing accepts cable length, ambient-temperature correction, and grouping correction factors. Results show adjusted derating, voltage-drop percentage, and a breaker rating coordinated against the adjusted cable capacity where the training model has a suitable combination. Loads beyond the model's cable or breaker table are flagged instead of being presented as a complete recommendation. These remain training estimates and must be checked against the applicable installation standard before field use.

Three-phase load schedules assign each circuit to Phase A, B, or C and report phase-current spread, estimated neutral current, and phase-specific capacity warnings. A balance spread above 20% is flagged for review. Load sizing, load schedules, motor feeder estimates, LED resistor sizing, divider loading, RC charging, and circuit simulations include generated SVG plots based on their current model inputs.

## Offline project storage

Named projects contain the BOQ, load schedule, cable-sizing inputs, and circuit diagram together, with up to ten previous snapshots retained as revisions. Loading a project or revision restores its sizing inputs and recalculates the result; students must save sizing-input edits before submitting. Projects are written to IndexedDB for larger offline-safe storage and mirrored to localStorage as a compatibility fallback. Use **Export project** and **Import project** to move a complete project between devices without a server. The Profile module also exports a versioned full-device JSON backup of known academy storage and validates it before restoring; restore replaces the academy data on that browser, so save the current device state first. Keep backup files private.

## Guided learning and review

The Lessons module provides practical circuit exercises with hints, offline progress tracking, and a review JSON export for instructors. The circuit review also displays the dominant phase current for the active training topology. Cloud collaboration remains optional; no Supabase credentials are required for offline use.

Offline profiles support student, instructor, and administrator roles. Saved projects can be reviewed locally, marked approved, or returned for changes; reviewer name and timestamps are stored with the project.

The project workspace can export a unified engineering report as JSON or PDF containing the calculation, motor feeder estimate, load schedule, installation record, BOQ, circuit validation, review history, and learning progress. Reports explicitly state that their estimates have not been independently validated for standards compliance. Saved project revisions can be compared and restored to the workspace before saving; comparisons include BOQ, circuit components and connections, load schedule, motor design, installation checks, and review status. Students submit saved work for review; instructors approve or request changes with comments and a resubmission history; administrators can manage the local project directory. Troubleshooting attempts and completed scenarios are stored offline and included in the student progress summary.

Offline role selection and role-based controls are local workflow conveniences only and must not be used as a security boundary. When Supabase is configured, cloud authorization is based on the server-managed profile and cohort membership policies, not on the local role selector. Until a project is configured, the cloud dashboard and server-side authorization are unavailable. Have a qualified electrical designer review the calculation methods against the applicable local standard before relying on them for any real project.

The Installation & Commissioning module includes a standards-basis and external-review record for the jurisdiction, exact standard and edition, amendments, reviewer credentials, declaration, evidence references, and reviewer-entered topic outcomes. Nigeria and the NEMSA NESIS Regulations 2015 are prefilled as a proposed basis, alongside source links supplied for NEMSA, IEC, ECOWAS, SON, and ECREEE. The supplied NESIS document identifies user-site requirements in scope and references BS 7671:2008 and NIS IEC documents; the supplied 2023 ECOWAS PDF is the ECOWAS Energy Policy, not a wiring-installation code.

A public-source check found that NEMSA's 2025 accreditation certificate (valid through 24 July 2029) lists NESIS 2015 among its applicable documents, strong evidence of current NEMSA administrative use. NESIS was made under the EPSR Act 2005, and the sources reviewed did not conclusively establish its formal legal continuation under the Electricity Act 2023. The supplied NESIS text references BS 7671:2008; the IET now publishes BS 7671:2018+A4:2026, but that UK publication does not automatically amend Nigeria's cited edition. SON's [Digital Standards Platform](https://nnsdp.son.gov.ng/) is the official access point for Nigerian Industrial Standards; current NIS IEC and NCP 09 edition/amendment records were not publicly verified here.

A further public-source check on 2026-12-10 confirmed that BS 7671:2018+A4:2026 is the current UK edition (IET/BSI, published 15 April 2026; the Amendment 2 transition ended 15 October 2026) and that IEC 60364-5-52:2009+AMD1:2024 (Edition 3.1) is published (IEC Webstore, 2024-11-22). NEMSA's current certification scheme (signed 14 May 2024) describes the agency as established under the "NEMSA Act 2015 (now Electricity Act 2023 as amended)" and lists the NESIS Regulations 2015 as required knowledge for Category A certification. This is consistent with continued administrative use of NESIS, but still does not conclusively establish its formal legal continuation under the Electricity Act 2023 or Nigerian adoption of the IEC editions listed below. Nothing in this check verifies any app formula.

NEMSA publishes category-based individual and corporate installer certification routes, including qualifications and experience evidence; the corporate engineer route includes interview/examination. The reviewer record now has a field for a self-reported NEMSA category/authorization reference. The specific category, validity, work scope, and authority to sign a particular installation certificate still need direct verification with NEMSA. A degree or self-declaration alone is not proof of authorization.

On 2026-11-11, the project owner self-reported an engineering review covering the listed calculation topics and no findings, and supplied this proposed technical reference map for Nigeria:

- Cable sizing: IEC 60364-5-52:2009 + AMD1:2024 (Edition 3.1) and the IEC 60287 series; the listed core current-rating parts are 2023 editions (IEC 60287-1-1, -1-2, -1-3, and -2-1).
- Voltage drop: IEC 60364-5-52:2009 + AMD1:2024 (Edition 3.1).
- Earth-fault loop impedance: IEC 60364-4-41:2005 + AMD1:2017 (Edition 5.1).
- Overcurrent protection and circuit-breakers: IEC 60364-4-43:2023 (Edition 4.0) and IEC 60947-2:2024 (Edition 6.0).
- Short-circuit current: IEC 60909-0:2026 (Edition 3.0).
- Earthing conductors: IEC 60364-5-54:2011 + AMD1:2021 (Edition 3.1).
- Installation verification: IEC 60364-6:2016 (Edition 2) and COR1:2017.
- Voltage disturbances and surge protection: IEC 60364-4-44, IEC 60364-5-53, and IEC 61643-11 (edition/year not supplied).
- Motor machine and machinery references: IEC 60034-1, IEC 60034-12, IEC 60034-30-1, IEC 60204-1, and NEMA MG 1 (edition/year not supplied). These do not by themselves document a motor-feeder sizing or protective-device coordination basis.
- Load diversity: no specific diversity reference was supplied. IEC 60364-8-1 (energy efficiency; edition/year not supplied) was also listed, but its relevance to diversity has not been established.

This is a record of the project owner's statement and supplied citations, not an independently verified standards crosswalk. Apart from the editions specifically stated above, edition/year and controlled text were not supplied for the additional citations. The references do not establish Nigerian adoption, resolve NESIS's legal status under the Electricity Act 2023, or identify reviewer credentials and signing authority. No detailed calculation-by-calculation evidence was supplied. Accordingly, the review report is not represented as a compliance determination, and the app's formulas and training-only limitations remain unchanged. The demo cable/breaker tables and installation factors are not traced here to approved standard tables; the app does not calculate prospective fault current/device curves or perform physical tests.

Evidence still required before any compliance claim (2026-12-10): controlled editions and Nigerian adoption (SON/NIS and NCP 09) records for each cited standard; NEMSA confirmation of NESIS 2015's legal basis under the Electricity Act 2023; the external reviewer's identity, qualifications, NEMSA category and signing authority; calculation-by-calculation evidence tying each app formula/table to its governing clause; a load-diversity basis and a motor-feeder/protection basis; and edition/year for IEC 60364-6, surge-protection, and motor references beyond what was supplied unverified. Until these are on file, the matching items in `RELEASE_CHECKLIST.md` remain open.

The standards record is autosaved locally, travels with named projects and revisions, is included in full-device backups, and appears in unified JSON/PDF reports. It does not verify credentials or citations, calculate compliance, or certify a design. Do not mark an outcome as acceptable unless a qualified reviewer has assessed the project evidence against the governing requirements. No electrical sizing formulas are presented as code-compliant by this workflow. The Installation module now lists still-required evidence (incomplete basis/reviewer fields and unresolved topic outcomes) in its record status and in unified reports via the shared `standardsEvidenceStatus` core helper; completeness is bookkeeping only and verifies nothing externally.

### Enabling optional cloud accounts

> **Status (2026-12-10):** cloud accounts are disabled. A Supabase project was configured on 2026-11-11, but its project hostname no longer resolves in DNS (NXDOMAIN, verified via DNS-over-HTTPS), and no Supabase credentials are available in this repository environment to restore it. The public URL/anon key were therefore removed from `supabase-config.js` (blank values select the offline-only mode covered by the browser tests); the previous values remain recoverable from commit `426463f`. `npm run check` includes `scripts/check-cloud-schema.mjs`, which fails if any table or RPC the app calls is missing from `supabase/schema.sql` or lacks RLS. To reactivate, restore or recreate the project in the Supabase dashboard, then follow the steps below and paste the project's URL and anon key into `supabase-config.js`.

1. Create a Supabase project and apply [supabase/schema.sql](./supabase/schema.sql) in its SQL editor.
2. Copy the project URL and public anon/publishable key into [supabase-config.js](./supabase-config.js). These browser-visible values are not secrets; database permissions must remain enforced by RLS.
3. Configure Supabase Auth's site URL and redirect allowlist for the deployed app, then invite users through Supabase Auth. Use the standard hosted confirmation flow so verification credentials return in the URL fragment; do not configure email templates or redirects to put `token_hash` values in the query string. Invitation and recovery links return to the app, where users must set a 12-character-minimum password. Profiles are created as students by default. A trusted project administrator must assign instructor roles in the database; never let a browser choose its server role.
4. An instructor signs in, creates a cohort, and shares its invite code with enrolled students. Students sign in and join using that code. Cloud submissions and review actions are checked by database policies and triggers.

The browser keeps its access and refresh tokens in session-scoped storage, not in full-device backups. Use HTTPS in deployment. The local profile role remains editable and is never the cloud authorization source. Instructor cohort views are limited by RLS to their memberships; review actions are recorded by a database trigger. Apply the migration to a test Supabase project and verify its policies before using real learner records.

Keyboard users can move through controls using visible focus indicators. The interface honors reduced-motion preferences and exposes the skip link and live status messages. These improvements do not by themselves establish conformance to WCAG; test with assistive technology before making an accessibility-conformance claim.

The circuit toolbox also includes a five-second timer relay and a manually toggled relay. Timer components begin open and close after the simulated delay; relay components can be toggled during a simulation. Building fault scenarios cover motor overloads, intermittent lighting, and heat-damaged outlets as well as timer and relay faults. The separate Power Station Diagnostics Lab uses evidence-led scenarios for generator and transformer protection, excitation and voltage regulation, prime movers, rotating equipment, auxiliary systems, and grid disturbances. It practices correlating alarms, time-sequenced events, trends, independent indications, and specialist escalation; cases and progress are stored offline and included in training exports.

The Electronics Lab provides low-voltage DC design worksheets for LED series resistors (with an E12 suggestion and power margin), unloaded voltage dividers, first-order RC timing/filter estimates, and NPN base-drive resistor selection using forced beta. Its plots show LED current versus supply voltage, divider output under a variable load, normalized RC charging over five time constants, and estimated transistor collector drive versus control voltage. Six evidence-led troubleshooting cases cover LED polarity/current limiting, loaded dividers, RC timing, op-amp saturation, transistor switching, and sensor noise. Case progress is stored offline and included in the dashboard, learner summary, and report exports. Calculations and the circuit builder are introductory models, not SPICE or installation simulators: follow datasheets, use isolated current-limited supplies at or below 24 V, and de-energize before changing wiring. Never use plots or software readings to guide live electrical work. The feature does not cover mains or industrial electronics or replace design review or competent supervision.

The Power Station Lab and Electronics Lab are classroom aids only. The station lab does not provide switching, resetting, protection-setting, isolation, testing, or repair instructions. Actual plant events belong to authorized control-room staff and competent site teams working to approved procedures, permits, and the system operator's requirements.

## Motor feeder and installation planning

The Motor Feeder Design tool estimates three-phase motor full-load current from output power, supply voltage, power factor, and efficiency. It shows an illustrative cable/protection-table check, voltage drop, and starting-current estimate using a multiplier supplied from motor/starter data. It does not select a starter, overload setting, or certify a design; verify nameplate and manufacturer data, fault levels, starting conditions, and the locally adopted installation standard with a qualified designer.

The Installation Planner stores a building installation and commissioning record with project saves, exports, and revisions. Statuses and evidence references are a recordkeeping aid only: the app performs no electrical test, checks no pass limits, and does not authorize energization. Isolation, inspection, testing, certification, and handover remain the responsibility of competent persons under applicable local requirements. Do not enter confidential or personally identifying information in notes.

## Team workflow

Use short branches and pull requests. Keep calculation logic in `core.js`, UI wiring in the ordered `js/` parts (loaded in sequence and sharing global scope), and update tests when engineering rules change. The repository assigns default review ownership through [CODEOWNERS](./.github/CODEOWNERS) and checks GitHub Actions updates with Dependabot. See [CONTRIBUTING.md](./CONTRIBUTING.md).

Security concerns should follow the process in [SECURITY.md](./SECURITY.md).

Use [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md) for production releases and pull requests.

## Deployment

The [Deploy static app](./.github/workflows/deploy-pages.yml) workflow publishes only the app entry point, runtime scripts/styles, and vendored assets through GitHub Pages. Enable Pages with **GitHub Actions** as the source in repository settings.

Production site: [https://tharix.github.io/dangote/](https://tharix.github.io/dangote/)

The current `main` deployment and quality-check workflow runs are green. Keep `main` protected in GitHub so changes arrive through reviewed pull requests.

const { expect, test } = require('@playwright/test');

test('fault diagnosis uses the local model safely and rejects malformed samples', async ({ page }) => {
  let submittedSignals;
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "", anonKey: "" });'
  }));
  await page.route('http://127.0.0.1:8001/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') {
      await route.fulfill({ json: { status: 'ok', model_loaded: true } });
    } else if (path === '/classes') {
      await route.fulfill({ json: { classes: ['normal', 'stator_short_circuit'] } });
    } else if (path === '/diagnose') {
      submittedSignals = route.request().postDataJSON();
      await route.fulfill({ json: {
        fault_class: '<img src=x onerror=alert(1)>',
        confidence: 0.91,
        anomaly_score: 0.91,
        is_anomaly: true,
        class_probabilities: { stator_short_circuit: 0.91, normal: 0.09 },
        top_features: [['current_rms', 0.41]],
        metadata: {}
      } });
    } else {
      await route.fulfill(path === '/content/status' ? { json: { configured: false, problem: 'not configured', missing: ['AI_API_BASE_URL', 'AI_MODEL'], api_key_configured: false, loopback_provider: false, course_library_index_present: false } } : { status: 404 });
    }
  });

  await page.goto('/');
  await page.locator('.nav-item[data-module="fault-diagnosis"]').click();
  await expect(page.locator('#diagnosis-service-status')).toHaveText('online');
  await page.locator('#diagnosis-load-example').click();
  await page.locator('#diagnosis-form button[type="submit"]').click();
  const result = page.locator('#diagnosis-result');
  await expect(result).toContainText(/<img src=x onerror=alert\(1\)>/i);
  expect(await result.locator('img').count()).toBe(0);
  await expect(page.locator('#diagnosis-top-features')).toContainText('Most influential model features');
  await expect(page.locator('#diagnosis-top-features')).toContainText('41.0%');
  expect(Object.keys(submittedSignals).sort()).toEqual(['current', 'metadata', 'temperature', 'vibration', 'voltage']);
  expect(submittedSignals.current).toHaveLength(400);

  await page.locator('#diagnosis-current').fill('1, 2, 3, 4, 5, 6, 7, NaN');
  await page.locator('#diagnosis-form button[type="submit"]').click();
  await expect(result).toContainText('Current contains a value that is not a finite number');
  expect(submittedSignals.current).toHaveLength(400);
});

test('AI learning content is source-cited, reviewed before publishing, and saved as a practice quiz', async ({ page }) => {
  let generationRequest;
  const sourceMaterial = [
    'Course note, Three-phase supply, section 2: balanced phase currents have equal magnitudes.',
    'Motor handbook, chapter 4: phase imbalance can cause unequal motor winding currents.'
  ].join('\n');
  await page.addInitScript(() => localStorage.setItem('dangote-academy-profile', JSON.stringify({
    name: 'Test Instructor',
    role: 'instructor'
  })));
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "", anonKey: "" });'
  }));
  await page.route('http://127.0.0.1:8001/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') {
      await route.fulfill({ json: { status: 'ok', model_loaded: true } });
    } else if (path === '/classes') {
      await route.fulfill({ json: { classes: ['normal'] } });
    } else if (path === '/content/status') {
      await route.fulfill({ json: { configured: true, problem: null, missing: [], api_key_configured: false, loopback_provider: true, course_library_index_present: false } });
    } else if (path === '/generate-content') {
      generationRequest = route.request().postDataJSON();
      await route.fulfill({ json: {
        status: 'instructor_review_required',
        sources: sourceMaterial.split('\n'),
        pack: {
          title: '<img src=x onerror=alert(1)> Phase balance basics',
          summary: 'Explain how phase balance relates to a three-phase motor.',
          source_numbers: [1, 2],
          objectives: ['Describe equal phase loading.', 'Recognize why balance matters.'],
          key_concepts: ['Three-phase supply', 'Phase currents', 'Motor loading'],
          activities: [{
            activity_mode: 'conceptual',
            title: 'Review a simulated schedule',
            purpose: 'Compare the phase allocation in a classroom example.',
            instructions: ['Open the learning schedule.', 'Compare the three phase totals.'],
            expected_evidence: 'A short explanation of the observed phase distribution.',
            source_numbers: [1, 2]
          }, {
            activity_mode: 'conceptual',
            title: 'Discuss motor current',
            purpose: 'Relate the supplied notes to a motor case study.',
            instructions: ['Read the case notes.', 'Identify the relevant concept.'],
            expected_evidence: 'A cited explanation based on the provided notes.',
            source_numbers: [2]
          }],
          questions: [0, 1, 2, 3].map(index => ({
            question: `Question ${index + 1}: which option is supported?`,
            options: ['Supported answer', 'Distractor one', 'Distractor two', 'Distractor three'],
            correct_option: 0,
            explanation: 'The supplied source note supports this answer.',
            source_numbers: [1]
          })),
          verification_notes: ['Check statements against the cited source notes.']
        }
      } });
    } else {
      await route.fulfill(path === '/content/status' ? { json: { configured: false, problem: 'not configured', missing: ['AI_API_BASE_URL', 'AI_MODEL'], api_key_configured: false, loopback_provider: false, course_library_index_present: false } } : { status: 404 });
    }
  });

  await page.goto('/');
  await page.locator('.nav-item[data-module="lessons"]').click();
  await expect(page.locator('#ai-content-status')).toHaveText('');
  await page.locator('#ai-content-area').selectOption('electrical-machines');
  await page.locator('#ai-content-level').selectOption('beginner');
  await page.locator('#ai-content-topic').fill('Three-phase motor phase balance');
  await page.locator('#ai-content-sources').fill(sourceMaterial);
  await page.locator('#ai-content-form button[type="submit"]').click();
  await expect(page.locator('#ai-content-preview')).toBeVisible();
  expect(Object.keys(generationRequest).sort()).toEqual([
    'include_course_library', 'learner_level', 'learning_area', 'source_material', 'topic'
  ]);
  expect(generationRequest.source_material).toBe(sourceMaterial);
  expect(generationRequest.include_course_library).toBe(false);
  const preview = page.locator('#ai-content-preview');
  await expect(preview).toContainText('Instructor verification notes');
  await expect(preview).toContainText('do not prove factual accuracy or that only one answer is correct');
  await expect(preview).toContainText('Sources: 1');
  await expect(page.locator('#ai-content-approve')).toBeDisabled();
  await expect(preview.locator('img')).toHaveCount(0);
  await expect(page.locator('#ai-content-published')).toContainText('No reviewed learning packs');
  await page.locator('#ai-content-edit').click();
  await page.locator('#ai-content-edit-json').evaluate(element => {
    const pack = JSON.parse(element.value);
    pack.title = 'Instructor-corrected phase balance lesson';
    pack.questions[0].source_numbers = [3];
    element.value = JSON.stringify(pack);
  });
  await page.locator('#ai-content-update').click();
  await expect(page.locator('#ai-content-status')).toContainText('source citations are invalid');
  await page.locator('#ai-content-edit-json').evaluate(element => {
    const pack = JSON.parse(element.value);
    pack.title = 'Instructor-corrected phase balance lesson';
    pack.questions[0].source_numbers = [1];
    delete pack.activities[0].activity_mode;
    element.value = JSON.stringify(pack);
  });
  await page.locator('#ai-content-update').click();
  await expect(page.locator('#ai-content-status')).toContainText('activity, its mode');
  await page.locator('#ai-content-edit-json').evaluate(element => {
    const pack = JSON.parse(element.value);
    pack.activities[0].activity_mode = 'simulator';
    element.value = JSON.stringify(pack);
  });
  await page.locator('#ai-content-update').click();
  await expect(page.locator('#ai-content-status')).toContainText('activity, its mode');
  await page.locator('#ai-content-edit-json').evaluate(element => {
    const pack = JSON.parse(element.value);
    pack.activities[0].activity_mode = 'conceptual';
    element.value = JSON.stringify(pack);
  });
  await page.locator('#ai-content-update').click();
  await expect(page.locator('#ai-content-preview-title')).toHaveText('Instructor-corrected phase balance lesson');
  const reviewChecks = preview.locator('[data-ai-review-check]');
  await expect(reviewChecks).toHaveCount(7);
  await expect(page.locator('#ai-content-approve')).toBeDisabled();
  await reviewChecks.nth(1).check();
  await expect(page.locator('#ai-content-approve')).toBeDisabled();
  await reviewChecks.nth(2).check();
  await reviewChecks.nth(0).check();
  for (let question = 3; question < 7; question += 1) {
    await reviewChecks.nth(question).check();
  }
  await expect(page.locator('#ai-content-approve')).toBeEnabled();
  await page.locator('#ai-content-approve').click();

  const pack = page.locator('.ai-content-pack');
  await expect(pack).toContainText('Instructor reviewed');
  await expect(pack).toContainText('Instructor-corrected phase balance lesson');
  for (let question = 0; question < 4; question += 1) {
    await pack.locator(`input[name="question-${question}"][value="0"]`).check();
  }
  await pack.locator('button[type="submit"]').click();
  await expect(pack).toContainText('Most recent practice score: 4/4');
  await expect(pack).toContainText('This is practice feedback, not a competency assessment.');
  const backup = await page.evaluate(() => window.createWorkspaceBackup());
  expect(JSON.parse(backup.storage['dangote-academy-ai-learning-packs'])).toHaveLength(1);
  const rejectsInvalidCitation = await page.evaluate(backupValue => {
    const invalidBackup = structuredClone(backupValue);
    const key = 'dangote-academy-ai-learning-packs';
    const packs = JSON.parse(invalidBackup.storage[key]);
    packs[0].content.source_numbers = [99];
    invalidBackup.storage[key] = JSON.stringify(packs);
    try {
      window.validateWorkspaceBackup(invalidBackup);
      return false;
    } catch {
      return true;
    }
  }, backup);
  expect(rejectsInvalidCitation).toBe(true);
});

test('AI lesson generation can cite passages retrieved from the local course library', async ({ page }) => {
  let generationRequest;
  const librarySource = 'DA-SC-ELMA 1.1.2 M.docx — DA_adv/1.1 Practice on Electrical Machines/DA-SC-ELMA 1.1.2 M.docx (section Motor starter circuits): A contactor controls the simulated motor circuit.';
  await page.addInitScript(() => localStorage.setItem('dangote-academy-profile', JSON.stringify({
    name: 'Test Instructor',
    role: 'instructor'
  })));
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "", anonKey: "" });'
  }));
  await page.route('http://127.0.0.1:8001/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') {
      await route.fulfill({ json: { status: 'ok', model_loaded: true } });
    } else if (path === '/classes') {
      await route.fulfill({ json: { classes: ['normal'] } });
    } else if (path === '/generate-content') {
      generationRequest = route.request().postDataJSON();
      const sources = [librarySource];
      await route.fulfill({ json: {
        status: 'instructor_review_required',
        sources,
        pack: {
          title: 'Motor starter circuit concepts',
          summary: 'Review the documented role of a contactor in a simulated motor circuit.',
          source_numbers: [1],
          objectives: ['Describe the supplied motor circuit concept.', 'Identify the cited course source.'],
          key_concepts: ['Motor starter circuits', 'Contactors', 'Simulation'],
          activities: [{
            activity_mode: 'conceptual',
            title: 'Trace the simulated circuit',
            purpose: 'Use the retrieved course passage to discuss a classroom motor circuit.',
            instructions: ['Read the cited passage.', 'Explain the contactor role in the simulation.'],
            expected_evidence: 'A short, source-cited explanation of the simulated circuit.',
            source_numbers: [1]
          }, {
            activity_mode: 'conceptual',
            title: 'Source review',
            purpose: 'Locate the original course file and confirm the passage context.',
            instructions: ['Open the cited course file.', 'Compare the passage with the draft claim.'],
            expected_evidence: 'A note identifying whether the generated claim matches the source.',
            source_numbers: [1]
          }],
          questions: [0, 1, 2, 3].map(index => ({
            question: `Question ${index + 1}: which source is cited?`,
            options: ['A generic source', 'The cited motor-circuit lesson', 'No source', 'An unrelated source'],
            correct_option: 1,
            explanation: 'The selected source number points to the local motor-circuit lesson.',
            source_numbers: [1]
          })),
          verification_notes: ['Confirm the cited passage in the original course file.']
        }
      } });
    } else {
      await route.fulfill(path === '/content/status' ? { json: { configured: false, problem: 'not configured', missing: ['AI_API_BASE_URL', 'AI_MODEL'], api_key_configured: false, loopback_provider: false, course_library_index_present: false } } : { status: 404 });
    }
  });

  await page.goto('/');
  await page.locator('.nav-item[data-module="lessons"]').click();
  await page.locator('#ai-content-topic').fill('Motor starter circuit concepts');
  await page.locator('#ai-content-course-library').check();
  await page.locator('#ai-content-form button[type="submit"]').click();

  await expect(page.locator('#ai-content-preview')).toBeVisible();
  expect(generationRequest.include_course_library).toBe(true);
  expect(generationRequest.source_material).toBe('');
  await expect(page.locator('#ai-content-preview')).toContainText('Sources: 1');
  await expect(page.locator('#ai-content-preview')).toContainText('DA-SC-ELMA 1.1.2 M.docx');
});

test('AI lesson authoring stays hidden for the student workflow profile', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dangote-academy-profile', JSON.stringify({
    name: 'Test Student',
    role: 'student'
  })));
  await page.goto('/');
  await page.locator('.nav-item[data-module="lessons"]').click();
  await expect(page.locator('.ai-content-studio')).toBeHidden();
});

test('browser integration suite passes without runtime errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "", anonKey: "" });'
  }));

  await page.goto('/tests/browser-test.html');
  await expect(page.locator('#results[data-complete="true"]')).toBeAttached({ timeout: 30000 });

  const results = await page.locator('#results li').evaluateAll(items =>
    items.map(item => item.textContent)
  );
  expect(results.length).toBeGreaterThan(0);
  expect(results.filter(result => result.startsWith('FAIL:'))).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('auth callbacks reject query-string verification tokens', async ({ page }) => {
  const verificationRequests = [];
  const assetReferers = [];
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "https://academy-test.supabase.co", anonKey: "test-key" });'
  }));
  page.on('request', request => {
    if (request.url().includes('/auth/v1/verify')) verificationRequests.push(request.url());
    if (request.url().endsWith('.css') || request.url().endsWith('.js')) {
      assetReferers.push(request.headers().referer);
    }
  });

  await page.goto('/?token_hash=must-not-be-sent&type=invite');
  await expect(page).not.toHaveURL(/token_hash/);
  expect(verificationRequests).toEqual([]);
  expect(assetReferers.every(referer => !referer)).toBe(true);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
});

test('standards crosswalk records supplied references and open review gaps', async ({ page }) => {
  await page.goto('/');
  const crosswalk = page.locator('#standards-crosswalk-list');
  await expect(crosswalk).toContainText('IEC 60364-6:2016');
  await expect(crosswalk).toContainText('COR1:2017');
  await expect(crosswalk).toContainText('IEC 61643-11');
  await expect(crosswalk).toContainText('Load diversity');
  await expect(crosswalk).toContainText('No specific load-diversity reference was supplied');
  await expect(crosswalk).toContainText('NEMA MG 1');
});

test('tool search opens sections by name with mouse and keyboard', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+k');
  const dialog = page.locator('#module-switcher');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#module-switcher-query')).toBeFocused();
  await page.locator('#module-switcher-query').fill('cable');
  await expect(page.locator('#module-switcher-count')).toHaveText('1 tool found');
  await expect(page.locator('#module-switcher-options button')).toHaveText('Load & Cable Sizing');
  await page.locator('#module-switcher-query').press('ArrowDown');
  await expect(page.locator('#module-switcher-options button')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#module-title')).toHaveText('Load & cable sizing');
  await expect(page.locator('.nav-item[aria-current="page"]')).toHaveAttribute('data-module', 'calculators');

  await page.keyboard.press('Control+k');
  await page.locator('#module-switcher-query').fill('no matching tool');
  await expect(page.locator('#module-switcher-count')).toHaveText('No tools match that search.');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});

test('tool search fits mobile and closes after navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#open-module-switcher').click();
  await page.locator('#module-switcher-query').fill('PLC');
  await expect(page.locator('#module-switcher-options button')).toHaveText('PLC Simulator');
  const dialogBox = await page.locator('#module-switcher').boundingBox();
  expect(dialogBox.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(390);
  expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(844);
  await page.locator('#module-switcher-options button').click();
  await expect(page.locator('#module-title')).toHaveText('PLC ladder logic simulator');
  await expect(page.locator('#module-switcher')).not.toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

test('dashboard continues at the first unfinished lesson and points to review when complete', async ({ page }) => {
  await page.goto('/');
  const continueButton = page.locator('#dashboard-continue-learning');
  await expect(continueButton).toContainText('Continue: Build a protected lighting circuit');
  await continueButton.click();
  await expect(page.locator('#module-lessons')).toHaveClass(/active/);
  await expect(page.locator('#lesson-results .lesson-card.recommended h3')).toHaveText('Build a protected lighting circuit');
  await expect(page.locator('.lesson-check[data-lesson="safe-topology"]')).toBeFocused();

  await page.evaluate(() => localStorage.setItem('dangote-academy-lessons', JSON.stringify({
    'safe-topology': { completedAt: new Date().toISOString() }
  })));
  await page.reload();
  await expect(continueButton).toContainText('Continue: Balance a three-phase schedule');
  await expect(page.locator('#lesson-results .lesson-card.recommended h3')).toHaveText('Balance a three-phase schedule');

  await page.evaluate(() => localStorage.setItem('dangote-academy-lessons', JSON.stringify({
    'safe-topology': { completedAt: new Date().toISOString() },
    'balanced-phases': { completedAt: new Date().toISOString() },
    'fault-response': { completedAt: new Date().toISOString() },
    'short-circuit': { completedAt: new Date().toISOString() },
    'open-circuit': { completedAt: new Date().toISOString() },
    'reverse-polarity': { completedAt: new Date().toISOString() },
    'led-series-resistor': { completedAt: new Date().toISOString() }
  })));
  await page.reload();
  await expect(continueButton).toHaveAttribute('data-go', 'review');
  await expect(continueButton).toContainText('Review your progress');
  await continueButton.click();
  await expect(page.locator('#module-review')).toHaveClass(/active/);
});

test('verification practice saves checklist progress without implying a pass', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="verification"]').click();
  await page.locator('#verification-checks input[value="scope"]').check();
  await expect(page.locator('#verification-progress')).toHaveText('1 / 6');
  await expect(page.locator('#verification-summary')).toContainText('1 of 6 prompts reviewed');
  await page.reload();
  await page.locator('.nav-item[data-module="verification"]').click();
  await expect(page.locator('#verification-checks input[value="scope"]')).toBeChecked();
  for (const checkbox of await page.locator('#verification-checks input').all()) await checkbox.check();
  await expect(page.locator('#verification-summary')).toContainText('checklist completion only');
  await expect(page.locator('#verification-summary')).not.toContainText('passed verification');
  await page.locator('#verification-reset').click();
  await expect(page.locator('#verification-progress')).toHaveText('0 / 6');
});

test('protection concept check compares entered ratings and invalidates stale output', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="protection-coordination"]').click();
  await page.locator('#coordination-form button[type="submit"]').click();
  await expect(page.locator('#coordination-result')).toContainText('Nominal rating order shown');
  await expect(page.locator('#coordination-result')).toContainText('at least the illustrative fault-level');
  await expect(page.locator('#coordination-result')).toContainText('selectivity');
  await page.locator('#coord-upstream').fill('10');
  await expect(page.locator('#coordination-result')).toContainText('Inputs changed');
  await page.locator('#coordination-form button[type="submit"]').click();
  await expect(page.locator('#coordination-result')).toContainText('Review nominal rating order');
});

test('single-line builder edits and restores a constrained classroom diagram', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="single-line"]').click();
  const canvas = page.locator('#single-line-canvas');
  await expect(canvas).toContainText('Supply');
  await expect(page.locator('#single-line-status')).toContainText('not a technical validation');
  await page.locator('#single-line-component').selectOption('transformer');
  await page.locator('#single-line-add').click();
  await expect(canvas).toContainText('Transformer');
  await expect(canvas.locator('svg')).toHaveAttribute('aria-label', /Transformer/);
  await page.reload();
  await page.locator('.nav-item[data-module="single-line"]').click();
  await expect(canvas).toContainText('Transformer');
  await page.locator('#single-line-remove').click();
  await expect(canvas).not.toContainText('Transformer');
  await page.locator('#single-line-reset').click();
  await expect(canvas).not.toContainText('Transformer');
  const backupValidation = await page.evaluate(() => {
    const backup = window.createWorkspaceBackup();
    const includesDiagram = Object.hasOwn(backup.storage, 'dangote-academy-single-line');
    backup.storage['dangote-academy-single-line'] = '["supply","unknown"]';
    try {
      window.validateWorkspaceBackup(backup);
      return { includesDiagram, rejectsInvalidDiagram: false };
    } catch {
      return { includesDiagram, rejectsInvalidDiagram: true };
    }
  });
  expect(backupValidation).toEqual({ includesDiagram: true, rejectsInvalidDiagram: true });
});

test('motor starter simulation handles start, overload reset, and star-delta transition', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="motor-starter"]').click();
  await page.locator('#starter-start').click();
  await expect(page.locator('#starter-state')).toHaveText(/Direct-on-line/);
  await page.locator('#starter-overload').click();
  await expect(page.locator('#starter-state')).toContainText('simulated overload');
  await expect(page.locator('#starter-run-indicator')).toHaveText('Motor command: off');
  await page.locator('#starter-reset-overload').click();
  await page.locator('#starter-mode').selectOption('star-delta');
  await page.locator('#starter-start').click();
  await expect(page.locator('#starter-stage-indicator')).toHaveText('Sequence: star');
  await page.locator('#starter-transition').click();
  await expect(page.locator('#starter-stage-indicator')).toHaveText('Sequence: delta');
  await expect(page.locator('#starter-state')).toContainText('delta stage');
});

test('renewables estimate reports expected classroom energy calculations', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="renewables"]').click();
  await page.locator('#renewables-form button[type="submit"]').click();
  await expect(page.locator('#renewables-result')).toContainText('1.48 kW');
  await expect(page.locator('#renewables-result')).toContainText('6.25 kWh');
  await expect(page.locator('#renewables-result')).toContainText('130 Ah');
  await page.locator('#renew-system-yield').fill('0.5');
  await expect(page.locator('#renewables-result')).toContainText('Inputs changed');
  await page.locator('#renewables-form button[type="submit"]').click();
  await expect(page.locator('#renewables-result')).toContainText('2.22 kW');
});

test('learning paths open their suggested modules and new labs fit mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#menu-toggle').click();
  await page.locator('.nav-item[data-module="learning-paths"]').click();
  await expect(page.locator('.learning-path-card')).toHaveCount(3);
  await page.locator('.learning-path-card').nth(1).locator('button').click();
  await expect(page.locator('#module-calculators')).toHaveClass(/active/);
  await page.locator('#menu-toggle').click();
  await page.locator('.nav-item[data-module="renewables"]').click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  const formWidth = await page.locator('#renewables-form').evaluate(element => element.scrollWidth > element.clientWidth);
  expect(formWidth).toBe(false);
  await page.locator('#menu-toggle').click();
  await page.locator('.nav-item[data-module="lessons"]').click();
  const contentStudioWidth = await page.locator('.ai-content-studio').evaluate(element =>
    element.scrollWidth > element.clientWidth
  );
  expect(contentStudioWidth).toBe(false);
});

test('dashboard recent project action reopens the saved project workspace', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav-item[data-module="boq"]').click();
  await page.locator('#project-name').fill('Learning path sample');
  await page.locator('#save-project').click();
  await expect(page.locator('#dashboard-activity')).toContainText('Project saved: Learning path sample');
  await page.locator('.nav-item[data-module="dashboard"]').click();
  await page.locator('.dashboard-open-project').click();
  await expect(page.locator('#module-boq')).toHaveClass(/active/);
  await expect(page.locator('#project-name')).toHaveValue('Learning path sample');
  await expect(page.locator('#project-list')).toHaveValue('Learning path sample');
});

test('every module renders and switches without runtime errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push('pageerror: ' + error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push('console: ' + message.text());
  });
  await page.route('**/supabase-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.DANGOTE_SUPABASE_CONFIG = Object.freeze({ url: "", anonKey: "" });'
  }));
  await page.route('http://127.0.0.1:8001/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') await route.fulfill({ json: { status: 'ok', model_loaded: false } });
    else if (path === '/classes') await route.fulfill({ json: { classes: ['normal'] } });
    else await route.fulfill(path === '/content/status' ? { json: { configured: false, problem: 'not configured', missing: ['AI_API_BASE_URL', 'AI_MODEL'], api_key_configured: false, loopback_provider: false, course_library_index_present: false } } : { status: 404 });
  });

  await page.goto('/');
  await expect(page.locator('#module-dashboard')).toHaveClass(/active/);

  const moduleIds = await page.$$eval('.nav-item', items => items.map(item => item.dataset.module));
  expect(moduleIds.length).toBeGreaterThan(20);

  for (const id of moduleIds) {
    await page.locator(`.nav-item[data-module="${id}"]`).click();
    await expect(page.locator(`#module-${id}`)).toHaveClass(/active/);
  }

  expect(errors).toEqual([]);
});

test('explainable model trains from the demo dataset and classifies a signal', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="signal-model"]').click();
  await page.locator('#signal-model-demo').click();
  await expect(page.locator('#signal-model-examples li')).toHaveCount(6);
  await page.locator('#signal-model-train').click();
  await expect(page.locator('#signal-model-status')).toContainText('Model trained on 6 examples');

  const samples = (amplitude, offset, cycles) => {
    const values = [];
    for (let i = 0; i < 200; i++) values.push(offset + amplitude * Math.sin(2 * Math.PI * cycles * i / 200));
    return values.join(', ');
  };
  await page.fill('#smc-current', samples(30, 0, 50));
  await page.fill('#smc-voltage', samples(200, 0, 50));
  await page.fill('#smc-vibration', samples(6, 0, 25));
  await page.fill('#smc-temperature', samples(4, 78, 1));
  await page.locator('#sm-classify-form button[type="submit"]').click();
  await expect(page.locator('#sm-result')).toContainText('confidence');
  await expect(page.locator('#sm-result')).toContainText('Class probabilities');
  expect(errors).toEqual([]);
});

test('fault-injection challenge grades a perfect run', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="fault-challenge"]').click();
  await expect(page.locator('#fault-challenge-list .scenario-card')).toHaveCount(5);
  const cards = page.locator('#fault-challenge-list .scenario-card');
  for (let i = 0; i < 5; i++) {
    await cards.nth(i).locator('.scenario-option').nth(1).click();
  }
  await page.locator('#fc-check').click();
  await expect(page.locator('#fc-score')).toHaveText('100');
  await expect(page.locator('#fc-accuracy')).toHaveText('100%');
  expect(errors).toEqual([]);
});

test('language selector translates navigation and persists the choice', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.selectOption('#lang-select', 'ha');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ha');
  await expect(page.locator('.nav-item[data-module="signal-model"] span')).toHaveText('Samfurin bayani');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ha');
  await page.selectOption('#lang-select', 'en');
  await expect(page.locator('.nav-item[data-module="signal-model"] span')).toHaveText('Explainable Model');
  expect(errors).toEqual([]);
});

test('design and compliance module sizes PFC, checks Zs and renders the I&T schedule', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="compliance"]').click();
  await expect(page.locator('#it-schedule-body tr')).toHaveCount(10);
  await page.locator('#pfc-form button[type="submit"]').click();
  await expect(page.locator('#pfc-result')).toContainText('Capacitor sizing');
  await page.locator('#zs-form button[type="submit"]').click();
  await expect(page.locator('#zs-result')).toContainText('Within limit');
  expect(errors).toEqual([]);
});

test('energy and drives module reports THD, VSD, PV, EV and genset results', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="energy-drives"]').click();
  await page.fill('#thd-fundamental', '100');
  await page.fill('#thd-harmonics', '10, 20, 30');
  await page.locator('#thd-form button[type="submit"]').click();
  await expect(page.locator('#thd-result')).toContainText('Exceeds limit');
  await page.locator('#vfd-form button[type="submit"]').click();
  await expect(page.locator('#vfd-result')).toContainText('Potential savings');
  await page.locator('#pv-form button[type="submit"]').click();
  await expect(page.locator('#pv-result')).toContainText('System estimate');
  await page.locator('#ev-form button[type="submit"]').click();
  await expect(page.locator('#ev-result')).toContainText('Within supply');
  await page.locator('#genset-form button[type="submit"]').click();
  await expect(page.locator('#genset-result')).toContainText('Recommended rating');
  expect(errors).toEqual([]);
});

test('arc flash module flags hazards and requires a study, never an incident-energy number', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="arc-flash"]').click();
  await page.locator('#arcflash-form button[type="submit"]').click();
  await expect(page.locator('#arcflash-result')).toContainText('study required');
  await page.fill('#af-voltage', '24');
  await page.fill('#af-fault', '0');
  await page.locator('#arcflash-form button[type="submit"]').click();
  await expect(page.locator('#arcflash-result')).toContainText('Lower shock risk');
  expect(errors).toEqual([]);
});

test('service worker precaches every js part and bumps the cache version', async ({ page }) => {
  const response = await page.request.get('/sw.js');
  expect(response.ok()).toBe(true);
  const sw = await response.text();
  expect(sw).toContain('de-academy-v5');
  expect(sw).toContain('js/60-init.js');
  expect(sw).toContain('js/55-features.js');
  expect(sw).toContain('js/20-calculations.js');
  expect(sw).toContain('assets/vendor/jspdf/jspdf.umd.min.js');
  expect(sw).toContain('assets/vendor/jspdf/jspdf.plugin.autotable.min.js');
});

test('icons render from the subset fonts and PDF libraries stay lazy', async ({ page }) => {
  await page.goto('/');
  const barsContent = await page.locator('#menu-toggle .fa-bars')
    .evaluate(element => getComputedStyle(element, '::before').content);
  expect(barsContent).toContain('\uF0C9');
  const bellContent = await page.locator('#notifications-button .fa-bell')
    .evaluate(element => getComputedStyle(element, '::before').content);
  expect(bellContent).toContain('\uF0F3');
  expect(await page.evaluate(() => window.jspdf)).toBeUndefined();
});

test('app works offline after the service worker takes control', async ({ page }) => {
  await page.goto('/');
  await page.locator('#module-dashboard.active').waitFor();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#module-dashboard.active')).toBeVisible();
  await expect(page.locator('#dashboard-continue-learning')).toContainText('Continue');
});

test('new module buttons are translated by the language selector', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#lang-select', 'ha');
  await page.locator('.nav-item[data-module="backup-supply"]').click();
  await expect(page.locator('#transformer-form button[type="submit"]')).toHaveText('Yi girman transformer');
  await page.selectOption('#lang-select', 'en');
  await expect(page.locator('#transformer-form button[type="submit"]')).toHaveText('Size the transformer');
});

test('training module is translated by the language selector', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const navLabel = page.locator('.nav-item[data-module="training"] span');
  await expect(navLabel).toHaveText('Assessments & Drills');
  await page.selectOption('#lang-select', 'ha');
  await expect(navLabel).toHaveText('Gwaji da atisaye');
  await expect(page.locator('[data-i18n="rq.title"]')).toHaveText('Jerin sake dubawa na yau');
  await page.locator('.nav-item[data-module="training"]').click();
  await expect(page.locator('#module-training .section-heading h2')).toHaveText('Gwaji da atisaye');
  await expect(page.locator('#assessment-start')).toContainText('Fara gwaji');
  await page.selectOption('#lang-select', 'en');
  await expect(navLabel).toHaveText('Assessments & Drills');
  expect(errors).toEqual([]);
});

test('advanced AI lab trains and runs forecast, softmax classifier and anomaly models', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="ai-lab"]').click();
  await page.locator('#ai-load-demo').click();
  await page.locator('#ai-forecast-form button[type="submit"]').click();
  await expect(page.locator('#ai-forecast-result')).toContainText('Forecast');
  await page.locator('#ai-clf-form button[type="submit"]').click();
  await expect(page.locator('#ai-clf-result')).toContainText('Predicted class');
  await page.locator('#ai-anom-form button[type="submit"]').click();
  await expect(page.locator('#ai-anom-result')).toContainText('score');
  expect(errors).toEqual([]);
});

test('AI lab forecasts a time series, trains an MLP and saves a model snapshot', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="ai-lab"]').click();
  await page.locator('#ai-load-demo').click();
  await page.locator('#ai-series-form button[type="submit"]').click();
  await expect(page.locator('#ai-series-result')).toContainText('Demand forecast');
  await page.selectOption('#ai-clf-type', 'mlp');
  await page.locator('#ai-clf-form button[type="submit"]').click();
  await expect(page.locator('#ai-clf-result')).toContainText('Predicted class');
  await page.locator('#ai-save-models').click();
  await expect(page.locator('#ai-saved-models li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('AI lab evaluates a classifier and shows accuracy, per-class report and confusion matrix', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="ai-lab"]').click();
  await page.locator('#ai-load-demo').click();
  await page.locator('#ai-eval-run').click();
  await expect(page.locator('#ai-eval-result')).toContainText('Accuracy');
  await expect(page.locator('#ai-eval-result table')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('daily review queue lists due items on the dashboard', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#dashboard-review-queue')).toContainText('Not started');
  await expect(page.locator('#dashboard-review-queue [data-review-go]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('timed assessment scores answers and saves attempt history', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="training"]').click();
  await expect(page.locator('#module-training')).toBeVisible();
  await page.locator('#assessment-start').click();
  await expect(page.locator('#assessment-questions .assessment-question')).toHaveCount(10);
  await page.locator('#assessment-questions input[name="aq-0"]').first().check();
  await page.locator('#assessment-submit').click();
  await expect(page.locator('#assessment-result')).toContainText('Score:');
  await expect(page.locator('#assessment-questions .assessment-question.correct, #assessment-questions .assessment-question.incorrect')).toHaveCount(10);
  await expect(page.locator('#assessment-history')).toContainText('Attempts: 1');
  expect(errors).toEqual([]);
});

test('fault drill loads a circuit with the fault injected and accepts the correct diagnosis', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="training"]').click();
  await page.locator('[data-drill-start="drill-open-lamp"]').click();
  await expect(page.locator('#module-circuit-builder')).toBeVisible();
  await expect(page.locator('#circuit-fault')).toHaveValue('open');
  await expect(page.locator('.circuit-component')).toHaveCount(3);
  await page.locator('#simulate-circuit').click();
  await expect(page.locator('#sim-status')).toContainText('open circuit');
  await page.locator('#simulate-circuit').click();
  await expect(page.locator('#sim-v')).toHaveText('0');
  await page.locator('.nav-item[data-module="training"]').click();
  await expect(page.locator('#drill-detail')).toBeVisible();
  await page.locator('#drill-answer').selectOption('open');
  await page.locator('#drill-check').click();
  await expect(page.locator('#drill-feedback')).toContainText('Correct.');
  await expect(page.locator('#drill-score')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('load schedule CSV import adds schedule rows', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="load-schedule"]').click();
  const csv = 'Circuit,Load (kW),Qty,Power factor,Diversity,Phase\nImported lab bench,2.5,2,0.9,0.85,Phase B\n';
  await page.locator('#schedule-csv-file').setInputFiles({ name: 'loads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const names = await page.locator('#schedule-body .schedule-name').evaluateAll(elements => elements.map(element => element.value));
  expect(names).toEqual(['Lighting circuit', 'Socket outlets', 'Small motor', 'Imported lab bench']);
  await expect(page.locator('#schedule-connected')).not.toHaveText('0.00 kW');
  expect(errors).toEqual([]);
});

test('share link loads a project from the URL', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const sharedPath = await page.evaluate(() => {
    const encoded = window.DangoteAcademyCore.encodeProjectBundle({
      name: 'Shared Link Project',
      rows: [{ description: 'Shared cable', category: 'Cabling', quantity: 1, unit: 'Roll', price: 100 }],
      circuit: { version: 2, components: [], connections: [] }
    });
    return `/?project=${encoded}`;
  });
  await page.goto(sharedPath);
  await page.locator('.nav-item[data-module="boq"]').click();
  await expect(page.locator('#project-list')).toHaveValue('Shared Link Project');
  await expect(page.locator('#boq-body')).toContainText('Shared cable');
  expect(errors).toEqual([]);
});

test('project photo attaches as a compressed thumbnail and can be removed', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-module="boq"]').click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
  await page.locator('#project-photo-file').setInputFiles({ name: 'site-photo.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#project-photos .photo-item img')).toHaveCount(1);
  await page.locator('[data-photo-delete]').first().click();
  await expect(page.locator('#project-photos .photo-item img')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('certificates module opens and translates with the language selector', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const navLabel = page.locator('.nav-item[data-module="certificates"] span');
  await expect(navLabel).toHaveText('Certificates');
  await page.locator('.nav-item[data-module="certificates"]').click();
  await expect(page.locator('#module-certificates')).toBeVisible();
  await expect(page.locator('[data-i18n="cer.title"]')).toHaveText('Certificates');
  await expect(page.locator('[data-i18n="cer.noCertificates"]')).toBeVisible();
  await page.selectOption('#lang-select', 'ha');
  await expect(navLabel).toHaveText('Certificates');
  await expect(page.locator('[data-i18n="cer.title"]')).toHaveText('Certificates');
  await expect(page.locator('[data-i18n="cer.noCertificates"]')).toHaveText('Ba ivaluwa babu daga gobe. Kumile darussa, atisaye da binciken zuwa samun certificeti.');
  await page.selectOption('#lang-select', 'en');
  await expect(navLabel).toHaveText('Certificates');
  await expect(page.locator('[data-i18n="cer.noCertificates"]')).toHaveText('No completed milestones yet. Complete lessons, drills or assessments to unlock certificates.');
  expect(errors).toEqual([]);
});

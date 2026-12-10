
function renderStudentProgressSummary() {
  const summary = getStudentProgressSummary();
  const target = $('#student-progress-summary');
  if (target) target.innerHTML = `<span>Lessons <b>${summary.lessonsCompleted}/${summary.lessonsTotal}</b></span><span>Building scenarios <b>${summary.scenariosCompleted}/${summary.scenariosTotal}</b></span><span>Power-station cases <b>${summary.stationScenariosCompleted}/${summary.stationScenariosTotal}</b></span><span>Electronics cases <b>${summary.electronicsScenariosCompleted}/${summary.electronicsScenariosTotal}</b></span><span>PLC challenges <b>${summary.plcChallengesCompleted}/${summary.plcChallengesTotal}</b></span><span>PLC cases <b>${summary.plcScenariosCompleted}/${summary.plcScenariosTotal}</b></span><span>Attempts <b>${summary.attempts + summary.stationAttempts + summary.electronicsAttempts + summary.plcChallengesAttempts + summary.plcScenarioAttempts}</b></span><span>Submitted <b>${summary.projectsSubmitted}</b></span>`;
  renderDashboard();
}

function normalizeProjectStatus(status, fallback = 'draft') {
  const allowed = new Set(['draft', 'submitted', 'changes-requested', 'approved']);
  return allowed.has(status) ? status : fallback;
}

function getProjectReviewSummary(projects) {
  const summary = { total: projects.length, draft: 0, submitted: 0, changesRequested: 0, approved: 0 };
  projects.forEach(project => {
    const status = normalizeProjectStatus(project.status, 'draft');
    if (status === 'draft') summary.draft += 1;
    if (status === 'submitted') summary.submitted += 1;
    if (status === 'changes-requested') summary.changesRequested += 1;
    if (status === 'approved') summary.approved += 1;
  });
  return summary;
}

function renderReview() {
  const projects = getSavedProjects();
  const progress = getLessonProgress();
  const summary = getProjectReviewSummary(projects);
  const summaryText = `${projects.length} saved project${projects.length === 1 ? '' : 's'} Â· ${summary.submitted} awaiting review Â· ${summary.changesRequested} needs changes Â· ${summary.approved} approved Â· ${Object.keys(progress).length}/${guidedLessons.length} lessons complete`;
  $('#review-summary').textContent = summaryText;

  const queueSummary = $('#review-queue-summary');
  if (!queueSummary) {
    const root = $('#module-review');
    if (root) {
      const summaryNode = document.createElement('div');
      summaryNode.id = 'review-queue-summary';
      summaryNode.className = 'review-summary-row';
      root.insertBefore(summaryNode, root.querySelector('.review-grid'));
    }
  }
  const summaryContainer = $('#review-queue-summary');
  if (summaryContainer) {
    summaryContainer.innerHTML = `
      <span class="status-pill pending">Awaiting review: <strong>${summary.submitted}</strong></span>
      <span class="status-pill warning">Changes requested: <strong>${summary.changesRequested}</strong></span>
      <span class="status-pill success">Approved: <strong>${summary.approved}</strong></span>
      <span class="status-pill neutral">Drafts: <strong>${summary.draft}</strong></span>
    `;
  }

  $('#review-projects').innerHTML = projects.length ? projects.map(project => {
    const history = Array.isArray(project.reviewHistory) ? project.reviewHistory : [];
    const status = normalizeProjectStatus(project.status, 'draft');
    const plcSummary = project.plc
      ? `<small>PLC: ${escapeHtml(plcPrograms[project.plc.programId]?.title || 'Saved ladder')} Â· ${project.plc.model.rungs.length} rung${project.plc.model.rungs.length === 1 ? '' : 's'}</small>`
      : '';
    return `<article class="review-card" data-project="${escapeHtml(project.name)}"><div><strong>${escapeHtml(project.name)}</strong><small>Owner: ${escapeHtml(project.owner?.name || 'Local learner')} Â· Saved ${escapeHtml(new Date(project.savedAt).toLocaleString())}</small>${plcSummary}<span class="status ${status === 'approved' ? 'success' : status === 'changes-requested' ? 'danger' : status === 'submitted' ? 'info' : 'info'}">${escapeHtml(status)}</span><small>${project.resubmissionCount || 0} resubmission${project.resubmissionCount === 1 ? '' : 's'} Â· ${history.length} review event${history.length === 1 ? '' : 's'}</small>${project.comments ? `<p class="review-comment"><strong>Latest feedback:</strong> ${escapeHtml(project.comments)}</p>` : ''}<details><summary>Review history</summary><ul>${history.length ? history.map(event => `<li>${escapeHtml(event.action)} Â· ${escapeHtml(event.actor || 'Unknown')} Â· ${escapeHtml(new Date(event.at).toLocaleString())}${event.comment ? ` â€” ${escapeHtml(event.comment)}` : ''}</li>`).join('') : '<li>No history yet.</li>'}</ul></details></div><div class="review-actions"><textarea class="review-comment-input" data-role="instructor,administrator" data-name="${escapeHtml(project.name)}" maxlength="500" placeholder="Comment for the student" ${status !== 'submitted' ? 'disabled' : ''}>${escapeHtml(project.comments || '')}</textarea><div class="button-row" data-role="instructor,administrator"><button class="secondary-button review-action" data-name="${escapeHtml(project.name)}" data-status="approved" ${status !== 'submitted' ? 'disabled' : ''}>Approve</button><button class="secondary-button review-action" data-name="${escapeHtml(project.name)}" data-status="changes-requested" ${status !== 'submitted' ? 'disabled' : ''}>Request changes</button></div></div></article>`;
  }).join('') : '<div class="review-empty-state" data-role="instructor,administrator"><p class="muted">Save a project to review it here.</p></div>';
  applyRoleControls();
  renderStudentProgressSummary();
}

function updateProjectReviewStatus(name, status) {
  if (!canReviewProjects()) {
    showToast('Only instructors and administrators can review projects.');
    return false;
  }
  if (!['approved', 'changes-requested'].includes(status)) {
    showToast('Choose a valid review status.');
    return false;
  }
  const project = getSavedProjects().find(item => item.name === name);
  if (!project || project.status !== 'submitted') {
    showToast('Only submitted projects can be reviewed.');
    return false;
  }
  const commentInput = $$('.review-comment-input').find(input => input.dataset.name === name);
  const comment = commentInput?.value.trim() || project.comments || '';
  const now = new Date().toISOString();
  const projects = getSavedProjects().map(project => {
    if (project.name !== name) return project;
    const history = Array.isArray(project.reviewHistory) ? project.reviewHistory : [];
    return { ...project, status, comments: comment, reviewedAt: now, reviewer: getProfile().name, reviewHistory: [...history, { action: status === 'approved' ? 'Approved' : 'Requested changes', actor: getProfile().name, at: now, comment }] };
  });
  localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
  projectsChangedDuringStartup = true;
  persistProjects(projects);
  renderReview();
  showToast(`Project marked ${status}.`);
  return true;
}

function submitNamedProject() {
  if (getRole() !== 'student') {
    showToast('Only student profiles can submit projects.');
    return false;
  }
  const name = $('#project-name')?.value.trim();
  if (!name) {
    showToast('Enter a project name before submitting.');
    return false;
  }
  const project = getSavedProjects().find(item => item.name === name);
  if (!project) {
    showToast('Save the project before submitting it.');
    return false;
  }
  const activeSnapshot = projectSnapshot(name);
  if (JSON.stringify(project.rows || []) !== JSON.stringify(activeSnapshot.rows) ||
    JSON.stringify(project.circuit || {}) !== JSON.stringify(activeSnapshot.circuit) ||
    JSON.stringify(project.schedule || null) !== JSON.stringify(activeSnapshot.schedule) ||
    JSON.stringify(project.calculationInputs || null) !== JSON.stringify(activeSnapshot.calculationInputs) ||
    JSON.stringify(project.motorDesignInputs || null) !== JSON.stringify(activeSnapshot.motorDesignInputs) ||
    JSON.stringify(project.commissioning || getDefaultCommissioningSnapshot()) !== JSON.stringify(activeSnapshot.commissioning) ||
    JSON.stringify(project.standardsReview || getDefaultStandardsReviewSnapshot()) !== JSON.stringify(activeSnapshot.standardsReview)) {
    showToast('Save the latest project changes before submitting.');
    return false;
  }
  if (project.owner?.studentId
    ? project.owner.studentId !== getProfile().studentId
    : project.owner?.name && project.owner.name !== getProfile().name) {
    showToast('You can only submit projects owned by your profile.');
    return false;
  }
  if (['submitted', 'approved'].includes(project.status)) {
    showToast('This project is already submitted or approved.');
    return false;
  }
  const now = new Date().toISOString();
  const resubmission = project.status === 'changes-requested';
  const updated = getSavedProjects().map(item => item.name === name ? {
    ...item,
    status: 'submitted',
    submittedAt: now,
    submittedBy: getProfile().name,
    resubmissionCount: (item.resubmissionCount || 0) + (resubmission ? 1 : 0),
    reviewHistory: [...(Array.isArray(item.reviewHistory) ? item.reviewHistory : []), { action: resubmission ? 'Resubmitted' : 'Submitted', actor: getProfile().name, at: now }]
  } : item);
  localStorage.setItem('dangote-academy-projects', JSON.stringify(updated));
  projectsChangedDuringStartup = true;
  persistProjects(updated);
  renderReview();
  renderStudentProgressSummary();
  showToast(resubmission ? 'Project resubmitted for instructor review.' : 'Project submitted for instructor review.');
  syncSubmittedProjectToCloud(updated.find(item => item.name === name));
  return true;
}

function renderAdminTools() {
  const target = $('#admin-management');
  if (!target) return;
  const profiles = getStoredProfiles();
  const projects = getSavedProjects();
  target.innerHTML = `<p class="muted">${profiles.length} local profile${profiles.length === 1 ? '' : 's'} Â· ${projects.length} project${projects.length === 1 ? '' : 's'} stored offline.</p><div class="admin-list">${profiles.map(profile => `<span>${escapeHtml(profile.name)} Â· ${escapeHtml(profile.role)}${profile.studentId ? ` Â· ${escapeHtml(profile.studentId)}` : ''}</span>`).join('') || '<span>No additional profiles saved.</span>'}</div>`;
}

function insertLoadScheduleModule() {
  const section = document.createElement('section');
  section.className = 'module';
  section.id = 'module-load-schedule';
  section.innerHTML = `<div class="section-heading"><div><p class="eyebrow accent">Engineering tools</p><h2>Load schedule & design checks</h2><p class="muted">Build a training load schedule and review diversified demand before cable selection.</p></div><span class="demo-note"><i class="fa-solid fa-circle-info"></i> Training estimate</span></div><div class="schedule-toolbar"><label>System phase<select id="schedule-phase"><option value="1">Single phase Â· 230 V</option><option value="3">Three phase Â· 400 V</option></select></label><label>Installation method<select id="schedule-method"><option value="clipped">Clipped direct</option><option value="conduit">Enclosed in conduit</option><option value="tray">Cable tray</option><option value="ground">Direct in ground</option></select></label><label>RCD protection<select id="schedule-rcd"><option value="recommended">Recommended</option><option value="not-required">Not required for this exercise</option></select></label><button class="secondary-button" id="add-load-row"><i class="fa-solid fa-plus"></i> Add circuit</button><button class="primary-button" id="calculate-schedule"><i class="fa-solid fa-calculator"></i> Recalculate schedule</button><button class="secondary-button" id="import-schedule-csv"><i class="fa-solid fa-file-csv"></i> <span data-i18n="btn.importCsv">Import CSV</span></button><button class="secondary-button" id="download-schedule-template"><i class="fa-solid fa-download"></i> <span data-i18n="btn.csvTemplate">CSV template</span></button><input type="file" id="schedule-csv-file" accept=".csv,text/csv" hidden></div><article class="panel table-panel"><div class="table-scroll"><table class="schedule-table"><thead><tr><th>Circuit</th><th>Load (kW)</th><th>Qty</th><th>Power factor</th><th>Diversity</th><th>Phase</th><th>Action</th></tr></thead><tbody id="schedule-body"></tbody></table></div></article><div class="schedule-results"><article class="stat-card blue"><span>Connected load</span><strong id="schedule-connected">0.00 kW</strong><small>Total installed load</small></article><article class="stat-card yellow"><span>Diversified demand</span><strong id="schedule-demand">0.00 kW</strong><small>After diversity factors</small></article><article class="stat-card green"><span>Estimated design current</span><strong id="schedule-current">0.00 A</strong><small>Based on selected phase</small></article><article class="protection-card" id="protection-result"><div><span>Protection review</span><strong id="schedule-protection">--</strong></div><small id="schedule-capacity">Cable capacity: --</small><small id="schedule-rcd-result">RCD: --</small><small id="schedule-balance-result">Phase balance: --</small><small id="schedule-neutral-result">Estimated neutral: --</small></article><article class="schedule-status" id="schedule-status"><i class="fa-solid fa-circle-check"></i><div><strong>Ready for review</strong><p>Check protective devices and installation conditions against the applicable standard.</p></div></article></div><article class="panel plot-panel"><div class="panel-heading"><div><p class="eyebrow">Phase analysis</p><h3>Estimated current by phase</h3></div><span class="demo-note">Schedule model</span></div><div id="schedule-phase-plot" class="engineering-plot" role="img" aria-label="Phase current plot appears after schedule calculation."></div><p class="plot-note">Phase current is estimated from schedule demand and power factor. Verify conductor and neutral calculations to the applicable standard.</p></article>`;
  $('.page-content').appendChild(section);
  [['Lighting circuit', 1.2, 1, .95, .8], ['Socket outlets', 3, 1, .9, .6], ['Small motor', 4, 1, .82, .7]].forEach(row => addScheduleRow(...row));
}

function addScheduleRow(name = 'New circuit', load = 1, quantity = 1, pf = .9, diversity = .8, phase = 'phase-a') {
  const row = document.createElement('tr');
  row.innerHTML = `<td><input class="schedule-name" value="${escapeHtml(name)}" maxlength="60"></td><td><input class="schedule-load" type="number" value="${escapeHtml(load)}" min="0" step="0.1"></td><td><input class="schedule-qty" type="number" value="${escapeHtml(quantity)}" min="1" step="1"></td><td><input class="schedule-pf" type="number" value="${escapeHtml(pf)}" min="0.01" max="1" step="0.01"></td><td><input class="schedule-diversity" type="number" value="${escapeHtml(diversity)}" min="0.01" max="1" step="0.01"></td><td><select class="schedule-row-phase" aria-label="Circuit phase"><option value="phase-a">Phase A</option><option value="phase-b">Phase B</option><option value="phase-c">Phase C</option></select></td><td><button class="delete-schedule-row" aria-label="Delete circuit"><i class="fa-solid fa-trash"></i></button></td>`;
  $('#schedule-body').appendChild(row);
  $('.schedule-row-phase', row).value = phase;
}

function getLoadScheduleSnapshot() {
  return {
    phase: Number($('#schedule-phase').value),
    method: $('#schedule-method').value,
    rcd: $('#schedule-rcd').value,
    rows: $$('#schedule-body tr').map(row => ({
      name: $('.schedule-name', row).value,
      load: $('.schedule-load', row).value,
      quantity: $('.schedule-qty', row).value,
      pf: $('.schedule-pf', row).value,
      diversity: $('.schedule-diversity', row).value,
      phase: $('.schedule-row-phase', row).value
    }))
  };
}

function getLoadSizingInputs() {
  return {
    phase: $('#calc-phase').value,
    loadType: $('#calc-load-type').value,
    loadValue: $('#calc-load-value').value,
    pf: $('#calc-pf').value,
    diversity: $('#calc-diversity').value,
    cableLength: $('#calc-length').value,
    ambientFactor: $('#calc-ambient').value,
    groupingFactor: $('#calc-grouping').value,
    installMethod: $('#calc-install-method').value
  };
}

function setFieldValidity(field, valid, message = '') {
  if (!field) return false;
  field.setAttribute('aria-invalid', String(!valid));
  if (typeof field.setCustomValidity === 'function') {
    field.setCustomValidity(message);
  }
  return valid;
}

function validateFormField(field, { label, min, max, integer = false, required = true } = {}) {
  if (!field) return false;
  const value = Number(field.value);
  const hasValue = field.value !== '' && field.value.trim() !== '';
  const validNumber = hasValue && Number.isFinite(value);
  const validRange = validNumber && (!Number.isFinite(min) || value >= min) && (!Number.isFinite(max) || value <= max) &&
    (!integer || Number.isInteger(value));
  const needsInput = required ? hasValue : true;
  const valid = needsInput && validRange;
  const message = `${label} must be ${integer ? 'a whole number' : 'a valid value'}${Number.isFinite(min) && Number.isFinite(max) ? ` between ${min} and ${max}` : Number.isFinite(min) ? ` greater than or equal to ${min}` : Number.isFinite(max) ? ` less than or equal to ${max}` : ''}.`;
  const ok = setFieldValidity(field, valid, valid ? '' : message);
  if (!ok && typeof field.reportValidity === 'function') field.reportValidity();
  return ok;
}

function validateLoadSizingField(field, { label, min, max, integer = false } = {}) {
  return validateFormField(field, { label, min, max, integer });
}

function isValidLoadSizingInputs(inputs) {
  const numericDraft = value => (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 32 && (value === '' || Number.isFinite(Number(value))));
  return Boolean(inputs && typeof inputs === 'object' && !Array.isArray(inputs) &&
    [1, 3].includes(Number(inputs.phase)) && ['kw', 'hp', 'amps'].includes(inputs.loadType) &&
    ['clipped', 'conduit', 'tray', 'ground'].includes(inputs.installMethod) &&
    [1, .94, .87].includes(Number(inputs.ambientFactor)) &&
    [1, .8, .7].includes(Number(inputs.groupingFactor)) &&
    ['loadValue', 'pf', 'diversity', 'cableLength'].every(key => numericDraft(inputs[key])));
}

function invalidateLoadSizingResult() {
  lastCalculation = null;
  if ($('#add-to-boq')) $('#add-to-boq').disabled = true;
  if ($('#res-capacity-warning')) {
    $('#res-capacity-warning').textContent = 'Inputs changed; recalculate before using this result.';
    $('#res-capacity-warning').className = 'warning';
  }
}

function restoreLoadSizingInputs(inputs) {
  if (!isValidLoadSizingInputs(inputs)) throw new Error('Invalid load sizing inputs.');
  $('#calc-phase').value = String(inputs.phase);
  $('#calc-load-type').value = inputs.loadType;
  $('#calc-load-value').value = inputs.loadValue;
  $('#calc-pf').value = inputs.pf;
  $('#calc-diversity').value = inputs.diversity;
  $('#calc-length').value = inputs.cableLength;
  $('#calc-ambient').value = ['1', '.94', '.87'].find(value => Number(value) === Number(inputs.ambientFactor));
  $('#calc-grouping').value = ['1', '.8', '.7'].find(value => Number(value) === Number(inputs.groupingFactor));
  $('#calc-install-method').value = inputs.installMethod;
  calculateLoad({ preventDefault() {} });
}

function isValidLoadScheduleSnapshot(schedule) {
  const numericDraft = value => (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 32 && (value === '' || Number.isFinite(Number(value))));
  return Boolean(schedule && typeof schedule === 'object' && !Array.isArray(schedule) &&
    [1, 3].includes(schedule.phase) &&
    ['clipped', 'conduit', 'tray', 'ground'].includes(schedule.method) &&
    ['recommended', 'not-required'].includes(schedule.rcd) &&
    Array.isArray(schedule.rows) && schedule.rows.length <= 500 &&
    schedule.rows.every(row => row && typeof row.name === 'string' && row.name.length <= 60 &&
      numericDraft(row.load) && numericDraft(row.quantity) &&
      numericDraft(row.pf) && numericDraft(row.diversity) &&
      ['phase-a', 'phase-b', 'phase-c'].includes(row.phase)));
}

function restoreLoadSchedule(schedule) {
  if (!isValidLoadScheduleSnapshot(schedule)) throw new Error('Invalid load schedule.');
  $('#schedule-phase').value = String(schedule.phase);
  $('#schedule-method').value = schedule.method;
  $('#schedule-rcd').value = schedule.rcd;
  $('#schedule-body').innerHTML = '';
  schedule.rows.forEach(row => addScheduleRow(
    row.name, row.load, row.quantity, row.pf, row.diversity, row.phase
  ));
  if (schedule.rows.length) calculateSchedule();
  else clearScheduleResults();
}

function resetLoadSchedule() {
  $('#schedule-phase').value = '1';
  $('#schedule-method').value = 'clipped';
  $('#schedule-rcd').value = 'recommended';
  $('#schedule-body').innerHTML = '';
  clearScheduleResults();
}

function clearScheduleResults() {
  lastScheduleResult = null;
  $('#schedule-connected').textContent = '--';
  $('#schedule-demand').textContent = '--';
  $('#schedule-current').textContent = '--';
  $('#schedule-protection').textContent = 'No saved schedule';
  $('#schedule-capacity').textContent = 'Add a load circuit to calculate capacity.';
  $('#schedule-rcd-result').textContent = 'RCD: --';
  $('#schedule-balance-result').textContent = 'Phase balance: --';
  $('#schedule-neutral-result').textContent = 'Estimated neutral: --';
  $('#schedule-status').className = 'schedule-status';
  $('#schedule-status').querySelector('strong').textContent = 'Ready for review';
  $('#schedule-status').querySelector('p').textContent = 'Add a load circuit to calculate a schedule. Verify the applicable standard before use.';
}

function calculateSchedule() {
  clearEngineeringPlot('schedule-phase-plot', 'Correct the schedule inputs to plot phase currents.');
  const scheduleRows = $$('#schedule-body tr');
  const validRows = scheduleRows.length > 0 && scheduleRows.every(row => {
    const load = Number($('.schedule-load', row).value);
    const qty = Number($('.schedule-qty', row).value);
    const pf = Number($('.schedule-pf', row).value);
    const diversity = Number($('.schedule-diversity', row).value);
    const fields = [
      { field: $('.schedule-load', row), label: 'Circuit load', min: 0, max: Number.MAX_SAFE_INTEGER },
      { field: $('.schedule-qty', row), label: 'Circuit quantity', min: 1 },
      { field: $('.schedule-pf', row), label: 'Circuit power factor', min: 0.01, max: 1 },
      { field: $('.schedule-diversity', row), label: 'Circuit diversity', min: 0.01, max: 1 }
    ];
    return fields.every(item => validateFormField(item.field, item)) && [load, qty, pf, diversity].every(value => Number.isFinite(value));
  });
  if (!validRows) {
    lastScheduleResult = null;
    $('#schedule-connected').textContent = '--';
    $('#schedule-demand').textContent = '--';
    $('#schedule-current').textContent = '--';
    $('#schedule-protection').textContent = 'Review inputs';
    $('#schedule-capacity').textContent = 'Check the highlighted circuit values before calculating.';
    $('#schedule-status').className = 'schedule-status review';
    $('#schedule-status').querySelector('strong').textContent = 'Review required';
    $('#schedule-status').querySelector('p').textContent = 'Fix the highlighted circuit values before calculating this schedule.';
    return;
  }
  const result = window.DangoteAcademyCore.calculateScheduleSizing({
    phase: Number($('#schedule-phase').value),
    method: $('#schedule-method').value,
    rcd: $('#schedule-rcd').value,
    rows: scheduleRows.map(row => ({
      load: Number($('.schedule-load', row).value),
      quantity: Number($('.schedule-qty', row).value),
      pf: Number($('.schedule-pf', row).value),
      diversity: Number($('.schedule-diversity', row).value),
      phase: $('.schedule-row-phase', row).value
    }))
  });
  if (!result.valid) {
    lastScheduleResult = null;
    $('#schedule-connected').textContent = '--';
    $('#schedule-demand').textContent = '--';
    $('#schedule-current').textContent = '--';
    $('#schedule-protection').textContent = 'Review inputs';
    $('#schedule-capacity').textContent = result.error;
    $('#schedule-status').className = 'schedule-status review';
    $('#schedule-status').querySelector('strong').textContent = 'Review required';
    $('#schedule-status').querySelector('p').textContent = result.error;
    showToast(result.error);
    return;
  }
  lastScheduleResult = result;
  renderEngineeringPlot('schedule-phase-plot', {
    xLabel: 'Phase index',
    yLabel: 'Estimated current (A)',
    series: [{
      name: 'Phase A / B / C',
      points: ['phase-a', 'phase-b', 'phase-c'].map((phase, index) => ({
        x: index + 1,
        y: Number(result.phaseCurrents[phase]) || 0
      }))
    }]
  });
  $('#schedule-connected').textContent = `${result.connected.toFixed(2)} kW`;
  $('#schedule-demand').textContent = `${result.demand.toFixed(2)} kW`;
  $('#schedule-current').textContent = `${result.current.toFixed(2)} A`;
  $('#schedule-protection').textContent = `${result.breakerRating ? `${result.breakerRating}A Type C` : 'No coordinated breaker'} Â· ${result.cable.size} mmÂ²`;
  $('#schedule-capacity').textContent = `Derated cable capacity: ${result.deratedCapacity.toFixed(1)} A`;
  $('#schedule-rcd-result').textContent = `RCD: ${$('#schedule-rcd').value === 'recommended' ? '30 mA protection recommended' : 'Confirm requirement separately'}`;
  $('#schedule-balance-result').textContent = `Phase balance: ${result.balancePercent.toFixed(1)}% spread`;
  $('#schedule-neutral-result').textContent = `Estimated neutral: ${result.neutralCurrent.toFixed(2)} A`;
  const status = $('#schedule-status');
  status.className = `schedule-status ${result.needsReview ? 'review' : ''}`;
  status.querySelector('strong').textContent = result.needsReview ? 'Review required' : 'Protection coordinated for exercise';
  status.querySelector('p').textContent = result.needsReview ? `Verify feeder protection, cable capacity, phase balance, and applicable standards before use.${result.phaseWarnings.length ? ` ${result.phaseWarnings.join('. ')}.` : ''}` : 'The training breaker is within the selected cable capacity after derating.';
}

function getMotorDesignInputs() {
  return {
    powerKw: $('#motor-power').value,
    voltage: $('#motor-voltage').value,
    powerFactor: $('#motor-pf').value,
    efficiency: $('#motor-efficiency').value,
    startingCurrentMultiple: $('#motor-start-multiple').value,
    cableLength: $('#motor-length').value,
    installMethod: $('#motor-install-method').value,
    ambientFactor: $('#motor-ambient').value,
    groupingFactor: $('#motor-grouping').value
  };
}

function isValidMotorDesignInputs(inputs) {
  const numericDraft = value => (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 32 && value !== '' && Number.isFinite(Number(value)));
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs) ||
    !['powerKw', 'voltage', 'powerFactor', 'efficiency', 'startingCurrentMultiple', 'cableLength', 'ambientFactor', 'groupingFactor'].every(key => numericDraft(inputs[key])) ||
    !['clipped', 'conduit', 'tray', 'ground'].includes(inputs.installMethod)) {
    return false;
  }
  const numericInputs = Object.fromEntries(Object.entries(inputs).map(([key, value]) => [
    key,
    key === 'installMethod' ? value : Number(value)
  ]));
  return window.DangoteAcademyCore.calculateMotorDesign(numericInputs).valid;
}

function calculateMotorFeeder(event) {
  event?.preventDefault();
  clearEngineeringPlot('motor-design-plot', 'Enter valid motor inputs to plot the feeder estimate.');
  const rawInputs = getMotorDesignInputs();
  const fieldChecks = [
    { field: $('#motor-power'), label: 'Motor output', min: 0.1 },
    { field: $('#motor-voltage'), label: 'Supply voltage', min: 1 },
    { field: $('#motor-pf'), label: 'Power factor', min: 0.01, max: 1 },
    { field: $('#motor-efficiency'), label: 'Efficiency', min: 0.01, max: 1 },
    { field: $('#motor-start-multiple'), label: 'Starting current multiple', min: 1 },
    { field: $('#motor-length'), label: 'Cable length', min: 1 },
    { field: $('#motor-ambient'), label: 'Ambient factor', min: 0.01, max: 1 },
    { field: $('#motor-grouping'), label: 'Grouping factor', min: 0.01, max: 1 }
  ];
  const allFieldsValid = fieldChecks.every(item => validateFormField(item.field, item));
  if (!allFieldsValid) {
    $('#motor-result-current').textContent = '--';
    $('#motor-result-start').textContent = '--';
    $('#motor-result-cable').textContent = '--';
    $('#motor-result-breaker').textContent = '--';
    $('#motor-result-drop').textContent = '--';
    $('#motor-result-capacity').textContent = 'Check the highlighted motor inputs.';
    $('#motor-result-warning').textContent = 'Check the highlighted motor inputs before using the estimate.';
    $('#motor-result-warning').className = 'warning';
    return false;
  }
  const inputs = Object.fromEntries(Object.entries(rawInputs).map(([key, value]) => [
    key,
    key === 'installMethod' ? value : Number(value)
  ]));
  const result = window.DangoteAcademyCore.calculateMotorDesign(inputs);
  lastMotorDesign = null;
  if (!result.valid) {
    $('#motor-result-current').textContent = '--';
    $('#motor-result-start').textContent = '--';
    $('#motor-result-cable').textContent = '--';
    $('#motor-result-breaker').textContent = '--';
    $('#motor-result-drop').textContent = '--';
    $('#motor-result-capacity').textContent = result.error;
    $('#motor-result-warning').textContent = result.error;
    $('#motor-result-warning').className = 'warning';
    return false;
  }
  $('#motor-result-current').textContent = result.current.toFixed(2);
  $('#motor-result-start').textContent = result.startingCurrent.toFixed(2);
  $('#motor-result-start-note').textContent = `${result.startingCurrentMultiple}Ã— multiplier Â· confirm from motor/starter data`;
  $('#motor-result-cable').textContent = `${result.cable.size} mmÂ²`;
  $('#motor-result-breaker').textContent = result.breakerRating ? `${result.breakerRating} A (training table)` : 'No coordinated rating';
  $('#motor-result-drop').textContent = `${result.voltageDrop} V Â· ${result.voltageDropPercent.toFixed(2)}%`;
  $('#motor-result-capacity').textContent = `Derated capacity ${result.actualCapacity} A Â· ${result.methodLabel} Â· ${result.cableLength} m`;
  const adequate = result.withinCapacity && result.protectionCoordinated;
  $('#motor-result-warning').textContent = adequate
    ? 'Training estimate only. Confirm motor nameplate current, starting conditions, fault protection, and applicable installation requirements before design approval.'
    : 'No adequate cable and breaker combination is available in this training table. Recheck inputs and have the design reviewed.';
  $('#motor-result-warning').className = adequate ? 'muted' : 'warning';
  const powerMax = inputs.powerKw;
  const motorPoints = Array.from({ length: 11 }, (_, index) => {
    const powerKw = powerMax * (index + 1) / 10;
    const curve = window.DangoteAcademyCore.calculateMotorDesign({ ...inputs, powerKw });
    return curve.valid ? { x: powerKw, y: curve.current } : null;
  }).filter(Boolean);
  renderEngineeringPlot('motor-design-plot', {
    xLabel: 'Motor output (kW)',
    yLabel: 'Estimated current (A)',
    series: [{ name: 'Full-load current', points: motorPoints }]
  });
  lastMotorDesign = { inputs: rawInputs, ...result };
  return true;
}

function restoreMotorDesignInputs(inputs) {
  if (!isValidMotorDesignInputs(inputs)) throw new Error('Invalid motor design inputs.');
  $('#motor-power').value = inputs.powerKw;
  $('#motor-voltage').value = inputs.voltage;
  $('#motor-pf').value = inputs.powerFactor;
  $('#motor-efficiency').value = inputs.efficiency;
  $('#motor-start-multiple').value = inputs.startingCurrentMultiple;
  $('#motor-length').value = inputs.cableLength;
  $('#motor-install-method').value = inputs.installMethod;
  $('#motor-ambient').value = String(inputs.ambientFactor);
  $('#motor-grouping').value = String(inputs.groupingFactor);
  if (!calculateMotorFeeder()) throw new Error('Invalid motor design inputs.');
}

function getDefaultCommissioningSnapshot() {
  return commissioningChecks.map(check => ({ id: check.id, status: 'not-recorded', note: '' }));
}

function getCommissioningSnapshot() {
  return commissioningChecks.map(check => {
    const card = $(`[data-commissioning-check="${check.id}"]`);
    return {
      id: check.id,
      status: $('.commissioning-status', card)?.value || 'not-recorded',
      note: $('.commissioning-note', card)?.value || ''
    };
  });
}

function isValidCommissioningSnapshot(checks) {
  return Array.isArray(checks) && checks.length === commissioningChecks.length &&
    new Set(checks.map(item => item?.id)).size === commissioningChecks.length &&
    checks.every(item => commissioningChecks.some(check => check.id === item?.id) &&
      commissioningStatuses.includes(item.status) &&
      typeof item.note === 'string' && item.note.length <= 500);
}

function renderCommissioningChecks(checks = getDefaultCommissioningSnapshot()) {
  if (!isValidCommissioningSnapshot(checks)) throw new Error('Invalid installation record.');
  const byId = new Map(checks.map(item => [item.id, item]));
  $('#commissioning-checks').innerHTML = commissioningChecks.map(check => {
    const item = byId.get(check.id);
    return `<article class="commissioning-card" data-commissioning-check="${check.id}"><div><h4>${escapeHtml(check.title)}</h4><p>${escapeHtml(check.description)}</p></div><label>Status<select class="commissioning-status"><option value="not-recorded" ${item.status === 'not-recorded' ? 'selected' : ''}>Not recorded</option><option value="recorded" ${item.status === 'recorded' ? 'selected' : ''}>Recorded by competent person</option><option value="review" ${item.status === 'review' ? 'selected' : ''}>Needs review</option></select></label><label>Evidence reference or action note<textarea class="commissioning-note" maxlength="500" rows="2" placeholder="e.g. test sheet reference or outstanding action">${escapeHtml(item.note)}</textarea></label></article>`;
  }).join('');
  updateCommissioningProgress();
}

function updateCommissioningProgress() {
  if (!$('#commissioning-checks')) return;
  const checks = getCommissioningSnapshot();
  const recorded = checks.filter(item => item.status === 'recorded').length;
  const review = checks.filter(item => item.status === 'review').length;
  $('#installation-progress').textContent = `${recorded} / ${commissioningChecks.length} recorded`;
  $('#installation-progress').parentElement.setAttribute('aria-label', `${recorded} checks recorded by a competent person, ${review} need review`);
}

function persistCommissioningDraft() {
  const checks = getCommissioningSnapshot();
  localStorage.setItem('dangote-academy-installation', JSON.stringify(checks));
  updateCommissioningProgress();
}

function restoreCommissioningChecks(checks) {
  const restored = checks || getDefaultCommissioningSnapshot();
  renderCommissioningChecks(restored);
  persistCommissioningDraft();
}

function getSavedCommissioningDraft() {
  const saved = localStorage.getItem('dangote-academy-installation');
  if (!saved) return getDefaultCommissioningSnapshot();
  try {
    const checks = JSON.parse(saved);
    if (!isValidCommissioningSnapshot(checks)) throw new Error('Saved installation record has an unsupported format.');
    return checks;
  } catch (error) {
    console.error('Saved installation record could not be restored.', error);
    showToast('Saved installation records are invalid; a new checklist was opened.');
    return getDefaultCommissioningSnapshot();
  }
}

function getDefaultStandardsReviewSnapshot() {
  return {
    jurisdiction: 'Nigeria',
    standard: 'NESIS Regulations (proposed basis; applicability to be confirmed)',
    edition: '2015',
    amendments: '',
    reviewerName: '',
    reviewerQualification: '',
    reviewerAuthorizationReference: '',
    reviewerOrganization: '',
    reviewDate: '',
    sourceReferences: [
      'NEMSA NESIS Regulations 2015: https://nemsa.gov.ng/wp-content/uploads/2019/11/NESIS-Regulations-2015-1-1.pdf',
      'NEMSA standards, policies and guidelines: https://web.nemsa.gov.ng/regulations',
      'ECOWAS document supplied for review: https://eis.ecowas.int/assets/front/medias/doc/media_20231011104957.pdf',
      'Standards Organisation of Nigeria: https://son.gov.ng/',
      'SON Digital Standards Platform: https://nnsdp.son.gov.ng/',
      'NEMSA accreditation: https://nemsa.gov.ng/wp-content/uploads/2025/08/NEMSA_Accreditation_Certificate.pdf',
      'NEMSA certification route: https://nemsa.gov.ng/competency-certification/'
    ].join('\n'),
    reviewerDeclaration: false,
    checks: standardsReviewChecks.map(check => ({ id: check.id, status: 'not-reviewed', note: '' }))
  };
}

function getStandardsReviewCrosswalk() {
  return standardsReviewCrosswalk.map(item => ({ ...item }));
}

function isValidStandardsReviewSnapshot(review) {
  const textLimits = {
    jurisdiction: 120,
    standard: 180,
    edition: 100,
    amendments: 300,
    reviewerName: 100,
    reviewerQualification: 160,
    reviewerAuthorizationReference: 180,
    reviewerOrganization: 140,
    sourceReferences: 600
  };
  return Boolean(review && typeof review === 'object' && !Array.isArray(review) &&
    Object.entries(textLimits).every(([key, maxLength]) =>
      (key === 'reviewerAuthorizationReference' && review[key] === undefined ||
        typeof review[key] === 'string' && review[key].length <= maxLength)) &&
    typeof review.reviewerDeclaration === 'boolean' &&
    typeof review.reviewDate === 'string' &&
    (review.reviewDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(review.reviewDate)) &&
    Array.isArray(review.checks) && review.checks.length === standardsReviewChecks.length &&
    new Set(review.checks.map(item => item?.id)).size === standardsReviewChecks.length &&
    review.checks.every(item => standardsReviewChecks.some(check => check.id === item?.id) &&
      standardsReviewStatuses.includes(item.status) &&
      typeof item.note === 'string' && item.note.length <= 500));
}

function getStandardsReviewSnapshot() {
  const checks = standardsReviewChecks.map(check => {
    const card = $(`[data-standards-check="${check.id}"]`);
    return {
      id: check.id,
      status: $('.standards-review-status', card)?.value || 'not-reviewed',
      note: $('.standards-review-note', card)?.value || ''
    };
  });
  return {
    jurisdiction: $('#standards-jurisdiction')?.value.trim() || '',
    standard: $('#standards-name')?.value.trim() || '',
    edition: $('#standards-edition')?.value.trim() || '',
    amendments: $('#standards-amendments')?.value.trim() || '',
    reviewerName: $('#standards-reviewer-name')?.value.trim() || '',
    reviewerQualification: $('#standards-reviewer-qualification')?.value.trim() || '',
    reviewerAuthorizationReference: $('#standards-reviewer-authorization')?.value.trim() || '',
    reviewerOrganization: $('#standards-reviewer-organization')?.value.trim() || '',
    reviewDate: $('#standards-review-date')?.value || '',
    sourceReferences: $('#standards-source-references')?.value.trim() || '',
    reviewerDeclaration: $('#standards-reviewer-declaration')?.checked || false,
    checks
  };
}

function standardsReviewRecordStatus(review) {
  return DangoteAcademyCore.standardsEvidenceStatus(review).ready
    ? 'External review recorded; compliance not verified by this app'
    : 'Record incomplete';
}

function renderStandardsReview(review = getDefaultStandardsReviewSnapshot()) {
  if (!isValidStandardsReviewSnapshot(review)) throw new Error('Invalid standards review record.');
  $('#standards-jurisdiction').value = review.jurisdiction;
  $('#standards-name').value = review.standard;
  $('#standards-edition').value = review.edition;
  $('#standards-amendments').value = review.amendments;
  $('#standards-reviewer-name').value = review.reviewerName;
  $('#standards-reviewer-qualification').value = review.reviewerQualification;
  $('#standards-reviewer-authorization').value = review.reviewerAuthorizationReference || '';
  $('#standards-reviewer-organization').value = review.reviewerOrganization;
  $('#standards-review-date').value = review.reviewDate;
  $('#standards-source-references').value = review.sourceReferences;
  $('#standards-reviewer-declaration').checked = review.reviewerDeclaration;
  $('#standards-crosswalk-list').innerHTML = standardsReviewCrosswalk.map(item =>
    `<article class="standards-crosswalk-item"><h5>${escapeHtml(item.topic)}</h5><p><strong>Current model:</strong> ${escapeHtml(item.model)}</p><p><strong>Source pointers:</strong> ${escapeHtml(item.references)}</p><p><strong>Reviewer action:</strong> ${escapeHtml(item.review)}</p><span class="demo-note">Review required; no compliance conclusion</span></article>`
  ).join('');
  const byId = new Map(review.checks.map(item => [item.id, item]));
  $('#standards-review-checks').innerHTML = standardsReviewChecks.map(check => {
    const item = byId.get(check.id);
    return `<article class="standards-review-card" data-standards-check="${check.id}"><div><h4>${escapeHtml(check.title)}</h4><p>${escapeHtml(check.description)}</p></div><label>Reviewer-entered outcome<select class="standards-review-status"><option value="not-reviewed" ${item.status === 'not-reviewed' ? 'selected' : ''}>Not reviewed</option><option value="reviewed-acceptable" ${item.status === 'reviewed-acceptable' ? 'selected' : ''}>Reviewer marked acceptable</option><option value="action-required" ${item.status === 'action-required' ? 'selected' : ''}>Action required</option><option value="awaiting-evidence" ${item.status === 'awaiting-evidence' ? 'selected' : ''}>Awaiting evidence</option><option value="not-applicable" ${item.status === 'not-applicable' ? 'selected' : ''}>Not applicable (reviewer decision)</option></select></label><label>Evidence reference or action note<textarea class="standards-review-note" maxlength="500" rows="2" placeholder="Use a drawing, calculation, test record, or action reference; avoid confidential data">${escapeHtml(item.note)}</textarea></label></article>`;
  }).join('');
  updateStandardsReviewStatus();
}

function updateStandardsReviewStatus() {
  const review = getStandardsReviewSnapshot();
  const counts = standardsReviewStatuses.reduce((result, status) => {
    result[status] = review.checks.filter(item => item.status === status).length;
    return result;
  }, {});
  const done = counts['reviewed-acceptable'] + counts['action-required'] + counts['not-applicable'];
  $('#standards-review-progress').textContent =
    `${done} / ${standardsReviewChecks.length} topics recorded Â· ${counts['action-required']} actions Â· ${counts['awaiting-evidence']} awaiting evidence`;
  const evidenceStatus = DangoteAcademyCore.standardsEvidenceStatus(review);
  const recordStatus = standardsReviewRecordStatus(review);
  $('#standards-review-record-status').textContent = evidenceStatus.ready
    ? recordStatus
    : `${recordStatus} â€” still required: ${evidenceStatus.missing.slice(0, 3).join('; ')}${evidenceStatus.missing.length > 3 ? `; +${evidenceStatus.missing.length - 3} more` : ''}`;
}

function persistStandardsReviewDraft() {
  const review = getStandardsReviewSnapshot();
  localStorage.setItem(standardsReviewStorageKey, JSON.stringify(review));
  updateStandardsReviewStatus();
}

function restoreStandardsReview(review) {
  const restored = review || getDefaultStandardsReviewSnapshot();
  if (!isValidStandardsReviewSnapshot(restored)) throw new Error('Invalid standards review record.');
  renderStandardsReview(restored);
  persistStandardsReviewDraft();
}

function getSavedStandardsReviewDraft() {
  const saved = localStorage.getItem(standardsReviewStorageKey);
  if (!saved) return getDefaultStandardsReviewSnapshot();
  try {
    const review = JSON.parse(saved);
    if (!isValidStandardsReviewSnapshot(review)) throw new Error('Saved standards review has an unsupported format.');
    return review;
  } catch (error) {
    console.error('Saved standards review could not be restored.', error);
    showToast('Saved standards review data is invalid; a new review record was opened.');
    return getDefaultStandardsReviewSnapshot();
  }
}

function calculateLoad(event) {
  event?.preventDefault();
  clearEngineeringPlot('load-sizing-plot', 'Enter valid load inputs to plot the design current.');

  const phaseField = $('#calc-phase');
  const loadTypeField = $('#calc-load-type');
  const loadValueField = $('#calc-load-value');
  const pfField = $('#calc-pf');
  const diversityField = $('#calc-diversity');
  const cableLengthField = $('#calc-length');
  const ambientField = $('#calc-ambient');
  const groupingField = $('#calc-grouping');
  const installMethodField = $('#calc-install-method');

  const fields = [
    { field: loadValueField, label: 'Load value', min: 0.01 },
    { field: pfField, label: 'Power factor', min: 0.01, max: 1 },
    { field: diversityField, label: 'Diversity factor', min: 0.01, max: 1 },
    { field: cableLengthField, label: 'Cable length', min: 1 },
    { field: ambientField, label: 'Ambient factor', min: 0.01, max: 1 },
    { field: groupingField, label: 'Grouping factor', min: 0.01, max: 1 }
  ];
  const allFieldsValid = fields.every(item => validateLoadSizingField(item.field, item)) &&
    [phaseField, loadTypeField, installMethodField].every(field => field && field.value && field.value !== '');

  if (!allFieldsValid) {
    lastCalculation = null;
    $('#add-to-boq').disabled = true;
    $('#res-capacity-warning').textContent = 'Check the highlighted fields before using the result.';
    $('#res-capacity-warning').className = 'warning';
    return;
  }

  const phase = Number($('#calc-phase').value);
  const loadType = $('#calc-load-type').value;
  const loadValue = Number($('#calc-load-value').value);
  const pf = Number($('#calc-pf').value);
  const diversity = Number($('#calc-diversity').value);
  const cableLength = Number($('#calc-length').value);
  const ambientFactor = Number($('#calc-ambient').value);
  const groupingFactor = Number($('#calc-grouping').value);
  const installMethod = $('#calc-install-method').value;
  const result = window.DangoteAcademyCore.calculateLoadSizing({ phase, loadType, loadValue, pf, diversity, installMethod, cableLength, ambientFactor, groupingFactor });
  if (!result.valid) {
    lastCalculation = null;
    $('#add-to-boq').disabled = true;
    $('#res-capacity-warning').textContent = result.error;
    $('#res-capacity-warning').className = 'warning';
    showToast(result.error);
    return;
  }
  const loadCurve = Array.from({ length: 11 }, (_, index) => {
    const value = loadValue * (index + 1) / 10;
    const point = window.DangoteAcademyCore.calculateLoadSizing({
      phase, loadType, loadValue: value, pf, diversity, installMethod,
      cableLength, ambientFactor, groupingFactor
    });
    return point.valid ? { x: value, y: point.current } : null;
  }).filter(Boolean);
  renderEngineeringPlot('load-sizing-plot', {
    xLabel: `Connected load (${loadType})`,
    yLabel: 'Estimated current (A)',
    series: [{ name: 'Design current', points: loadCurve }]
  });
  lastCalculation = null;
  $('#add-to-boq').disabled = !result.withinCapacity || !result.protectionCoordinated;
  $('#res-current').textContent = result.current.toFixed(2);
  $('#res-cable').textContent = result.cable.size;
  $('#res-capacity').textContent = result.actualCapacity;
  $('#res-capacity-warning').textContent = result.withinCapacity && result.protectionCoordinated
    ? ''
    : !result.withinCapacity
      ? `No listed cable is adequate for ${result.current.toFixed(2)} A at the selected correction factors.`
      : 'No listed breaker rating coordinates with this cable and design current.';
  $('#res-capacity-warning').className = result.withinCapacity && result.protectionCoordinated ? '' : 'warning';
  $('#res-method-txt').textContent = result.methodLabel;
  $('#res-breaker').textContent = result.breakerRating ? `${result.breakerRating}A Type C` : 'No coordinated breaker';
  $('#res-vdrop').textContent = `${result.voltageDrop} V`;
  $('#res-vdrop').className = result.voltageDrop > result.voltage * .05 ? 'warning' : 'safe';
  const derating = Number.isFinite(result.derating) ? result.derating : result.actualCapacity / result.cable.capacity;
  const voltageDropPercent = Number.isFinite(result.voltageDropPercent) ? result.voltageDropPercent : result.voltageDrop / result.voltage * 100;
  $('#res-derating').textContent = `${(derating * 100).toFixed(0)}`;
  $('#res-vdrop-percent').textContent = voltageDropPercent.toFixed(2);
  if (result.withinCapacity && result.protectionCoordinated) {
    lastCalculation = {
      inputs: getLoadSizingInputs(),
      current: result.current,
      cable: result.cable,
      breaker: `${result.breakerRating}A Type C`,
      breakerRating: result.breakerRating,
      derating: result.derating,
      actualCapacity: result.actualCapacity,
      cableLength: result.cableLength,
      voltageDrop: result.voltageDrop,
      voltageDropPercent: result.voltageDropPercent,
      voltage: result.voltage,
      withinCapacity: result.withinCapacity,
      protectionCoordinated: result.protectionCoordinated
    };
    showToast('Cable sizing result updated.');
  } else {
    showToast('No coordinated cable and breaker combination is available. Review the load and installation.');
  }
}
function renderComplianceSchedule() {
  const body = $('#it-schedule-body');
  if (!body) return;
  body.innerHTML = DangoteAcademyCore.inspectionTestSchedule.map(item =>
    `<tr><td>${item.step}</td><td>${escapeHtml(item.test)}</td><td>${escapeHtml(item.instrument)}</td><td>${escapeHtml(item.acceptance)}</td></tr>`
  ).join('');
}

function handlePfcSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculatePowerFactorCorrection({
    power: $('#pfc-power').value,
    existingPf: $('#pfc-existing').value,
    targetPf: $('#pfc-target').value,
    phase: $('#pfc-phase').value
  });
  $('#pfc-result').innerHTML = `<p class="eyebrow">Result</p><h3>${result.valid ? 'Capacitor sizing' : 'Review inputs'}</h3><p>${escapeHtml(result.message)}</p>`;
}

function handleZsSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateEarthFaultLoop({
    ze: $('#zs-ze').value,
    r1: $('#zs-r1').value,
    r2: $('#zs-r2').value,
    breakerRating: $('#zs-breaker').value
  });
  const heading = !result.valid ? 'Review inputs' : (result.withinLimit ? 'Within limit' : 'Exceeds limit');
  $('#zs-result').innerHTML = `<p class="eyebrow">Result</p><h3>${heading}</h3><p>${escapeHtml(result.message)}</p>`;
}

function exportInspectionScheduleCsv() {
  const rows = [['#', 'Test', 'Instrument', 'Acceptance'],
    ...DangoteAcademyCore.inspectionTestSchedule.map(item => [item.step, item.test, item.instrument, item.acceptance])];
  downloadBlob(new Blob([DangoteAcademyCore.toCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'Inspection_Test_Schedule.csv');
  showToast('Inspection & test schedule exported.');
}

async function exportInspectionSchedulePdf() {
  try {
    await loadJsPdf();
  } catch {
    showToast('PDF export is unavailable because the bundled PDF libraries did not load.');
    return;
  }
  if (!window.jspdf?.jsPDF || typeof window.jspdf.jsPDF.API?.autoTable !== 'function') {
    showToast('PDF export is unavailable because the bundled PDF libraries did not load.');
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.text('Inspection & Test Schedule (IEC 60364-6) - illustrative', 14, 16);
  doc.autoTable({
    startY: 22,
    head: [['#', 'Test', 'Instrument', 'Acceptance']],
    body: DangoteAcademyCore.inspectionTestSchedule.map(item => [item.step, item.test, item.instrument, item.acceptance])
  });
  doc.save('Inspection_Test_Schedule.pdf');
  showToast('Inspection & test PDF exported.');
}

function setLearningResult(id, heading, message) {
  const el = $('#' + id);
  if (el) el.innerHTML = `<p class="eyebrow">Result</p><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(message)}</p>`;
}

function handleThdSubmit(event) {
  event?.preventDefault?.();
  const harmonics = $('#thd-harmonics').value.split(',').map(value => value.trim()).filter(Boolean);
  const result = DangoteAcademyCore.calculateHarmonicDistortion({ fundamental: $('#thd-fundamental').value, harmonics });
  setLearningResult('thd-result', !result.valid ? 'Review inputs' : (result.withinLimit ? 'Within limit' : 'Exceeds limit'), result.message);
}

function handleVfdSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateVfdSavings({
    motorKw: $('#vfd-kw').value, hoursPerYear: $('#vfd-hours').value,
    loadFraction: $('#vfd-load').value, tariff: $('#vfd-tariff').value
  });
  setLearningResult('vfd-result', result.valid ? 'Potential savings' : 'Review inputs', result.message);
}

function handlePvSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculatePvArray({
    panelW: $('#pv-watts').value, panelCount: $('#pv-count').value,
    peakSunHours: $('#pv-sun').value, dailyLoadKwh: $('#pv-load').value,
    batteryKwh: $('#pv-battery').value, autonomyDays: $('#pv-autonomy').value
  });
  setLearningResult('pv-result', result.valid ? 'System estimate' : 'Review inputs', result.message);
}

function handleEvSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateEvCharging({
    chargerKw: $('#ev-kw').value, count: $('#ev-count').value,
    diversity: $('#ev-diversity').value, supplyKva: $('#ev-supply').value
  });
  setLearningResult('ev-result', !result.valid ? 'Review inputs' : (result.withinSupply ? 'Within supply' : 'Exceeds supply'), result.message);
}

function handleGensetSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateGenset({
    loadKva: $('#genset-load').value,
    largestMotorStartKva: $('#genset-motor').value, margin: $('#genset-margin').value
  });
  setLearningResult('genset-result', result.valid ? 'Recommended rating' : 'Review inputs', result.message);
}

function handleArcFlashSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.assessArcFlashRisk({
    voltage: $('#af-voltage').value,
    availableFaultCurrent: $('#af-fault').value
  });
  const heading = !result.valid ? 'Review inputs'
    : result.arcFlashHazard ? 'Arc-flash hazard — study required'
    : result.shockHazard ? 'Shock hazard present'
    : 'Lower shock risk — still assess';
  const el = $('#arcflash-result');
  if (el) el.innerHTML = `<p class="eyebrow">Result</p><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(result.message)}</p>`;
}

function speakLesson(id) {
  const lesson = guidedLessons.find(item => item.id === id);
  if (!lesson || !('speechSynthesis' in window)) {
    showToast('Read-aloud is not supported in this browser.');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(`${lesson.title}. ${lesson.objective} Hint: ${lesson.hint}`);
  window.speechSynthesis.speak(utterance);
}

let signalModelExamples = [];
let trainedSignalModel = null;
let faultChallengeResponses = {};
let faultChallengeResult = null;

function readSignalTextareas(prefix) {
  return {
    current: $(`#${prefix}-current`).value,
    voltage: $(`#${prefix}-voltage`).value,
    vibration: $(`#${prefix}-vibration`).value,
    temperature: $(`#${prefix}-temperature`).value
  };
}

function renderSignalModel() {
  const list = $('#signal-model-examples');
  if (list) {
    list.innerHTML = signalModelExamples.length
      ? signalModelExamples.map((example, index) =>
        `<li><span><strong>${escapeHtml(example.label)}</strong> · I ${example.features.current_rms} A · V ${example.features.voltage_rms} V · vib ${example.features.vibration_rms} · T ${example.features.temperature_mean} °C</span><button class="text-button" type="button" data-sm-remove="${index}"><i class="fa-solid fa-xmark"></i> Remove</button></li>`
      ).join('')
      : '<li class="muted">No labelled examples yet. Add your own or load the demo dataset.</li>';
  }
  const status = $('#signal-model-status');
  if (status) {
    status.textContent = trainedSignalModel
      ? `Model trained on ${signalModelExamples.length} examples · classes: ${trainedSignalModel.classes.join(', ')}`
      : 'Model not trained yet.';
    status.className = trainedSignalModel ? 'status-online' : 'status-offline';
  }
  renderSignalModelResult();
}

function renderSignalModelResult(result) {
  const box = $('#sm-result');
  if (!box) return;
  if (!result) {
    box.innerHTML = '<p class="eyebrow">Result</p><p>Add labelled examples, train the model, then classify a new signal.</p>';
    return;
  }
  if (!result.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(result.message)}</p>`;
    return;
  }
  const bars = Object.entries(result.probabilities).map(([label, value]) =>
    `<li><span>${escapeHtml(label.replace(/_/g, ' '))}</span><span class="prob-bar"><i style="width:${(value * 100).toFixed(1)}%"></i></span><span>${(value * 100).toFixed(1)}%</span></li>`
  ).join('');
  const drivers = result.contributions.slice(0, 4).map(item =>
    `<li>${escapeHtml(item.feature)}: ${item.value >= 0 ? '+' : ''}${(item.value * 100).toFixed(1)}</li>`
  ).join('');
  box.innerHTML = `<p class="eyebrow">Result</p><h3>${escapeHtml(result.predicted.replace(/_/g, ' '))} · ${(result.confidence * 100).toFixed(1)}% confidence</h3>`
    + `<p class="eyebrow">Class probabilities</p><ul class="prob-list">${bars}</ul>`
    + `<p class="eyebrow">Why (feature contributions vs. runner-up)</p><ul class="muted">${drivers}</ul>`
    + '<p class="demo-note">Contributions show which engineered features pushed the decision; they are not a physical fault confirmation.</p>';
}

function addSignalModelExample(event) {
  event?.preventDefault?.();
  try {
    const features = DangoteAcademyCore.engineerSignalFeatures(readSignalTextareas('sm')).features;
    const label = ($('#sm-label').value || '').trim();
    if (!label) throw new Error('Enter a class label for this example.');
    signalModelExamples.push({ label, features });
    trainedSignalModel = null;
    renderSignalModel();
    showToast('Example added. Train the model when you have at least two classes.');
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Could not read the example signals.');
  }
}

function trainSignalModel() {
  trainedSignalModel = DangoteAcademyCore.trainCentroidModel(signalModelExamples);
  renderSignalModel();
  showToast(trainedSignalModel.valid ? 'Model trained.' : trainedSignalModel.message);
}

function loadSignalModelDemo() {
  signalModelExamples = signalModelDemoDataset.map(example => ({ label: example.label, features: { ...example.features } }));
  trainedSignalModel = null;
  renderSignalModel();
  showToast('Synthetic teaching dataset loaded (6 examples, 2 classes).');
}

function clearSignalModel() {
  signalModelExamples = [];
  trainedSignalModel = null;
  renderSignalModel();
  showToast('Model workspace cleared.');
}

function removeSignalModelExample(event) {
  const button = event.target.closest('[data-sm-remove]');
  if (!button) return;
  signalModelExamples.splice(Number(button.dataset.smRemove), 1);
  trainedSignalModel = null;
  renderSignalModel();
}

function classifySignal(event) {
  event?.preventDefault?.();
  try {
    const features = DangoteAcademyCore.engineerSignalFeatures(readSignalTextareas('smc')).features;
    renderSignalModelResult(DangoteAcademyCore.classifySignal(trainedSignalModel, features));
  } catch (err) {
    renderSignalModelResult({ valid: false, message: err instanceof Error ? err.message : 'Could not read the signal.' });
  }
}

function renderFaultChallenge() {
  const list = $('#fault-challenge-list');
  if (list) {
    list.innerHTML = faultChallengeScenarios.map(scenario => {
      const chosen = faultChallengeResponses[scenario.id];
      const graded = faultChallengeResult && faultChallengeResult.valid;
      const options = scenario.options.map((option, answer) => {
        const isChosen = chosen === answer;
        const isCorrect = graded && answer === scenario.answer;
        const classes = ['scenario-option'];
        if (isCorrect) classes.push('correct');
        else if (isChosen) classes.push('incorrect');
        return `<button class="${classes.join(' ')}" type="button" data-fc="${scenario.id}" data-answer="${answer}" aria-pressed="${isChosen ? 'true' : 'false'}" ${graded ? 'disabled' : ''}>${escapeHtml(option)}</button>`;
      }).join('');
      const feedback = graded
        ? `<p class="scenario-feedback">${chosen === scenario.answer ? 'Correct. ' : 'Review. '}${escapeHtml(scenario.rationale)}</p>`
        : '';
      return `<article class="scenario-card" role="listitem"><span class="tag">Injected: ${escapeHtml(scenario.injected)}</span><h3>${escapeHtml(scenario.title)}</h3><p>${escapeHtml(scenario.symptom)}</p><div class="scenario-options">${options}</div>${feedback}</article>`;
    }).join('');
  }
  const score = $('#fc-score');
  const accuracy = $('#fc-accuracy');
  const streak = $('#fc-streak');
  const best = $('#fc-best');
  let bestScore = 0;
  try { bestScore = Number(localStorage.getItem('dangote-academy-fault-challenge-best')) || 0; } catch {}
  if (score) score.textContent = faultChallengeResult ? String(faultChallengeResult.score) : '—';
  if (accuracy) accuracy.textContent = faultChallengeResult ? `${(faultChallengeResult.accuracy * 100).toFixed(0)}%` : '—';
  if (streak) streak.textContent = faultChallengeResult ? String(faultChallengeResult.streak) : '—';
  if (best) best.textContent = String(bestScore);
}

function answerFaultChallenge(event) {
  const button = event.target.closest('[data-fc]');
  if (!button || button.disabled || faultChallengeResult) return;
  faultChallengeResponses[button.dataset.fc] = Number(button.dataset.answer);
  renderFaultChallenge();
}

function checkFaultChallenge() {
  const answered = faultChallengeScenarios.every(scenario => faultChallengeResponses[scenario.id] !== undefined);
  if (!answered) {
    showToast('Answer every scenario before checking.');
    return;
  }
  faultChallengeResult = DangoteAcademyCore.evaluateChallenge(faultChallengeScenarios, faultChallengeResponses);
  try {
    const best = Number(localStorage.getItem('dangote-academy-fault-challenge-best')) || 0;
    if (faultChallengeResult.score > best) localStorage.setItem('dangote-academy-fault-challenge-best', String(faultChallengeResult.score));
  } catch {}
  renderFaultChallenge();
  showToast(`Score ${faultChallengeResult.score} · best streak ${faultChallengeResult.bestStreak}.`);
}

function resetFaultChallenge() {
  faultChallengeResponses = {};
  faultChallengeResult = null;
  renderFaultChallenge();
}

function handleTransformerSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateTransformerSizing({
    loadKva: $('#tx-kva').value,
    growth: Number($('#tx-growth').value) / 100,
    ambientC: $('#tx-ambient').value,
    altitudeM: $('#tx-altitude').value,
    harmonicFactor: $('#tx-harmonic').value
  });
  const heading = result.valid ? 'Recommended rating' : 'Review inputs';
  $('#transformer-result').innerHTML = `<p class="eyebrow">Result</p><h3>${heading}</h3><p>${escapeHtml(result.message)}</p>`;
}

function handleUpsSubmit(event) {
  event?.preventDefault?.();
  const result = DangoteAcademyCore.calculateUpsSizing({
    loadW: $('#ups-watts').value,
    pf: $('#ups-pf').value,
    efficiency: $('#ups-eff').value,
    autonomyMinutes: $('#ups-autonomy').value,
    batteryVoltage: $('#ups-battery-v').value,
    batteryAh: $('#ups-battery-ah').value,
    depthOfDischarge: $('#ups-dod').value
  });
  const heading = result.valid ? 'Recommended rating' : 'Review inputs';
  $('#ups-result').innerHTML = `<p class="eyebrow">Result</p><h3>${heading}</h3><p>${escapeHtml(result.message)}</p>`;
}

function parseNumberPairs(text) {
  return String(text || '')
    .split(/[\n;]+/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.split(',').map(value => Number(value.trim())));
}

function parseNumberRows(text) {
  return String(text || '')
    .split(/[\n;]+/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.split(',').map(value => Number(value.trim())));
}

function parseLabelledRows(text) {
  const X = [];
  const y = [];
  String(text || '').split(/[\n;]+/).map(line => line.trim()).filter(Boolean).forEach(line => {
    const [labelPart, featurePart] = line.split(':');
    if (labelPart === undefined || featurePart === undefined) return;
    X.push(featurePart.split(',').map(value => Number(value.trim())));
    y.push(Number(labelPart.trim()));
  });
  return { X, y };
}

function handleForecastSubmit(event) {
  event?.preventDefault?.();
  const model = DangoteAcademyCore.fitLinearRegression(parseNumberPairs($('#ai-forecast-data').value));
  const box = $('#ai-forecast-result');
  if (!model.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(model.message)}</p>`;
    return;
  }
  const prediction = DangoteAcademyCore.predictLinear(model, $('#ai-forecast-x').value);
  if (model.valid) aiModels.forecast = model;
  box.innerHTML = prediction.valid
    ? `<p class="eyebrow">Result</p><h3>Forecast ${escapeHtml(String(prediction.y.toFixed(2)))}</h3><p>slope ${model.slope.toFixed(3)} · intercept ${model.intercept.toFixed(3)} · R² ${model.r2.toFixed(3)} · n ${model.n}</p>`
    : `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(prediction.message)}</p>`;
}

function handleClassifierSubmit(event) {
  event?.preventDefault?.();
  const { X, y } = parseLabelledRows($('#ai-clf-data').value);
  const query = parseNumberRows($('#ai-clf-query').value)[0] || [];
  const type = $('#ai-clf-type')?.value === 'mlp' ? 'mlp' : 'softmax';
  const hidden = Number($('#ai-clf-hidden')?.value) || 4;
  const model = type === 'mlp'
    ? DangoteAcademyCore.trainMlpClassifier(X, y, { hidden, epochs: 800, lr: 0.1 })
    : DangoteAcademyCore.trainSoftmaxClassifier(X, y, { epochs: 400, lr: 0.1 });
  const box = $('#ai-clf-result');
  if (!model.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(model.message)}</p>`;
    return;
  }
  aiModels.clf = model;
  aiModels.clfType = type;
  const prediction = type === 'mlp'
    ? DangoteAcademyCore.predictMlp(model, query)
    : DangoteAcademyCore.predictSoftmax(model, query);
  if (!prediction.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(prediction.message)}</p>`;
    return;
  }
  const probs = prediction.probabilities.map((p, c) => `class ${c}: ${(p * 100).toFixed(1)}%`).join(' · ');
  const drivers = prediction.contributions.slice(0, 3).map(item => `f${item.feature + 1} ${item.value >= 0 ? '+' : ''}${item.value.toFixed(2)}`).join(', ');
  box.innerHTML = `<p class="eyebrow">Result</p><h3>Predicted class ${prediction.predicted}</h3><p>${escapeHtml(probs)}</p><p class="muted">Top feature contributions: ${escapeHtml(drivers)}</p>`;
}

function handleAnomalySubmit(event) {
  event?.preventDefault?.();
  const model = DangoteAcademyCore.fitGaussianModel(parseNumberRows($('#ai-anom-train').value));
  const box = $('#ai-anom-result');
  if (!model.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(model.message)}</p>`;
    return;
  }
  const query = parseNumberRows($('#ai-anom-query').value)[0] || [];
  const result = DangoteAcademyCore.anomalyScore(model, query);
  if (model.valid) aiModels.anom = model;
  if (!result.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(result.message)}</p>`;
    return;
  }
  const drivers = result.contributions.slice(0, 3).map(item => `f${item.feature + 1}: ${item.value.toFixed(2)}`).join(', ');
  box.innerHTML = `<p class="eyebrow">Result</p><h3>${result.anomaly ? 'Anomaly likely' : 'Within normal range'} · score ${result.score.toFixed(2)} (threshold ${result.threshold})</h3><p class="muted">Top drivers: ${escapeHtml(drivers)}</p>`;
}

function loadAiDemoData() {
  $('#ai-forecast-data').value = '1, 120\n2, 150\n3, 190';
  $('#ai-forecast-x').value = '4';
  $('#ai-clf-data').value = '0: 0, 0\n0: 0.1, 0.1\n0: 0.2, 0.1\n0: 0.1, 0.2\n1: 5, 5\n1: 5.1, 5.1\n1: 4.9, 5.2\n1: 5.2, 4.9';
  $('#ai-clf-query').value = '0, 0';
  $('#ai-anom-train').value = '0, 0\n0.1, 0.1\n0, 0.1\n0.1, 0';
  $('#ai-anom-query').value = '0, 0';
  $('#ai-series-data').value = '120\n150\n190\n210';
  showToast('Synthetic demo data loaded into all three models.');
}

const AI_MODELS_KEY = 'dangote-academy-ai-models';
let aiModels = { forecast: null, clf: null, mlp: null, anom: null, series: null, clfType: null };

function aiSnapshots() {
  try { return JSON.parse(localStorage.getItem(AI_MODELS_KEY)) || []; } catch { return []; }
}

function refreshAiSavedModels() {
  const list = $('#ai-saved-models');
  if (!list) return;
  const snaps = aiSnapshots();
  list.innerHTML = snaps.length
    ? snaps.map((snap, index) => `<li><span>${escapeHtml(snap.label || 'Snapshot ' + (index + 1))}</span><span class="button-row"><button class="text-button" data-ai-load="${index}" type="button">Load</button><button class="text-button" data-ai-del="${index}" type="button">Delete</button></span></li>`).join('')
    : '<li class="muted">No saved model snapshots yet.</li>';
}

function saveAiModels() {
  const snaps = aiSnapshots();
  snaps.unshift({ label: new Date().toISOString(), models: JSON.parse(JSON.stringify(aiModels)) });
  try { localStorage.setItem(AI_MODELS_KEY, JSON.stringify(snaps.slice(0, 5))); } catch {}
  refreshAiSavedModels();
  showToast('Model snapshot saved on this device.');
}

function exportAiModels() {
  downloadBlob(new Blob([JSON.stringify(aiModels, null, 2)], { type: 'application/json' }), 'ai-models.json');
  showToast('Models exported as JSON.');
}

function importAiModels(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      aiModels = Object.assign({ forecast: null, clf: null, mlp: null, anom: null, series: null }, parsed);
      showToast('Models imported.');
    } catch {
      showToast('That file is not valid model JSON.');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

function loadAiModels(index) {
  const snap = aiSnapshots()[index];
  if (!snap) return;
  aiModels = Object.assign({ forecast: null, clf: null, mlp: null, anom: null, series: null }, snap.models);
  showToast('Model snapshot loaded.');
}

function deleteAiModels(index) {
  const snaps = aiSnapshots();
  snaps.splice(index, 1);
  try { localStorage.setItem(AI_MODELS_KEY, JSON.stringify(snaps)); } catch {}
  refreshAiSavedModels();
}

function handleAiSavedModelsClick(event) {
  const load = event.target.closest('[data-ai-load]');
  if (load) { loadAiModels(Number(load.dataset.aiLoad)); return; }
  const del = event.target.closest('[data-ai-del]');
  if (del) deleteAiModels(Number(del.dataset.aiDel));
}

function handleSeriesSubmit(event) {
  event?.preventDefault?.();
  const series = String($('#ai-series-data').value || '')
    .split(/[\n;]+/)
    .map(value => Number(value.trim()))
    .filter(value => Number.isFinite(value));
  const window = Number($('#ai-series-window').value);
  const horizon = Number($('#ai-series-horizon').value);
  const box = $('#ai-series-result');
  const ma = DangoteAcademyCore.movingAverageForecast(series, window, horizon);
  if (!ma.valid) {
    box.innerHTML = `<p class="eyebrow">Result</p><h3>Review inputs</h3><p>${escapeHtml(ma.message)}</p>`;
    return;
  }
  const holt = DangoteAcademyCore.holtLinearForecast(series, { horizon });
  aiModels.series = { ma, holt };
  const fmt = list => list.map(value => value.toFixed(1)).join(', ');
  box.innerHTML = `<p class="eyebrow">Result</p><h3>Demand forecast</h3><p>Moving average (window ${ma.window}): ${escapeHtml(fmt(ma.forecasts))} · MAE ${ma.mae.toFixed(2)}</p><p>Holt linear: ${escapeHtml(fmt(holt.forecasts))} · trend ${holt.trend.toFixed(2)}</p>`;
}

function collectScheduleSeries() {
  const series = [];
  document.querySelectorAll('#schedule-body tr').forEach(row => {
    row.querySelectorAll('td').forEach(cell => {
      const input = cell.querySelector('input');
      const raw = input ? input.value : cell.textContent;
      const num = Number(String(raw).replace(/[^0-9.\-]/g, ''));
      if (Number.isFinite(num) && num > 0) series.push(num);
    });
  });
  return series;
}

function useScheduleData() {
  const series = collectScheduleSeries();
  if (!series.length) {
    showToast('No numeric loads found in the load schedule.');
    return;
  }
  $('#ai-series-data').value = series.join('\n');
  showToast(`Loaded ${series.length} values from the load schedule.`);
}

let aiEvalReport = null;

function trainClassifier(type, X, y, hidden) {
  return type === 'mlp'
    ? DangoteAcademyCore.trainMlpClassifier(X, y, { hidden, epochs: 800, lr: 0.1 })
    : DangoteAcademyCore.trainSoftmaxClassifier(X, y, { epochs: 400, lr: 0.1 });
}

function predictClassifier(type, model, x) {
  return type === 'mlp'
    ? DangoteAcademyCore.predictMlp(model, x)
    : DangoteAcademyCore.predictSoftmax(model, x);
}

function handleClfEvaluate(event) {
  event?.preventDefault?.();
  const { X, y } = parseLabelledRows($('#ai-clf-data').value);
  const type = $('#ai-clf-type')?.value === 'mlp' ? 'mlp' : 'softmax';
  const hidden = Number($('#ai-clf-hidden')?.value) || 4;
  const box = $('#ai-eval-result');
  const split = DangoteAcademyCore.trainTestSplit(X, y, 0.25, 42);
  if (!split.valid) {
    box.innerHTML = `<p class="eyebrow">Evaluation</p><h3>Review inputs</h3><p>${escapeHtml(split.message)}</p>`;
    return;
  }
  const model = trainClassifier(type, split.trainX, split.trainY, hidden);
  if (!model.valid) {
    box.innerHTML = `<p class="eyebrow">Evaluation</p><h3>Review inputs</h3><p>${escapeHtml(model.message)}</p>`;
    return;
  }
  const yPred = split.testX.map(row => {
    const prediction = predictClassifier(type, model, row);
    return prediction.valid ? prediction.predicted : -1;
  });
  const report = DangoteAcademyCore.classificationReport(split.testY, yPred, model.classes);
  aiModels.clf = model;
  aiModels.clfType = type;
  aiEvalReport = { type, report, features: model.d, trainSize: split.trainX.length, testSize: split.testX.length };
  const rows = report.perClass.map(item =>
    `<tr><td>${item.class}</td><td>${(item.precision * 100).toFixed(0)}%</td><td>${(item.recall * 100).toFixed(0)}%</td><td>${(item.f1 * 100).toFixed(0)}%</td><td>${item.support}</td></tr>`
  ).join('');
  const matrix = report.confusion.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('');
  box.innerHTML = `<p class="eyebrow">Evaluation</p><h3>Accuracy ${(report.accuracy * 100).toFixed(1)}% · macro F1 ${(report.macro.f1 * 100).toFixed(1)}%</h3>`
    + `<p class="muted">Train ${split.trainX.length} · test ${split.testX.length}</p>`
    + `<div class="table-scroll"><table><thead><tr><th>Class</th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + `<p class="eyebrow">Confusion matrix (rows = actual)</p><div class="table-scroll"><table><tbody>${matrix}</tbody></table></div>`;
}

function exportModelCard(event) {
  event?.preventDefault?.();
  if (!aiEvalReport) {
    showToast('Run Evaluate first to produce a model card.');
    return;
  }
  const card = {
    generatedAt: new Date().toISOString(),
    model: aiEvalReport.type,
    features: aiEvalReport.features,
    classes: aiEvalReport.report.classes,
    trainSize: aiEvalReport.trainSize,
    testSize: aiEvalReport.testSize,
    accuracy: aiEvalReport.report.accuracy,
    macro: aiEvalReport.report.macro,
    perClass: aiEvalReport.report.perClass,
    confusion: aiEvalReport.report.confusion,
    note: 'Classroom model card. Metrics are on a single deterministic train/test split of user-supplied data; not a field validation.'
  };
  downloadBlob(new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' }), 'model-card.json');
  showToast('Model card exported.');
}

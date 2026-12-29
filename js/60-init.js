
(function applySavedTheme() {
  try {
    if (localStorage.getItem('dangote-academy-theme') === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      const icon = document.querySelector('#theme-toggle i');
      if (icon) icon.className = 'fa-solid fa-sun';
    }
  } catch {}
})();
if ('serviceWorker' in navigator &&
    (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

function updatePlcScan() {
  const inputImage = { ...plcInputs };
  let inhibitedOutput = null;
  if (plcFault === 'input-open' && plcFaultTarget.startsWith('I')) inputImage[plcFaultTarget] = false;
  if (plcFault === 'input-short' && plcFaultTarget.startsWith('I')) inputImage[plcFaultTarget] = true;
  if (plcFault === 'output-inhibit' && plcFaultTarget.startsWith('Q')) inhibitedOutput = plcFaultTarget;
  const result = window.DangoteAcademyCore.calculatePlcScan(
    plcModel, inputImage, plcOutputs, plcRuntimeState, plcAnalogInputs
  );
  if (!result.valid) {
    stopPlcScans();
    $('#plc-status-text').textContent = `Program error: ${result.error}`;
    return false;
  }
  plcOutputs = { ...result.outputs };
  plcAnalogOutputs = { AQ0: result.analogOutputs.AQ0 || 0 };
  plcRuntimeState = result.runtimeState;
  plcRungStates = result.rungStates;
  plcLastExplanations = result.rungStates;
  plcScanCount += 1;
  plcTrendSamples.push({ scan: plcScanCount, outputs: { ...plcOutputs } });
  plcTrendSamples = plcTrendSamples.slice(-60);
  const energizedCount = Object.entries(plcOutputs)
    .filter(([tag, on]) => on && tag !== inhibitedOutput).length;
  $('#plc-status-text').textContent = `Scan complete · ${energizedCount} output${energizedCount === 1 ? '' : 's'} energized${plcFault === 'none' ? '' : ` · ${$('#plc-fault').selectedOptions[0].textContent}`}.`;
  savePlcState();
  renderPlcWorkspace();
  return true;
}

function selectPlcProgram(programId) {
  if (!Object.prototype.hasOwnProperty.call(plcPrograms, programId)) return;
  stopPlcScans();
  plcProgramId = programId;
  plcModel = clonePlcProgram(plcPrograms[programId]);
  plcInputs = Object.fromEntries(plcInputCatalog.map(input => [input.tag, input.initial]));
  plcAnalogInputs = Object.fromEntries(plcAnalogInputCatalog.map(input => [input.tag, input.initial]));
  plcOutputs = Object.fromEntries(plcOutputCatalog.map(output => [output.tag, false]));
  plcAnalogOutputs = { AQ0: 0 };
  plcRuntimeState = { timers: {}, counters: {} };
  plcRungStates = [];
  plcLastExplanations = [];
  plcScanCount = 0;
  plcTrendSamples = [];
  plcFault = 'none';
  $('#plc-fault').value = plcFault;
  renderPlcWorkspace();
  $('#plc-status-text').textContent = 'Example loaded. Toggle inputs, edit the ladder, then run a scan.';
  savePlcState();
}

function resetPlcProgram() {
  selectPlcProgram(plcProgramId);
}

function startPlcScans() {
  if (plcScanTimer) {
    stopPlcScans();
    $('#plc-status-text').textContent = 'PLC scan loop stopped.';
    return;
  }
  $('#plc-run').innerHTML = '<i class="fa-solid fa-stop"></i> Stop scans';
  $('#plc-run').className = 'secondary-button';
  if (!updatePlcScan()) return;
  plcScanTimer = setInterval(updatePlcScan, 500);
}

function updatePlcProgram(changeDescription) {
  const validation = window.DangoteAcademyCore.validatePlcProgram(plcModel);
  if (!validation.valid) {
    stopPlcScans();
    $('#plc-status-text').textContent = `Program error: ${validation.error}`;
    renderPlcLadder();
    return;
  }
  savePlcState();
  $('#plc-status-text').textContent = `${changeDescription} Run a scan to evaluate the edited program.`;
  updatePlcScan();
}

function handlePlcLadderEdit(event) {
  const target = event.target;
  const rungIndex = Number(target.dataset.rung);
  if (!Number.isInteger(rungIndex) || !plcModel.rungs[rungIndex]) return;
  if (target.matches('[data-plc-contact-tag], [data-plc-contact-type], [data-plc-analog-operator], [data-plc-analog-threshold]')) {
    const branchIndex = Number(target.dataset.branch);
    const contactIndex = Number(target.dataset.contact);
    const contact = plcModel.rungs[rungIndex].branches[branchIndex]?.[contactIndex];
    if (!contact) return;
    if (target.matches('[data-plc-contact-tag]')) {
      contact.tag = target.value;
      if (target.value.startsWith('AI')) {
        contact.analogOperator ||= 'gte';
        contact.threshold = Number.isFinite(contact.threshold) ? contact.threshold : 50;
      } else {
        delete contact.analogOperator;
        delete contact.threshold;
      }
    } else if (target.matches('[data-plc-contact-type]')) contact.normallyClosed = target.value === 'nc';
    else if (target.matches('[data-plc-analog-operator]')) contact.analogOperator = target.value;
    else {
      const threshold = target.valueAsNumber;
      if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
        $('#plc-status-text').textContent = 'Analog compare threshold must be between 0 and 100%.';
        return;
      }
      contact.threshold = threshold;
    }
    updatePlcProgram('Ladder contact updated.');
  } else if (target.matches('[data-plc-coil]')) {
    plcModel.rungs[rungIndex].coil = target.value;
    updatePlcProgram('Output coil updated.');
  } else if (target.matches('[data-plc-timer-preset]')) {
    plcModel.rungs[rungIndex].timer.presetScans = target.valueAsNumber;
    updatePlcProgram('Timer preset updated.');
  } else if (target.matches('[data-plc-counter-preset]')) {
    plcModel.rungs[rungIndex].counter.preset = target.valueAsNumber;
    updatePlcProgram('Counter preset updated.');
  } else if (target.matches('[data-plc-counter-reset]')) {
    plcModel.rungs[rungIndex].counter.resetTag = target.value;
    updatePlcProgram('Counter reset input updated.');
  } else if (target.matches('[data-plc-analog-output]')) {
    if (target.value) plcModel.rungs[rungIndex].analogOutput = { tag: target.value, value: 50 };
    else delete plcModel.rungs[rungIndex].analogOutput;
    updatePlcProgram('Analog output assignment updated.');
  } else if (target.matches('[data-plc-analog-setpoint]')) {
    plcModel.rungs[rungIndex].analogOutput.value = target.valueAsNumber;
    updatePlcProgram('Analog output setpoint updated.');
  }
}

function handlePlcLadderAction(event) {
  const button = event.target.closest('button[data-rung]');
  if (!button) return;
  const rungIndex = Number(button.dataset.rung);
  const rung = plcModel.rungs[rungIndex];
  if (button.matches('[data-plc-add-instruction]')) {
    if (!rung || rung.timer || rung.counter) return;
    const kind = button.dataset.plcAddInstruction;
    const used = new Set(plcModel.rungs.map(item => item.timer?.tag || item.counter?.tag).filter(Boolean));
    const prefix = kind === 'timer' ? 'T' : 'C';
    const tag = Array.from({ length: 100 }, (_, index) => `${prefix}${index}`).find(item => !used.has(item));
    if (!tag) {
      $('#plc-status-text').textContent = `No ${kind} identifiers remain.`;
      return;
    }
    if (kind === 'timer') rung.timer = { tag, presetScans: 5 };
    else rung.counter = { tag, preset: 3, resetTag: 'I0.5' };
    updatePlcProgram(`${kind === 'timer' ? 'TON timer' : 'CTU counter'} added.`);
  } else if (button.matches('[data-plc-remove-instruction]')) {
    if (!rung) return;
    const tag = rung.timer?.tag || rung.counter?.tag;
    for (const currentRung of plcModel.rungs) for (const branch of currentRung.branches) {
      for (let index = branch.length - 1; index >= 0; index--) {
        if (branch[index].tag === `${tag}.DN`) branch.splice(index, 1);
      }
      if (!branch.length) branch.push({ tag: 'I0.0', normallyClosed: false });
    }
    delete rung.timer;
    delete rung.counter;
    delete plcRuntimeState.timers[tag];
    delete plcRuntimeState.counters[tag];
    updatePlcProgram('Timer or counter instruction removed.');
  } else if (button.matches('[data-plc-add-series]')) {
    const branch = rung?.branches[Number(button.dataset.branch)];
    if (!branch || branch.length >= 6) {
      $('#plc-status-text').textContent = 'A branch is limited to 6 series contacts.';
      return;
    }
    branch.push({ tag: 'I0.0', normallyClosed: false });
    updatePlcProgram('Series contact added.');
  } else if (button.matches('[data-plc-add-branch]')) {
    if (!rung || rung.branches.length >= 4) {
      $('#plc-status-text').textContent = 'A rung is limited to 4 parallel branches.';
      return;
    }
    rung.branches.push([{ tag: 'I0.0', normallyClosed: false }]);
    updatePlcProgram('Parallel branch added.');
  } else if (button.matches('[data-plc-remove-contact]')) {
    const branch = rung?.branches[Number(button.dataset.branch)];
    if (!branch || branch.length <= 1) {
      $('#plc-status-text').textContent = 'Each branch must keep at least one contact.';
      return;
    }
    branch.splice(Number(button.dataset.contact), 1);
    updatePlcProgram('Contact removed.');
  } else if (button.matches('[data-plc-remove-rung]')) {
    if (!rung || plcModel.rungs.length <= 1) {
      $('#plc-status-text').textContent = 'A PLC program must keep at least one rung.';
      return;
    }
    plcModel.rungs.splice(rungIndex, 1);
    updatePlcProgram('Rung removed.');
  }
}

function renderPlcChallenges() {
  const select = $('#plc-challenge');
  const selected = select.value;
  select.innerHTML = plcChallenges.map(challenge =>
    `<option value="${challenge.id}">${escapeHtml(challenge.title)}</option>`
  ).join('');
  if (plcChallenges.some(challenge => challenge.id === selected)) select.value = selected;
  else select.value = plcChallenges[0].id;
  const challenge = plcChallenges.find(item => item.id === select.value);
  const progress = getPlcChallengeProgress();
  const record = progress[challenge.id] || { attempts: 0, completed: false };
  $('#plc-challenge-guidance').innerHTML = `<strong>Goal:</strong> ${escapeHtml(challenge.objective)} <span>Suggested example: ${escapeHtml(plcPrograms[challenge.programId].title)}. ${escapeHtml(challenge.hint)}</span>`;
  $('#plc-challenge-feedback').textContent = record.completed
    ? `Completed in ${record.attempts} attempt${record.attempts === 1 ? '' : 's'}.`
    : record.attempts ? `Attempts: ${record.attempts}. Adjust the ladder and check again.` : '';
  $('#plc-challenge-score').textContent = String(plcChallenges.filter(item => progress[item.id]?.completed).length);
  $('#plc-challenge-total').textContent = String(plcChallenges.length);
}

function checkPlcChallenge() {
  const challenge = plcChallenges.find(item => item.id === $('#plc-challenge').value);
  if (!challenge) return;
  const progress = getPlcChallengeProgress();
  const record = progress[challenge.id] || { attempts: 0, completed: false };
  record.attempts = (Number(record.attempts) || 0) + 1;
  let passed = true;
  let outputs = {};
  let runtimeState = { timers: {}, counters: {} };
  for (const step of challenge.steps) {
    const result = window.DangoteAcademyCore.calculatePlcScan(
      plcModel, step.inputs, outputs, runtimeState,
      { ...Object.fromEntries(plcAnalogInputCatalog.map(input => [input.tag, input.initial])), ...step.analogInputs }
    );
    if (!result.valid || Object.entries(step.outputs).some(([tag, value]) => result.outputs[tag] !== value) ||
      Object.entries(step.analogOutputs || {}).some(([tag, value]) => result.analogOutputs[tag] !== value)) {
      passed = false;
      break;
    }
    outputs = result.outputs;
    runtimeState = result.runtimeState;
  }
  if (passed) {
    record.completed = true;
    record.completedAt = new Date().toISOString();
  }
  progress[challenge.id] = record;
  localStorage.setItem(plcChallengeStorageKey, JSON.stringify(progress));
  renderPlcChallenges();
  renderStudentProgressSummary();
  $('#plc-challenge-feedback').textContent = passed
    ? `Challenge passed: ${challenge.objective}`
    : `Not yet. The active ladder did not meet every test case. Hint: ${challenge.hint}`;
}

function renderPlcTroubleshooting() {
  const progress = getPlcTroubleshootingProgress();
  $('#plc-diagnostic-results').innerHTML = plcTroubleshootingCases.map((scenario, index) => {
    const record = progress[scenario.id] || { attempts: 0, completed: false };
    const options = scenario.options.map((option, answer) => {
      const isCorrect = record.completed && answer === scenario.answer;
      const isSelected = !record.completed && answer === record.lastAnswer;
      return `<button class="scenario-option${isCorrect ? ' correct' : isSelected ? ' incorrect' : ''}" data-plc-diagnostic="${scenario.id}" data-answer="${answer}" ${record.completed ? 'disabled' : ''}>${escapeHtml(option)}</button>`;
    }).join('');
    const feedback = record.completed
      ? `<p class="scenario-feedback plc-diagnostic-feedback">${escapeHtml(scenario.rationale)}</p>`
      : record.lastAnswer !== undefined
        ? '<p class="scenario-feedback plc-diagnostic-feedback">Review the input image, contact state, rung path, and output image before trying again.</p>'
        : '';
    return `<article class="scenario-card plc-scenario-card"><h3>${escapeHtml(scenario.title)}</h3><p>${escapeHtml(scenario.symptom)}</p><small>Attempts: ${Number(record.attempts) || 0}${record.completed ? ' · Completed' : ''}</small><div class="scenario-options">${options}</div>${feedback}</article>`;
  }).join('');
  $('#plc-diagnostics-score').textContent = String(plcTroubleshootingCases.filter(item => progress[item.id]?.completed).length);
  $('#plc-diagnostics-total').textContent = String(plcTroubleshootingCases.length);
}

function answerPlcDiagnostic(event) {
  const option = event.target.closest('[data-plc-diagnostic]');
  if (!option || option.disabled) return;
  const scenario = plcTroubleshootingCases.find(item => item.id === option.dataset.plcDiagnostic);
  const selectedAnswer = Number(option.dataset.answer);
  if (!scenario || !Number.isInteger(selectedAnswer) || selectedAnswer < 0 || selectedAnswer >= scenario.options.length) return;
  const progress = getPlcTroubleshootingProgress();
  const record = progress[scenario.id] || { attempts: 0, completed: false };
  record.attempts = (Number(record.attempts) || 0) + 1;
  record.lastAnswer = selectedAnswer;
  if (selectedAnswer === scenario.answer) {
    record.completed = true;
    record.completedAt = new Date().toISOString();
  }
  progress[scenario.id] = record;
  localStorage.setItem(plcTroubleshootingStorageKey, JSON.stringify(progress));
  renderPlcTroubleshooting();
  renderStudentProgressSummary();
}

function exportPlcProgram() {
  const snapshot = getPlcSnapshot();
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `plc-${plcProgramId}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast('PLC program exported as JSON.');
}

function importPlcProgram(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const snapshot = JSON.parse(reader.result);
      validatePlcSnapshot(snapshot);
      restorePlcSnapshot(snapshot);
      $('#plc-program').value = plcProgramId;
      $('#plc-status-text').textContent = 'PLC program imported and saved on this device.';
      showToast('PLC program imported.');
    } catch (error) {
      console.error('PLC program could not be imported.', error);
      showToast(error instanceof SyntaxError ? 'The selected file is not valid JSON.' : error.message || 'The PLC program is invalid.');
    } finally {
      event.target.value = '';
    }
  };
  reader.onerror = () => {
    console.error('PLC program file could not be read.', reader.error);
    showToast('The selected PLC program file could not be read.');
    event.target.value = '';
  };
  reader.readAsText(file);
}

function toggleSimulation() {
  isSimulating = !isSimulating;
  const button = $('#simulate-circuit'); const indicator = $('#sim-indicator');
  if (isSimulating) {
    simulationSeconds = 0;
    $('#sim-energy').textContent = '0.00 kWh';
    button.innerHTML = '<i class="fa-solid fa-stop"></i> Stop simulation';
    button.className = 'secondary-button';
    $('#sim-status').textContent = 'Simulation running';
    indicator.className = 'fa-solid fa-circle running';
    simulationTimer = setInterval(() => {
      simulationSeconds += 1;
      $$('.circuit-component[data-type="timer"]').forEach(timer => {
        const remaining = Math.max(0, Number(timer.dataset.timerSeconds ?? 5) - 1);
        timer.dataset.timerSeconds = String(remaining);
        if (remaining === 0) timer.dataset.state = 'on';
      });
      $('#sim-energy').textContent = `${((Number($('#sim-p').textContent) * simulationSeconds) / 3600000).toFixed(2)} kWh`;
      checkCircuitLogic();
      recordSimulationSample();
    }, 1000);
    checkCircuitLogic();
    simulationSamples = [];
    recordSimulationSample();
  } else {
    clearInterval(simulationTimer);
    simulationTimer = null;
    button.innerHTML = '<i class="fa-solid fa-play"></i> Run simulation';
    button.className = 'success-button';
    $('#sim-status').textContent = 'Simulation stopped';
    indicator.className = 'fa-solid fa-circle stopped';
    $('#sim-v').textContent = '0';
    $('#sim-i').textContent = '0';
    $('#sim-p').textContent = '0';
    $$('.circuit-component').forEach(item => item.dataset.powered = 'false');
    renderVirtualInstruments();
  }
}

function initialise() {
  const profile = getProfile();
  $('#profile-name').value = profile.name;
  $('#profile-student-id').value = profile.studentId || '';
  $('#profile-role').value = profile.role;
  $('#profile-name-display').textContent = profile.name;
  $('#profile-role-display').textContent = `${profile.role[0].toUpperCase()}${profile.role.slice(1)} role`;
  $('#boq-date').textContent = new Date().toLocaleDateString('en-GB');
  restorePlcState();
  insertLoadScheduleModule();
  const capacityWarning = document.createElement('small');
  capacityWarning.id = 'res-capacity-warning';
  capacityWarning.setAttribute('role', 'status');
  $('#res-capacity').closest('small').after(capacityWarning);
  $('#add-to-boq').disabled = true;
  restoreBOQ();
  updateBOQ();
  refreshProjectList();
  if (!browserTestMode) restoreProjectsFromDatabase();
  restoreVerificationPractice();
  applyRoleControls();
  renderLessons();
  renderCommissioningChecks(getSavedCommissioningDraft());
  renderStandardsReview(getSavedStandardsReviewDraft());
  renderCloudWorkspace();
  initElectricalTools();
  $$('.nav-item').forEach(item => item.addEventListener('click', () => switchModule(item.dataset.module)));
  $$('[data-go]').forEach(item => item.addEventListener('click', () => {
    switchModule(item.dataset.go);
    if (item.id !== 'dashboard-continue-learning') return;
    const lessonButton = item.dataset.lesson
      ? $(`.lesson-check[data-lesson="${item.dataset.lesson}"]`)
      : null;
    if (!lessonButton) return;
    lessonButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
    lessonButton.focus({ preventScroll: true });
  }));
  $('#dashboard-activity').addEventListener('click', event => {
    const button = event.target.closest('.dashboard-open-project');
    if (!button) return;
    const project = getSavedProjects().find(item => item.name === button.dataset.projectName);
    if (!project) {
      showToast('This saved project is no longer available on this device.');
      renderDashboard();
      return;
    }
    switchModule('boq');
    refreshProjectList();
    $('#project-list').value = project.name;
    loadNamedProject();
    $('#project-name').focus({ preventScroll: true });
  });
  $('#open-module-switcher').addEventListener('click', openModuleSwitcher);
  $('#close-module-switcher').addEventListener('click', () => $('#module-switcher').close());
  $('#module-switcher-query').addEventListener('input', event => renderModuleSwitcherOptions(event.currentTarget.value));
  $('#verification-checks').addEventListener('change', updateVerificationPractice);
  $('#verification-reset').addEventListener('click', () => {
    $$('#verification-checks input').forEach(input => { input.checked = false; });
    updateVerificationPractice();
  });
  $('#verification-print').addEventListener('click', () => {
    document.body.classList.add('printing-practice-report');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-practice-report'), { once: true });
    window.print();
  });
  $('#single-line-add').addEventListener('click', () => {
    const elements = getSingleLineElements();
    if (elements.length >= 12) return;
    elements.push($('#single-line-component').value);
    localStorage.setItem(singleLineStorageKey, JSON.stringify(elements));
    renderSingleLineDiagram();
  });
  $('#single-line-remove').addEventListener('click', () => {
    const elements = getSingleLineElements();
    if (elements.length <= 2) return;
    elements.pop();
    localStorage.setItem(singleLineStorageKey, JSON.stringify(elements));
    renderSingleLineDiagram();
  });
  $('#single-line-reset').addEventListener('click', () => {
    localStorage.setItem(singleLineStorageKey, JSON.stringify(['supply', 'main-board', 'protection', 'load']));
    renderSingleLineDiagram();
  });
  $('#coordination-form').addEventListener('submit', compareProtectionExample);
  $('#coordination-form').addEventListener('input', () => {
    $('#coordination-result').innerHTML = '<p class="eyebrow">Learning result</p><h3>Inputs changed</h3><p>Run the comparison again. This remains a limited classroom concept check, not a protection-device selection or coordination study.</p>';
  });
  $('#renewables-form').addEventListener('submit', calculateRenewablesExample);
  $('#renewables-form').addEventListener('input', () => {
    $('#renewables-result').innerHTML = '<p class="eyebrow">Learning result</p><h3>Inputs changed</h3><p>Run the estimate again to update the simplified energy-balance values.</p>';
  });
  $('#starter-mode').addEventListener('change', event => {
    starterSimulation = { running: false, overloadTripped: false, mode: event.currentTarget.value, stage: 'idle' };
    renderStarterSimulation();
  });
  $('#starter-start').addEventListener('click', () => {
    if (starterSimulation.overloadTripped) return;
    starterSimulation.running = true;
    starterSimulation.stage = starterSimulation.mode === 'star-delta' ? 'star' : 'run';
    renderStarterSimulation();
  });
  $('#starter-stop').addEventListener('click', () => {
    starterSimulation.running = false;
    starterSimulation.stage = 'idle';
    renderStarterSimulation();
  });
  $('#starter-overload').addEventListener('click', () => {
    starterSimulation.overloadTripped = true;
    starterSimulation.running = false;
    starterSimulation.stage = 'idle';
    renderStarterSimulation();
  });
  $('#starter-reset-overload').addEventListener('click', () => {
    starterSimulation.overloadTripped = false;
    renderStarterSimulation();
  });
  $('#starter-transition').addEventListener('click', () => {
    if (!starterSimulation.running || starterSimulation.mode !== 'star-delta' || starterSimulation.stage !== 'star') return;
    starterSimulation.stage = 'delta';
    renderStarterSimulation();
  });
  $('#module-switcher-options').addEventListener('click', event => {
    const option = event.target.closest('.module-switcher-option');
    if (!option) return;
    switchModule(option.dataset.module);
    $('#module-switcher').close();
    $('#module-title').focus({ preventScroll: true });
  });
  $('#module-switcher').addEventListener('click', event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  $('#module-switcher').addEventListener('keydown', event => {
    const dialog = event.currentTarget;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const options = $$('.module-switcher-option');
    if (!options.length) return;
    const currentIndex = options.indexOf(event.target.closest('.module-switcher-option'));
    if (event.target.id === 'module-switcher-query' && event.key === 'ArrowDown') {
      event.preventDefault();
      options[0].focus();
    } else if (currentIndex >= 0) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = currentIndex + direction;
      if (nextIndex >= 0 && nextIndex < options.length) options[nextIndex].focus();
      else if (event.key === 'ArrowUp') $('#module-switcher-query').focus();
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openModuleSwitcher();
      return;
    }
    if (event.key === 'Escape' && !$('#module-switcher').open && $('#sidebar').classList.contains('open')) {
      $('#sidebar').classList.remove('open');
      $('#menu-toggle').setAttribute('aria-expanded', 'false');
      $('#menu-toggle').focus();
    }
  });
  $('#menu-toggle').addEventListener('click', event => {
    const open = $('#sidebar').classList.toggle('open');
    event.currentTarget.setAttribute('aria-expanded', String(open));
  });
  $('#sidebar-signout').addEventListener('click', () => {
    if (getCloudSession()) {
      signOutOfCloud();
      return;
    }
    switchModule('profile');
    $('#sidebar').classList.remove('open');
    showToast('Offline profile — cloud sign-out is available in Profile.');
  });
  $('#notifications-button').addEventListener('click', () => showToast('No new notifications. You’re all caught up.'));
  $('#theme-toggle').addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (dark) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', 'dark');
    try { localStorage.setItem('dangote-academy-theme', dark ? 'light' : 'dark'); } catch {}
    const icon = $('#theme-toggle i');
    if (icon) icon.className = dark ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
    showToast(dark ? 'Light mode enabled.' : 'Dark mode enabled.');
  });
  $('#calc-form').addEventListener('submit', calculateLoad);
  let savedLang = 'en';
  try { savedLang = localStorage.getItem('dangote-academy-lang') || 'en'; } catch {}
  applyLanguage(savedLang);
  $('#lang-select')?.addEventListener('change', event => applyLanguage(event.target.value));
  $('#pfc-form').addEventListener('submit', handlePfcSubmit);
  $('#zs-form').addEventListener('submit', handleZsSubmit);
  $('#export-it-csv').addEventListener('click', exportInspectionScheduleCsv);
  $('#export-it-pdf').addEventListener('click', exportInspectionSchedulePdf);
  $('#export-boq-csv').addEventListener('click', exportBoqCsv);
  $('#thd-form').addEventListener('submit', handleThdSubmit);
  $('#vfd-form').addEventListener('submit', handleVfdSubmit);
  $('#pv-form').addEventListener('submit', handlePvSubmit);
  $('#ev-form').addEventListener('submit', handleEvSubmit);
  $('#genset-form').addEventListener('submit', handleGensetSubmit);
  $('#transformer-form').addEventListener('submit', handleTransformerSubmit);
  $('#ups-form').addEventListener('submit', handleUpsSubmit);
  $('#ai-load-demo').addEventListener('click', loadAiDemoData);
  $('#ai-forecast-form').addEventListener('submit', handleForecastSubmit);
  $('#ai-clf-form').addEventListener('submit', handleClassifierSubmit);
  $('#ai-anom-form').addEventListener('submit', handleAnomalySubmit);
  $('#ai-series-form').addEventListener('submit', handleSeriesSubmit);
  $('#ai-use-schedule').addEventListener('click', useScheduleData);
  $('#ai-save-models').addEventListener('click', saveAiModels);
  $('#ai-export-models').addEventListener('click', exportAiModels);
  $('#ai-import-models').addEventListener('click', () => $('#ai-import-file').click());
  $('#ai-import-file').addEventListener('change', importAiModels);
  $('#ai-saved-models').addEventListener('click', handleAiSavedModelsClick);
  $('#ai-eval-run').addEventListener('click', handleClfEvaluate);
  $('#ai-export-card').addEventListener('click', exportModelCard);
  refreshAiSavedModels();
  $('#arcflash-form').addEventListener('submit', handleArcFlashSubmit);
  $('#lesson-results').addEventListener('click', event => {
    const speak = event.target.closest('[data-speak]');
    if (speak) speakLesson(speak.dataset.speak);
  });
  $('#sm-add-form').addEventListener('submit', addSignalModelExample);
  $('#signal-model-train').addEventListener('click', trainSignalModel);
  $('#signal-model-demo').addEventListener('click', loadSignalModelDemo);
  $('#signal-model-clear').addEventListener('click', clearSignalModel);
  $('#signal-model-examples').addEventListener('click', removeSignalModelExample);
  $('#sm-classify-form').addEventListener('submit', classifySignal);
  $('#fault-challenge-list').addEventListener('click', answerFaultChallenge);
  $('#fc-check').addEventListener('click', checkFaultChallenge);
  $('#fc-reset').addEventListener('click', resetFaultChallenge);
  const invalidateCalculation = () => {
    invalidateLoadSizingResult();
    clearEngineeringPlot('load-sizing-plot', 'Inputs changed; recalculate to refresh the plot.');
  };
  $('#calc-form').addEventListener('input', invalidateCalculation);
  $('#calc-form').addEventListener('change', invalidateCalculation);
  $('#calc-form').addEventListener('invalid', event => { event.preventDefault(); showToast('Enter a load greater than zero and valid factor values.'); }, true);
  $('#add-to-boq').addEventListener('click', () => { if (!lastCalculation) { showToast('Run a calculation first.'); return; } addBoqRow(`${lastCalculation.cable.size}mm² Single Core Copper Wire`, 'Cabling', 1, 'Roll', lastCalculation.cable.size * 15000); addBoqRow(`${lastCalculation.breaker} MCB`, 'Protection', 1, 'Pcs', 4500); switchModule('boq'); showToast('Calculation added to the BOQ.'); });
  $('#boq-body').addEventListener('input', updateBOQ); $('#boq-body').addEventListener('click', event => { if (event.target.closest('.delete-row')) { event.target.closest('tr').remove(); updateBOQ(); } });
  $('#add-custom-item').addEventListener('click', () => addBoqRow('Custom electrical item', 'General', 1, 'Pcs', 0)); $('#export-pdf').addEventListener('click', exportPdf); $('#export-report-pdf').addEventListener('click', exportEngineeringReportPdf);
  $('#export-workspace-backup').addEventListener('click', exportWorkspaceBackup);
  $('#import-workspace-backup').addEventListener('click', () => $('#workspace-backup-file').click());
  $('#workspace-backup-file').addEventListener('change', restoreWorkspaceBackup);
  $('#save-project').addEventListener('click', saveNamedProject); $('#submit-project').addEventListener('click', submitNamedProject); $('#project-list').addEventListener('change', () => { loadNamedProject(); renderRevisionControls(); }); $('#delete-project').addEventListener('click', deleteNamedProject); $('#export-project').addEventListener('click', exportProject); $('#export-engineering-report').addEventListener('click', exportEngineeringReport); $('#import-project').addEventListener('click', () => $('#project-file').click()); $('#project-file').addEventListener('change', importProject);
  $('#project-revision-list').addEventListener('change', () => { $('#revision-comparison').textContent = 'Ready to compare selected revision.'; }); $('#compare-revision').addEventListener('click', compareProjectRevisions); $('#restore-revision').addEventListener('click', restoreProjectRevision);
  $('#component-search').addEventListener('input', renderComponentCatalog); $('#component-category').addEventListener('change', renderComponentCatalog);
  $('#motor-form').addEventListener('submit', calculateMotorFeeder);
  $('#motor-form').addEventListener('input', () => {
    lastMotorDesign = null;
    clearEngineeringPlot('motor-design-plot', 'Inputs changed; recalculate to refresh the plot.');
    $('#motor-result-warning').textContent = 'Inputs changed; recalculate before using the motor estimate.';
    $('#motor-result-warning').className = 'warning';
  });
  $('#motor-form').addEventListener('change', () => {
    lastMotorDesign = null;
    clearEngineeringPlot('motor-design-plot', 'Inputs changed; recalculate to refresh the plot.');
    $('#motor-result-warning').textContent = 'Inputs changed; recalculate before using the motor estimate.';
    $('#motor-result-warning').className = 'warning';
  });
  $('#commissioning-checks').addEventListener('input', persistCommissioningDraft);
  $('#commissioning-checks').addEventListener('change', persistCommissioningDraft);
  $('#standards-review-panel')?.addEventListener('input', persistStandardsReviewDraft);
  $('#standards-review-panel')?.addEventListener('change', persistStandardsReviewDraft);
  $('#calculate-schedule').addEventListener('click', calculateSchedule); $('#schedule-phase').addEventListener('change', calculateSchedule); $('#schedule-method').addEventListener('change', calculateSchedule); $('#schedule-rcd').addEventListener('change', calculateSchedule); $('#add-load-row').addEventListener('click', () => { addScheduleRow(); calculateSchedule(); }); $('#schedule-body').addEventListener('input', calculateSchedule); $('#schedule-body').addEventListener('click', event => { if (event.target.closest('.delete-schedule-row')) { event.target.closest('tr').remove(); calculateSchedule(); } });
  $('#troubleshooting-results').addEventListener('click', answerTroubleshooting);
  $('#station-diagnostic-results').addEventListener('click', answerStationDiagnostic);
  $('#plc-program').addEventListener('change', event => selectPlcProgram(event.target.value));
  $('#plc-inputs').addEventListener('click', event => {
    const button = event.target.closest('[data-plc-input]');
    if (!button) return;
    const tag = button.dataset.plcInput;
    plcInputs[tag] = !plcInputs[tag];
    savePlcState();
    updatePlcScan();
  });
  $('#plc-watch-table').addEventListener('change', event => {
    const input = event.target.closest('[data-plc-analog-input]');
    if (!input) return;
    const value = input.valueAsNumber;
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      $('#plc-status-text').textContent = 'Analog input value must be between 0 and 100%.';
      return;
    }
    plcAnalogInputs[input.dataset.plcAnalogInput] = value;
    savePlcState();
    updatePlcScan();
  });
  $('#plc-fault').addEventListener('change', event => {
    plcFault = event.target.value;
    renderPlcFaultTargets();
    updatePlcScan();
  });
  $('#plc-fault-target').addEventListener('change', event => {
    plcFaultTarget = event.target.value;
    updatePlcScan();
  });
  $('#plc-scan').addEventListener('click', updatePlcScan);
  $('#plc-run').addEventListener('click', startPlcScans);
  $('#plc-add-rung').addEventListener('click', () => {
    if (plcModel.rungs.length >= 8) {
      $('#plc-status-text').textContent = 'A PLC program is limited to 8 rungs.';
      return;
    }
    const usedCoils = new Set(plcModel.rungs.map(rung => rung.coil));
    const coil = plcOutputCatalog.find(output => !usedCoils.has(output.tag))?.tag;
    if (!coil) {
      $('#plc-status-text').textContent = 'All available output coils are already assigned.';
      return;
    }
    plcModel.rungs.push({ branches: [[{ tag: 'I0.0', normallyClosed: false }]], coil });
    updatePlcProgram('Rung added.');
  });
  $('#plc-reset').addEventListener('click', resetPlcProgram);
  $('#plc-ladder').addEventListener('change', handlePlcLadderEdit);
  $('#plc-ladder').addEventListener('click', handlePlcLadderAction);
  $('#plc-challenge').addEventListener('change', renderPlcChallenges);
  $('#plc-check-challenge').addEventListener('click', checkPlcChallenge);
  $('#plc-diagnostic-results').addEventListener('click', answerPlcDiagnostic);
  $('#plc-export').addEventListener('click', exportPlcProgram);
  $('#plc-import').addEventListener('click', () => $('#plc-file').click());
  $('#plc-file').addEventListener('change', importPlcProgram);
  $('#walkthrough-check').addEventListener('click', checkCircuitWalkthroughStep);
  $('#walkthrough-reset').addEventListener('click', startCircuitWalkthrough);
  $('#meter-measurement').addEventListener('change', renderVirtualInstruments);
  $('#trend-measurement').addEventListener('change', renderCircuitTrend);
  $('#electronics-diagnostic-results').addEventListener('click', answerElectronicsDiagnostic);
  $('#electronics-led-form').addEventListener('submit', event => { event.preventDefault(); calculateElectronicsDesign('led'); });
  $('#electronics-divider-form').addEventListener('submit', event => { event.preventDefault(); calculateElectronicsDesign('divider'); });
  $('#electronics-rc-form').addEventListener('submit', event => { event.preventDefault(); calculateElectronicsDesign('rc'); });
  $('#electronics-bjt-form').addEventListener('submit', event => { event.preventDefault(); calculateElectronicsDesign('bjt'); });
  ['led', 'divider', 'rc', 'bjt'].forEach(name => {
    const form = $(`#electronics-${name}-form`);
    const invalidatePlot = () => clearEngineeringPlot(`electronics-${name}-plot`, 'Inputs changed; calculate again to refresh the plot.');
    form.addEventListener('input', invalidatePlot);
    form.addEventListener('change', invalidatePlot);
  });
  $('#station-system-filter').addEventListener('change', renderStationDiagnostics);
  $('#lesson-results').addEventListener('click', event => { const button = event.target.closest('.lesson-check'); if (button) checkLesson(button.dataset.lesson); });
  initAiContentStudio();
  $('#export-review').addEventListener('click', exportReview);
  $('#save-profile').addEventListener('click', saveProfile);
  $('#cloud-signin-form').addEventListener('submit', signInToCloud);
  $('#cloud-set-password-form').addEventListener('submit', setCloudPassword);
  $('#cloud-profile-form').addEventListener('submit', updateCloudProfile);
  $('#cloud-signout').addEventListener('click', signOutOfCloud);
  $('#cloud-create-cohort-form').addEventListener('submit', createCloudCohort);
  $('#cloud-join-cohort-form').addEventListener('submit', joinCloudCohort);
  $('#cloud-cohorts').addEventListener('click', reviewCloudProject);
  $('#review-projects').addEventListener('click', event => { const button = event.target.closest('.review-action'); if (button) updateProjectReviewStatus(button.dataset.name, button.dataset.status); });
  $('#review-projects').addEventListener('input', event => {
    if (!event.target.matches('.review-comment-input') || !canReviewProjects()) return;
    const name = event.target.dataset.name;
    const projects = getSavedProjects().map(project => project.name === name && project.status === 'submitted'
      ? { ...project, comments: event.target.value }
      : project);
    localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
    projectsChangedDuringStartup = true;
    persistProjects(projects);
  });
  $$('[data-library-message]').forEach(button => button.addEventListener('click', () => showToast(button.dataset.libraryMessage)));
  $$('.component-drag').forEach(item => item.addEventListener('dragstart', event => event.dataTransfer.setData('type', item.dataset.type)));
  $('#circuit-canvas').addEventListener('dragover', event => event.preventDefault()); $('#circuit-canvas').addEventListener('drop', dropComponent);
  $('#clear-canvas').addEventListener('click', () => { pushCircuitHistory(); $$('.circuit-component').forEach(item => item.remove()); circuitConnections = []; pendingConnection = null; selectedComponentId = null; $('#component-properties').hidden = true; renderCircuitWires(); updateCircuitSummary(); validateCircuit(); if (isSimulating) toggleSimulation(); });
  $('#simulate-circuit').addEventListener('click', toggleSimulation);
  $('#circuit-fault').addEventListener('change', event => {
    circuitFault = event.target.value;
    checkCircuitLogic();
    if (isSimulating) {
      simulationSamples = simulationSamples.filter(sample => sample.time < simulationSeconds);
      recordSimulationSample();
    }
  });
  $('#apply-component-value').addEventListener('click', applyCircuitComponentValue);
  $('#component-value-input').addEventListener('keydown', event => {
    if (event.key === 'Enter') applyCircuitComponentValue();
  });
  $('#undo-circuit').addEventListener('click', undoCircuit); $('#redo-circuit').addEventListener('click', redoCircuit);
  $('#connect-mode').addEventListener('click', event => { connectMode = !connectMode; event.currentTarget.classList.toggle('active', connectMode); showToast(connectMode ? 'Connection mode enabled.' : 'Connection mode disabled.'); });
  $('#validate-circuit').addEventListener('click', validateCircuit);
  $('#save-circuit').addEventListener('click', saveCircuit); $('#load-circuit').addEventListener('click', loadCircuit); $('#export-circuit').addEventListener('click', exportCircuit); $('#import-circuit').addEventListener('click', () => $('#circuit-file').click()); $('#circuit-file').addEventListener('change', importCircuit);
  calculateLoad({ preventDefault() {} }); calculateSchedule(); calculateMotorFeeder(); updateCircuitSummary(); validateCircuit(); updateCircuitHistoryControls();
  initTrainingFeatures();
  initCertificates();
  initFaultDiagnosis();
}

function initFaultDiagnosis() {
  const urlInput = $('#diagnosis-service-url');
  const checkBtn = $('#diagnosis-check-service');
  const statusEl = $('#diagnosis-service-status');
  const form = $('#diagnosis-form');
  const resultEl = $('#diagnosis-result');
  const probsEl = $('#diagnosis-probabilities');
  const featuresEl = $('#diagnosis-top-features');
  const classesEl = $('#diagnosis-classes');
  const loadExample = $('#diagnosis-load-example');

  if (!form) return;

  const defaultClasses = FAULT_CLASSES.slice();
  const minSamples = 8;
  const maxSamples = 100000;

  function displayClassName(value) {
    return value.replace(/_/g, ' ').replace(/\b\w/g, match => match.toUpperCase());
  }

  function renderClasses(classes) {
    classesEl.replaceChildren();
    classes.forEach(cls => {
      const li = document.createElement('li');
      li.textContent = displayClassName(cls);
      classesEl.append(li);
    });
  }

  renderClasses(defaultClasses);

  async function getJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`Service returned HTTP ${response.status}.`);
    return response.json();
  }

  async function checkService(notifyOnFailure = false) {
    if (!urlInput) return;
    statusEl.textContent = 'checking…';
    try {
      const url = getLocalMlServiceUrl();
      const health = await getJson(`${url}/health`);
      if (health.model_loaded !== true) throw new Error('The diagnosis model is not loaded.');
      const response = await getJson(`${url}/classes`);
      if (!Array.isArray(response.classes) || response.classes.some(cls => typeof cls !== 'string')) {
        throw new Error('The diagnosis service returned an invalid class list.');
      }
      renderClasses(response.classes);
      statusEl.textContent = 'online';
      statusEl.className = 'status-online';
      statusEl.removeAttribute('title');
    } catch (err) {
      statusEl.textContent = 'offline — local service not running';
      statusEl.className = 'status-offline';
      statusEl.title = 'Start the local ml-service at http://127.0.0.1:8001 (see the README).';
      if (notifyOnFailure) {
        showToast(err instanceof Error ? err.message : 'Diagnosis service is unavailable.');
      }
    }
  }

  if (checkBtn) checkBtn.addEventListener('click', () => { checkService(true); });

  function parseSamples(text, label) {
    const tokens = text.trim().split(/[,\s]+/).filter(Boolean);
    if (tokens.length < minSamples) {
      throw new Error(`${label} needs at least ${minSamples} samples.`);
    }
    if (tokens.length > maxSamples) {
      throw new Error(`${label} cannot exceed ${maxSamples} samples.`);
    }
    const samples = tokens.map(Number);
    if (samples.some(value => !Number.isFinite(value))) {
      throw new Error(`${label} contains a value that is not a finite number.`);
    }
    return samples;
  }

  function renderDiagnosis(diagnosis) {
    if (!diagnosis || typeof diagnosis.fault_class !== 'string' ||
      !Number.isFinite(diagnosis.confidence) || diagnosis.confidence < 0 || diagnosis.confidence > 1) {
      throw new Error('The diagnosis service returned an invalid prediction.');
    }
    resultEl.textContent = `${displayClassName(diagnosis.fault_class)} · confidence ${(diagnosis.confidence * 100).toFixed(1)}% · anomaly ${diagnosis.is_anomaly ? 'yes' : 'no'}`;
    resultEl.className = `diagnosis-result${diagnosis.is_anomaly ? ' fault' : ' ok'}`;

    probsEl.replaceChildren();
    if (diagnosis.class_probabilities && typeof diagnosis.class_probabilities === 'object') {
      const list = document.createElement('ul');
      Object.entries(diagnosis.class_probabilities).forEach(([cls, probability]) => {
        if (!Number.isFinite(probability) || probability < 0 || probability > 1) return;
        const item = document.createElement('li');
        const name = document.createElement('span');
        const percent = document.createElement('span');
        name.textContent = displayClassName(cls);
        percent.textContent = `${(probability * 100).toFixed(1)}%`;
        item.append(name, percent);
        list.append(item);
      });
      probsEl.append(list);
    }

    featuresEl.replaceChildren();
    if (Array.isArray(diagnosis.top_features) && diagnosis.top_features.length) {
      const heading = document.createElement('p');
      heading.className = 'eyebrow';
      heading.textContent = 'Most influential model features';
      const list = document.createElement('ul');
      diagnosis.top_features.forEach(feature => {
        if (!Array.isArray(feature) || typeof feature[0] !== 'string' || !Number.isFinite(feature[1])) return;
        const item = document.createElement('li');
        item.textContent = `${feature[0]}: ${(feature[1] * 100).toFixed(1)}%`;
        list.append(item);
      });
      featuresEl.append(heading, list);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!urlInput) return;
    try {
      const url = getLocalMlServiceUrl();
      const metaText = ($('#diagnosis-metadata')?.value || '').trim();
      const metadata = metaText ? JSON.parse(metaText) : undefined;
      if (metadata !== undefined && (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))) {
        throw new Error('Metadata must be a JSON object.');
      }
      const body = {
        current: parseSamples($('#diagnosis-current').value, 'Current'),
        voltage: parseSamples($('#diagnosis-voltage').value, 'Voltage'),
        vibration: parseSamples($('#diagnosis-vibration').value, 'Vibration'),
        temperature: parseSamples($('#diagnosis-temperature').value, 'Temperature')
      };
      if (metadata !== undefined) body.metadata = metadata;
      resultEl.textContent = 'Diagnosing…';
      resultEl.className = 'diagnosis-result';
      probsEl.replaceChildren();
      featuresEl.replaceChildren();
      const diagnosis = await getJson(`${url}/diagnose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      renderDiagnosis(diagnosis);
    } catch (err) {
      resultEl.textContent = `Diagnosis failed: ${err instanceof Error ? err.message : 'Unexpected service error.'}`;
      resultEl.className = 'diagnosis-result fault';
    }
  });

  if (loadExample) {
    loadExample.addEventListener('click', () => {
      const t = [];
      for (let i = 0; i < 400; i++) t.push(10 * Math.sin(2 * Math.PI * 50 * i / 10000));
      $('#diagnosis-current').value = t.join(', ');
      const v = [];
      for (let i = 0; i < 400; i++) v.push(230 * Math.sin(2 * Math.PI * 50 * i / 10000));
      $('#diagnosis-voltage').value = v.join(', ');
      const vib = [];
      for (let i = 0; i < 400; i++) vib.push(0.5 * Math.sin(2 * Math.PI * 25 * i / 20000));
      $('#diagnosis-vibration').value = vib.join(', ');
      const temp = [];
      for (let i = 0; i < 400; i++) temp.push(40 + 5 * Math.sin(2 * Math.PI * 0.1 * i / 10000));
      $('#diagnosis-temperature').value = temp.join(', ');
      $('#diagnosis-metadata').value = JSON.stringify({ machine: 'Motor-01', test: 'example' });
      showToast('Example signal loaded.');
    });
  }

  onFaultDiagnosisOpen = () => checkService();
}

document.addEventListener('DOMContentLoaded', initialise);

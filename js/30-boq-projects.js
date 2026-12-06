
function updateBOQ() {
  let total = 0;
  $$('#boq-body tr').forEach(row => {
    const input = $('.qty-input', row);
    const value = Number(input?.value);
    const qty = Number.isFinite(value) && value >= 0 ? value : 0;
    if (input && qty !== value) input.value = String(qty);
    const unitPrice = Number($('.unit-price', row)?.textContent.replace(/,/g, '')) || 0;
    const rowTotal = qty * unitPrice;
    $('.item-total', row).textContent = rowTotal.toLocaleString('en-US');
    total += rowTotal;
  });
  $('#boq-total').textContent = total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!restoringBOQ) saveBOQ();
  renderDashboard();
}

function saveBOQ() {
  const rows = $$('#boq-body tr').map(row => ({
    description: $('td strong', row)?.textContent || '',
    category: row.cells[1]?.textContent || '',
    quantity: $('.qty-input', row)?.value || 0,
    unit: row.cells[3]?.textContent || '',
    price: Number($('.unit-price', row)?.textContent.replace(/,/g, '')) || 0
  }));
  localStorage.setItem('dangote-academy-boq', JSON.stringify(rows));
}

function getBOQRows() {
  return $$('#boq-body tr').map(row => ({
    description: $('td strong', row)?.textContent || '',
    category: row.cells[1]?.textContent || '',
    quantity: $('.qty-input', row)?.value || 0,
    unit: row.cells[3]?.textContent || '',
    price: Number($('.unit-price', row)?.textContent.replace(/,/g, '')) || 0
  }));
}

function getSavedProjects() {
  try {
    const projects = JSON.parse(localStorage.getItem('dangote-academy-projects') || '[]');
    return Array.isArray(projects) ? projects : [];
  } catch {
    return [];
  }
}

function getPlcSnapshot() {
  return JSON.parse(JSON.stringify({
    schemaVersion: 1,
    programId: plcProgramId,
    model: plcModel || clonePlcProgram(plcPrograms[plcProgramId]),
    inputs: plcInputs,
    outputs: plcOutputs,
    analogInputs: plcAnalogInputs,
    analogOutputs: plcAnalogOutputs,
    runtimeState: plcRuntimeState,
    scanCount: plcScanCount
  }));
}

function validatePlcSnapshot(snapshot) {
  const rungs = Array.isArray(snapshot?.model?.rungs) ? snapshot.model.rungs : [];
  const timerPresets = Object.fromEntries(rungs.filter(rung => rung?.timer)
    .map(rung => [rung.timer.tag, rung.timer.presetScans]));
  const counterPresets = Object.fromEntries(rungs.filter(rung => rung?.counter)
    .map(rung => [rung.counter.tag, rung.counter.preset]));
  const runtimeState = snapshot?.runtimeState || { timers: {}, counters: {} };
  if (!snapshot || snapshot.schemaVersion !== 1 ||
    !Object.prototype.hasOwnProperty.call(plcPrograms, snapshot.programId) ||
    !window.DangoteAcademyCore.validatePlcProgram(snapshot.model).valid ||
    !snapshot.inputs || typeof snapshot.inputs !== 'object' || Array.isArray(snapshot.inputs) ||
    Object.keys(snapshot.inputs).some(tag => !plcInputCatalog.some(input => input.tag === tag)) ||
    Object.values(snapshot.inputs).some(value => typeof value !== 'boolean') ||
    !snapshot.outputs || typeof snapshot.outputs !== 'object' || Array.isArray(snapshot.outputs) ||
    Object.keys(snapshot.outputs).some(tag => !plcOutputCatalog.some(output => output.tag === tag)) ||
    Object.values(snapshot.outputs).some(value => typeof value !== 'boolean') ||
    !snapshot.analogInputs || typeof snapshot.analogInputs !== 'object' || Array.isArray(snapshot.analogInputs) ||
    Object.entries(snapshot.analogInputs).some(([tag, value]) =>
      !plcAnalogInputCatalog.some(input => input.tag === tag) || !Number.isFinite(value) || value < 0 || value > 100) ||
    !snapshot.analogOutputs || typeof snapshot.analogOutputs !== 'object' || Array.isArray(snapshot.analogOutputs) ||
    Object.entries(snapshot.analogOutputs).some(([tag, value]) =>
      tag !== 'AQ0' || !Number.isFinite(value) || value < 0 || value > 100) ||
    !runtimeState.timers || typeof runtimeState.timers !== 'object' || Array.isArray(runtimeState.timers) ||
    Object.entries(runtimeState.timers).some(([tag, state]) =>
      !Object.prototype.hasOwnProperty.call(timerPresets, tag) || !state ||
      !Number.isInteger(state.elapsedScans) || state.elapsedScans < 0 ||
      state.elapsedScans > timerPresets[tag] || typeof state.done !== 'boolean' ||
      state.done !== (state.elapsedScans >= timerPresets[tag])) ||
    !runtimeState.counters || typeof runtimeState.counters !== 'object' || Array.isArray(runtimeState.counters) ||
    Object.entries(runtimeState.counters).some(([tag, state]) =>
      !Object.prototype.hasOwnProperty.call(counterPresets, tag) || !state ||
      !Number.isInteger(state.count) || state.count < 0 || state.count > counterPresets[tag] ||
      typeof state.previousRung !== 'boolean') ||
    !Number.isInteger(snapshot.scanCount) || snapshot.scanCount < 0) {
    throw new Error('Invalid PLC workspace.');
  }
  const stateCheck = window.DangoteAcademyCore.calculatePlcScan(
    snapshot.model, snapshot.inputs, snapshot.outputs, runtimeState,
    snapshot.analogInputs
  );
  if (!stateCheck.valid) throw new Error(stateCheck.error);
}

function restorePlcSnapshot(snapshot) {
  validatePlcSnapshot(snapshot);
  stopPlcScans();
  plcProgramId = snapshot.programId;
  plcModel = clonePlcProgram(snapshot.model);
  plcInputs = Object.fromEntries(plcInputCatalog.map(input =>
    [input.tag, snapshot.inputs[input.tag] ?? input.initial]));
  plcOutputs = Object.fromEntries(plcOutputCatalog.map(output =>
    [output.tag, snapshot.outputs[output.tag] === true]));
  plcAnalogInputs = Object.fromEntries(plcAnalogInputCatalog.map(input =>
    [input.tag, Number.isFinite(snapshot.analogInputs[input.tag]) ? snapshot.analogInputs[input.tag] : input.initial]));
  plcAnalogOutputs = { AQ0: Number.isFinite(snapshot.analogOutputs.AQ0) ? snapshot.analogOutputs.AQ0 : 0 };
  plcRuntimeState = clonePlcProgram(snapshot.runtimeState || { timers: {}, counters: {} });
  plcScanCount = snapshot.scanCount;
  plcRungStates = [];
  plcTrendSamples = [];
  plcFault = 'none';
  $('#plc-fault').value = 'none';
  renderPlcWorkspace();
  savePlcState();
}

function openProjectDatabase() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      const request = indexedDB.open(projectDatabaseName, projectDatabaseVersion);
      request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'name' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Project database could not be opened.'));
    });
  }

async function persistProjects(projects) {
    if (browserTestMode) return;
    try {
      const database = await openProjectDatabase();
      try {
        await new Promise((resolve, reject) => {
          const transaction = database.transaction('projects', 'readwrite');
          transaction.objectStore('projects').clear();
          projects.forEach(project => transaction.objectStore('projects').put(project));
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error || new Error('Project database write failed.'));
          transaction.onabort = () => reject(transaction.error || new Error('Project database write was aborted.'));
        });
      } finally {
        database.close();
      }
    } catch (error) {
      console.warn('IndexedDB project persistence unavailable; localStorage remains active.', error);
    }
}

async function restoreProjectsFromDatabase() {
      try {
        const database = await openProjectDatabase();
        let databaseProjects;
        try {
          databaseProjects = await new Promise((resolve, reject) => {
            const request = database.transaction('projects', 'readonly').objectStore('projects').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('Project database read failed.'));
          });
        } finally {
          database.close();
        }
        if (projectsChangedDuringStartup) return;
        const localSnapshot = localStorage.getItem('dangote-academy-projects');
        let localProjects = null;
        if (localSnapshot !== null) {
          try {
            localProjects = JSON.parse(localSnapshot);
            if (!Array.isArray(localProjects)) throw new Error('Saved project list is not an array.');
            localProjects.forEach(validateProjectWorkspace);
          } catch (error) {
            console.error('Local project snapshot could not be restored; checking IndexedDB.', error);
            localProjects = null;
          }
        }
        if (localProjects !== null) {
          await persistProjects(localProjects);
        } else if (databaseProjects.length) {
          databaseProjects.forEach(validateProjectWorkspace);
          localStorage.setItem('dangote-academy-projects', JSON.stringify(databaseProjects));
          refreshProjectList();
          renderRevisionControls();
          renderReview();
        }
      } catch (error) {
        console.warn('IndexedDB project restore unavailable; localStorage remains active.', error);
      }
}

function projectSnapshot(name) {
    return {
      name,
      savedAt: new Date().toISOString(),
      rows: getBOQRows(),
      circuit: serialiseCircuit(),
      plc: getPlcSnapshot(),
      schedule: getLoadScheduleSnapshot(),
      calculationInputs: getLoadSizingInputs(),
      motorDesignInputs: getMotorDesignInputs(),
      calculation: lastCalculation,
      motorDesign: lastMotorDesign,
      commissioning: getCommissioningSnapshot(),
      standardsReview: getStandardsReviewSnapshot(),
      owner: getProfile(),
      status: 'draft',
      comments: '',
      reviewHistory: [],
      resubmissionCount: 0,
      revisions: []
    };
}

function validateProjectWorkspace(project) {
  if (!project || !Array.isArray(project.rows) || !project.circuit) {
    throw new Error('Invalid project workspace.');
  }
  if (project.rows.some(row => !row || typeof row.description !== 'string' ||
    typeof row.category !== 'string' || typeof row.unit !== 'string' ||
    !Number.isFinite(Number(row.quantity)) || Number(row.quantity) < 0 ||
    !Number.isFinite(Number(row.price)) || Number(row.price) < 0)) {
    throw new Error('Invalid project BOQ.');
  }
  validateCircuitData(project.circuit);
  if (project.plc) validatePlcSnapshot(project.plc);
  if (project.schedule && !isValidLoadScheduleSnapshot(project.schedule)) {
    throw new Error('Invalid project load schedule.');
  }
  if (project.calculationInputs && !isValidLoadSizingInputs(project.calculationInputs)) {
    throw new Error('Invalid project calculation inputs.');
  }
  if (project.motorDesignInputs && !isValidMotorDesignInputs(project.motorDesignInputs)) {
    throw new Error('Invalid project motor design inputs.');
  }
  if (project.commissioning && !isValidCommissioningSnapshot(project.commissioning)) {
    throw new Error('Invalid project installation record.');
  }
  if (project.standardsReview && !isValidStandardsReviewSnapshot(project.standardsReview)) {
    throw new Error('Invalid project standards review record.');
  }
}

function refreshProjectList() {
  const list = $('#project-list');
  list.innerHTML = '<option value="">Choose a project</option>';
  getSavedProjects().forEach(project => {
    const option = document.createElement('option');
    option.value = project.name;
    option.textContent = project.name;
    list.appendChild(option);
  });
}

function saveNamedProject() {
  const name = $('#project-name').value.trim();
  if (!name) {
    showToast('Enter a project name before saving.');
    return;
  }
  const existingProjects = getSavedProjects();
  const previous = existingProjects.find(project => project.name === name);
  const project = projectSnapshot(name);
  const changed = Boolean(previous && (
    JSON.stringify(previous.rows || []) !== JSON.stringify(project.rows) ||
    JSON.stringify(previous.circuit || {}) !== JSON.stringify(project.circuit) ||
    JSON.stringify(previous.schedule || null) !== JSON.stringify(project.schedule) ||
    JSON.stringify(previous.calculationInputs || null) !== JSON.stringify(project.calculationInputs) ||
    JSON.stringify(previous.motorDesignInputs || null) !== JSON.stringify(project.motorDesignInputs) ||
    JSON.stringify(previous.commissioning || getDefaultCommissioningSnapshot()) !== JSON.stringify(project.commissioning) ||
    JSON.stringify(previous.standardsReview || getDefaultStandardsReviewSnapshot()) !== JSON.stringify(project.standardsReview) ||
    JSON.stringify(previous.plc || null) !== JSON.stringify(project.plc)
  ));
  project.status = changed && ['submitted', 'approved'].includes(previous?.status)
    ? 'draft'
    : previous?.status || 'draft';
  project.comments = changed ? '' : previous?.comments || '';
  project.reviewHistory = Array.isArray(previous?.reviewHistory) ? [...previous.reviewHistory] : [];
  project.resubmissionCount = previous?.resubmissionCount || 0;
  project.owner = previous?.owner || getProfile();
  project.revisions = Array.isArray(previous?.revisions) ? [...previous.revisions] : [];
  if (previous && changed) {
    project.revisions.push({
      revisionId: `r-${Date.now()}`,
      savedAt: previous.savedAt || project.savedAt,
      rows: previous.rows || [],
      circuit: previous.circuit || { version: 2, components: [], connections: [] },
      plc: previous.plc || null,
      schedule: previous.schedule || null,
      calculationInputs: previous.calculationInputs || null,
      motorDesignInputs: previous.motorDesignInputs || null,
      calculation: previous.calculation || null,
      motorDesign: previous.motorDesign || null,
      commissioning: previous.commissioning || getDefaultCommissioningSnapshot(),
      standardsReview: previous.standardsReview || getDefaultStandardsReviewSnapshot(),
      status: previous.status || 'draft'
    });
    if (['submitted', 'approved'].includes(previous.status)) {
      project.reviewHistory.push({
        action: 'Updated after review; returned to draft',
        actor: getProfile().name,
        at: project.savedAt
      });
    }
  }
  project.revisions = project.revisions.slice(-10);
  const projects = existingProjects.filter(item => item.name !== name);
  projects.push(project);
  localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
  projectsChangedDuringStartup = true;
  persistProjects(projects);
  refreshProjectList();
  $('#project-list').value = name;
  renderRevisionControls(name);
  renderReview();
  renderDashboard();
  showToast(`Project saved: ${name}`);
}

function renderRevisionControls(name = $('#project-list')?.value) {
  const list = $('#project-revision-list');
  const project = getSavedProjects().find(item => item.name === name);
  if (!list) return;
  list.innerHTML = '<option value="">Choose a revision</option>';
  (project?.revisions || []).forEach((revision, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `Revision ${index + 1} · ${new Date(revision.savedAt).toLocaleString()}`;
    list.appendChild(option);
  });
}

function compareProjectRevisions() {
  const name = $('#project-list')?.value;
  const project = getSavedProjects().find(item => item.name === name);
  const selectedRevision = $('#project-revision-list')?.value;
  const index = selectedRevision === '' ? -1 : Number(selectedRevision);
  const target = project?.revisions?.[index];
  const output = $('#revision-comparison');
  if (!project || !target || !output) {
    if (output) output.textContent = 'Choose a project and revision to compare.';
    return null;
  }
  const currentRows = project.rows || [];
  const currentComponents = project.circuit?.components || [];
  const currentConnections = project.circuit?.connections || [];
  const targetRows = target.rows || [];
  const targetComponents = target.circuit?.components || [];
  const targetConnections = target.circuit?.connections || [];
  const result = {
    project: name,
    revision: index,
    boqChanged: JSON.stringify(currentRows) !== JSON.stringify(targetRows),
    circuitChanged: JSON.stringify(project.circuit || {}) !== JSON.stringify(target.circuit || {}),
    scheduleChanged: JSON.stringify(project.schedule || null) !== JSON.stringify(target.schedule || null),
    calculationChanged: JSON.stringify(project.calculationInputs || null) !== JSON.stringify(target.calculationInputs || null),
    motorDesignChanged: JSON.stringify(project.motorDesignInputs || null) !== JSON.stringify(target.motorDesignInputs || null),
    commissioningChanged: JSON.stringify(project.commissioning || getDefaultCommissioningSnapshot()) !== JSON.stringify(target.commissioning || getDefaultCommissioningSnapshot()),
    standardsReviewChanged: JSON.stringify(project.standardsReview || getDefaultStandardsReviewSnapshot()) !== JSON.stringify(target.standardsReview || getDefaultStandardsReviewSnapshot()),
    plcChanged: JSON.stringify(project.plc || null) !== JSON.stringify(target.plc || null),
    reviewStatusChanged: (project.status || 'draft') !== (target.status || 'draft'),
    boqItems: `${targetRows.length} → ${currentRows.length}`,
    components: `${targetComponents.length} → ${currentComponents.length}`,
    connections: `${targetConnections.length} → ${currentConnections.length}`,
    loads: `${target.schedule?.rows?.length || 0} → ${project.schedule?.rows?.length || 0}`
  };
  output.textContent = `Revision ${index + 1}: ${result.boqChanged ? 'BOQ changed' : 'BOQ unchanged'} · ${result.circuitChanged ? 'Circuit changed' : 'Circuit unchanged'} · ${result.plcChanged ? 'PLC program changed' : 'PLC program unchanged'} · ${result.scheduleChanged ? 'Load schedule changed' : 'Load schedule unchanged'} · ${result.calculationChanged ? 'Sizing inputs changed' : 'Sizing inputs unchanged'} · ${result.motorDesignChanged ? 'Motor design changed' : 'Motor design unchanged'} · ${result.commissioningChanged ? 'Installation record changed' : 'Installation record unchanged'} · standards review ${result.standardsReviewChanged ? 'changed' : 'unchanged'} · review status ${result.reviewStatusChanged ? 'changed' : 'unchanged'} · items ${result.boqItems} · components ${result.components} · connections ${result.connections} · schedule rows ${result.loads}`;
  return result;
}

function restoreProjectRevision() {
  const name = $('#project-list')?.value;
  const selectedRevision = $('#project-revision-list')?.value;
  const index = selectedRevision === '' ? -1 : Number(selectedRevision);
  const project = getSavedProjects().find(item => item.name === name);
  const revision = project?.revisions?.[index];
  if (!project || !revision) {
    showToast('Choose a saved revision first.');
    return;
  }
  try {
    validateProjectWorkspace(revision);
  } catch (error) {
    console.error('Project revision could not be restored.', error);
    showToast('The selected project revision is invalid.');
    return;
  }

  restoringBOQ = true;
  $('#project-name').value = project.name;
  $('#boq-body').innerHTML = '';
  (revision.rows || []).forEach(item => addBoqRow(item.description, item.category, item.quantity, item.unit, item.price));
  restoringBOQ = false;
  updateBOQ();
  if (revision.circuit) restoreCircuit(revision.circuit);
  if (revision.schedule) restoreLoadSchedule(revision.schedule);
  else resetLoadSchedule();
  if (revision.calculationInputs) restoreLoadSizingInputs(revision.calculationInputs);
  else invalidateLoadSizingResult();
  if (revision.motorDesignInputs) restoreMotorDesignInputs(revision.motorDesignInputs);
  else calculateMotorFeeder();
  restoreCommissioningChecks(revision.commissioning || getDefaultCommissioningSnapshot());
  restoreStandardsReview(revision.standardsReview || getDefaultStandardsReviewSnapshot());
  if (revision.plc) restorePlcSnapshot(revision.plc);
  showToast(`Revision ${index + 1} restored to the workspace. Save the project to keep it.`);
}

function loadNamedProject() {
  const name = $('#project-list').value;
  const project = getSavedProjects().find(item => item.name === name);
  if (!project) return;
  try {
    validateProjectWorkspace(project);
  } catch (error) {
    console.error('Saved project could not be loaded.', error);
    showToast('The selected saved project is invalid.');
    return;
  }
  restoringBOQ = true;
  $('#project-name').value = project.name;
  $('#boq-body').innerHTML = '';
  project.rows.forEach(item => addBoqRow(item.description, item.category, item.quantity, item.unit, item.price));
  restoringBOQ = false;
  updateBOQ();
  if (project.circuit) restoreCircuit(project.circuit);
  if (project.schedule) restoreLoadSchedule(project.schedule);
  else resetLoadSchedule();
  if (project.calculationInputs) restoreLoadSizingInputs(project.calculationInputs);
  else invalidateLoadSizingResult();
  if (project.motorDesignInputs) restoreMotorDesignInputs(project.motorDesignInputs);
  else calculateMotorFeeder();
  restoreCommissioningChecks(project.commissioning || getDefaultCommissioningSnapshot());
  restoreStandardsReview(project.standardsReview || getDefaultStandardsReviewSnapshot());
  if (project.plc) restorePlcSnapshot(project.plc);
  showToast(`Project loaded: ${project.name}`);
}

function deleteNamedProject() {
  if (!canManageWorkspace()) {
    showToast('Only administrators can delete saved projects.');
    return false;
  }
  const name = $('#project-list').value;
  if (!name) {
    showToast('Choose a saved project first.');
    return false;
  }
  const projects = getSavedProjects().filter(project => project.name !== name);
  localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
  projectsChangedDuringStartup = true;
  persistProjects(projects);
  refreshProjectList();
  renderRevisionControls();
  renderReview();
  renderAdminTools();
  showToast(`Project deleted: ${name}`);
  return true;
}

function exportProject() {
  const name = $('#project-name').value.trim() || 'Electrical Academy Project';
  const project = projectSnapshot(name);
  const saved = getSavedProjects().find(item => item.name === name);
  if (saved) {
    project.status = saved.status || 'draft';
    project.comments = saved.comments || '';
    project.reviewHistory = saved.reviewHistory || [];
    project.revisions = saved.revisions || [];
    project.resubmissionCount = saved.resubmissionCount || 0;
  }
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'project'}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function createWorkspaceBackup() {
  const storage = {};
  workspaceBackupStorageKeys.forEach(key => {
    const value = localStorage.getItem(key);
    if (value !== null) storage[key] = value;
  });
  return {
    format: 'dangote-electrical-academy-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    storage
  };
}

function validateWorkspaceBackup(backup) {
  if (!backup || backup.format !== 'dangote-electrical-academy-backup' ||
    backup.schemaVersion !== 1 || !backup.storage ||
    typeof backup.storage !== 'object' || Array.isArray(backup.storage)) {
    throw new Error('Unsupported or invalid workspace backup.');
  }
  const allowedKeys = new Set(workspaceBackupStorageKeys);
  Object.entries(backup.storage).forEach(([key, value]) => {
    if (!allowedKeys.has(key) || typeof value !== 'string') {
      throw new Error('Workspace backup contains an unsupported data entry.');
    }
    JSON.parse(value);
  });
  if (backup.storage[singleLineStorageKey] !== undefined) {
    const diagram = JSON.parse(backup.storage[singleLineStorageKey]);
    if (!Array.isArray(diagram) || diagram.length < 2 || diagram.length > 12 ||
        !diagram.every(item => Object.hasOwn(singleLineTypes, item))) {
      throw new Error('Workspace single-line practice diagram is invalid.');
    }
  }
  if (backup.storage[verificationStorageKey] !== undefined) {
    const checks = JSON.parse(backup.storage[verificationStorageKey]);
    const allowedChecks = new Set(['scope', 'visual', 'protective', 'instrument', 'results', 'actions']);
    if (!checks || typeof checks !== 'object' || Array.isArray(checks) ||
        Object.entries(checks).some(([key, value]) => !allowedChecks.has(key) || typeof value !== 'boolean')) {
      throw new Error('Workspace verification practice checklist is invalid.');
    }
  }
  if (backup.storage[aiLearningPacksStorageKey] !== undefined) {
    const packs = JSON.parse(backup.storage[aiLearningPacksStorageKey]);
    if (!Array.isArray(packs) || packs.length > 20) {
      throw new Error('Workspace AI learning packs are invalid.');
    }
    packs.forEach(validateAiLearningPack);
  }
  const projects = backup.storage['dangote-academy-projects'];
  if (projects !== undefined) {
    const parsedProjects = JSON.parse(projects);
    if (!Array.isArray(parsedProjects)) throw new Error('Workspace project list is invalid.');
    parsedProjects.forEach(project => {
      if (!project || typeof project.name !== 'string' || !project.name.trim()) {
        throw new Error('Workspace contains a project with an invalid name.');
      }
      validateProjectWorkspace(project);
    });
  }
  return backup;
}

function applyWorkspaceBackup(backup) {
  validateWorkspaceBackup(backup);
  const previous = Object.fromEntries(workspaceBackupStorageKeys.map(key => [key, localStorage.getItem(key)]));
  try {
    workspaceBackupStorageKeys.forEach(key => localStorage.removeItem(key));
    Object.entries(backup.storage).forEach(([key, value]) => localStorage.setItem(key, value));
  } catch (error) {
    try {
      workspaceBackupStorageKeys.forEach(key => {
        if (previous[key] === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous[key]);
      });
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
      console.error('Previous local data could not be fully restored after a backup failure.', rollbackError);
    }
    throw error;
  }
}

function exportWorkspaceBackup() {
  try {
    const backup = createWorkspaceBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `dangote-academy-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Full offline backup exported.');
    return backup;
  } catch (error) {
    console.error('Workspace backup export failed.', error);
    showToast('Backup could not be created. Check the browser storage and try again.');
    return null;
  }
}

function restoreWorkspaceBackup(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast('Backup is too large to restore (maximum 25 MB).');
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => {
    console.error('Workspace backup file could not be read.', reader.error);
    showToast('Backup file could not be read.');
    input.value = '';
  };
  reader.onload = async () => {
    let backup;
    try {
      backup = validateWorkspaceBackup(JSON.parse(reader.result));
    } catch (error) {
      console.error('Workspace backup failed validation.', error);
      showToast('Backup is invalid or from an unsupported version; no data was changed.');
      input.value = '';
      return;
    }
    if (!window.confirm('Restoring this backup replaces this device’s academy data. Export a backup of the current data first if you may need it. Continue?')) {
      input.value = '';
      return;
    }

    try {
      applyWorkspaceBackup(backup);
      projectsChangedDuringStartup = true;
      await persistProjects(JSON.parse(backup.storage['dangote-academy-projects'] || '[]'));
      showToast('Backup restored. Reloading the workspace.');
      window.location.reload();
    } catch (error) {
      console.error('Workspace backup restore failed.', error);
      showToast(error.rollbackError
        ? 'Backup failed and rollback was incomplete. Check this device data before continuing.'
        : 'Backup could not be restored; the previous local data was kept.');
    } finally {
      input.value = '';
    }
  };
  reader.readAsText(file);
}

function buildEngineeringReport() {
  const projectName = $('#project-name')?.value.trim() || 'Electrical Academy Project';
  const progress = getStudentProgressSummary();
  const scheduleInputs = getLoadScheduleSnapshot();
  const scheduleResult = window.DangoteAcademyCore.calculateScheduleSizing({
    ...scheduleInputs,
    rows: scheduleInputs.rows.map(row => ({
      ...row,
      load: Number(row.load),
      quantity: Number(row.quantity),
      pf: Number(row.pf),
      diversity: Number(row.diversity)
    }))
  });
  const circuitValid = validateCircuit();
  return {
    schemaVersion: 1,
    reportType: 'unified-engineering-report',
    exportedAt: new Date().toISOString(),
    engineeringNotice: 'Educational estimates only; no qualified engineering or standards-compliance validation has been completed.',
    project: {
      name: projectName,
      owner: getProfile(),
      status: getSavedProjects().find(project => project.name === projectName)?.status || 'draft',
      boq: getBOQRows(),
      total: $('#boq-total')?.textContent || '0.00',
      circuit: serialiseCircuit(),
      plc: getPlcSnapshot(),
      scheduleInputs: getLoadScheduleSnapshot(),
      circuitValidation: {
        valid: circuitValid,
        message: $('#circuit-message')?.textContent || ''
      },
      calculation: lastCalculation,
      schedule: scheduleResult.valid ? scheduleResult : null,
      motorDesign: lastMotorDesign ? { inputs: lastMotorDesign.inputs, estimate: lastMotorDesign } : null,
      commissioning: getCommissioningSnapshot(),
      standardsReview: {
        ...getStandardsReviewSnapshot(),
        recordStatus: standardsReviewRecordStatus(getStandardsReviewSnapshot()),
        formulaCrosswalk: standardsReviewCrosswalk
      },
      commissioningSummary: {
        total: commissioningChecks.length,
        recorded: getCommissioningSnapshot().filter(item => item.status === 'recorded').length,
        needsReview: getCommissioningSnapshot().filter(item => item.status === 'review').length,
        outstanding: getCommissioningSnapshot().filter(item => item.status === 'not-recorded').length
      },
      scheduleValidation: {
        valid: scheduleResult.valid,
        message: scheduleResult.error || ''
      },
      review: getSavedProjects().find(project => project.name === projectName)?.reviewHistory || []
    },
    learning: {
      lessons: getLessonProgress(),
      troubleshooting: getTroubleshootingProgress(),
      stationDiagnostics: getStationDiagnosticsProgress(),
      electronicsDiagnostics: getElectronicsDiagnosticsProgress(),
      plcChallenges: getPlcChallengeProgress(),
      plcTroubleshooting: getPlcTroubleshootingProgress(),
      progress
    }
  };
}

function exportEngineeringReport() {
  const report = buildEngineeringReport();
  const name = report.project.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'engineering-report';
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `${name}-engineering-report.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Unified engineering report exported.');
  return report;
}

function importProject(event) {
  if (!canManageWorkspace()) {
    showToast('Only administrators can import saved projects.');
    event.target.value = '';
    return;
  }
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const project = JSON.parse(reader.result);
      if (!project || typeof project.name !== 'string' || !project.name.trim()) {
        throw new Error('Invalid project.');
      }
      validateProjectWorkspace(project);
      const projects = getSavedProjects().filter(item => item.name !== project.name);
      projects.push(project);
      localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
      projectsChangedDuringStartup = true;
      persistProjects(projects);
      refreshProjectList();
      $('#project-list').value = project.name;
      renderRevisionControls(project.name);
      renderReview();
      loadNamedProject();
      showToast(`Project imported: ${project.name}`);
    } catch (error) {
      console.error('Project import failed validation.', error);
      showToast('The selected project file is invalid.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function restoreBOQ() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem('dangote-academy-boq') || 'null');
  } catch {
    showToast('Saved BOQ data could not be restored.');
    return;
  }
  if (!Array.isArray(saved) || !saved.length) return;
  if (saved.some(item => !item || typeof item.description !== 'string' ||
    typeof item.category !== 'string' || typeof item.unit !== 'string' ||
    !Number.isFinite(Number(item.quantity)) || Number(item.quantity) < 0 ||
    !Number.isFinite(Number(item.price)) || Number(item.price) < 0)) {
    showToast('Saved BOQ contains invalid entries and was not restored.');
    return;
  }
  restoringBOQ = true;
  try {
    $('#boq-body').innerHTML = '';
    saved.forEach(item => addBoqRow(item.description, item.category, item.quantity, item.unit, item.price));
  } finally {
    restoringBOQ = false;
  }
}

function addBoqRow(description, category, quantity, unit, price) {
  const row = document.createElement('tr');
  row.innerHTML = `<td><strong>${escapeHtml(description)}</strong></td><td>${escapeHtml(category)}</td><td><input class="qty-input" type="number" value="${escapeHtml(quantity)}" min="0" step="1"></td><td>${escapeHtml(unit)}</td><td class="unit-price">${Number(price).toLocaleString('en-US')}</td><td class="item-total">0</td><td><button class="delete-row" aria-label="Delete item"><i class="fa-solid fa-trash"></i></button></td>`;
  $('#boq-body').appendChild(row);
  updateBOQ();
}

async function exportPdf() {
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
  doc.setTextColor(16, 41, 66); doc.setFontSize(18); doc.text('Dangote Electrical Academy', 14, 20);
  doc.setTextColor(95, 105, 115); doc.setFontSize(10); doc.text('Bill of Quantities Report', 14, 28); doc.text(`Date: ${$('#boq-date').textContent}`, 14, 38);
  const data = $$('#boq-body tr').map(row => [...row.cells].slice(0, 6).map((cell, index) => index === 2 ? $('.qty-input', cell).value : cell.textContent.trim()));
  doc.autoTable({ startY: 48, head: [['Description', 'Category', 'Qty', 'Unit', 'Unit price', 'Total']], body: data, theme: 'striped', headStyles: { fillColor: [16, 41, 66] }, styles: { fontSize: 8 } });
  doc.setFontSize(11); doc.setTextColor(16, 41, 66); doc.text(`Total estimate: N ${$('#boq-total').textContent}`, 14, doc.lastAutoTable.finalY + 10); doc.save('Electrical_BOQ_Report.pdf');
}

function addEngineeringPdfTable(doc, title, rows, columns = ['Item', 'Details']) {
  let startY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 10 : 42;
  if (startY > 260) {
    doc.addPage();
    startY = 25;
  }
  doc.setFontSize(12);
  doc.setTextColor(16, 41, 66);
  doc.text(title, 14, startY);
  doc.autoTable({
    startY: startY + 4,
    head: [columns],
    body: rows.length ? rows : [['No data', 'Not recorded']],
    theme: 'striped',
    headStyles: { fillColor: [16, 41, 66] },
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    margin: { left: 14, right: 14 }
  });
}

function reportRows(value, prefix = '', depth = 0) {
  if (depth > 2 || value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item, index) => [
      prefix ? `${prefix} ${index + 1}` : `Item ${index + 1}`,
      typeof item === 'object' ? JSON.stringify(item) : String(item)
    ]);
  }
  if (typeof value !== 'object') return [[prefix || 'Result', String(value)]];
  return Object.entries(value).flatMap(([key, item]) => {
    const label = prefix ? `${prefix} · ${key}` : key;
    if (item && typeof item === 'object') return reportRows(item, label, depth + 1);
    return [[label, item === null ? 'Not available' : String(item)]];
  }).slice(0, 24);
}
function exportBoqCsv() {
  const rows = [['Description', 'Category', 'Qty', 'Unit', 'Unit price', 'Total']];
  $$('#boq-body tr').forEach(tr => {
    const cells = tr.querySelectorAll('td');
    if (cells.length < 6) return;
    const description = cells[0].querySelector('strong')?.textContent || cells[0].textContent.trim();
    const category = cells[1].textContent.trim();
    const qty = cells[2].querySelector('input')?.value ?? cells[2].textContent.trim();
    const unit = cells[3].textContent.trim();
    const unitPrice = cells[4].textContent.trim().replace(/,/g, '');
    const total = cells[5].textContent.trim().replace(/,/g, '');
    rows.push([description, category, qty, unit, unitPrice, total]);
  });
  downloadBlob(new Blob([DangoteAcademyCore.toCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'Electrical_BOQ.csv');
  showToast('BOQ exported as CSV.');
}

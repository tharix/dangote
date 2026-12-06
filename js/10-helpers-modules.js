
function getVirtualMeterReading() {
  const mode = $('#meter-measurement')?.value || 'source-voltage';
  const source = $$('.circuit-component').find(item => circuitSourceTypes.includes(item.dataset.type));
  const sourceVoltage = source?.dataset.type === 'battery' ? 12 : source?.dataset.type === 'bench-supply' ? 5 : source ? 230 : 0;
  const valid = $('#circuit-validation')?.textContent === 'Circuit valid';
  if (mode === 'continuity') {
    if (isSimulating) return { value: 'STOP', unit: '', note: 'Stop the training simulation before checking virtual continuity.' };
    return valid
      ? { value: 'CLOSED', unit: '', note: 'Complete training topology only; not a physical continuity test.' }
      : { value: 'OPEN', unit: '', note: 'The training topology is incomplete; this is not a physical continuity test.' };
  }
  if (!isSimulating) return { value: '—', unit: '', note: 'Run the training simulation to view model readings.' };
  const fault = $('#circuit-fault')?.value || 'none';
  const reading = {
    'source-voltage': { value: valid ? sourceVoltage : 0, unit: 'V', note: 'Nominal source value from the simplified training model.' },
    'load-voltage': { value: valid && fault === 'none' && isCircuitControlPathClosed() ? sourceVoltage : 0, unit: 'V', note: 'Modeled load-terminal voltage; topology and fault mode affect the result.' },
    'circuit-current': { value: Number($('#sim-i').textContent) || 0, unit: 'A', note: 'Same estimated current shown by the circuit simulator.' },
    'circuit-power': { value: Number($('#sim-p').textContent) || 0, unit: 'W', note: 'Model estimate calculated from displayed voltage and current.' }
  }[mode];
  return reading || { value: '—', unit: '', note: 'Choose a supported measurement.' };
}

function isCircuitControlPathClosed() {
  return $$('.circuit-component')
    .filter(item => ['switch-1way', 'mcb', 'rcd', 'fuse', 'isolator', 'relay', 'contactor', 'timer'].includes(item.dataset.type))
    .every(item => item.dataset.state === 'on');
}

function renderVirtualInstruments() {
  const output = $('#meter-reading');
  if (!output) return;
  const reading = getVirtualMeterReading();
  $('#meter-value').textContent = String(reading.value);
  $('#meter-unit').textContent = reading.unit;
  $('#meter-note').textContent = reading.note;
  $('#meter-reading').classList.toggle('meter-alert', ['STOP', 'OPEN'].includes(String(reading.value)));

  const source = $$('.circuit-component').find(item => circuitSourceTypes.includes(item.dataset.type));
  const valid = $('#circuit-validation')?.textContent === 'Circuit valid';
  const fault = $('#circuit-fault')?.value || 'none';
  const energized = isSimulating && valid && fault === 'none' && isCircuitControlPathClosed();
  const acSignal = energized && source?.dataset.type === 'source-ac';
  const dcSignal = energized && ['battery', 'bench-supply'].includes(source?.dataset.type);
  const sourceVoltage = source?.dataset.type === 'bench-supply' ? 5 : source?.dataset.type === 'battery' ? 12 : 230;
  const amplitude = energized ? Math.min(48, sourceVoltage / 230 * 39) : 0;
  const baseline = dcSignal ? 36 : 60;
  const path = Array.from({ length: 73 }, (_, index) => {
    const x = index * 5;
    const y = baseline - (acSignal ? amplitude * Math.sin(index / 72 * Math.PI * 4) : amplitude);
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join('');
  $('#scope-trace').setAttribute('d', path);
  $('#scope-mode').textContent = acSignal ? 'AC · 50 Hz model' : dcSignal ? 'DC · steady model' : 'No energized signal';
  $('#scope-signal').textContent = acSignal ? '230 V AC model' : dcSignal ? `${sourceVoltage} V DC model` : 'No signal';
  $('#scope-vpp').textContent = acSignal ? `${(sourceVoltage * Math.sqrt(2)).toFixed(0)} V (modeled)` : dcSignal ? '0 V ripple (idealized)' : '0 V';
}

function getCloudConfiguration() {
  const config = window.DANGOTE_SUPABASE_CONFIG;
  if (!config || typeof config.url !== 'string' || typeof config.anonKey !== 'string' ||
    !config.url.trim() || !config.anonKey.trim()) return null;
  const endpoint = new URL(config.url);
  if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.supabase.co') ||
    endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('Supabase URL must be an HTTPS Supabase project URL.');
  }
  return { url: endpoint.origin, anonKey: config.anonKey.trim() };
}

function getCloudSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(cloudSessionStorageKey) || 'null');
    if (session?.accessToken && session?.refreshToken && session?.user?.id) return session;
    return null;
  } catch (error) {
    console.error('Cloud sign-in session could not be read.', error);
    sessionStorage.removeItem(cloudSessionStorageKey);
    return null;
  }
}

function saveCloudSession(session, requiresPasswordUpdate = false) {
  const safeSession = {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: Number(session.expires_at) || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600),
    user: { id: session.user.id, email: session.user.email || '' },
    requiresPasswordUpdate
  };
  if (!safeSession.accessToken || !safeSession.refreshToken || !safeSession.user.id) {
    throw new Error('The sign-in response did not contain a valid session.');
  }
  sessionStorage.setItem(cloudSessionStorageKey, JSON.stringify(safeSession));
  return safeSession;
}

async function sendCloudRequest(path, { method = 'GET', body, token, prefer } = {}) {
  const config = getCloudConfiguration();
  if (!config) throw new Error('Cloud accounts are not configured.');
  const headers = { apikey: config.anonKey, Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${config.url}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  let result = null;
  if (text) {
    try {
      result = JSON.parse(text);
    } catch (error) {
      console.error('Cloud service returned malformed JSON.', error);
      throw new Error('Cloud service returned an unreadable response.');
    }
  }
  if (!response.ok) {
    const message = result?.msg || result?.message || result?.hint || result?.error_description;
    const requestError = new Error(message || `Cloud request failed (${response.status}).`);
    requestError.status = response.status;
    throw requestError;
  }
  return result;
}

async function refreshCloudSession(session) {
  const result = await sendCloudRequest('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: { refresh_token: session.refreshToken }
  });
  return saveCloudSession(result, session.requiresPasswordUpdate === true);
}

function clearCloudAuthCallback() {
  const url = new URL(window.location.href);
  ['token_hash', 'type', 'error', 'error_code', 'error_description'].forEach(key => url.searchParams.delete(key));
  url.hash = '';
  const cleanUrl = `${url.pathname}${url.search}`;
  window.history.replaceState(null, document.title, cleanUrl);
}

async function processCloudAuthCallback() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const fragmentType = fragment.get('type');
  if (fragment.get('access_token') && fragment.get('refresh_token') &&
    ['invite', 'recovery', 'signup'].includes(fragmentType)) {
    const accessToken = fragment.get('access_token');
    const user = await sendCloudRequest('/auth/v1/user', { token: accessToken });
    const session = saveCloudSession({
      access_token: accessToken,
      refresh_token: fragment.get('refresh_token'),
      expires_at: Number(fragment.get('expires_at')) || undefined,
      expires_in: Number(fragment.get('expires_in')) || 3600,
      user
    }, true);
    clearCloudAuthCallback();
    return session;
  }
  if (new URLSearchParams(window.location.search).has('token_hash')) {
    clearCloudAuthCallback();
  }
  return null;
}

async function cloudRequest(path, options = {}) {
  let session = getCloudSession();
  if (!session) throw new Error('Sign in to use the cloud workspace.');
  if (session.expiresAt <= Math.floor(Date.now() / 1000) + 60) {
    session = await refreshCloudSession(session);
  }
  try {
    return await sendCloudRequest(path, { ...options, token: session.accessToken });
  } catch (error) {
    if (error.status !== 401) throw error;
    session = await refreshCloudSession(session);
    return sendCloudRequest(path, { ...options, token: session.accessToken });
  }
}

function setCloudStatus(message, state) {
  $('#cloud-status').textContent = message;
  $('#cloud-state').textContent = state;
}

function getApiCollectionPath(table, filters = {}) {
  const query = new URLSearchParams({ select: '*', ...filters });
  return `/rest/v1/${table}?${query.toString()}`;
}

async function renderCloudWorkspace() {
  const signInForm = $('#cloud-signin-form');
  const account = $('#cloud-account');
  if (!signInForm || !account) return;
  let config;
  try {
    config = getCloudConfiguration();
  } catch (error) {
    setCloudStatus(error.message, 'Configuration error');
    signInForm.hidden = true;
    account.hidden = true;
    return;
  }
  if (!config) {
    $('#cloud-submit-cohort-wrap').hidden = true;
    setCloudStatus('Cloud accounts are unavailable until a Supabase URL and public anon key are configured. Offline features continue to work.', 'Not configured');
    signInForm.hidden = true;
    account.hidden = true;
    return;
  }

  let session;
  try {
    session = await processCloudAuthCallback() || getCloudSession();
  } catch (error) {
    console.error('Cloud account callback could not be verified.', error);
    signInForm.hidden = false;
    account.hidden = true;
    setCloudStatus(`Account link could not be verified: ${error.message}`, 'Verification failed');
    return;
  }
  if (!session) {
    cloudContext = null;
    $('#cloud-submit-cohort-wrap').hidden = true;
    $('#cloud-cohorts').replaceChildren();
    signInForm.hidden = false;
    account.hidden = true;
    setCloudStatus('Sign in with an account invited by your academy administrator. Cloud permissions are enforced by Supabase policies.', 'Signed out');
    return;
  }

  signInForm.hidden = true;
  account.hidden = false;
  cloudContext = null;
  $('#cloud-submit-cohort-wrap').hidden = true;
  $('#cloud-cohorts').replaceChildren();
  setCloudStatus('Loading account and class information...', 'Connecting');
  try {
    const profilePath = getApiCollectionPath('profiles', { user_id: `eq.${session.user.id}` });
    const profiles = await cloudRequest(profilePath);
    const profile = profiles?.[0];
    if (!profile || !['student', 'instructor', 'administrator'].includes(profile.role)) {
      throw new Error('Your account does not have an academy profile. Ask an administrator to provision it.');
    }
    const membershipPath = getApiCollectionPath('cohort_members', {
      user_id: `eq.${session.user.id}`,
      select: 'cohort_id,member_role,cohort:cohorts(id,name)'
    });
    const memberships = await cloudRequest(membershipPath);
    const cohorts = [];
    for (const membership of memberships || []) {
      const cohort = Array.isArray(membership.cohort) ? membership.cohort[0] : membership.cohort;
      if (!cohort) continue;
      const projectPath = getApiCollectionPath('projects', {
        cohort_id: `eq.${cohort.id}`,
        order: 'updated_at.desc'
      });
      const projects = await cloudRequest(projectPath);
      let members = [];
      let inviteCode = '';
      if (membership.member_role === 'instructor' || profile.role === 'administrator') {
        const memberPath = getApiCollectionPath('cohort_members', {
          cohort_id: `eq.${cohort.id}`,
          select: 'user_id,member_role,profile:profiles(display_name)'
        });
        members = await cloudRequest(memberPath);
        const invitePath = getApiCollectionPath('cohort_invites', {
          cohort_id: `eq.${cohort.id}`,
          select: 'invite_code'
        });
        inviteCode = (await cloudRequest(invitePath))?.[0]?.invite_code || '';
      }
      cohorts.push({ ...cohort, memberRole: membership.member_role, projects: projects || [], members, inviteCode });
    }
    cloudContext = { profile, cohorts };
    $('#cloud-account-name').textContent = `${profile.display_name || session.user.email} (${profile.role})`;
    $('#cloud-display-name').value = profile.display_name || '';
    const needsPassword = session.requiresPasswordUpdate === true;
    $('#cloud-profile-form').hidden = needsPassword;
    $('#cloud-set-password-form').hidden = !needsPassword;
    if (needsPassword) $('#cloud-submit-cohort-wrap').hidden = true;
    $('#cloud-create-cohort-form').hidden = needsPassword || !['instructor', 'administrator'].includes(profile.role);
    $('#cloud-join-cohort-form').hidden = needsPassword || profile.role !== 'student';
    if (needsPassword) {
      setCloudStatus('Choose a new password to complete the account invitation or recovery.', 'Password update required');
      $('#cloud-cohorts').replaceChildren();
      return;
    }
    renderCloudCohorts();
    setCloudStatus('Cloud workspace connected. Account permissions and project access are checked by the server.', 'Connected');
  } catch (error) {
    console.error('Cloud workspace could not be loaded.', error);
    if ([400, 401].includes(error.status)) {
      sessionStorage.removeItem(cloudSessionStorageKey);
      cloudContext = null;
      signInForm.hidden = false;
      account.hidden = true;
      setCloudStatus('Cloud session expired or is no longer valid. Sign in again.', 'Signed out');
      return;
    }
    setCloudStatus(`Cloud workspace could not be loaded: ${error.message}`, 'Connection error');
  }
}

function renderCloudCohorts() {
  const target = $('#cloud-cohorts');
  if (!target || !cloudContext) return;
  const cohortSelect = $('#cloud-submit-cohort');
  const previousCohort = cohortSelect.value;
  const studentCohorts = cloudContext.cohorts.filter(cohort => cohort.memberRole === 'student');
  cohortSelect.innerHTML = '<option value="">Choose a class</option>';
  studentCohorts.forEach(cohort => {
    const option = document.createElement('option');
    option.value = cohort.id;
    option.textContent = cohort.name;
    cohortSelect.appendChild(option);
  });
  cohortSelect.value = studentCohorts.some(cohort => cohort.id === previousCohort)
    ? previousCohort
    : studentCohorts.length === 1 ? studentCohorts[0].id : '';
  $('#cloud-submit-cohort-wrap').hidden = cloudContext.profile.role !== 'student' || !studentCohorts.length;
  target.innerHTML = cloudContext.cohorts.length ? cloudContext.cohorts.map(cohort => {
    const staff = cohort.memberRole === 'instructor' || cloudContext.profile.role === 'administrator';
    const membersById = new Map((cohort.members || []).map(member => {
      const profile = Array.isArray(member.profile) ? member.profile[0] : member.profile;
      return [member.user_id, profile?.display_name || 'Learner'];
    }));
    const pending = cohort.projects.filter(project => project.status === 'submitted').length;
    const projectRows = cohort.projects.length ? cohort.projects.map(project => {
      const actions = staff && project.status === 'submitted'
        ? `<textarea maxlength="500" aria-label="Review comment for ${escapeHtml(project.name)}" data-cloud-comment="${escapeHtml(project.id)}" placeholder="Optional feedback"></textarea><button class="secondary-button cloud-review-action" data-cloud-project="${escapeHtml(project.id)}" data-cloud-status="approved">Approve</button><button class="secondary-button cloud-review-action" data-cloud-project="${escapeHtml(project.id)}" data-cloud-status="changes-requested">Request changes</button>`
        : '';
      const ownerAction = project.owner_id === getCloudSession()?.user.id
        ? `<button class="secondary-button cloud-project-load" data-cloud-project="${escapeHtml(project.id)}">Load to this device</button>`
        : '';
      const progress = project.workspace?.learningProgress;
      const progressText = progress
        ? `<small>${Number(progress.lessonsCompleted) || 0}/${Number(progress.lessonsTotal) || 0} lessons | ${Number(progress.scenariosCompleted) || 0}/${Number(progress.scenariosTotal) || 0} building cases</small>`
        : '';
      const feedback = project.review_comment
        ? `<small>Instructor feedback: ${escapeHtml(project.review_comment)}</small>`
        : '';
      const evidence = staff
        ? `<details class="cloud-project-evidence"><summary>Project evidence</summary><pre>${escapeHtml(JSON.stringify({ boq: project.rows, workspace: project.workspace }, null, 2))}</pre></details>`
        : '';
      return `<div class="cloud-project-row"><span>${escapeHtml(membersById.get(project.owner_id) || (project.owner_id === getCloudSession()?.user.id ? cloudContext.profile.display_name || 'You' : 'Learner'))} - ${escapeHtml(project.name)}${progressText}${feedback}</span><span class="status ${project.status === 'approved' ? 'success' : project.status === 'changes-requested' ? 'danger' : 'info'}">${escapeHtml(project.status)}</span>${actions}${ownerAction}${evidence}</div>`;
    }).join('') : '<p class="muted">No cloud projects in this cohort yet.</p>';
    return `<article class="cloud-cohort-card"><div><h4>${escapeHtml(cohort.name)}</h4><p class="muted">${staff ? `${cohort.members.length} members | ${pending} awaiting review` : `${cohort.projects.length} of your projects`}</p>${staff && cohort.inviteCode ? `<p>Student invite code: <code>${escapeHtml(cohort.inviteCode)}</code></p>` : ''}</div>${projectRows}</article>`;
  }).join('') : '<p class="muted">No cohorts yet. Join with an invite code or create a cohort if your account has instructor permissions.</p>';
}

async function signInToCloud(event) {
  event.preventDefault();
  const email = $('#cloud-email').value.trim();
  const password = $('#cloud-password').value;
  try {
    const result = await sendCloudRequest('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password }
    });
    saveCloudSession(result);
    $('#cloud-password').value = '';
    await renderCloudWorkspace();
  } catch (error) {
    console.error('Cloud sign-in failed.', error);
    setCloudStatus(`Sign-in failed: ${error.message}`, 'Sign-in failed');
  }
}

async function setCloudPassword(event) {
  event.preventDefault();
  const password = $('#cloud-new-password').value;
  if (password !== $('#cloud-confirm-password').value) {
    setCloudStatus('The password fields do not match.', 'Check password');
    return;
  }
  if (password.length < 12) {
    setCloudStatus('Use a password with at least 12 characters.', 'Check password');
    return;
  }
  const session = getCloudSession();
  if (!session) {
    setCloudStatus('The account link has expired. Request a new invite or recovery link.', 'Link expired');
    return;
  }
  try {
    await cloudRequest('/auth/v1/user', {
      method: 'PUT',
      body: { password }
    });
    const refreshedSession = getCloudSession();
    if (!refreshedSession) throw new Error('The account session ended before the password update completed.');
    refreshedSession.requiresPasswordUpdate = false;
    sessionStorage.setItem(cloudSessionStorageKey, JSON.stringify(refreshedSession));
    $('#cloud-set-password-form').reset();
    await renderCloudWorkspace();
    showToast('Account password updated.');
  } catch (error) {
    console.error('Cloud account password update failed.', error);
    setCloudStatus(`Password could not be updated: ${error.message}`, 'Update failed');
  }
}

async function signOutOfCloud() {
  let revokeError = null;
  if (getCloudSession()) {
    try {
      await cloudRequest('/auth/v1/logout', { method: 'POST' });
    } catch (error) {
      revokeError = error;
      console.error('Remote cloud sign-out failed.', error);
    }
  }
  sessionStorage.removeItem(cloudSessionStorageKey);
  cloudContext = null;
  $('#cloud-cohorts').replaceChildren();
  renderCloudWorkspace();
  if (revokeError) showToast(`Signed out on this device. Remote session revocation failed: ${revokeError.message}`);
  else showToast('Signed out of the cloud workspace.');
}

async function createCloudCohort(event) {
  event.preventDefault();
  const name = $('#cloud-new-cohort-name').value.trim();
  if (!name) return;
  try {
    await cloudRequest('/rest/v1/rpc/create_academy_cohort', { method: 'POST', body: { cohort_name: name } });
    $('#cloud-new-cohort-name').value = '';
    await renderCloudWorkspace();
    showToast('Cohort created. Share its invite code with enrolled students.');
  } catch (error) {
    console.error('Cohort creation failed.', error);
    setCloudStatus(`Cohort could not be created: ${error.message}`, 'Request failed');
  }
}

async function updateCloudProfile(event) {
  event.preventDefault();
  const displayName = $('#cloud-display-name').value.trim();
  if (!displayName || displayName.length > 80) {
    setCloudStatus('Enter a display name between 1 and 80 characters.', 'Invalid name');
    return;
  }
  try {
    const userId = getCloudSession()?.user.id;
    if (!userId) throw new Error('Sign in before updating your class name.');
    const params = new URLSearchParams({ user_id: `eq.${userId}` });
    await cloudRequest(`/rest/v1/profiles?${params}`, {
      method: 'PATCH',
      body: { display_name: displayName },
      prefer: 'return=minimal'
    });
    await renderCloudWorkspace();
    showToast('Class display name updated.');
  } catch (error) {
    console.error('Cloud profile update failed.', error);
    setCloudStatus(`Display name could not be updated: ${error.message}`, 'Update failed');
  }
}

async function joinCloudCohort(event) {
  event.preventDefault();
  const code = $('#cloud-invite-code').value.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
    setCloudStatus('Enter the complete cohort invite code.', 'Invalid invite');
    return;
  }
  try {
    await cloudRequest('/rest/v1/rpc/join_academy_cohort', { method: 'POST', body: { invite_code: code } });
    $('#cloud-invite-code').value = '';
    await renderCloudWorkspace();
    showToast('Joined the cohort.');
  } catch (error) {
    console.error('Joining the cohort failed.', error);
    setCloudStatus(`Could not join the cohort: ${error.message}`, 'Request failed');
  }
}

async function reviewCloudProject(event) {
  const loadButton = event.target.closest('.cloud-project-load');
  if (loadButton) {
    loadCloudProjectToDevice(loadButton.dataset.cloudProject);
    return;
  }
  const button = event.target.closest('.cloud-review-action');
  if (!button || !cloudContext || !['approved', 'changes-requested'].includes(button.dataset.cloudStatus)) return;
  button.disabled = true;
  try {
    const comment = $$('[data-cloud-comment]', $('#cloud-cohorts'))
      .find(input => input.dataset.cloudComment === button.dataset.cloudProject)?.value.trim() || '';
    const params = new URLSearchParams({ id: `eq.${button.dataset.cloudProject}` });
    await cloudRequest(`/rest/v1/projects?${params}`, {
      method: 'PATCH',
      body: { status: button.dataset.cloudStatus, review_comment: comment },
      prefer: 'return=minimal'
    });
    await renderCloudWorkspace();
    showToast(`Cloud project marked ${button.dataset.cloudStatus}.`);
  } catch (error) {
    console.error('Cloud project review failed.', error);
    setCloudStatus(`Review could not be saved: ${error.message}`, 'Review failed');
    button.disabled = false;
  }
}

function loadCloudProjectToDevice(projectId) {
  if (!cloudContext || typeof projectId !== 'string') return false;
  const session = getCloudSession();
  const remote = cloudContext.cohorts
    .flatMap(cohort => cohort.projects)
    .find(project => project.id === projectId && project.owner_id === session?.user.id);
  if (!remote || !remote.workspace || !Array.isArray(remote.rows)) {
    showToast('This cloud project is unavailable or is not owned by your account.');
    return false;
  }
  const existing = getSavedProjects().find(project => project.name === remote.name);
  if (existing && !window.confirm('Replace the local project with this cloud copy? The existing local version will be kept as a revision.')) return false;
  const revisions = [...(Array.isArray(existing?.revisions) ? existing.revisions : [])];
  if (existing) {
    revisions.push({
      revisionId: `r-${Date.now()}`,
      savedAt: existing.savedAt || new Date().toISOString(),
      rows: existing.rows,
      circuit: existing.circuit,
      plc: existing.plc || null,
      schedule: existing.schedule || null,
      calculationInputs: existing.calculationInputs || null,
      motorDesignInputs: existing.motorDesignInputs || null,
      calculation: existing.calculation || null,
      motorDesign: existing.motorDesign || null,
      commissioning: existing.commissioning || getDefaultCommissioningSnapshot(),
      standardsReview: existing.standardsReview || getDefaultStandardsReviewSnapshot(),
      status: existing.status || 'draft'
    });
  }
  const sessionProfile = cloudContext.profile;
  const restored = {
    name: remote.name,
    savedAt: remote.updated_at || new Date().toISOString(),
    rows: remote.rows,
    circuit: remote.workspace.circuit,
    plc: remote.workspace.plc || null,
    schedule: remote.workspace.schedule || null,
    calculationInputs: remote.workspace.calculationInputs || null,
    motorDesignInputs: remote.workspace.motorDesignInputs || null,
    commissioning: remote.workspace.commissioning || getDefaultCommissioningSnapshot(),
    standardsReview: remote.workspace.standardsReview || getDefaultStandardsReviewSnapshot(),
    owner: { name: sessionProfile.display_name || getCloudSession()?.user.email || 'Learner', role: sessionProfile.role },
    cloudUserId: remote.owner_id,
    cloudCohortId: remote.cohort_id,
    status: normalizeProjectStatus(remote.status),
    comments: remote.review_comment || '',
    reviewHistory: Array.isArray(remote.review_history) ? remote.review_history.map(item => ({
      action: item.action || 'Reviewed',
      actor: item.actor_id === session?.user.id ? sessionProfile.display_name || 'You' : 'Instructor',
      at: item.at || remote.updated_at,
      comment: item.comment || ''
    })) : [],
    revisions: revisions.slice(-10),
    resubmissionCount: Array.isArray(remote.review_history)
      ? remote.review_history.filter(item => item.action === 'Resubmitted').length
      : existing?.resubmissionCount || 0
  };
  try {
    validateProjectWorkspace(restored);
    const projects = getSavedProjects().filter(project => project.name !== restored.name);
    projects.push(restored);
    localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
    projectsChangedDuringStartup = true;
    persistProjects(projects);
    refreshProjectList();
    $('#project-list').value = restored.name;
    renderRevisionControls(restored.name);
    loadNamedProject();
    renderReview();
    showToast(`Cloud project loaded on this device: ${restored.name}`);
    return true;
  } catch (error) {
    console.error('Cloud project could not be restored to this device.', error);
    showToast('Cloud project is invalid and was not loaded.');
    return false;
  }
}

async function syncSubmittedProjectToCloud(project) {
  try {
    if (!getCloudConfiguration()) return;
    const session = getCloudSession();
    if (!session) {
      showToast('Project submitted on this device. Sign in to send it to a class.');
      return;
    }
    if (!cloudContext) await renderCloudWorkspace();
    const membership = cloudContext?.cohorts.find(cohort =>
      cohort.memberRole === 'student' && cohort.id === $('#cloud-submit-cohort').value
    );
    if (!membership) {
      showToast('Project is saved locally. Join a class in Profile before sending it to the cloud.');
      return;
    }
    const params = new URLSearchParams({
      owner_id: `eq.${session.user.id}`,
      cohort_id: `eq.${membership.id}`,
      name: `eq.${project.name}`,
      select: 'id,status'
    });
    const matches = await cloudRequest(`/rest/v1/projects?${params}`);
    const workspace = {
      circuit: project.circuit,
      plc: project.plc,
      schedule: project.schedule,
      calculationInputs: project.calculationInputs,
      motorDesignInputs: project.motorDesignInputs,
      commissioning: project.commissioning,
      standardsReview: project.standardsReview || getDefaultStandardsReviewSnapshot(),
      learningProgress: getStudentProgressSummary()
    };
    let remoteProject = matches?.[0];
    if (!remoteProject) {
      const created = await cloudRequest('/rest/v1/projects', {
        method: 'POST',
        body: {
          owner_id: session.user.id,
          cohort_id: membership.id,
          name: project.name,
          rows: project.rows,
          workspace,
          status: 'draft'
        },
        prefer: 'return=representation'
      });
      remoteProject = created?.[0];
    } else {
      if (remoteProject.status === 'approved') {
        throw new Error('This cloud project was approved. Save a new project name to submit a separate design.');
      }
      await cloudRequest(`/rest/v1/projects?id=eq.${encodeURIComponent(remoteProject.id)}`, {
        method: 'PATCH',
        body: { rows: project.rows, workspace, status: 'draft' },
        prefer: 'return=minimal'
      });
    }
    if (!remoteProject?.id) throw new Error('Cloud project was saved without a project identifier.');
    await cloudRequest(`/rest/v1/projects?id=eq.${encodeURIComponent(remoteProject.id)}`, {
      method: 'PATCH',
      body: { status: 'submitted' },
      prefer: 'return=minimal'
    });
    await renderCloudWorkspace();
    showToast('Project submitted to the cloud class dashboard.');
  } catch (error) {
    console.error('Cloud project submission failed.', error);
    showToast(`Project remains submitted on this device; cloud sync failed: ${error.message}`);
  }
}

function getProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(profileStorageKey) || 'null');
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('Invalid saved profile.');
    return {
      name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : 'Engr. Ahmed',
      studentId: typeof profile.studentId === 'string' ? profile.studentId : '',
      role: ['student', 'instructor', 'administrator'].includes(profile.role) ? profile.role : 'student'
    };
  } catch {
    return { name: 'Engr. Ahmed', studentId: '', role: 'instructor' };
  }
}

function saveProfile() {
  const profile = {
    name: $('#profile-name').value.trim() || 'Unnamed learner',
    studentId: $('#profile-student-id').value.trim(),
    role: ['student', 'instructor', 'administrator'].includes($('#profile-role').value)
      ? $('#profile-role').value
      : 'student'
  };
  localStorage.setItem(profileStorageKey, JSON.stringify(profile));
  const profiles = getStoredProfiles().filter(item => profile.studentId
    ? item.studentId !== profile.studentId
    : item.name !== profile.name);
  profiles.push({ ...profile, updatedAt: new Date().toISOString() });
  localStorage.setItem(profileDirectoryKey, JSON.stringify(profiles.slice(-100)));
  $('#profile-name-display').textContent = profile.name;
  $('#profile-role-display').textContent = `${profile.role[0].toUpperCase()}${profile.role.slice(1)} role`;
  applyRoleControls();
  renderReview();
  renderAdminTools();
  showToast('Offline profile saved.');
}

function getStoredProfiles() {
  try {
    const profiles = JSON.parse(localStorage.getItem(profileDirectoryKey) || '[]');
    return Array.isArray(profiles) ? profiles : [];
  } catch {
    return [];
  }
}

function getRole() {
  return getProfile().role || 'student';
}

function canReviewProjects() {
  return ['instructor', 'administrator'].includes(getRole());
}

function canManageWorkspace() {
  return getRole() === 'administrator';
}

function applyRoleControls() {
  const role = getRole();
  $$('[data-role]').forEach(control => {
    if (!control) return;
    const roles = (control.dataset.role || '').split(',').map(item => item.trim()).filter(Boolean);
    control.hidden = roles.length > 0 && !roles.includes(role);
  });
  $$('[data-student-only]').forEach(control => { if (control) control.hidden = role !== 'student'; });
  const roleHint = $('#role-control-hint');
  if (roleHint) roleHint.textContent = role === 'student'
    ? 'Students can save and submit projects for instructor review.'
    : role === 'administrator'
      ? 'Administrators can manage local profiles and project records.'
      : 'Instructors can review submissions and return them for changes.';
}

function getTroubleshootingProgress() {
  try {
    const progress = JSON.parse(localStorage.getItem(troubleshootingStorageKey) || '{}');
    return progress && typeof progress === 'object' ? progress : {};
  } catch {
    return {};
  }
}

function getStationDiagnosticsProgress() {
  try {
    const progress = JSON.parse(localStorage.getItem(stationDiagnosticsStorageKey) || '{}');
    return progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : {};
  } catch {
    return {};
  }
}

function getElectronicsDiagnosticsProgress() {
  try {
    const progress = JSON.parse(localStorage.getItem(electronicsDiagnosticsStorageKey) || '{}');
    return progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : {};
  } catch {
    return {};
  }
}

function getPlcChallengeProgress() {
  try {
    const progress = JSON.parse(localStorage.getItem(plcChallengeStorageKey) || '{}');
    return progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : {};
  } catch {
    return {};
  }
}

function getPlcTroubleshootingProgress() {
  try {
    const progress = JSON.parse(localStorage.getItem(plcTroubleshootingStorageKey) || '{}');
    return progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : {};
  } catch {
    return {};
  }
}

function getStudentProgressSummary() {
  const lessons = getLessonProgress();
  const troubleshooting = getTroubleshootingProgress();
  const stationDiagnostics = getStationDiagnosticsProgress();
  const electronicsDiagnostics = getElectronicsDiagnosticsProgress();
  const plcChallengesProgress = getPlcChallengeProgress();
  const plcDiagnosticsProgress = getPlcTroubleshootingProgress();
  const projects = getSavedProjects();
  return {
    lessonsCompleted: guidedLessons.filter(lesson => lessons[lesson.id]).length,
    lessonsTotal: guidedLessons.length,
    scenariosCompleted: troubleshootingScenarios.filter((scenario, index) => troubleshooting[scenario.id || `scenario-${index}`]?.completed).length,
    scenariosTotal: troubleshootingScenarios.length,
    attempts: troubleshootingScenarios.reduce((total, scenario, index) => total + (troubleshooting[scenario.id || `scenario-${index}`]?.attempts || 0), 0),
    stationScenariosCompleted: stationDiagnosticScenarios.filter(scenario => stationDiagnostics[scenario.id]?.completed).length,
    stationScenariosTotal: stationDiagnosticScenarios.length,
    stationAttempts: stationDiagnosticScenarios.reduce((total, scenario) => total + (Number(stationDiagnostics[scenario.id]?.attempts) || 0), 0),
    electronicsScenariosCompleted: electronicsDiagnosticScenarios.filter(scenario => electronicsDiagnostics[scenario.id]?.completed).length,
    electronicsScenariosTotal: electronicsDiagnosticScenarios.length,
    electronicsAttempts: electronicsDiagnosticScenarios.reduce((total, scenario) => total + (Number(electronicsDiagnostics[scenario.id]?.attempts) || 0), 0),
    plcChallengesCompleted: plcChallenges.filter(challenge => plcChallengesProgress[challenge.id]?.completed).length,
    plcChallengesTotal: plcChallenges.length,
    plcChallengesAttempts: plcChallenges.reduce((total, challenge) => total + (Number(plcChallengesProgress[challenge.id]?.attempts) || 0), 0),
    plcScenariosCompleted: plcTroubleshootingCases.filter(scenario => plcDiagnosticsProgress[scenario.id]?.completed).length,
    plcScenariosTotal: plcTroubleshootingCases.length,
    plcScenarioAttempts: plcTroubleshootingCases.reduce((total, scenario) => total + (Number(plcDiagnosticsProgress[scenario.id]?.attempts) || 0), 0),
    projectsSubmitted: projects.filter(project => ['submitted', 'approved', 'changes-requested'].includes(project.status)).length,
    projectsApproved: projects.filter(project => project.status === 'approved').length
  };
}

function renderDashboard() {
  const date = $('#dashboard-date');
  const greeting = $('#dashboard-greeting');
  const activity = $('#dashboard-activity');
  if (!date || !greeting || !activity) return;

  const now = new Date();
  const hour = now.getHours();
  const greetingPrefix = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  date.textContent = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  }).format(now);
  greeting.textContent = `${greetingPrefix}, ${getProfile().name}.`;

  const projects = getSavedProjects().filter(project =>
    project && typeof project.name === 'string' && project.name.trim()
  );
  const lessons = getLessonProgress();
  const troubleshooting = getTroubleshootingProgress();
  const stationDiagnostics = getStationDiagnosticsProgress();
  const electronicsDiagnostics = getElectronicsDiagnosticsProgress();
  const plcChallengeProgress = getPlcChallengeProgress();
  const completedLessons = guidedLessons.filter(lesson => lessons[lesson.id]).length;
  const completedScenarios = troubleshootingScenarios.filter((scenario, index) =>
    troubleshooting[scenario.id || `scenario-${index}`]?.completed
  ).length;

  $('#dashboard-project-count').textContent = String(projects.length);
  $('#dashboard-lesson-count').textContent = `${completedLessons} / ${guidedLessons.length}`;
  $('#dashboard-scenario-count').textContent = `${completedScenarios} / ${troubleshootingScenarios.length}`;
  const completedStationCases = stationDiagnosticScenarios.filter(scenario =>
    stationDiagnostics[scenario.id]?.completed
  ).length;
  $('#dashboard-station-count').textContent = `Power-station cases ${completedStationCases} / ${stationDiagnosticScenarios.length}`;
  $('#dashboard-electronics-count').textContent = `Electronics cases ${electronicsDiagnosticScenarios.filter(scenario => electronicsDiagnostics[scenario.id]?.completed).length} / ${electronicsDiagnosticScenarios.length}`;
  const plcCompleted = plcChallenges.filter(challenge => plcChallengeProgress[challenge.id]?.completed).length;
  $('#dashboard-plc-count').textContent = `PLC challenges ${plcCompleted} / ${plcChallenges.length}`;
  $('#dashboard-boq-count').textContent = String($$('#boq-body tr').length);

  const events = projects
    .filter(project => Number.isFinite(Date.parse(project.savedAt)))
    .map(project => ({
      title: `Project saved: ${project.name}`,
      detail: `Project · ${project.status || 'draft'}`,
      at: project.savedAt,
      icon: 'fa-folder-open',
      color: 'blue-bg',
      projectName: project.name
    }));
  guidedLessons.forEach(lesson => {
    const at = lessons[lesson.id]?.completedAt;
    if (Number.isFinite(Date.parse(at))) {
      events.push({
        title: `Lesson completed: ${lesson.title}`,
        detail: 'Guided learning',
        at,
        icon: 'fa-graduation-cap',
        color: 'violet-bg'
      });
    }
  });
  troubleshootingScenarios.forEach((scenario, index) => {
    const progress = troubleshooting[scenario.id || `scenario-${index}`];
    if (progress?.completed && Number.isFinite(Date.parse(progress.completedAt))) {
      events.push({
        title: `Scenario solved: ${scenario.title}`,
        detail: `Troubleshooting · ${Number(progress.attempts) || 0} attempt${Number(progress.attempts) === 1 ? '' : 's'}`,
        at: progress.completedAt,
        icon: 'fa-screwdriver-wrench',
        color: 'yellow-bg'
      });
    }
  });
  stationDiagnosticScenarios.forEach(scenario => {
    const progress = stationDiagnostics[scenario.id];
    if (progress?.completed && Number.isFinite(Date.parse(progress.completedAt))) {
      events.push({
        title: `Power-station case solved: ${scenario.title}`,
        detail: `${scenario.system} · ${Number(progress.attempts) || 0} attempt${Number(progress.attempts) === 1 ? '' : 's'}`,
        at: progress.completedAt,
        icon: 'fa-industry',
        color: 'yellow-bg'
      });
    }
  });
  electronicsDiagnosticScenarios.forEach(scenario => {
    const progress = electronicsDiagnostics[scenario.id];
    if (progress?.completed && Number.isFinite(Date.parse(progress.completedAt))) {
      events.push({
        title: `Electronics case solved: ${scenario.title}`,
        detail: `Electronics diagnostics · ${Number(progress.attempts) || 0} attempt${Number(progress.attempts) === 1 ? '' : 's'}`,
        at: progress.completedAt,
        icon: 'fa-microchip',
        color: 'violet-bg'
      });
    }
  });
  const plcProgress = getPlcChallengeProgress();
  plcChallenges.forEach(challenge => {
    const completed = plcProgress[challenge.id];
    if (completed?.completed && Number.isFinite(Date.parse(completed.completedAt))) {
      events.push({
        title: `PLC challenge passed: ${challenge.title}`,
        detail: `PLC training · ${Number(completed.attempts) || 0} attempt${Number(completed.attempts) === 1 ? '' : 's'}`,
        at: completed.completedAt,
        icon: 'fa-microchip',
        color: 'violet-bg'
      });
    }
  });

  events.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  activity.innerHTML = events.length
    ? events.slice(0, 5).map(event => `<div class="activity"><span class="activity-icon ${event.color}"><i class="fa-solid ${event.icon}"></i></span><div><strong>${escapeHtml(event.title)}</strong><small>${escapeHtml(event.detail)} · ${escapeHtml(new Date(event.at).toLocaleString())}</small></div>${event.projectName ? `<button class="dashboard-open-project" type="button" data-project-name="${escapeHtml(event.projectName)}" aria-label="Open saved project ${escapeHtml(event.projectName)}">Open</button>` : ''}</div>`).join('')
    : '<p class="dashboard-empty">Your saved projects, completed lessons, and solved scenarios will appear here.</p>';
}
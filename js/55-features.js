const assessmentHistoryKey = 'dangote-academy-assessments';
const faultDrillStorageKey = 'dangote-academy-fault-drills';
const reviewLogStorageKey = 'dangote-academy-review-log';
const photoDatabaseName = 'dangote-academy-photos';
let activeAssessment = null;
let activeDrill = null;

const assessmentQuestions = [
  { topic: 'Protection', question: 'What is the primary purpose of an MCB in a final circuit?', options: ['To store surplus energy for later use', 'To disconnect automatically on overload or short circuit', 'To increase the supply voltage', 'To balance loads across phases'], answer: 1, explanation: 'An MCB is an automatic overcurrent protective device. It protects conductors and equipment by disconnecting fault or overload current.' },
  { topic: 'Protection', question: 'An RCD trips when a faulty appliance is plugged in. What has it most likely detected?', options: ['A short circuit between line and neutral', 'Current leaking to earth, so line and neutral currents no longer balance', 'Too little load on the circuit', 'A reversed supply polarity'], answer: 1, explanation: 'An RCD compares line and neutral current. An imbalance means current is leaking to earth, which is exactly the shock and fire risk it guards against.' },
  { topic: 'Protection', question: 'After a fuse operates, what makes an MCB different to return a circuit to service?', options: ['An MCB never needs inspection after it trips', 'A fuse can be reset by pushing it back in', 'An MCB can be reset once the fault has been found and cleared, while a fuse element must be replaced', 'An MCB increases the circuit rating after tripping'], answer: 2, explanation: 'Resetting either device without finding and clearing the fault is unsafe. The practical difference is that an MCB is resettable, whereas an operated fuse needs a new element.' },
  { topic: 'Load schedules', question: 'Why do load schedules apply a diversity factor?', options: ['To make every load draw its maximum at once', 'Because not every load operates at full power simultaneously, so demand is lower than connected load', 'To replace the need for protective devices', 'To change the supply voltage'], answer: 1, explanation: 'Diversity recognises realistic simultaneous demand. It reduces the estimated demand below total connected load, but the assumptions must be recorded and justified for the installation.' },
  { topic: 'Load schedules', question: 'In a three-phase schedule, why should diversified loads be spread evenly across phases A, B and C?', options: ['To increase the total connected load', 'To keep phase currents balanced and reduce neutral current and voltage imbalance', 'To avoid using any protective devices', 'To make the power factor worse'], answer: 1, explanation: 'Balanced phase allocation keeps each phase loaded similarly, limiting neutral current and uneven voltage drop on a three-phase system.' },
  { topic: 'Power factor', question: 'What does power factor correction with a capacitor bank mainly achieve?', options: ['It raises the load voltage above nominal', 'It supplies part of the reactive current locally so less reactive current is drawn from the supply', 'It removes the need for earthing', 'It changes the supply frequency'], answer: 1, explanation: 'Capacitors supply reactive power locally. Supply current and losses fall, although the useful power delivered to the load is largely unchanged.' },
  { topic: 'Motors', question: 'A motor trips on overload during acceleration after maintenance. What is the safest response?', options: ['Keep resetting it until the motor runs', 'Raise the overload setting above the nameplate value', 'Isolate safely, then verify nameplate and settings, phase supply, mechanical load and recorded current with a qualified person', 'Bypass the overload device to finish the test'], answer: 2, explanation: 'Repeated trips are evidence of a problem. Safe isolation and checking settings, supply, mechanical load and actual current must come before any return to service.' },
  { topic: 'PLC & control', question: 'What is the purpose of the seal-in (holding) branch in a motor starter ladder?', options: ['To keep the output energised after the start button is released, until a stop or fault input opens the path', 'To make the motor run faster', 'To replace the overload protection', 'To count how many times the motor starts'], answer: 0, explanation: 'The parallel seal-in branch holds the coil energised. Series stop and overload contacts in both branches still drop the output out when they open.' },
  { topic: 'Measurement safety', question: 'Before working on a circuit you believe is dead, what proves it is actually dead?', options: ['The switch looks off, so testing is unnecessary', 'A tester proved on a known live source, used to check the circuit, then proved again', 'The lights are off', 'Asking someone nearby'], answer: 1, explanation: 'Prove the tester before and after. Absence of a visible supply is not evidence that a circuit is dead.' },
  { topic: 'Cables', question: 'Other things being equal, voltage drop in a cable increases when:', options: ['The cable gets shorter', 'The load current increases or the cable run gets longer', 'The power factor improves', 'The protective device rating increases'], answer: 1, explanation: 'Voltage drop depends on current, conductor resistance and length. Longer runs and higher currents both increase the drop.' },
  { topic: 'Earthing', question: 'What is the main safety role of the protective earth conductor?', options: ['To carry the normal load current', 'To provide a low-impedance fault path so protective devices operate quickly and exposed metalwork stays safe', 'To balance the three phases', 'To replace the neutral conductor'], answer: 1, explanation: 'The earth path carries fault current back to the source so breakers or fuses disconnect promptly, limiting touch voltage on exposed parts.' },
  { topic: 'Verification', question: 'Why is insulation resistance testing carried out with the supply isolated?', options: ['To make the megohmmeter read higher', 'Because the test applies its own voltage and must never be connected to a live or connected circuit unexpectedly', 'To avoid recording the result', 'Because it charges the cable for later use'], answer: 1, explanation: 'Insulation testers generate a test voltage. The circuit must be safely isolated and discharged, and results recorded by a competent person.' }
];

const faultDrillOptions = [
  { value: 'open', label: 'Open circuit — continuity is broken somewhere in the path' },
  { value: 'short', label: 'Short circuit — abnormally high fault current' },
  { value: 'earth-leakage', label: 'Earth leakage — current is escaping to earth' },
  { value: 'loose-connection', label: 'Loose connection — restricted, unstable current path' },
  { value: 'reverse-polarity', label: 'Reversed polarity — line and neutral are swapped' }
];

function drillComponent(id, type, left, top) {
  return { id, type, left, top };
}

const faultDrills = [
  {
    id: 'drill-open-lamp',
    title: 'Dead lamp, live supply',
    brief: 'A protected lighting circuit gives no light at all.',
    fault: 'open',
    symptom: 'The lamp stays completely dark. In the simulation the virtual meter shows source voltage present, but load voltage is 0 V and load current is 0 A. The topology is complete and every switching device is closed.',
    hint: 'Source voltage present plus zero load current points to a break in the path rather than a dead supply.',
    rationale: 'Voltage is available at the source but no current reaches the load, which fits an open circuit: continuity is broken somewhere between source and load. In a real installation, isolate safely and trace continuity with a competent person before touching connections.',
    circuit: {
      version: 2,
      components: [drillComponent('drill-src', 'source-ac', 0, 40), drillComponent('drill-mcb', 'mcb', 170, 40), drillComponent('drill-lamp', 'lamp', 340, 40)],
      connections: [
        { from: 'drill-src', to: 'drill-mcb', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-mcb', to: 'drill-lamp', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-lamp', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'neutral' }
      ]
    }
  },
  {
    id: 'drill-short-lamp',
    title: 'Overcurrent the moment it is switched on',
    brief: 'A lighting circuit behaves abnormally as soon as it is energised.',
    fault: 'short',
    symptom: 'The instant the simulation runs, the displayed current jumps to a very high value and the lamp does not operate normally. The protective device is in place but the circuit cannot be kept running.',
    hint: 'Compare the displayed current with the lamp\u2019s normal fraction of an amp.',
    rationale: 'A current orders of magnitude above the load rating is the signature of a short circuit: fault current is flowing through a path that bypasses the load. In practice, leave the circuit isolated and never repeatedly reset protection into a suspected short.',
    circuit: {
      version: 2,
      components: [drillComponent('drill-src', 'source-ac', 0, 40), drillComponent('drill-mcb', 'mcb', 170, 40), drillComponent('drill-lamp', 'lamp', 340, 40)],
      connections: [
        { from: 'drill-src', to: 'drill-mcb', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-mcb', to: 'drill-lamp', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-lamp', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'neutral' }
      ]
    }
  },
  {
    id: 'drill-earth-leakage',
    title: 'RCD keeps responding',
    brief: 'A circuit with RCD protection cannot stay in service.',
    fault: 'earth-leakage',
    symptom: 'The circuit is complete, with an RCD and an earth conductor fitted. When simulated, a small leakage current is indicated and the protective arrangement responds. Loads downstream cannot be kept energised as-is.',
    hint: 'The RCD is doing its job — ask where the missing current is going.',
    rationale: 'An RCD trips when line and neutral currents differ, meaning current is leaking to earth. In a real installation, isolate the circuit, keep removed from service, and have the fault located by a competent person rather than defeating the RCD.',
    circuit: {
      version: 2,
      components: [drillComponent('drill-src', 'source-ac', 0, 40), drillComponent('drill-mcb', 'mcb', 140, 40), drillComponent('drill-rcd', 'rcd', 280, 40), drillComponent('drill-lamp', 'lamp', 420, 40)],
      connections: [
        { from: 'drill-src', to: 'drill-mcb', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-mcb', to: 'drill-rcd', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-rcd', to: 'drill-lamp', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-lamp', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'neutral' },
        { from: 'drill-lamp', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'earth' }
      ]
    }
  },
  {
    id: 'drill-reverse-polarity',
    title: 'Socket that looks fine',
    brief: 'Appliances work, but a tester disagrees.',
    fault: 'reverse-polarity',
    symptom: 'The socket circuit appears to work normally in simulation. However, a socket tester (as described in this training scenario) reports that line and neutral are reversed at the outlet.',
    hint: 'Normal operation does not prove correct polarity — what matters is which conductor arrives at which terminal.',
    rationale: 'Correct operation only proves continuity, not polarity. Reversed polarity leaves switches and lampholders dangerous because parts still become live when switched off. The outlet must be isolated and corrected by a qualified person.',
    circuit: {
      version: 2,
      components: [drillComponent('drill-src', 'source-ac', 0, 40), drillComponent('drill-mcb', 'mcb', 170, 40), drillComponent('drill-socket', 'socket', 340, 40)],
      connections: [
        { from: 'drill-src', to: 'drill-mcb', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-mcb', to: 'drill-socket', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-socket', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'neutral' }
      ]
    }
  },
  {
    id: 'drill-loose-connection',
    title: 'Weak, struggling lamp',
    brief: 'The lamp runs, but only weakly.',
    fault: 'loose-connection',
    symptom: 'The lamp glows weakly. The measured load current sits at roughly half of its expected value while source voltage is normal, and the reading is not stable.',
    hint: 'Half current with full source voltage means resistance has appeared somewhere in series with the load.',
    rationale: 'A loose or corroded connection adds series resistance, starving the load of current and creating a heating hazard at the joint. The circuit should be isolated and the connection remade and torque-checked under proper supervision.',
    circuit: {
      version: 2,
      components: [drillComponent('drill-src', 'source-ac', 0, 40), drillComponent('drill-mcb', 'mcb', 170, 40), drillComponent('drill-lamp', 'lamp', 340, 40)],
      connections: [
        { from: 'drill-src', to: 'drill-mcb', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-mcb', to: 'drill-lamp', fromTerminal: 'out', toTerminal: 'in', conductor: 'line' },
        { from: 'drill-lamp', to: 'drill-src', fromTerminal: 'out', toTerminal: 'in', conductor: 'neutral' }
      ]
    }
  }
];

function shuffledCopy(list) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function getAssessmentHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(assessmentHistoryKey) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function getFaultDrillProgress() {
  try {
    const value = JSON.parse(localStorage.getItem(faultDrillStorageKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function getReviewLog() {
  try {
    const value = JSON.parse(localStorage.getItem(reviewLogStorageKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function startAssessment() {
  if (activeAssessment) return;
  const questions = shuffledCopy(assessmentQuestions).slice(0, 10).map((question, index) => {
    const options = shuffledCopy(question.options);
    return {
      topic: question.topic,
      question: question.question,
      explanation: question.explanation,
      options,
      answer: options.indexOf(question.options[question.answer])
    };
  });
  activeAssessment = { questions, startedAt: Date.now() };
  const wrap = $('#assessment-questions');
  wrap.innerHTML = questions.map((question, questionIndex) => `
    <fieldset class="assessment-question">
      <legend>${questionIndex + 1}. ${escapeHtml(question.question)}</legend>
      ${question.options.map((option, optionIndex) => `<label class="assessment-option"><input type="radio" name="aq-${questionIndex}" value="${optionIndex}"> ${escapeHtml(option)}</label>`).join('')}
    </fieldset>`).join('');
  $('#assessment-result').innerHTML = '';
  $('#assessment-submit').hidden = false;
  $('#assessment-start').disabled = true;
  const limitSeconds = 600;
  const timerElement = $('#assessment-timer');
  const renderTimer = () => {
    const remaining = Math.max(0, limitSeconds - Math.floor((Date.now() - activeAssessment.startedAt) / 1000));
    timerElement.textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
    if (remaining <= 0) submitAssessment(true);
  };
  renderTimer();
  activeAssessment.timer = setInterval(renderTimer, 1000);
  wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function submitAssessment(timedOut) {
  if (!activeAssessment) return;
  clearInterval(activeAssessment.timer);
  const answers = activeAssessment.questions.map((unused, index) => {
    const selected = $(`input[name="aq-${index}"]:checked`);
    return selected ? Number(selected.value) : null;
  });
  const score = window.DangoteAcademyCore.scoreAssessment(activeAssessment.questions, answers);
  const durationSec = Math.max(0, Math.round((Date.now() - activeAssessment.startedAt) / 1000));
  const history = getAssessmentHistory();
  history.unshift({
    at: new Date().toISOString(),
    correct: score.correct,
    total: score.total,
    percent: score.percent,
    durationSec,
    timedOut: Boolean(timedOut)
  });
  localStorage.setItem(assessmentHistoryKey, JSON.stringify(history.slice(0, 50)));
  $('#assessment-result').innerHTML = `
    <h3>Score: ${score.correct} / ${score.total} (${score.percent}%)${timedOut ? ' — time expired, submitted automatically' : ''}</h3>
    <p class="muted">Time taken: ${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}. Review each question below.</p>`;
  $$('#assessment-questions .assessment-question').forEach((fieldset, index) => {
    fieldset.classList.add(score.perQuestion[index] ? 'correct' : 'incorrect');
    fieldset.querySelectorAll('input').forEach(input => { input.disabled = true; });
    const note = document.createElement('p');
    note.innerHTML = `<strong>${score.perQuestion[index] ? 'Correct.' : 'Not correct.'}</strong> ${escapeHtml(activeAssessment.questions[index].explanation)}`;
    fieldset.append(note);
  });
  $('#assessment-submit').hidden = true;
  $('#assessment-start').disabled = false;
  $('#assessment-start').innerHTML = '<i class="fa-solid fa-rotate-right"></i> Retake assessment';
  const timerElement = $('#assessment-timer');
  if (timerElement) timerElement.textContent = '—';
  activeAssessment = null;
  renderAssessmentHistory();
  renderDailyReviewQueue();
  showToast(`Assessment scored: ${score.correct} of ${score.total}.`);
}

function renderAssessmentHistory() {
  const target = $('#assessment-history');
  if (!target) return;
  const history = getAssessmentHistory();
  if (!history.length) {
    target.innerHTML = '<p class="muted">No attempts yet. Your best score is saved on this device.</p>';
    return;
  }
  const best = Math.max(...history.map(entry => Number(entry.percent) || 0));
  const average = Math.round(history.reduce((total, entry) => total + (Number(entry.percent) || 0), 0) / history.length);
  target.innerHTML = `<p class="muted">Attempts: ${history.length} · Best: ${best}% · Average: ${average}%</p>` +
    history.slice(0, 8).map(entry => `<div class="activity"><span class="activity-icon violet-bg"><i class="fa-solid fa-list-check"></i></span><div><strong>${Number(entry.correct) || 0} / ${Number(entry.total) || 0} (${Number(entry.percent) || 0}%)</strong><small>${escapeHtml(new Date(entry.at).toLocaleString())} · ${Math.floor((Number(entry.durationSec) || 0) / 60)}:${String((Number(entry.durationSec) || 0) % 60).padStart(2, '0')}${entry.timedOut ? ' · timed out' : ''}</small></div></div>`).join('');
}

function collectReviewItems() {
  const reviewed = getReviewLog();
  const items = [];
  const add = (key, title, kind, module, record, lessonId = '') => items.push({
    key,
    title,
    kind,
    module,
    lessonId,
    completed: Boolean(record?.completed),
    attempts: Number(record?.attempts) || 0,
    completedAt: record?.completedAt || '',
    reviewedAt: reviewed[key] || ''
  });
  const lessons = getLessonProgress();
  guidedLessons.forEach(lesson => add(
    `lesson:${lesson.id}`, lesson.title, 'Lesson', 'lessons',
    lessons[lesson.id] ? { completed: true, completedAt: lessons[lesson.id].completedAt } : {}, lesson.id
  ));
  const troubleshooting = getTroubleshootingProgress();
  troubleshootingScenarios.forEach((scenario, index) => add(
    `troubleshooting:${scenario.id || index}`, scenario.title, 'Troubleshooting', 'troubleshooting',
    troubleshooting[scenario.id || `scenario-${index}`]
  ));
  const station = getStationDiagnosticsProgress();
  stationDiagnosticScenarios.forEach(scenario => add(
    `station:${scenario.id}`, scenario.title, 'Power-station case', 'station-diagnostics', station[scenario.id]
  ));
  const electronics = getElectronicsDiagnosticsProgress();
  electronicsDiagnosticScenarios.forEach(scenario => add(
    `electronics:${scenario.id}`, scenario.title, 'Electronics case', 'electronics-lab', electronics[scenario.id]
  ));
  const plcChallengeProgress = getPlcChallengeProgress();
  plcChallenges.forEach(challenge => add(
    `plc-challenge:${challenge.id}`, challenge.title, 'PLC challenge', 'plc-lab', plcChallengeProgress[challenge.id]
  ));
  const plcDiagnostics = getPlcTroubleshootingProgress();
  plcTroubleshootingCases.forEach(scenario => add(
    `plc-case:${scenario.id}`, scenario.title, 'PLC diagnostic', 'plc-lab', plcDiagnostics[scenario.id]
  ));
  return items;
}

function renderDailyReviewQueue() {
  const target = $('#dashboard-review-queue');
  if (!target) return;
  const due = window.DangoteAcademyCore.selectReviewQueue(collectReviewItems()).slice(0, 5);
  target.innerHTML = due.length
    ? `<div class="review-queue-list">${due.map(item => `
      <div class="review-queue-item">
        <div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.kind)} · ${escapeHtml(item.reason)}${item.completed && item.ageDays !== null ? ` · last touched ${item.ageDays}d ago` : ''}</small></div>
        <div class="button-row">
          <button class="secondary-button" type="button" data-review-go="${escapeHtml(item.module)}" data-review-lesson="${escapeHtml(item.lessonId || '')}">Practice</button>
          ${item.completed ? `<button class="text-button" type="button" data-review-done="${escapeHtml(item.key)}">Mark reviewed</button>` : ''}
        </div>
      </div>`).join('')}</div>`
    : '<p class="dashboard-empty">Nothing is due right now. Completed items come back for review after 7 days.</p>';
}

function handleReviewQueueClick(event) {
  const done = event.target.closest('[data-review-done]');
  if (done) {
    const log = getReviewLog();
    log[done.dataset.reviewDone] = new Date().toISOString();
    localStorage.setItem(reviewLogStorageKey, JSON.stringify(log));
    renderDailyReviewQueue();
    showToast('Marked as reviewed. It will return in 7 days.');
    return;
  }
  const go = event.target.closest('[data-review-go]');
  if (!go) return;
  switchModule(go.dataset.reviewGo);
  if (go.dataset.reviewLesson) {
    const lessonButton = $(`.lesson-check[data-lesson="${go.dataset.reviewLesson}"]`);
    if (lessonButton) {
      lessonButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
      lessonButton.focus({ preventScroll: true });
    }
  }
}

function renderFaultDrills() {
  const list = $('#drill-list');
  if (!list) return;
  const progress = getFaultDrillProgress();
  list.innerHTML = faultDrills.map(drill => {
    const record = progress[drill.id] || {};
    return `<article class="scenario-card"><h3>${escapeHtml(drill.title)}</h3><p>${escapeHtml(drill.brief)}</p><small>Attempts: ${Number(record.attempts) || 0}${record.completed ? ' · Completed' : ''}</small><div class="button-row"><button class="secondary-button" type="button" data-drill-start="${drill.id}"><i class="fa-solid fa-play"></i> ${record.completed ? 'Practise again' : 'Start drill'}</button></div></article>`;
  }).join('');
  const score = $('#drill-score');
  if (score) score.textContent = String(faultDrills.filter(drill => progress[drill.id]?.completed).length);
}

function renderActiveDrill() {
  const target = $('#drill-detail');
  if (!target || !activeDrill) return;
  const drill = faultDrills.find(item => item.id === activeDrill.id);
  if (!drill) return;
  target.innerHTML = `
    <h3>${escapeHtml(drill.title)}</h3>
    <p>${escapeHtml(drill.symptom)}</p>
    <p class="muted">The circuit is loaded in the Circuit Builder with a fault injected. Run the simulation, take virtual meter readings, then record your diagnosis here.</p>
    <label>Your diagnosis<select id="drill-answer">${activeDrill.options.map(option => `<option value="${option.value}">${escapeHtml(option.label)}</option>`).join('')}</select></label>
    <div class="button-row">
      <button class="secondary-button" type="button" data-drill-goto="circuit-builder"><i class="fa-solid fa-network-wired"></i> Open circuit builder</button>
      <button class="primary-button" type="button" id="drill-check">Check diagnosis</button>
    </div>
    <p class="muted" id="drill-timer">Elapsed: 0:00</p>
    <p id="drill-feedback" role="status"></p>`;
}

function startDrill(id) {
  const drill = faultDrills.find(item => item.id === id);
  if (!drill) return;
  if (isSimulating) toggleSimulation();
  restoreCircuit(JSON.parse(JSON.stringify(drill.circuit)));
  const faultSelect = $('#circuit-fault');
  if (faultSelect) {
    faultSelect.value = drill.fault;
    faultSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (activeDrill?.timer) clearInterval(activeDrill.timer);
  activeDrill = { id, startedAt: Date.now(), options: shuffledCopy(faultDrillOptions) };
  activeDrill.timer = setInterval(() => {
    const timerElement = $('#drill-timer');
    if (!timerElement || !activeDrill) return;
    const seconds = Math.floor((Date.now() - activeDrill.startedAt) / 1000);
    timerElement.textContent = `Elapsed: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }, 1000);
  renderActiveDrill();
  switchModule('circuit-builder');
  showToast('Fault drill loaded. Run the simulation and check the virtual meter readings.');
}

function checkDrill() {
  if (!activeDrill) return;
  const drill = faultDrills.find(item => item.id === activeDrill.id);
  const answer = $('#drill-answer')?.value;
  const feedback = $('#drill-feedback');
  if (!drill || !feedback) return;
  const progress = getFaultDrillProgress();
  const record = progress[drill.id] || { attempts: 0, completed: false };
  record.attempts = (Number(record.attempts) || 0) + 1;
  if (answer === drill.fault) {
    const seconds = Math.max(0, Math.round((Date.now() - activeDrill.startedAt) / 1000));
    record.completed = true;
    record.completedAt = new Date().toISOString();
    record.bestSeconds = record.bestSeconds ? Math.min(record.bestSeconds, seconds) : seconds;
    progress[drill.id] = record;
    localStorage.setItem(faultDrillStorageKey, JSON.stringify(progress));
    clearInterval(activeDrill.timer);
    feedback.innerHTML = `<strong>Correct.</strong> ${escapeHtml(drill.rationale)}<br><small>Identified in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · Attempts: ${record.attempts}</small>`;
    renderFaultDrills();
    renderDailyReviewQueue();
  } else {
    progress[drill.id] = record;
    localStorage.setItem(faultDrillStorageKey, JSON.stringify(progress));
    feedback.innerHTML = `<strong>Not yet.</strong> ${escapeHtml(drill.hint)} Run the simulation again and compare the meter readings.`;
    renderFaultDrills();
  }
}

function clearSharedProjectParam() {
  const url = new URL(window.location.href);
  url.searchParams.delete('project');
  window.history.replaceState(null, document.title, `${url.pathname}${url.search}`);
}

function copyProjectShareLink() {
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
  let encoded;
  try {
    encoded = window.DangoteAcademyCore.encodeProjectBundle(project);
  } catch (error) {
    console.error('Project could not be encoded for sharing.', error);
    showToast('This project could not be encoded for sharing.');
    return;
  }
  if (encoded.length > 6000) {
    showToast('This project is too large for a share link. Use Export project to share it as a file instead.');
    return;
  }
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.set('project', encoded);
  const link = url.toString();
  const copied = () => showToast('Share link copied. Anyone opening it can load this project on their device.');
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(link).then(copied, () => window.prompt('Copy this share link:', link));
  } else {
    window.prompt('Copy this share link:', link);
  }
}

function importSharedProjectFromUrl() {
  const encoded = new URLSearchParams(window.location.search).get('project');
  if (!encoded) return;
  let project;
  try {
    project = window.DangoteAcademyCore.decodeProjectBundle(encoded);
    validateProjectWorkspace(project);
  } catch (error) {
    console.error('Shared project link could not be loaded.', error);
    showToast('That shared project link is invalid or incomplete.');
    clearSharedProjectParam();
    return;
  }
  project.savedAt = project.savedAt || new Date().toISOString();
  project.status = 'draft';
  project.comments = project.comments || '';
  project.reviewHistory = Array.isArray(project.reviewHistory) ? project.reviewHistory : [];
  project.revisions = Array.isArray(project.revisions) ? project.revisions : [];
  project.resubmissionCount = Number(project.resubmissionCount) || 0;
  project.owner = project.owner && typeof project.owner === 'object' ? project.owner : getProfile();
  const existing = getSavedProjects().find(item => item.name === project.name);
  if (existing && !window.confirm(`A project named "${project.name}" already exists on this device. Replace it with the shared copy?`)) {
    clearSharedProjectParam();
    return;
  }
  const projects = getSavedProjects().filter(item => item.name !== project.name);
  projects.push(project);
  localStorage.setItem('dangote-academy-projects', JSON.stringify(projects));
  projectsChangedDuringStartup = true;
  persistProjects(projects);
  refreshProjectList();
  $('#project-list').value = project.name;
  loadNamedProject();
  renderAllPhotoGalleries();
  clearSharedProjectParam();
  showToast(`Shared project loaded: ${project.name}`);
}

async function importLoadScheduleCsv(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  let parsed;
  try {
    parsed = window.DangoteAcademyCore.parseLoadScheduleCsv(await file.text());
  } catch (error) {
    console.error('Load schedule CSV could not be read.', error);
    showToast('The CSV file could not be read.');
    return;
  }
  if (!parsed.rows.length) {
    showToast(`No load rows were imported.${parsed.errors.length ? ` ${parsed.errors[0]}` : ''}`);
    return;
  }
  parsed.rows.forEach(row => addScheduleRow(row.name, row.load, row.quantity, row.pf, row.diversity, row.phase));
  calculateSchedule();
  showToast(`Imported ${parsed.rows.length} load row${parsed.rows.length === 1 ? '' : 's'} into the load schedule.${parsed.errors.length ? ` ${parsed.errors[0]}` : ''}`);
}

function downloadScheduleTemplate() {
  const csv = 'Circuit,Load (kW),Qty,Power factor,Diversity,Phase\nLighting circuit,1.2,1,0.95,0.8,Phase A\nSocket outlets,3,1,0.9,0.6,Phase B\nSmall motor,4,1,0.82,0.7,Phase C\n';
  downloadBlob(new Blob([csv], { type: 'text/csv' }), 'load-schedule-template.csv');
  showToast('CSV template downloaded. Edit it, then use Import CSV in the load schedule.');
}

function openPhotoDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(photoDatabaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('attachments', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function listPhotos(kind, ref) {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('attachments').objectStore('attachments').getAll();
    request.onsuccess = () => resolve(request.result.filter(item => item.kind === kind && item.ref === ref));
    request.onerror = () => reject(request.error);
  });
}

async function putPhoto(record) {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('attachments', 'readwrite').objectStore('attachments').put(record);
    request.onsuccess = () => resolve(record);
    request.onerror = () => reject(request.error);
  });
}

async function deletePhoto(id) {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('attachments', 'readwrite').objectStore('attachments').delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function compressPhotoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('Please choose an image file.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('That image is larger than 12 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('That image could not be read.'));
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxDimension = 1024;
        const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', .75), width: canvas.width, height: canvas.height });
      };
      image.onerror = () => reject(new Error('That image could not be read.'));
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function currentProjectPhotoRef() {
  return $('#project-list')?.value || $('#project-name')?.value.trim() || 'workspace';
}

async function renderPhotoGallery(kind, ref, containerId) {
  const target = document.getElementById(containerId);
  if (!target) return;
  let photos;
  try {
    photos = await listPhotos(kind, ref);
  } catch (error) {
    console.error('Photo storage is unavailable.', error);
    target.innerHTML = '<p class="muted">Photo storage is unavailable in this browser.</p>';
    return;
  }
  photos.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  target.innerHTML = photos.length
    ? `<div class="photo-grid">${photos.map(photo => `
      <figure class="photo-item">
        <img src="${photo.dataUrl}" alt="${escapeHtml(photo.name || 'Attached photo')}">
        <figcaption>${escapeHtml(photo.name || 'Photo')}</figcaption>
        <button class="text-button" type="button" data-photo-delete="${escapeHtml(photo.id)}">Remove</button>
      </figure>`).join('')}</div>`
    : '<p class="muted">No photos attached yet. Photos are compressed and stored only on this device.</p>';
}

function renderAllPhotoGalleries() {
  renderPhotoGallery('project', currentProjectPhotoRef(), 'project-photos');
  renderPhotoGallery('diagnosis', 'fault-diagnosis', 'diagnosis-photos');
}

async function handlePhotoFiles(event, kind) {
  const files = [...(event.target.files || [])];
  event.target.value = '';
  if (!files.length) return;
  const ref = kind === 'project' ? currentProjectPhotoRef() : 'fault-diagnosis';
  let saved = 0;
  for (const file of files) {
    try {
      const compressed = await compressPhotoFile(file);
      await putPhoto({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        kind,
        ref,
        name: file.name,
        createdAt: new Date().toISOString(),
        ...compressed
      });
      saved++;
    } catch (error) {
      console.error('Photo could not be attached.', error);
      showToast(error.message || 'That photo could not be attached.');
    }
  }
  if (saved) showToast(`${saved} photo${saved === 1 ? '' : 's'} attached and saved on this device.`);
  renderAllPhotoGalleries();
}

moduleRenderers.training = () => {
  renderAssessmentHistory();
  renderFaultDrills();
};

function initTrainingFeatures() {
  renderDailyReviewQueue();
  renderAssessmentHistory();
  renderFaultDrills();
  renderAllPhotoGalleries();
  importSharedProjectFromUrl();
  $('#dashboard-review-queue')?.addEventListener('click', handleReviewQueueClick);
  $$('.nav-item').forEach(item => item.addEventListener('click', () => {
    if (item.dataset.module === 'dashboard') renderDailyReviewQueue();
  }));
  $('#assessment-start')?.addEventListener('click', startAssessment);
  $('#assessment-submit')?.addEventListener('click', () => submitAssessment(false));
  $('#drill-list')?.addEventListener('click', event => {
    const button = event.target.closest('[data-drill-start]');
    if (button) startDrill(button.dataset.drillStart);
  });
  $('#drill-detail')?.addEventListener('click', event => {
    const go = event.target.closest('[data-drill-goto]');
    if (go) {
      switchModule(go.dataset.drillGoto);
      return;
    }
    if (event.target.closest('#drill-check')) checkDrill();
  });
  $('#share-project-link')?.addEventListener('click', copyProjectShareLink);
  $('#project-photo-file')?.addEventListener('change', event => handlePhotoFiles(event, 'project'));
  $('#diagnosis-photo-file')?.addEventListener('change', event => handlePhotoFiles(event, 'diagnosis'));
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-photo-delete]');
    if (!button) return;
    try {
      await deletePhoto(button.dataset.photoDelete);
      renderAllPhotoGalleries();
      showToast('Photo removed from this device.');
    } catch (error) {
      console.error('Photo could not be removed.', error);
      showToast('That photo could not be removed.');
    }
  });
  $('#import-schedule-csv')?.addEventListener('click', () => $('#schedule-csv-file')?.click());
  $('#schedule-csv-file')?.addEventListener('change', importLoadScheduleCsv);
  $('#download-schedule-template')?.addEventListener('click', downloadScheduleTemplate);
  $('#project-list')?.addEventListener('change', () => renderAllPhotoGalleries());
  $('#save-project')?.addEventListener('click', () => renderAllPhotoGalleries());
}

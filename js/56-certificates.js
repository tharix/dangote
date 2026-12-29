const certificateStorageKey = 'dangote-academy-certificates';
const passingPercent = 80;

function collectCertificateMilestones() {
  const milestones = [];
  const add = (id, title, type, score, date) => milestones.push({ id, title, type, score, date, issued: Boolean(date) });

  const lessons = getLessonProgress();
  guidedLessons.forEach(lesson => {
    const record = lessons[lesson.id];
    if (record?.completed) add(`lesson:${lesson.id}`, lesson.title, 'Lesson', null, record.completedAt);
  });

  const drills = getFaultDrillProgress();
  faultDrills.forEach(drill => {
    const record = drills[drill.id];
    if (record?.completed) add(`drill:${drill.id}`, drill.title, 'Fault drill', null, record.completedAt);
  });

  const plcProgress = getPlcChallengeProgress();
  plcChallenges.forEach(challenge => {
    const record = plcProgress[challenge.id];
    if (record?.completed) add(`plc-challenge:${challenge.id}`, challenge.title, 'PLC challenge', null, record.completedAt);
  });

  const plcDiagProgress = getPlcTroubleshootingProgress();
  plcTroubleshootingCases.forEach(scenario => {
    const record = plcDiagProgress[scenario.id];
    if (record?.completed) add(`plc-diagnostic:${scenario.id}`, scenario.title, 'PLC diagnostic', null, record.completedAt);
  });

  const tsProgress = getTroubleshootingProgress();
  troubleshootingScenarios.forEach((scenario, index) => {
    const key = scenario.id || `scenario-${index}`;
    const record = tsProgress[key];
    if (record?.completed) add(`troubleshooting:${key}`, scenario.title, 'Troubleshooting', null, record.completedAt);
  });

  const stationProgress = getStationDiagnosticsProgress();
  stationDiagnosticScenarios.forEach(scenario => {
    const record = stationProgress[scenario.id];
    if (record?.completed) add(`station:${scenario.id}`, scenario.title, 'Power station diagnostic', null, record.completedAt);
  });

  const electronicsProgress = getElectronicsDiagnosticsProgress();
  electronicsDiagnosticScenarios.forEach(scenario => {
    const record = electronicsProgress[scenario.id];
    if (record?.completed) add(`electronics:${scenario.id}`, scenario.title, 'Electronics diagnostic', null, record.completedAt);
  });

  const history = getAssessmentHistory();
  history.forEach((entry, index) => {
    if (Number(entry.percent) >= passingPercent) add(`assessment:${index}`, 'Knowledge assessment', 'Assessment', Number(entry.percent), entry.at);
  });

  return milestones.sort((left, right) => {
    if (!left.date && !right.date) return 0;
    if (!left.date) return 1;
    if (!right.date) return -1;
    return Date.parse(right.date) - Date.parse(left.date);
  });
}

function getCertificates() {
  try {
    const value = JSON.parse(localStorage.getItem(certificateStorageKey) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveCertificates(certificates) {
  localStorage.setItem(certificateStorageKey, JSON.stringify(certificates.slice(0, 200)));
}

function certificateGrade(score) {
  if (!Number.isFinite(score)) return null;
  if (score >= 90) return 'cer.distinction';
  if (score >= 80) return 'cer.merit';
  if (score >= 60) return 'cer.pass';
  return null;
}

function getCertificate(milestoneId) {
  return getCertificates().find(cert => cert.milestoneId === milestoneId);
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

async function generateCertificatePdf(milestone, certificates) {
  await loadJsPdf();
  if (!window.jspdf?.jsPDF) throw new Error('PDF libraries did not load.');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth();
  const center = width / 2;

  const profile = getProfile();
  const studentName = (profile.name || 'Student').trim() || 'Student';
  const studentId = profile.studentId || '';
  const gradeKey = certificateGrade(milestone.score);
  const grade = gradeKey ? t(gradeKey) : 'cer.noGrade';
  const now = new Date().toISOString();

  doc.setFontSize(24); doc.setTextColor(16, 41, 66); doc.text('Dangote Electrical Academy', center, 42, { align: 'center' });
  doc.setFontSize(15); doc.setFont('helvetica', 'bold'); doc.setTextColor(16, 41, 66); doc.text('Certificate of Completion', center, 62, { align: 'center' });
  doc.setFontSize(11); doc.setFont('helvetica', 'normal'); doc.setTextColor(95, 105, 115); doc.text('Awarded for successful completion of the following training milestone:', center, 80, { align: 'center' });

  doc.setFontSize(18); doc.setFont('helvetica', 'bold'); doc.text(milestone.title, center, 100, { align: 'center' });
  doc.setFontSize(11); doc.setFont('helvetica', 'normal'); doc.setTextColor(16, 41, 66);
  const rows = [
    ['Student', studentName],
    ['Milestone type', milestone.type],
    ['Grade', grade],
    ['Date', formatDate(now)]
  ];
  if (milestone.studentId) rows.push(['Student ID', milestone.studentId]);
  if (Number.isFinite(milestone.score)) rows.push(['Assessment score', `${milestone.score}%`]);

  doc.autoTable({
    startY: 112,
    head: [[t('cer.grade'), t('cer.student')]],
    body: [[grade, studentName]],
    theme: 'grid',
    headStyles: { fillColor: [16, 41, 66], fontSize: 10 },
    styles: { fontSize: 10, cellPadding: 5, halign: 'center' },
    margin: { left: 40, right: 40 }
  });

  const finalY = (doc.lastAutoTable && doc.lastAutoTable.finalY) || 112;
  doc.setFontSize(9); doc.setTextColor(95, 105, 115);
  doc.text(`Dangote Electrical Academy — Offline training workspace. Certificate generated ${formatDate(now)}.`, center, finalY + 16, { align: 'center' });

  const filename = `certificate-${milestone.id.replace(/[^a-z0-9_-]/gi, '-')}.pdf`;
  doc.save(filename);
  return { ...milestone, studentName, studentId, grade, issuedAt: now };
}

function issueCertificate(milestone) {
  const certificates = getCertificates();
  const existing = certificates.find(cert => cert.milestoneId === milestone.id);
  if (existing) return existing;
  const certificate = {
    id: `cert-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    milestoneId: milestone.id,
    title: milestone.title,
    type: milestone.type,
    score: milestone.score,
    date: milestone.date || new Date().toISOString(),
    studentName: (getProfile().name || 'Student').trim() || 'Student',
    studentId: getProfile().studentId || '',
    grade: certificateGrade(milestone.score) || null,
    issuedAt: new Date().toISOString()
  };
  certificates.unshift(certificate);
  saveCertificates(certificates);
  return certificate;
}

function renderCertificates() {
  const target = $('#certificates-list');
  if (!target) return;
  const profile = getProfile();
  const studentLabel = $('#certificate-student');
  if (studentLabel) studentLabel.textContent = profile.name || 'Student';
  const milestones = collectCertificateMilestones();
  const certificates = getCertificates();
  target.innerHTML = milestones.length
    ? `<div class="certificate-grid">${milestones.map(milestone => {
      const issued = certificates.find(cert => cert.milestoneId === milestone.id);
      return `
        <article class="certificate-card${issued ? ' issued' : ''}">
          <div class="certificate-body">
            <h3>${escapeHtml(milestone.title)}</h3>
            <small>${escapeHtml(milestone.type)}${milestone.score !== null && Number.isFinite(milestone.score) ? ` · ${milestone.score}%` : ''}</small>
            <div class="certificate-meta">
              <span class="badge">${issued ? t('cer.issued') : '—'}</span>
              <span class="badge">${milestone.score !== null && Number.isFinite(milestone.score) ? t(certificateGrade(milestone.score) || 'cer.noGrade') : t('cer.noGrade')}</span>
            </div>
          </div>
          <div class="button-row">
            <button class="secondary-button" type="button" data-cert-generate="${escapeHtml(milestone.id)}">${issued ? t('cer.download') : t('cer.generate')}</button>
          </div>
        </article>`;
    }).join('')}</div>`
    : `<p class="dashboard-empty" data-i18n="cer.noCertificates">${t('cer.noCertificates')}</p>`;
}

function initCertificates() {
  renderCertificates();
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-cert-generate]');
    if (!button) return;
    const milestoneId = button.dataset.certGenerate;
    const milestone = collectCertificateMilestones().find(item => item.id === milestoneId);
    if (!milestone) return;
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
    try {
      const certificate = issueCertificate(milestone);
      await generateCertificatePdf(milestone, getCertificates());
      renderCertificates();
      showToast(`Certificate issued: ${milestone.title}`);
    } catch (error) {
      console.error('Certificate could not be generated.', error);
      showToast(error.message || 'Certificate could not be generated.');
    } finally {
      renderCertificates();
    }
  });
}

moduleRenderers.certificates = renderCertificates;

if (typeof globalThis !== 'undefined' && !globalThis.DangoteAcademyCertificates) {
  globalThis.DangoteAcademyCertificates = { certificateGrade, collectCertificateMilestones, issueCertificate, getCertificates, saveCertificates };
}

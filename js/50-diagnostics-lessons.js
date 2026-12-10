
function answerElectronicsDiagnostic(event) {
  const option = event.target.closest('.scenario-option[data-electronics-scenario]');
  if (!option || option.disabled) return;
  const scenario = electronicsDiagnosticScenarios.find(item => item.id === option.dataset.electronicsScenario);
  if (!scenario) return;
  const selectedAnswer = Number(option.dataset.answer);
  if (!Number.isInteger(selectedAnswer) || selectedAnswer < 0 || selectedAnswer >= scenario.options.length) return;
  const progress = getElectronicsDiagnosticsProgress();
  const record = progress[scenario.id] || { attempts: 0, completed: false };
  record.attempts = (Number(record.attempts) || 0) + 1;
  record.lastAnswer = selectedAnswer;
  if (selectedAnswer === scenario.answer) {
    record.completed = true;
    record.completedAt = new Date().toISOString();
  }
  progress[scenario.id] = record;
  localStorage.setItem(electronicsDiagnosticsStorageKey, JSON.stringify(progress));
  renderElectronicsDiagnostics();
}

function getLessonProgress() {
  try {
    const value = JSON.parse(localStorage.getItem('dangote-academy-lessons') || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function renderLessons() {
  const progress = getLessonProgress();
  const nextLesson = guidedLessons.find(lesson => !progress[lesson.id]);
  const continueButton = $('#dashboard-continue-learning');
  const continueLabel = $('#dashboard-continue-learning-label');
  continueButton.dataset.go = nextLesson ? 'lessons' : 'review';
  continueButton.dataset.lesson = nextLesson?.id || '';
  continueLabel.textContent = nextLesson ? `Continue: ${nextLesson.title}` : 'Review your progress';

  $('#lesson-results').innerHTML = guidedLessons.map(lesson => {
    const completed = Boolean(progress[lesson.id]);
    const recommended = lesson.id === nextLesson?.id;
    return `<article class="lesson-card ${completed ? 'completed' : ''} ${recommended ? 'recommended' : ''}"><div><span class="eyebrow">${recommended ? 'Next up' : 'Exercise'}</span><h3>${escapeHtml(lesson.title)}</h3><p>${escapeHtml(lesson.objective)}</p><small><strong>Hint:</strong> ${escapeHtml(lesson.hint)}</small></div><div class="button-row"><button class="secondary-button lesson-check" data-lesson="${lesson.id}">${completed ? 'Completed' : 'Check exercise'}</button><button class="text-button lesson-speak" data-speak="${lesson.id}" type="button"><i class="fa-solid fa-volume-high"></i> Read aloud</button></div></article>`;
  }).join('');
  $('#lesson-score').textContent = guidedLessons.filter(lesson => progress[lesson.id]).length;
  $('#lesson-total').textContent = guidedLessons.length;
  renderPublishedAiContent();
  renderStudentProgressSummary();
}

function checkLesson(id) {
  const lesson = guidedLessons.find(item => item.id === id);
  if (!lesson) return;
  if (!lesson.check()) {
    showToast('Exercise not complete yet. Review the hint and try again.');
    return;
  }
  const progress = getLessonProgress();
  progress[id] = { completedAt: new Date().toISOString() };
  localStorage.setItem('dangote-academy-lessons', JSON.stringify(progress));
  renderLessons();
  renderReview();
  showToast('Exercise completed and saved offline.');
}

function validateAiLearningPack(record, requireActivityMode = false) {
  const content = record?.content;
  const sources = record?.sources;
  const isText = value => typeof value === 'string' && value.trim().length > 0;
  const isList = (value, min, max) => Array.isArray(value) && value.length >= min &&
    value.length <= max && value.every(isText);
  if (!record || typeof record.id !== 'string' || !isText(record.reviewedAt) ||
    !isText(record.reviewedBy) || !Array.isArray(sources) || sources.length < 1 ||
    sources.length > 8 || !sources.every(isText) || !content ||
    !isText(content.title) || !isText(content.summary) ||
    !Array.isArray(content.source_numbers) || !content.source_numbers.length ||
    content.source_numbers.some(number => !Number.isInteger(number) || number < 1 || number > sources.length) ||
    !isList(content.objectives, 2, 5) || !isList(content.key_concepts, 3, 8) ||
    !isList(content.verification_notes, 1, 6) ||
    !Array.isArray(content.activities) || content.activities.length < 2 ||
    content.activities.length > 4 || !Array.isArray(content.questions) ||
    content.questions.length < 4 || content.questions.length > 6) {
    throw new Error('A saved AI learning pack has an invalid format.');
  }
  const hasValidSources = numbers => Array.isArray(numbers) && numbers.length > 0 &&
    numbers.every(number => Number.isInteger(number) && number >= 1 && number <= sources.length);
  for (const activity of content.activities) {
    if ((requireActivityMode && activity.activity_mode !== 'conceptual') ||
      (activity.activity_mode !== undefined &&
        !['conceptual', 'simulator'].includes(activity.activity_mode)) ||
      !isText(activity.title) || !isText(activity.purpose) ||
      !isList(activity.instructions, 2, 6) || !isText(activity.expected_evidence) ||
      !hasValidSources(activity.source_numbers)) {
      throw new Error('An AI activity, its mode, or its source citations are invalid.');
    }
  }
  for (const question of content.questions) {
    const normalizedOptions = Array.isArray(question.options)
      ? question.options.map(option => typeof option === 'string'
        ? option.trim().toLocaleLowerCase().replace(/[\W_]+/g, ' ')
        : '')
      : [];
    if (!isText(question.question) || !isList(question.options, 4, 4) ||
      (requireActivityMode && new Set(normalizedOptions).size !== normalizedOptions.length) ||
      !Number.isInteger(question.correct_option) || question.correct_option < 0 ||
      question.correct_option >= question.options.length || !isText(question.explanation) ||
      !hasValidSources(question.source_numbers)) {
      throw new Error('A saved AI quiz question or its source citations are invalid.');
    }
  }
  if (record.quizProgress !== null && record.quizProgress !== undefined &&
    (!Number.isInteger(record.quizProgress.score) || !Number.isInteger(record.quizProgress.total) ||
      !Number.isInteger(record.quizProgress.attempts) || record.quizProgress.score < 0 ||
      record.quizProgress.score > record.quizProgress.total ||
      record.quizProgress.total !== content.questions.length || record.quizProgress.attempts < 1)) {
    throw new Error('Saved AI quiz progress is invalid.');
  }
  return record;
}

function getAiLearningPacks() {
  const raw = localStorage.getItem(aiLearningPacksStorageKey);
  if (raw === null) return [];
  const packs = JSON.parse(raw);
  if (!Array.isArray(packs) || packs.length > 20) {
    throw new Error('The saved AI learning library has an invalid format.');
  }
  packs.forEach(validateAiLearningPack);
  return packs;
}

function appendContentList(parent, headingText, entries, ordered = false) {
  const heading = document.createElement('h4');
  heading.textContent = headingText;
  const list = document.createElement(ordered ? 'ol' : 'ul');
  entries.forEach(entry => {
    const item = document.createElement('li');
    item.textContent = entry;
    list.append(item);
  });
  parent.append(heading, list);
}

function appendSourceNumbers(parent, numbers) {
  const note = document.createElement('small');
  note.className = 'ai-content-sources';
  note.textContent = `Sources: ${numbers.join(', ')}`;
  parent.append(note);
}

function appendAiPackContent(parent, content, sources, showAnswers) {
  if (showAnswers) {
    const reviewNotice = document.createElement('p');
    reviewNotice.className = 'project-safety-note';
    reviewNotice.textContent = 'Automated checks verify format, citation-number validity, source keyword overlap, distinct quiz-option text, and text-only conceptual activity mode. These checks do not prove factual accuracy or that only one answer is correct. Verify every claim and citation against the supplied sources before approval.';
    parent.append(reviewNotice);
    const contentReview = document.createElement('label');
    contentReview.className = 'ai-content-review-check';
    const contentCheckbox = document.createElement('input');
    contentCheckbox.type = 'checkbox';
    contentCheckbox.dataset.aiReviewCheck = 'content';
    const contentLabel = document.createElement('span');
    contentLabel.textContent = 'I checked the lesson claims and citations against the supplied source notes.';
    contentReview.append(contentCheckbox, contentLabel);
    parent.append(contentReview);
  }
  const summary = document.createElement('p');
  summary.textContent = content.summary;
  parent.append(summary);
  appendContentList(parent, 'Learning objectives', content.objectives);
  appendContentList(parent, 'Key concepts', content.key_concepts);
  appendSourceNumbers(parent, content.source_numbers);

  const activityHeading = document.createElement('h4');
  activityHeading.textContent = 'Learning activities';
  parent.append(activityHeading);
  content.activities.forEach((activity, index) => {
    const section = document.createElement('section');
    const title = document.createElement('h4');
    const purpose = document.createElement('p');
    title.textContent = `Activity ${index + 1}: ${activity.title}`;
    purpose.textContent = activity.purpose;
    section.append(title, purpose);
    const mode = document.createElement('p');
    mode.textContent = `Activity mode: ${activity.activity_mode || 'Not specified in this older pack; verify before reuse.'}`;
    section.append(mode);
    appendContentList(section, 'Instructions', activity.instructions, true);
    const evidence = document.createElement('p');
    evidence.textContent = `Expected learning evidence: ${activity.expected_evidence}`;
    section.append(evidence);
    appendSourceNumbers(section, activity.source_numbers);
    if (showAnswers) {
      const activityReview = document.createElement('label');
      activityReview.className = 'ai-content-review-check';
      const activityCheckbox = document.createElement('input');
      activityCheckbox.type = 'checkbox';
      activityCheckbox.dataset.aiReviewCheck = `activity-${index}`;
      const activityLabel = document.createElement('span');
      activityLabel.textContent = 'I confirmed this activity is text-only and conceptual, with no physical electrical work instructions.';
      activityReview.append(activityCheckbox, activityLabel);
      section.append(activityReview);
    }
    parent.append(section);
  });

  if (showAnswers) {
    const quizHeading = document.createElement('h4');
    quizHeading.textContent = 'Quiz answer key for instructor review';
    parent.append(quizHeading);
    content.questions.forEach((question, index) => {
      const section = document.createElement('section');
      const prompt = document.createElement('p');
      prompt.textContent = `${index + 1}. ${question.question}`;
      const choices = question.options.map((option, optionIndex) =>
        optionIndex === question.correct_option ? `Correct: ${option}` : option);
      section.append(prompt);
      appendContentList(section, 'Answer options', choices);
      const explanation = document.createElement('p');
      explanation.textContent = question.explanation;
      section.append(explanation);
      appendSourceNumbers(section, question.source_numbers);
      const questionReview = document.createElement('label');
      questionReview.className = 'ai-content-review-check';
      const questionCheckbox = document.createElement('input');
      questionCheckbox.type = 'checkbox';
      questionCheckbox.dataset.aiReviewCheck = `question-${index}`;
      const questionLabel = document.createElement('span');
      questionLabel.textContent = 'I verified the answer, explanation, citation, and that only one option is correct.';
      questionReview.append(questionCheckbox, questionLabel);
      section.append(questionReview);
      parent.append(section);
    });
  }

  appendContentList(parent, 'Instructor verification notes', content.verification_notes);
  const sourceDetails = document.createElement('details');
  const summaryLabel = document.createElement('summary');
  summaryLabel.textContent = 'Supplied source notes';
  sourceDetails.append(summaryLabel);
  appendContentList(sourceDetails, 'Source notes', sources.map((source, index) =>
    `${index + 1}. ${source}`));
  parent.append(sourceDetails);
}

function renderPublishedAiContent() {
  const container = $('#ai-content-published');
  if (!container) return;
  container.replaceChildren();
  let packs;
  try {
    packs = getAiLearningPacks();
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'diagnosis-result fault';
    message.textContent = error instanceof Error ? error.message : 'Saved learning packs could not be read.';
    container.append(message);
    return;
  }
  if (!packs.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No reviewed learning packs have been added on this device.';
    container.append(empty);
    return;
  }

  packs.forEach(record => {
    const card = document.createElement('article');
    card.className = 'ai-content-pack';
    const heading = document.createElement('div');
    heading.className = 'panel-heading';
    const titleGroup = document.createElement('div');
    const label = document.createElement('p');
    label.className = 'eyebrow';
    label.textContent = `Reviewed by ${record.reviewedBy}`;
    const title = document.createElement('h3');
    title.textContent = record.content.title;
    titleGroup.append(label, title);
    const status = document.createElement('span');
    status.className = 'demo-note';
    status.textContent = 'Instructor reviewed';
    heading.append(titleGroup, status);
    card.append(heading);
    appendAiPackContent(card, record.content, record.sources, false);

    const quiz = document.createElement('form');
    quiz.className = 'ai-content-quiz';
    quiz.dataset.packId = record.id;
    record.content.questions.forEach((question, questionIndex) => {
      const fieldset = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = `${questionIndex + 1}. ${question.question}`;
      fieldset.append(legend);
      question.options.forEach((option, optionIndex) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = `question-${questionIndex}`;
        input.value = String(optionIndex);
        input.required = true;
        const answer = document.createElement('span');
        answer.textContent = option;
        label.append(input, answer);
        fieldset.append(label);
      });
      appendSourceNumbers(fieldset, question.source_numbers);
      if (record.quizProgress) {
        const explanation = document.createElement('p');
        explanation.textContent = `Answer: ${question.options[question.correct_option]}. ${question.explanation}`;
        fieldset.append(explanation);
      }
      quiz.append(fieldset);
    });
    const submit = document.createElement('button');
    submit.className = 'primary-button';
    submit.type = 'submit';
    submit.textContent = 'Check answers';
    const feedback = document.createElement('p');
    feedback.className = 'ai-content-quiz-feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    if (record.quizProgress) {
      feedback.textContent = `Most recent practice score: ${record.quizProgress.score}/${record.quizProgress.total}. This is practice feedback, not a competency assessment.`;
    }
    quiz.append(submit, feedback);
    card.append(quiz);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary-button ai-content-remove';
    remove.dataset.aiRemovePack = record.id;
    remove.dataset.role = 'instructor,administrator';
    remove.textContent = 'Remove reviewed pack from this device';
    card.append(remove);
    container.append(card);
  });
  applyRoleControls();
}

let pendingAiLearningPack = null;

function renderAiLearningPackPreview(record) {
  validateAiLearningPack({
    ...record,
    reviewedAt: new Date().toISOString(),
    reviewedBy: 'Instructor preview',
    quizProgress: null
  }, true);
  $('#ai-content-preview-title').textContent = record.content.title;
  const body = $('#ai-content-preview-body');
  body.replaceChildren();
  appendAiPackContent(body, record.content, record.sources, true);
  $('#ai-content-edit-json').value = JSON.stringify(record.content, null, 2);
  $('#ai-content-approve').disabled = true;
  $('#ai-content-preview').hidden = false;
}

function initAiContentStudio() {
  const form = $('#ai-content-form');
  const status = $('#ai-content-status');
  const preview = $('#ai-content-preview');
  const generate = $('#ai-content-generate');
  const editField = $('#ai-content-edit-field');
  const editButton = $('#ai-content-edit');
  const updateButton = $('#ai-content-update');
  const cancelEditButton = $('#ai-content-cancel-edit');

  function updateApprovalState() {
    const checks = [...preview.querySelectorAll('[data-ai-review-check]')];
    $('#ai-content-approve').disabled = checks.length === 0 || checks.some(check => !check.checked);
  }

  function setEditing(enabled) {
    editField.hidden = !enabled;
    editButton.hidden = enabled;
    updateButton.hidden = !enabled;
    cancelEditButton.hidden = !enabled;
  }

  preview.addEventListener('change', event => {
    if (event.target.matches('[data-ai-review-check]')) updateApprovalState();
  });

  (async () => {
    try {
      const response = await fetch(`${getLocalMlServiceUrl()}/content/status`);
      if (!response.ok) throw new Error(`AI service status check failed (HTTP ${response.status}).`);
      const providerStatus = await response.json();
      if (!providerStatus.configured) {
        status.textContent = 'AI draft generation is not configured on the local service yet. Set AI_API_BASE_URL and AI_MODEL (see README), then restart the ml-service.';
      }
    } catch {
      status.textContent = 'Local AI service status could not be confirmed. Start the ml-service to generate drafts; lessons and quizzes work offline.';
    }
  })();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!canReviewProjects()) {
      status.textContent = 'Choose an instructor or administrator profile to draft teaching materials.';
      return;
    }
    const sourceMaterial = $('#ai-content-sources').value.trim();
    const sources = sourceMaterial.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const includeCourseLibrary = $('#ai-content-course-library').checked;
    if ((!sources.length && !includeCourseLibrary) || sources.length > 8) {
      status.textContent = 'Provide source notes or enable the local course library. Use no more than 8 source notes.';
      return;
    }
    generate.disabled = true;
    pendingAiLearningPack = null;
    preview.hidden = true;
    status.textContent = includeCourseLibrary
      ? 'Searching the local course library and generating a draft…'
      : 'Generating a draft from the supplied source notes…';
    try {
      const response = await fetch(`${getLocalMlServiceUrl()}/generate-content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: $('#ai-content-topic').value.trim(),
          learning_area: $('#ai-content-area').value,
          learner_level: $('#ai-content-level').value,
          source_material: sourceMaterial,
          include_course_library: includeCourseLibrary
        })
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error(`AI service returned an unreadable response (HTTP ${response.status}).`);
      }
      if (!response.ok) {
        throw new Error(typeof result.detail === 'string'
          ? result.detail
          : `AI content generation failed (HTTP ${response.status}).`);
      }
      const returnedSources = result.sources;
      const sourcePrefixMatches = Array.isArray(returnedSources) &&
        JSON.stringify(returnedSources.slice(0, sources.length)) === JSON.stringify(sources);
      if (result.status !== 'instructor_review_required' || !sourcePrefixMatches ||
        returnedSources.length > 8 ||
        (!includeCourseLibrary && returnedSources.length !== sources.length) ||
        (includeCourseLibrary && returnedSources.length <= sources.length)) {
        throw new Error('AI service returned an invalid draft or changed the supplied source notes.');
      }
      pendingAiLearningPack = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        content: result.pack,
        sources: returnedSources,
        reviewedAt: new Date().toISOString(),
        reviewedBy: getProfile().name,
        quizProgress: null
      };
      validateAiLearningPack(pendingAiLearningPack, true);
      renderAiLearningPackPreview(pendingAiLearningPack);
      status.textContent = 'Draft generated. Review the content and citations before approving it.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'AI content generation failed.';
    } finally {
      generate.disabled = false;
    }
  });

  $('#ai-content-approve').addEventListener('click', () => {
    if (!canReviewProjects() || !pendingAiLearningPack) {
      status.textContent = 'Generate a draft and review it before publishing.';
      return;
    }
    if ($('#ai-content-approve').disabled) {
      status.textContent = 'Verify the lesson claims and every quiz answer before approving.';
      return;
    }
    try {
      const packs = getAiLearningPacks();
      if (packs.length >= 20) throw new Error('This device can store up to 20 reviewed learning packs.');
      pendingAiLearningPack.reviewedAt = new Date().toISOString();
      pendingAiLearningPack.reviewedBy = getProfile().name;
      validateAiLearningPack(pendingAiLearningPack, true);
      const updated = [...packs, pendingAiLearningPack];
      localStorage.setItem(aiLearningPacksStorageKey, JSON.stringify(updated));
      pendingAiLearningPack = null;
      preview.hidden = true;
      setEditing(false);
      status.textContent = 'Reviewed learning pack added to the lessons on this device.';
      renderPublishedAiContent();
      showToast('Reviewed learning pack added to the lessons.');
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'The reviewed pack could not be saved.';
    }
  });

  editButton.addEventListener('click', () => {
    if (!pendingAiLearningPack || !canReviewProjects()) return;
    $('#ai-content-edit-json').value = JSON.stringify(pendingAiLearningPack.content, null, 2);
    setEditing(true);
    $('#ai-content-edit-json').focus();
  });

  updateButton.addEventListener('click', () => {
    if (!pendingAiLearningPack || !canReviewProjects()) return;
    try {
      const content = JSON.parse($('#ai-content-edit-json').value);
      const updated = { ...pendingAiLearningPack, content };
      validateAiLearningPack(updated, true);
      pendingAiLearningPack = updated;
      renderAiLearningPackPreview(pendingAiLearningPack);
      setEditing(false);
      status.textContent = 'Your edits are reflected in the preview. Review citations before approving.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Edited content is not valid JSON.';
    }
  });

  cancelEditButton.addEventListener('click', () => {
    if (pendingAiLearningPack) $('#ai-content-edit-json').value = JSON.stringify(pendingAiLearningPack.content, null, 2);
    setEditing(false);
  });

  $('#ai-content-discard').addEventListener('click', () => {
    pendingAiLearningPack = null;
    preview.hidden = true;
    setEditing(false);
    status.textContent = 'Draft discarded; nothing was published.';
  });

  $('#ai-content-published').addEventListener('submit', event => {
    const formElement = event.target.closest('.ai-content-quiz');
    if (!formElement) return;
    event.preventDefault();
    let packs;
    try {
      packs = getAiLearningPacks();
    } catch (error) {
      showToast(`Saved learning packs could not be read: ${error.message}`);
      return;
    }
    const record = packs.find(pack => pack.id === formElement.dataset.packId);
    if (!record) {
      showToast('This learning pack is no longer available.');
      renderPublishedAiContent();
      return;
    }
    const answers = new FormData(formElement);
    const selected = record.content.questions.map((_, index) => answers.get(`question-${index}`));
    if (selected.some(answer => answer === null)) {
      formElement.querySelector('.ai-content-quiz-feedback').textContent = 'Answer every question before checking your work.';
      return;
    }
    const score = record.content.questions.reduce((total, question, index) =>
      total + (Number(selected[index]) === question.correct_option ? 1 : 0), 0);
    record.quizProgress = {
      score,
      total: record.content.questions.length,
      attempts: (record.quizProgress?.attempts || 0) + 1,
      completedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(aiLearningPacksStorageKey, JSON.stringify(packs));
      renderPublishedAiContent();
    } catch (error) {
      showToast(`Quiz result could not be saved: ${error.message}`);
    }
  });

  $('#ai-content-published').addEventListener('click', event => {
    const button = event.target.closest('[data-ai-remove-pack]');
    if (!button) return;
    if (!canReviewProjects()) {
      showToast('Only the instructor workflow can remove reviewed packs.');
      return;
    }
    if (!window.confirm('Remove this reviewed learning pack from this device?')) return;
    try {
      const packs = getAiLearningPacks().filter(pack => pack.id !== button.dataset.aiRemovePack);
      localStorage.setItem(aiLearningPacksStorageKey, JSON.stringify(packs));
      renderPublishedAiContent();
      showToast('Reviewed learning pack removed from this device.');
    } catch (error) {
      showToast(`Learning pack could not be removed: ${error.message}`);
    }
  });
}

function exportReview() {
  let aiLearningPacks;
  try {
    aiLearningPacks = getAiLearningPacks();
  } catch (error) {
    showToast(`Training review could not be exported: ${error.message}`);
    return;
  }
  const review = {
    exportedAt: new Date().toISOString(),
    lessons: getLessonProgress(),
    aiLearningPacks: aiLearningPacks.map(pack => ({
      title: pack.content.title,
      reviewedBy: pack.reviewedBy,
      reviewedAt: pack.reviewedAt,
      quizProgress: pack.quizProgress
    })),
    troubleshootingScore: Number($('#troubleshooting-score').textContent),
    stationDiagnostics: getStationDiagnosticsProgress(),
    electronicsDiagnostics: getElectronicsDiagnosticsProgress(),
    plc: getPlcSnapshot(),
    plcChallenges: getPlcChallengeProgress(),
    plcTroubleshooting: getPlcTroubleshootingProgress(),
    project: $('#project-name')?.value || '',
    circuit: serialiseCircuit()
  };
  const blob = new Blob([JSON.stringify(review, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'dangote-training-review.json';
  link.click();
  URL.revokeObjectURL(link.href);
}

function answerTroubleshooting(event) {
  const option = event.target.closest('.scenario-option');
  if (!option || option.disabled) return;
  const scenario = troubleshootingScenarios[Number(option.dataset.scenario)];
  const correct = Number(option.dataset.answer) === scenario.answer;
  const scenarioId = scenario.id || `scenario-${option.dataset.scenario}`;
  const progress = getTroubleshootingProgress();
  const record = progress[scenarioId] || { attempts: 0, completed: false };
  record.attempts += 1;
  record.lastAnswer = Number(option.dataset.answer);
  if (correct) {
    record.completed = true;
    record.completedAt = new Date().toISOString();
  }
  progress[scenarioId] = record;
  localStorage.setItem(troubleshootingStorageKey, JSON.stringify(progress));
  const card = option.closest('.scenario-card');
  $$('.scenario-option', card).forEach(button => {
    if (correct) button.disabled = true;
    if (Number(button.dataset.answer) === scenario.answer) button.classList.add('correct');
  });
  option.disabled = correct;
  if (!correct) option.classList.add('incorrect');
  $(`#scenario-feedback-${option.dataset.scenario}`).textContent = correct ? 'Correct diagnosis.' : `Review: ${scenario.options[scenario.answer]}.`;
  if (correct) $('#troubleshooting-score').textContent = Number($('#troubleshooting-score').textContent) + 1;
  renderStudentProgressSummary();
}

function answerStationDiagnostic(event) {
  const option = event.target.closest('.scenario-option[data-station-scenario]');
  if (!option || option.disabled) return;
  const scenario = stationDiagnosticScenarios.find(item => item.id === option.dataset.stationScenario);
  if (!scenario) return;
  const selectedAnswer = Number(option.dataset.answer);
  if (!Number.isInteger(selectedAnswer) || selectedAnswer < 0 || selectedAnswer >= scenario.options.length) return;
  const progress = getStationDiagnosticsProgress();
  const record = progress[scenario.id] || { attempts: 0, completed: false };
  record.attempts = (Number(record.attempts) || 0) + 1;
  record.lastAnswer = selectedAnswer;
  if (selectedAnswer === scenario.answer) {
    record.completed = true;
    record.completedAt = new Date().toISOString();
  }
  progress[scenario.id] = record;
  localStorage.setItem(stationDiagnosticsStorageKey, JSON.stringify(progress));
  renderStationDiagnostics();
}

function clonePlcProgram(program) {
  return JSON.parse(JSON.stringify(program));
}

function stopPlcScans() {
  clearInterval(plcScanTimer);
  plcScanTimer = null;
  const button = $('#plc-run');
  if (button) {
    button.innerHTML = '<i class="fa-solid fa-play"></i> Run scans';
    button.className = 'success-button';
  }
}

function savePlcState() {
  localStorage.setItem(plcStorageKey, JSON.stringify(getPlcSnapshot()));
}

function restorePlcState() {
  plcModel = clonePlcProgram(plcPrograms[plcProgramId]);
  try {
    const saved = JSON.parse(localStorage.getItem(plcStorageKey) || 'null');
    if (!saved) return;
    if (!Object.prototype.hasOwnProperty.call(plcPrograms, saved.programId) ||
      !window.DangoteAcademyCore.validatePlcProgram(saved.model).valid) {
      $('#plc-status-text').textContent = 'Saved PLC program is invalid; the default example is loaded.';
      return;
    }
    if (saved.schemaVersion === 1) {
      restorePlcSnapshot(saved);
      return;
    }
    plcProgramId = saved.programId;
    plcModel = saved.model;
    plcInputs = Object.fromEntries(plcInputCatalog.map(input => [
      input.tag, typeof saved.inputs?.[input.tag] === 'boolean' ? saved.inputs[input.tag] : input.initial
    ]));
  } catch {
    $('#plc-status-text').textContent = 'Saved PLC workspace could not be read; the default example is loaded.';
  }
}

function renderPlcInputs() {
  $('#plc-inputs').innerHTML = plcInputCatalog.map(input => {
    const on = plcInputs[input.tag];
    const forced = plcFault !== 'none' && plcFaultTarget === input.tag &&
      (plcFault === 'input-open' || plcFault === 'input-short');
    const effective = forced ? plcFault === 'input-short' : on;
    return `<button type="button" class="plc-io-point ${effective ? 'is-on' : ''}" data-plc-input="${input.tag}" aria-pressed="${on}" aria-label="${escapeHtml(input.tag)} ${escapeHtml(input.label)} ${on ? 'on' : 'off'}${forced ? ', fault forced' : ''}"><code>${input.tag}</code><span>${escapeHtml(input.label)}</span><b>${effective ? 'ON' : 'OFF'}${forced ? ' · FORCED' : ''}</b></button>`;
  }).join('');
}

function renderPlcWatchTable() {
  const container = $('#plc-watch-table');
  const inputs = plcAnalogInputCatalog.map(input => `
    <tr><th scope="row"><code>${input.tag}</code></th><td>${escapeHtml(input.label)}</td>
    <td><input type="range" min="0" max="100" step="1" value="${plcAnalogInputs[input.tag]}" data-plc-analog-input="${input.tag}" aria-label="${escapeHtml(input.label)} from 0 to 100 percent"></td>
    <td><output>${plcAnalogInputs[input.tag]} ${input.unit}</output></td></tr>`).join('');
  container.innerHTML = `<div class="table-scroll"><table><thead><tr><th>Tag</th><th>Point</th><th>Simulated value</th><th>Value</th></tr></thead><tbody>${inputs}<tr><th scope="row"><code>AQ0</code></th><td>Control valve command</td><td><span class="plc-watch-meter"><i style="width:${plcAnalogOutputs.AQ0}%"></i></span></td><td><output>${plcAnalogOutputs.AQ0} %</output></td></tr></tbody></table></div>`;
}

function renderPlcOutputs() {
  const digital = plcOutputCatalog.map(output => {
    const inhibited = plcFault === 'output-inhibit' && plcFaultTarget === output.tag;
    const on = plcOutputs[output.tag] && !inhibited;
    return `<div class="plc-io-point plc-output-point ${on ? 'is-on' : ''}" data-plc-output="${output.tag}"><code>${output.tag}</code><span>${escapeHtml(output.label)}</span><b>${on ? 'ON' : 'OFF'}${inhibited ? ' · INHIBITED' : ''}</b></div>`;
  }).join('');
  const analog = `<div class="plc-io-point plc-output-point ${plcAnalogOutputs.AQ0 > 0 ? 'is-on' : ''}" data-plc-output="AQ0"><code>AQ0</code><span>Control valve command</span><b>${plcAnalogOutputs.AQ0}%</b></div>`;
  $('#plc-outputs').innerHTML = digital + analog;
}

function renderPlcFaultTargets() {
  const select = $('#plc-fault-target');
  const current = select.value;
  const options = plcFault === 'output-inhibit' ? plcOutputCatalog : plcInputCatalog;
  select.innerHTML = options.map(item => `<option value="${item.tag}">${item.tag} · ${escapeHtml(item.label)}</option>`).join('');
  if (options.some(item => item.tag === current)) select.value = current;
  else select.value = options[0].tag;
  plcFaultTarget = select.value;
}

function renderPlcLadder() {
  const timerContacts = plcModel.rungs.filter(rung => rung.timer).map(rung => ({
    tag: `${rung.timer.tag}.DN`, label: `${rung.timer.tag} done`
  }));
  const counterContacts = plcModel.rungs.filter(rung => rung.counter).map(rung => ({
    tag: `${rung.counter.tag}.DN`, label: `${rung.counter.tag} done`
  }));
  const contactTagOptions = [
    ...plcInputCatalog, ...plcOutputCatalog, ...plcAnalogInputCatalog,
    ...timerContacts, ...counterContacts
  ];
  const outputOptions = plcOutputCatalog;
  $('#plc-ladder').innerHTML = plcModel.rungs.map((rung, rungIndex) => {
    const state = plcRungStates[rungIndex];
    const branches = rung.branches.map((branch, branchIndex) => `<div class="plc-branch ${state?.branches[branchIndex] ? 'is-true' : ''}">
      <span class="plc-branch-label">${branchIndex === 0 ? 'Path' : 'OR'}</span>
      <div class="plc-contact-list">${branch.map((contact, contactIndex) => `<label class="plc-contact-editor ${state?.branches[branchIndex] ? 'is-true' : ''}">
        <select data-plc-contact-tag data-rung="${rungIndex}" data-branch="${branchIndex}" data-contact="${contactIndex}" aria-label="Rung ${rungIndex + 1} contact ${contactIndex + 1} tag">${contactTagOptions.map(item => `<option value="${item.tag}" ${contact.tag === item.tag ? 'selected' : ''}>${item.tag}</option>`).join('')}</select>
        <select data-plc-contact-type data-rung="${rungIndex}" data-branch="${branchIndex}" data-contact="${contactIndex}" aria-label="Rung ${rungIndex + 1} contact ${contactIndex + 1} type"><option value="no" ${contact.normallyClosed ? '' : 'selected'}>Normally open</option><option value="nc" ${contact.normallyClosed ? 'selected' : ''}>Normally closed</option></select>
        <span class="plc-analog-compare" ${contact.tag.startsWith('AI') ? '' : 'hidden'}>
          <select data-plc-analog-operator data-rung="${rungIndex}" data-branch="${branchIndex}" data-contact="${contactIndex}" aria-label="Analog compare operator"><option value="gte" ${contact.analogOperator === 'gte' ? 'selected' : ''}>&ge;</option><option value="lte" ${contact.analogOperator === 'lte' ? 'selected' : ''}>&le;</option></select>
          <input type="number" min="0" max="100" step="1" value="${Number.isFinite(contact.threshold) ? contact.threshold : 50}" data-plc-analog-threshold data-rung="${rungIndex}" data-branch="${branchIndex}" data-contact="${contactIndex}" aria-label="Analog compare threshold percent">
        </span>
        <button type="button" class="plc-remove-contact" data-plc-remove-contact data-rung="${rungIndex}" data-branch="${branchIndex}" data-contact="${contactIndex}" aria-label="Remove ${contact.tag} contact">×</button>
      </label>`).join('')}</div>
      <button type="button" class="plc-editor-action" data-plc-add-series data-rung="${rungIndex}" data-branch="${branchIndex}">+ Series</button>
    </div>`).join('');
    const instruction = rung.timer
      ? `<div class="plc-instruction ${state?.instruction?.done ? 'is-true' : ''}"><strong>TON ${rung.timer.tag}</strong><label>Preset scans<input type="number" min="1" max="120" step="1" value="${rung.timer.presetScans}" data-plc-timer-preset data-rung="${rungIndex}" aria-label="Timer preset scans"></label><span>${state?.instruction?.elapsedScans || 0}/${rung.timer.presetScans} scans · ${state?.instruction?.done ? 'DONE' : 'timing'}</span><button type="button" class="plc-editor-action danger" data-plc-remove-instruction data-rung="${rungIndex}">Remove</button></div>`
      : rung.counter
        ? `<div class="plc-instruction ${state?.instruction?.done ? 'is-true' : ''}"><strong>CTU ${rung.counter.tag}</strong><label>Preset<input type="number" min="1" max="999" step="1" value="${rung.counter.preset}" data-plc-counter-preset data-rung="${rungIndex}" aria-label="Counter preset"></label><label>Reset input<select data-plc-counter-reset data-rung="${rungIndex}" aria-label="Counter reset input">${plcInputCatalog.map(input => `<option value="${input.tag}" ${rung.counter.resetTag === input.tag ? 'selected' : ''}>${input.tag}</option>`).join('')}</select></label><span>${state?.instruction?.count || 0}/${rung.counter.preset} · ${state?.instruction?.done ? 'DONE' : 'counting'}</span><button type="button" class="plc-editor-action danger" data-plc-remove-instruction data-rung="${rungIndex}">Remove</button></div>`
        : '';
    const analogOutput = `<div class="plc-analog-output"><label>Analog output<select data-plc-analog-output data-rung="${rungIndex}" aria-label="Rung ${rungIndex + 1} analog output"><option value="" ${rung.analogOutput ? '' : 'selected'}>None</option><option value="AQ0" ${rung.analogOutput?.tag === 'AQ0' ? 'selected' : ''}>AQ0 · valve</option></select></label>${rung.analogOutput ? `<label>Setpoint %<input type="number" min="0" max="100" step="1" value="${rung.analogOutput.value}" data-plc-analog-setpoint data-rung="${rungIndex}" aria-label="Analog output setpoint percentage"></label>` : ''}</div>`;
    return `<div class="plc-rung ${state?.energised ? 'is-true' : ''}">
      <span class="plc-rung-number">Rung ${rungIndex + 1}</span>
      <div class="plc-rail" aria-hidden="true"></div>
      <div class="plc-branches">${branches}</div>
      <div class="plc-coil-editor"><span>Coil</span><select data-plc-coil data-rung="${rungIndex}" aria-label="Rung ${rungIndex + 1} output coil">${outputOptions.map(item => `<option value="${item.tag}" ${rung.coil === item.tag ? 'selected' : ''}>${item.tag} · ${escapeHtml(item.label)}</option>`).join('')}</select><b>${state?.energised ? 'ENERGIZED' : 'DE-ENERGIZED'}</b></div>
      <div class="plc-rail plc-rail-right" aria-hidden="true"></div>
      <div class="plc-rung-actions"><button type="button" class="plc-editor-action" data-plc-add-branch data-rung="${rungIndex}">+ Parallel branch</button><button type="button" class="plc-editor-action" data-plc-add-instruction="timer" data-rung="${rungIndex}" ${rung.timer || rung.counter ? 'disabled' : ''}>+ TON</button><button type="button" class="plc-editor-action" data-plc-add-instruction="counter" data-rung="${rungIndex}" ${rung.timer || rung.counter ? 'disabled' : ''}>+ CTU</button>${instruction}${analogOutput}<button type="button" class="plc-editor-action danger" data-plc-remove-rung data-rung="${rungIndex}">Remove rung</button></div>
    </div>`;
  }).join('');
  $('#plc-add-rung').disabled = plcModel.rungs.length >= 8;
}

function renderPlcExplanation() {
  const container = $('#plc-explanation');
  if (!plcLastExplanations.length) {
    container.innerHTML = '<p class="plot-placeholder">Run a scan to see contact, branch, timer, and counter decisions.</p>';
    return;
  }
  container.innerHTML = plcLastExplanations.map(item => {
    const branches = item.branchResults.map((branch, index) => {
      const contacts = branch.contacts.map(contact => {
        const status = contact.closed ? 'closed' : 'open';
        const test = contact.value === undefined ? '' :
          ` (${contact.value}% ${contact.operator === 'gte' ? '&ge;' : '&le;'} ${contact.threshold}%)`;
        return `${escapeHtml(contact.tag)} ${status}${test}`;
      }).join(' AND ');
      return `Path ${index + 1}: ${contacts} → ${branch.energised ? 'TRUE' : 'FALSE'}`;
    }).join('; ');
    const instruction = item.instruction
      ? ` · ${item.instruction.type} ${item.instruction.tag}: ${item.instruction.elapsedScans !== undefined ? `${item.instruction.elapsedScans}/${item.instruction.presetScans} scans` : `${item.instruction.count}/${item.instruction.preset}`} ${item.instruction.done ? 'DONE' : 'not done'}${item.instruction.reset ? ' · reset' : ''}`
      : '';
    const analogOutput = item.analogOutput
      ? ` · ${item.analogOutput.tag} = ${item.analogOutput.value}%`
      : '';
    return `<p class="plc-explanation-rung"><strong>${escapeHtml(item.coil)} ${item.energised ? 'energized' : 'de-energized'}</strong><span>${branches}${instruction}${analogOutput}</span></p>`;
  }).join('');
}

function renderPlcTrend() {
  const container = $('#plc-trend');
  if (!plcTrendSamples.length) {
    container.innerHTML = '<p class="plot-placeholder">Run one or more scans to plot output states.</p>';
    container.setAttribute('aria-label', 'Output state trend appears after PLC scans.');
    return;
  }
  const samples = plcTrendSamples.slice(-24);
  const colors = ['#1682c4', '#d84f55', '#1f9d70'];
  const width = 640; const height = 170; const left = 38; const right = 16; const top = 12; const bottom = 30;
  const plotWidth = width - left - right; const plotHeight = height - top - bottom;
  const x = index => left + (samples.length < 2 ? plotWidth / 2 : index * plotWidth / (samples.length - 1));
  const series = plcOutputCatalog.map((output, outputIndex) => {
    const y = sample => top + (outputIndex * plotHeight / 3) + (sample.outputs[output.tag] ? 6 : plotHeight / 3 - 6);
    const points = samples.map((sample, index) => `${x(index)},${y(sample)}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${colors[outputIndex]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');
  const grid = [0, 1, 2, 3].map(index => {
    const y = top + index * plotHeight / 3;
    const label = plcOutputCatalog[index]?.tag || '';
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#e5edf1"/>${label ? `<text x="2" y="${y + plotHeight / 6 + 3}" fill="#68778b" font-size="9">${label}</text>` : ''}`;
  }).join('');
  const legend = plcOutputCatalog.map((output, index) => `<span style="--plot-color:${colors[index]}"><i></i>${output.tag}</span>`).join('');
  container.innerHTML = `<svg class="plc-trend-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Digital output states over ${samples.length} PLC scans">${grid}${series}<text x="${left}" y="${height - 5}" fill="#68778b" font-size="10">Scan ${samples[0].scan}</text><text x="${width - right}" y="${height - 5}" text-anchor="end" fill="#68778b" font-size="10">Scan ${samples[samples.length - 1].scan}</text></svg><div class="plot-legend">${legend}</div>`;
  container.setAttribute('aria-label', `Digital output state trend for scans ${samples[0].scan} to ${samples[samples.length - 1].scan}.`);
}

function renderPlcWorkspace() {
  $('#plc-program').value = plcProgramId;
  renderPlcFaultTargets();
  renderPlcInputs();
  renderPlcOutputs();
  renderPlcWatchTable();
  renderPlcLadder();
  renderPlcExplanation();
  renderPlcTrend();
  $('#plc-scan-count').textContent = String(plcScanCount);
  renderPlcChallenges();
  renderPlcTroubleshooting();
}
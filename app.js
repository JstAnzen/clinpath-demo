const SESSION_ID = 'clinpath-' + Math.random().toString(36).substring(2, 9);
const STORAGE_KEY = 'clinpath_ai_progress_v5';
const PATIENT_VARIANTS_KEY = 'clinpath_last_patient_variants';

let selectedSupportLevel = 'Beginner';
let activeGuidedQuestions = [];
let datasetCasesAvailable = false;
let availableCasesByDifficulty = {};
let encounterVersion = 0;

// Views
const setupView = document.getElementById('setupView');
const interviewView = document.getElementById('interviewView');
const reviewView = document.getElementById('reviewView');
const progressView = document.getElementById('progressView');

// Nav & Status
const navPracticeBtn = document.getElementById('navPracticeBtn');
const navProgressBtn = document.getElementById('navProgressBtn');
const brandHomeBtn = document.getElementById('brandHomeBtn');
const aiStatusPill = document.getElementById('aiStatusPill');
const aiStatusDot = document.getElementById('aiStatusDot');
const statusText = document.getElementById('statusText');

// Setup Elements
const supportLevelList = document.getElementById('supportLevelList');
const startConsultationBtn = document.getElementById('startConsultationBtn');

// Interview Elements
const activeDeptBadge = document.getElementById('activeDeptBadge');
const activeCaseTitle = document.getElementById('activeCaseTitle');
const activePatientPersona = document.getElementById('activePatientPersona');
const activeSupportBadge = document.getElementById('activeSupportBadge');
const backToSetupBtn = document.getElementById('backToSetupBtn');

const vBp = document.getElementById('vBp');
const vHr = document.getElementById('vHr');
const vRr = document.getElementById('vRr');
const vTemp = document.getElementById('vTemp');
const vSpo2 = document.getElementById('vSpo2');

const questionsCountBadge = document.getElementById('questionsCountBadge');
const chatMessages = document.getElementById('chatMessages');
const guidedQuestionsBox = document.getElementById('guidedQuestionsBox');
const guidedQuestionsChips = document.getElementById('guidedQuestionsChips');
const hintSupportBox = document.getElementById('hintSupportBox');
const requestHintBtn = document.getElementById('requestHintBtn');
const hintsListContainer = document.getElementById('hintsListContainer');
const advancedNoticeBox = document.getElementById('advancedNoticeBox');

const chatInputForm = document.getElementById('chatInputForm');
const chatQuestionInput = document.getElementById('chatQuestionInput');
const sendQuestionBtn = document.getElementById('sendQuestionBtn');

const observationsInput = document.getElementById('observationsInput');
const differentialsInput = document.getElementById('differentialsInput');
const diagnosisInput = document.getElementById('diagnosisInput');
const submitConsultationBtn = document.getElementById('submitConsultationBtn');
const investigationPanel = document.getElementById('investigationsPanel');
const investigationForm = document.getElementById('investigationForm');
const investigationSelect = document.getElementById('investigationSelect');
const requestInvestigationBtn = document.getElementById('requestInvestigationBtn');
const investigationStatus = document.getElementById('investigationStatus');
const investigationResults = document.getElementById('investigationResults');

window.addEventListener('DOMContentLoaded', async () => {
  localStorage.removeItem('clinpath_learning_record_v2');
  localStorage.removeItem('clinpath_ai_progress_v3');
  localStorage.removeItem('clinpath_ai_progress_v4');
  await checkAiConnection();
  bindEvents();
});

async function checkAiConnection() {
  startConsultationBtn.disabled = true;
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    availableCasesByDifficulty = data.availableCasesByDifficulty || {};
    updateCaseReadiness();
    if (data.online) {
      aiStatusPill.classList.remove('offline');
      aiStatusDot.classList.remove('offline');
      statusText.textContent = `AI Connected · ${data.model} · ${data.availableCaseCount || 0} Cardiology cases`;
    } else {
      aiStatusPill.classList.add('offline');
      aiStatusDot.classList.add('offline');
      statusText.textContent = `AI Disconnected · ${data.availableCaseCount || 0} Cardiology cases · Run Ollama`;
    }
  } catch (err) {
    aiStatusPill.classList.add('offline');
    aiStatusDot.classList.add('offline');
    statusText.textContent = 'AI Disconnected';
    document.getElementById('caseReadinessMessage').textContent = 'Could not check the Cardiology dataset status.';
  }
}

function updateCaseReadiness() {
  const totalAvailable = Object.values(availableCasesByDifficulty).reduce((sum, count) => sum + Number(count || 0), 0);
  const levelCount = Number(availableCasesByDifficulty[selectedSupportLevel]) || 0;
  datasetCasesAvailable = levelCount > 0;
  startConsultationBtn.disabled = !datasetCasesAvailable;
  startConsultationBtn.textContent = datasetCasesAvailable
    ? `📂 Start Cardiology case →`
    : 'No complete cases at this level';
  const message = totalAvailable === 0
    ? `No complete Cardiology cases are available. Check the workbook for missing case, source, or review-status fields.`
    : datasetCasesAvailable
      ? `${levelCount} ${selectedSupportLevel} Cardiology case(s) available. Sessions rotate through these cases before repeating; check each case’s review status before practice.`
      : `No complete ${selectedSupportLevel} Cardiology cases are available. Choose another support level.`;
  document.getElementById('caseReadinessMessage').textContent = message;
}

function showView(viewName) {
  setupView.classList.add('hidden');
  interviewView.classList.add('hidden');
  reviewView.classList.add('hidden');
  progressView.classList.add('hidden');

  navPracticeBtn.classList.remove('active');
  navProgressBtn.classList.remove('active');

  if (viewName === 'setup') {
    setupView.classList.remove('hidden');
    navPracticeBtn.classList.add('active');
  } else if (viewName === 'interview') {
    interviewView.classList.remove('hidden');
    navPracticeBtn.classList.add('active');
  } else if (viewName === 'review') {
    reviewView.classList.remove('hidden');
    navPracticeBtn.classList.add('active');
  } else if (viewName === 'progress') {
    renderProgressDashboard();
    progressView.classList.remove('hidden');
    navProgressBtn.classList.add('active');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bindEvents() {
  navPracticeBtn.addEventListener('click', () => showView('setup'));
  brandHomeBtn.addEventListener('click', () => showView('setup'));
  navProgressBtn.addEventListener('click', () => showView('progress'));
  document.getElementById('backToPracticeBtn').addEventListener('click', () => showView('setup'));
  document.getElementById('continuePracticeCard').addEventListener('click', () => showView('setup'));
  backToSetupBtn.addEventListener('click', () => showView('setup'));

  supportLevelList.querySelectorAll('.radio-card').forEach(card => {
    card.addEventListener('click', () => {
      selectedSupportLevel = card.dataset.level;
      supportLevelList.querySelectorAll('.radio-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      card.querySelector('input').checked = true;
      updateCaseReadiness();
    });
  });

  startConsultationBtn.addEventListener('click', async () => {
    startConsultationBtn.disabled = true;
    startConsultationBtn.textContent = '⏳ Loading the Cardiology case...';

    try {
      let previousVariants = {};
      try {
        previousVariants = JSON.parse(localStorage.getItem(PATIENT_VARIANTS_KEY)) || {};
      } catch {
        // The server also rotates variants when browser storage is unavailable.
      }
      const res = await fetch('/api/start-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: SESSION_ID,
          supportLevel: selectedSupportLevel,
          previousVariants
        })
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Failed to generate AI case.');
        return;
      }
      await checkAiConnection();
      launchInterviewWorkspace(data);
      const { caseId, variantId } = data.caseData.datasetMetadata || {};
      if (variantId) {
        try {
          localStorage.setItem(PATIENT_VARIANTS_KEY, JSON.stringify({ ...previousVariants, [caseId]: variantId }));
        } catch {
          // The current interview can continue without saving the variant.
        }
      }
    } catch (err) {
      alert('Could not reach local server. Ensure node server.js and Ollama are running.');
    } finally {
      startConsultationBtn.disabled = !datasetCasesAvailable;
      startConsultationBtn.textContent = datasetCasesAvailable
        ? `📂 Start Cardiology case →`
        : 'No complete cases at this level';
    }
  });

  chatInputForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = chatQuestionInput.value.trim();
    if (!q) return;
    chatQuestionInput.value = '';
    await sendQuestionToPatient(q, false);
  });

  requestHintBtn.addEventListener('click', async () => {
    requestHintBtn.disabled = true;
    try {
      const res = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: SESSION_ID })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No hints remaining.');
        return;
      }
      appendAgentStep(data.agent);
      const note = document.createElement('div');
      note.className = 'hint-note';
      note.textContent = `Clue ${data.hintsUsed}: ${data.hint}`;
      hintsListContainer.appendChild(note);

      const left = data.maxHints - data.hintsUsed;
      requestHintBtn.textContent = left > 0 ? `Request a hint (${left} left)` : 'All 5 hints used';
      requestHintBtn.disabled = left <= 0;
    } catch (err) {
      requestHintBtn.disabled = false;
    }
  });

  submitConsultationBtn.addEventListener('click', submitAndEvaluate);
  investigationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const investigation = investigationSelect.value;
    const version = encounterVersion;
    investigationSelect.disabled = true;
    requestInvestigationBtn.disabled = true;
    investigationStatus.textContent = '';

    try {
      const res = await fetch('/api/investigations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: SESSION_ID, investigation })
      });
      const data = await res.json();
      if (version !== encounterVersion) return;
      if (!res.ok) {
        investigationStatus.textContent = data.error || 'Could not request the result.';
        return;
      }

      const group = document.createElement('div');
      const label = document.createElement('dt');
      const result = document.createElement('dd');
      label.textContent = data.label;
      result.textContent = data.result || 'No result is documented for this case.';
      group.append(label, result);
      investigationResults.append(group);
      investigationSelect.selectedOptions[0].disabled = true;
      investigationSelect.selectedIndex = 0;
    } catch {
      if (version === encounterVersion) investigationStatus.textContent = 'Could not request the result. Try again.';
    } finally {
      if (version === encounterVersion) {
        investigationSelect.disabled = false;
        requestInvestigationBtn.disabled = !Array.from(investigationSelect.options).some(option => !option.disabled);
      }
    }
  });

  document.getElementById('reviewNewCaseBtn').addEventListener('click', () => showView('setup'));
  document.getElementById('reviewToProgressBtn').addEventListener('click', () => showView('progress'));

  document.getElementById('clearProgressBtn').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    renderProgressDashboard();
    showView('setup');
  });
}

function launchInterviewWorkspace(data) {
  const c = data.caseData;
  encounterVersion += 1;
  const investigationOptions = c.investigationOptions || [];
  const placeholder = new Option('Select an investigation', '', true, true);
  placeholder.disabled = true;
  investigationSelect.replaceChildren(placeholder, ...investigationOptions.map(({ id, label }) => new Option(label, id)));
  investigationSelect.disabled = false;
  investigationResults.replaceChildren();
  investigationStatus.textContent = '';
  investigationPanel.classList.toggle('hidden', investigationOptions.length === 0);
  requestInvestigationBtn.disabled = investigationOptions.length === 0;
  questionsCountBadge.textContent = '0 valid questions · 0/30 turns';

  activeDeptBadge.textContent = c.departmentTag;
  activeCaseTitle.textContent = c.title;
  activePatientPersona.textContent = c.patient;
  const datasetNotice = document.getElementById('activeDatasetNotice');
  const metadata = c.datasetMetadata || {};
  const reviewStatus = metadata.reviewStatus || 'Review status unavailable';
  datasetNotice.textContent = [
    metadata.caseId ? `Case ${metadata.caseId}` : '',
    metadata.variantId ? `Patient variant ${metadata.variantId}` : '',
    /^approved$/i.test(reviewStatus) ? `Review status: ${reviewStatus}` : `PROTOTYPE DRAFT · Educator approval not recorded · ${reviewStatus}`
  ].filter(Boolean).join(' · ');

  const levelLabels = {
    Beginner: 'Beginner · Guided learning',
    Intermediate: 'Intermediate · Hint based',
    Advanced: 'Advanced · Independent reasoning'
  };
  activeSupportBadge.textContent = levelLabels[data.supportLevel] || data.supportLevel;

  vBp.textContent = c.vitals.bp;
  vHr.textContent = c.vitals.hr;
  vRr.textContent = c.vitals.rr;
  vTemp.textContent = c.vitals.temp;
  vSpo2.textContent = c.vitals.spo2;

  chatMessages.innerHTML = '';
  hintsListContainer.innerHTML = '';
  observationsInput.value = '';
  differentialsInput.value = '';
  diagnosisInput.value = '';

  appendChatBubble('patient', c.opening);

  guidedQuestionsBox.classList.add('hidden');
  hintSupportBox.classList.add('hidden');
  advancedNoticeBox.classList.add('hidden');

  if (data.supportLevel === 'Beginner') {
    activeGuidedQuestions = [...(c.guidedQuestions || [])];
    guidedQuestionsBox.classList.remove('hidden');
    renderGuidedQuestionChips();
  } else if (data.supportLevel === 'Intermediate') {
    hintSupportBox.classList.remove('hidden');
    requestHintBtn.disabled = false;
    requestHintBtn.textContent = 'Request a hint (5 left)';
  } else {
    advancedNoticeBox.classList.remove('hidden');
  }

  showView('interview');
}

function renderGuidedQuestionChips() {
  guidedQuestionsChips.innerHTML = '';
  if (activeGuidedQuestions.length === 0) {
    guidedQuestionsChips.innerHTML = '<span class="muted-small">All starter guided questions used. Now type your own clinical follow-up questions below to earn up to 5/5 History Taking credit!</span>';
    return;
  }

  activeGuidedQuestions.forEach((qText, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'guided-chip-btn';
    btn.textContent = `→ "${qText}"`;
    btn.addEventListener('click', async () => {
      activeGuidedQuestions.splice(index, 1);
      renderGuidedQuestionChips();
      await sendQuestionToPatient(qText, true);
    });
    guidedQuestionsChips.appendChild(btn);
  });
}

// Always uses the normal chat-bubble style (no red error styling)
function appendChatBubble(role, text) {
  const div = document.createElement('div');
  div.className = `chat-bubble ${role}`;
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendAgentStep(agent) {
  if (!agent) return;
  const labels = {
    answer_patient: 'Answered using selected case facts',
    ask_clarifying_question: 'Asked you to clarify',
    offer_optional_hint: 'Offered a hint',
    prompt_summary: 'Prompted a findings summary',
    request_provisional_assessment: 'Requested your provisional assessment',
    end_interview: 'Ready for your assessment',
    safety_redirect: 'Safety redirect'
  };
  const note = document.createElement('div');
  note.className = 'agent-step-note';
  note.textContent = `Tutor action · ${labels[agent.action] || agent.action} (${agent.step || 1}/${agent.maxSteps || 3} step${(agent.maxSteps || 3) === 1 ? '' : 's'}): ${agent.reason || 'Selected the next bounded action.'}`;
  chatMessages.appendChild(note);
}

async function sendQuestionToPatient(questionText, isGuided) {
  appendChatBubble('doctor', questionText);

  sendQuestionBtn.disabled = true;
  sendQuestionBtn.textContent = 'MedGemma thinking...';

  try {
    const res = await fetch('/api/patient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: SESSION_ID,
        message: questionText,
        isGuidedQuestion: isGuided
      })
    });
    const data = await res.json();
    if (!res.ok) {
      appendChatBubble('patient', data.error || 'Error communicating with local AI.');
      return;
    }

    appendAgentStep(data.agent);
    appendChatBubble(data.replyRole || 'patient', data.reply);
    questionsCountBadge.textContent = `${data.validQuestionsCount || 0} valid question(s) · ${data.learnerTurnCount || 0}/30 turns`;
  } catch (err) {
    appendChatBubble('patient', 'Connection error with local MedGemma.');
  } finally {
    sendQuestionBtn.disabled = false;
    sendQuestionBtn.textContent = 'Ask patient';
    chatQuestionInput.focus();
  }
}

async function submitAndEvaluate() {
  submitConsultationBtn.disabled = true;
  submitConsultationBtn.textContent = '⏳ MedGemma is generating your Consultation Review...';

  try {
    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: SESSION_ID,
        observations: observationsInput.value,
        differentials: differentialsInput.value,
        diagnosis: diagnosisInput.value
      })
    });
    const report = await res.json();
    if (!res.ok) {
      alert(report.error || 'Evaluation failed.');
      return;
    }
    saveEncounterToProgress(report);
    renderConsultationReview(report);
    showView('review');
  } catch {
    alert('Could not receive the consultation review. Your notes are still here. Try submitting again.');
  } finally {
    submitConsultationBtn.disabled = false;
    submitConsultationBtn.textContent = 'Complete consultation & generate MedGemma review';
  }
}

function safeScoreNumber(v) {
  if (v && typeof v === 'object') {
    return safeScoreNumber(v.score ?? v.val ?? v.value);
  }
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function averageScore(records, key) {
  const values = records.map(record => safeScoreNumber(record.scores?.[key])).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function renderConsultationReview(r) {
  document.getElementById('reviewSupportSummaryPill').textContent =
    `${r.supportLevel} · ${r.supportActionsUsed} support action(s)`;

  const vbox = document.getElementById('verificationBox');
  const vpill = document.getElementById('verificationStatusPill');

  if (r.diagnosisCorrect) {
    vbox.classList.add('correct');
    vpill.classList.add('correct');
    vpill.textContent = 'VERIFIED DIAGNOSTIC FORMULATION';
  } else {
    vbox.classList.remove('correct');
    vpill.classList.remove('correct');
    vpill.textContent = 'INCORRECT DIAGNOSTIC FORMULATION';
  }

  document.getElementById('reviewDefinitiveDiagnosis').textContent =
    `Definitive Diagnosis: ${r.definitiveDiagnosis}`;
  document.getElementById('reviewSubmittedImpression').textContent = r.submittedImpression;
  document.getElementById('reviewClinicalSituation').textContent = r.clinicalSituation;

  const source = r.datasetMetadata || {};
  const sourceNode = document.getElementById('reviewCaseSource');
  sourceNode.replaceChildren();
  if (source.sourceTitle) sourceNode.append(document.createTextNode(source.sourceTitle));
  if (source.sourceUrl && /^https:\/\//i.test(source.sourceUrl)) {
    const link = document.createElement('a');
    link.href = source.sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open source';
    sourceNode.append(document.createTextNode(source.sourceTitle ? ' · ' : ''), link);
  }
  sourceNode.append(document.createTextNode(source.sourceDate
    ? ` · Source date: ${source.sourceDate}`
    : ' · Source date not provided; flagged for follow-up'));
  const statusLabel = source.reviewStatus || 'Review status unavailable';
  document.getElementById('reviewCaseStatus').textContent = [
    source.caseId ? `Case ${source.caseId}` : '',
    source.variantId ? `Patient variant ${source.variantId}` : '',
    /^approved$/i.test(statusLabel) ? `Review status: ${statusLabel}` : `UNREVIEWED PROTOTYPE CASE · ${statusLabel}`,
    source.reviewer ? `Reviewer: ${source.reviewer}${source.reviewerQualification ? ` (${source.reviewerQualification})` : ''}` : ''
  ].filter(Boolean).join(' · ');

  const anchorsList = document.getElementById('reviewAnchorsList');
  anchorsList.innerHTML = '';
  r.anchors.forEach(a => {
    const li = document.createElement('li');
    li.textContent = a;
    anchorsList.appendChild(li);
  });

  const ruleOutsList = document.getElementById('reviewRuleOutsList');
  ruleOutsList.innerHTML = '';
  r.ruleOuts.forEach(ro => {
    const li = document.createElement('li');
    const strong = document.createElement('strong');
    strong.textContent = `${ro.name}: `;
    li.append(strong, document.createTextNode(ro.reason));
    ruleOutsList.appendChild(li);
  });

  const areaDefs = [
    ['historyStructureCoverage', 'History structure and coverage'],
    ['followUpImportantClues', 'Follow-up on important clues'],
    ['positiveNegativeFindings', 'Relevant positive and negative findings'],
    ['clinicalReasoningEvidence', 'Clinical reasoning and use of evidence'],
    ['plausibleAlternatives', 'Plausible alternatives'],
    ['communication', 'Clear, respectful communication'],
    ['independenceAndHints', 'Independence and hint use']
  ];
  const areas = r.rubricAreas || {};
  const pillsRow = document.getElementById('competencyPillsRow');
  pillsRow.innerHTML = areaDefs
    .map(([key, label]) => {
      const score = areas[key]?.score;
      const shown = Number.isInteger(score) ? `${score}/4` : 'Not enough evidence';
      return `<div class="comp-pill"><strong>${shown}</strong> ${label}</div>`;
    })
    .join('');

  const rubricGrid = document.getElementById('rubricFeedbackGrid');
  rubricGrid.replaceChildren();
  for (const [key, label] of areaDefs) {
    const area = areas[key] || {};
    const card = document.createElement('article');
    card.className = 'rubric-area-card';
    const heading = document.createElement('h3');
    const score = document.createElement('span');
    score.textContent = Number.isInteger(area.score) ? `${area.score}/4` : 'Not enough evidence';
    heading.textContent = `${label} · ${score.textContent}`;
    card.appendChild(heading);
    const fields = [
      ['What you did well', area.whatWentWell],
      ['What was missed', area.missed],
      ['Interview example', area.exampleFromInterview],
      ['Next-case suggestion', area.actionableSuggestion]
    ];
    fields.forEach(([fieldLabel, value]) => {
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = `${fieldLabel}: `;
      p.append(strong, document.createTextNode(value || 'Not enough evidence in this session.'));
      card.appendChild(p);
    });
    rubricGrid.appendChild(card);
  }

  document.getElementById('fbWhatWell').textContent = r.whatYouDidWell;
  document.getElementById('fbWhatMissed').textContent = r.whatYouMissed;
  document.getElementById('fbQuestionsCouldAsk').textContent = r.questionsCouldHaveAsked;
  document.getElementById('fbReasoningReview').textContent = r.clinicalReasoningReview;
  document.getElementById('fbDifferentialReview').textContent = r.differentialReview;
  document.getElementById('fbLearningGoals').textContent = r.learningGoals;
  document.getElementById('fbSummaryText').textContent = r.summaryText;
  document.getElementById('fbSuggestedNext').textContent = r.suggestedNextStep;
}

// ============================================================================
// PROGRESS RECORD (0 TO 5 SCALE, ZERO NEGATIVE MARKS)
// ============================================================================
function getStoredProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return [];
}

function saveEncounterToProgress(report) {
  const s = report.scores || {};
  const records = getStoredProgress();
  records.push({
    supportLevel: report.supportLevel,
    supportActionsUsed: report.supportActionsUsed,
    scores: {
      historyTaking: safeScoreNumber(s.historyTaking),
      observation: safeScoreNumber(s.observation),
      clinicalReasoning: safeScoreNumber(s.clinicalReasoning),
      differentialDiagnoses: safeScoreNumber(s.differentialDiagnoses),
      finalConclusion: safeScoreNumber(s.finalConclusion),
      communication: safeScoreNumber(s.communication),
      independentApplication: safeScoreNumber(s.independentApplication)
    }
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function renderProgressDashboard() {
  const records = getStoredProgress();
  const totalCases = records.length;
  const advRecords = records.filter(r => r.supportLevel === 'Advanced');

  document.getElementById('kpiCasesCompleted').textContent = totalCases;
  document.getElementById('kpiAdvancedCases').textContent = advRecords.length;

  if (advRecords.length > 0) {
    const avgInd = averageScore(advRecords, 'independentApplication');
    document.getElementById('kpiIndependenceIndex').textContent = avgInd === null ? 'Not enough evidence' : `${avgInd.toFixed(1)} / 5`;
    document.getElementById('advancedTrajectoryBox').textContent = avgInd === null
      ? `Completed ${advRecords.length} Advanced session(s), but there is not enough evidence to average independence scores.`
      : `Completed ${advRecords.length} Advanced session(s) with an average independent reasoning indicator of ${avgInd.toFixed(1)} / 5.`;
  } else {
    document.getElementById('kpiIndependenceIndex').textContent = '—';
    document.getElementById('advancedTrajectoryBox').textContent =
      'Complete cases in Advanced mode to populate your independent reasoning trajectory.';
  }

  const levels = [
    { key: 'Beginner', sub: 'Guided suggestions' },
    { key: 'Intermediate', sub: 'Optional clues' },
    { key: 'Advanced', sub: 'Independent practice' }
  ];

  const levelGrid = document.getElementById('levelBreakdownGrid');
  levelGrid.innerHTML = levels
    .map(lvl => {
      const subset = records.filter(r => r.supportLevel === lvl.key);
      const count = subset.length;
      if (count === 0) {
        return `
          <div class="kpi-card">
            <div class="radio-title">${lvl.key}</div>
            <div class="kpi-sub">${lvl.sub}</div>
            <div style="margin-top:8px;font-size:0.9rem;"><strong>0</strong> encounter(s)</div>
            <div style="font-size:0.9rem;"><strong>No data</strong> reasoning score</div>
            <div class="kpi-sub">Average clues: <strong>—</strong></div>
          </div>
        `;
      }
      const avgReason = averageScore(subset, 'clinicalReasoning');
      const avgClues = (
        subset.reduce((a, b) => a + (b.supportActionsUsed || 0), 0) / count
      ).toFixed(1);
      return `
        <div class="kpi-card">
          <div class="radio-title">${lvl.key}</div>
          <div class="kpi-sub">${lvl.sub}</div>
          <div style="margin-top:8px;font-size:0.9rem;"><strong>${count}</strong> encounter(s)</div>
          <div style="font-size:0.9rem;"><strong>${avgReason === null ? 'Not enough evidence' : `${avgReason.toFixed(1)} / 5`}</strong> reasoning score</div>
          <div class="kpi-sub">Average clues: <strong>${avgClues}</strong></div>
        </div>
      `;
    })
    .join('');

  const skillKeys = [
    { key: 'historyTaking', label: 'History taking' },
    { key: 'observation', label: 'Observation' },
    { key: 'clinicalReasoning', label: 'Clinical reasoning' },
    { key: 'differentialDiagnoses', label: 'Differential diagnoses' },
    { key: 'finalConclusion', label: 'Final conclusion' },
    { key: 'communication', label: 'Communication' },
    { key: 'independentApplication', label: 'Independent application' }
  ];

  const skillsContainer = document.getElementById('skillsBarsContainer');
  skillsContainer.innerHTML = skillKeys
    .map(sk => {
      if (totalCases === 0) {
        return `
          <div class="skill-row">
            <div class="skill-name">${sk.label}</div>
            <div class="skill-bar-track">
              <div class="skill-bar-fill" style="width: 0%"></div>
            </div>
            <div class="skill-meta">0.0 / 5 · No sessions recorded yet.</div>
          </div>
        `;
      }
      const avg = averageScore(records, sk.key);
      if (avg === null) {
        return `
          <div class="skill-row">
            <div class="skill-name">${sk.label}</div>
            <div class="skill-bar-track"><div class="skill-bar-fill" style="width: 0%"></div></div>
            <div class="skill-meta">Not enough evidence to show an average.</div>
          </div>
        `;
      }
      const pct = Math.min(100, Math.round((avg / 5) * 100));
      const statusLabel =
        avg >= 3.2 ? 'Developing competency.' : 'Priority focus area for further practice.';
      return `
        <div class="skill-row">
          <div class="skill-name">${sk.label}</div>
          <div class="skill-bar-track">
            <div class="skill-bar-fill" style="width: ${pct}%"></div>
          </div>
          <div class="skill-meta">${avg.toFixed(1)} / 5 · ${statusLabel}</div>
        </div>
      `;
    })
    .join('');
}

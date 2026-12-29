const STORAGE_KEY = 'clinpath_ai_progress_v6';
const PATIENT_VARIANTS_KEY = 'clinpath_last_patient_variants';
const AI_CONFIG_KEY = 'clinpath_ai_provider_v1';
const CUSTOM_CASES_KEY = 'clinpath_custom_cases_v1';
const THEME_STORAGE_KEY = 'clinpath_theme_v1';
const RUBRIC_SCALE_MAX = 4;
const STANDARD_DURATION_MS = 30 * 60 * 1000;
const STANDARD_MAX_TURNS = 30;

function createSessionId() {
  return 'clinpath-' + Math.random().toString(36).substring(2, 11);
}

let activeSessionId = createSessionId();
let selectedSupportLevel = 'Beginner';
let selectedTimeMode = 'standard';
let activeSessionDurationMs = STANDARD_DURATION_MS;
let activeSessionMaxTurns = STANDARD_MAX_TURNS;
let activeEscalated = false;
let activeGuidedQuestions = [];
let datasetCasesAvailable = false;
let aiOnline = false;
let availableCasesByDifficulty = {};
let encounterVersion = 0;
let interviewEnded = false;
let sessionStartedAt = 0;
let sessionTimerId = null;
let allRubricExpanded = false;
let currentTurnCount = 0;
let differentialRevisions = [];
let activeAiConfig = loadSavedAiConfig();
let serverMeta = { serverGeminiConfigured: false, serverGeminiModel: 'gemini-4-hydrogen', ollamaBaseUrl: 'http://localhost:11434', localModels: [] };
let modalSelectedProvider = 'server_gemini';
let deferredInstallPrompt = null;

function loadSavedAiConfig() {
  try {
    const parsed = JSON.parse(localStorage.getItem(AI_CONFIG_KEY));
    if (parsed && typeof parsed === 'object' && parsed.provider) {
      return {
        provider: parsed.provider,
        model: parsed.model || '',
        baseUrl: parsed.baseUrl || '',
        apiKey: parsed.apiKey || ''
      };
    }
  } catch {}
  return { provider: 'auto', model: '', baseUrl: '', apiKey: '' };
}

function saveAiConfig(cfg) {
  activeAiConfig = {
    provider: cfg.provider || 'auto',
    model: cfg.model || '',
    baseUrl: cfg.baseUrl || '',
    apiKey: cfg.apiKey || ''
  };
  try {
    if (activeAiConfig.provider === 'auto') {
      localStorage.removeItem(AI_CONFIG_KEY);
    } else {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(activeAiConfig));
    }
  } catch {}
}

// Views
const setupView = document.getElementById('setupView');
const interviewView = document.getElementById('interviewView');
const reviewView = document.getElementById('reviewView');
const progressView = document.getElementById('progressView');

// Nav & Status
const navPracticeBtn = document.getElementById('navPracticeBtn');
const navProgressBtn = document.getElementById('navProgressBtn');
const aiStatusPill = document.getElementById('aiStatusPill');
const themeToggleBtn = document.getElementById('themeToggleBtn');
let isThemeAnimating = false;
const aiStatusDot = document.getElementById('aiStatusDot');
const statusText = document.getElementById('statusText');

// Setup Elements
const setupNoticeBanner = document.getElementById('setupNoticeBanner');
const supportLevelList = document.getElementById('supportLevelList');
const startConsultationBtn = document.getElementById('startConsultationBtn');
const startBtnLabel = document.getElementById('startBtnLabel');

// Interview Elements
const activeDeptBadge = document.getElementById('activeDeptBadge');
const activeCaseTitle = document.getElementById('activeCaseTitle');
const activePatientPersona = document.getElementById('activePatientPersona');
const activeSupportBadge = document.getElementById('activeSupportBadge');
const sessionTimerBadge = document.getElementById('sessionTimerBadge');
const sessionTimerText = document.getElementById('sessionTimerText');
const backToSetupBtn = document.getElementById('backToSetupBtn');
const escalateBtn = document.getElementById('escalateBtn');
const activePaceBadge = document.getElementById('activePaceBadge');
const liveVitalsBadge = document.getElementById('liveVitalsBadge');
const telemetryBar = document.getElementById('telemetryBar');
const timeModeToggle = document.getElementById('timeModeToggle');
const openCustomCaseBtn = document.getElementById('openCustomCaseBtn');
const savedCustomCasesWrap = document.getElementById('savedCustomCasesWrap');
const savedCustomCasesList = document.getElementById('savedCustomCasesList');
const customCaseModalBackdrop = document.getElementById('customCaseModalBackdrop');
const closeCustomCaseModalBtn = document.getElementById('closeCustomCaseModalBtn');
const cancelCustomCaseBtn = document.getElementById('cancelCustomCaseBtn');
const customCaseForm = document.getElementById('customCaseForm');
const saveCustomCaseBtn = document.getElementById('saveCustomCaseBtn');
const customCaseFeedback = document.getElementById('customCaseFeedback');
const confirmModalBackdrop = document.getElementById('confirmModalBackdrop');
const confirmModalKicker = document.getElementById('confirmModalKicker');
const confirmModalTitle = document.getElementById('confirmModalTitle');
const confirmModalMessage = document.getElementById('confirmModalMessage');
const closeConfirmModalBtn = document.getElementById('closeConfirmModalBtn');
const confirmModalCancelBtn = document.getElementById('confirmModalCancelBtn');
const confirmModalOkBtn = document.getElementById('confirmModalOkBtn');
let confirmModalResolver = null;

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
const logDifferentialBtn = document.getElementById('logDifferentialBtn');
const differentialRevisionsList = document.getElementById('differentialRevisionsList');
const diagnosisInput = document.getElementById('diagnosisInput');
const evaluationStatusMessage = document.getElementById('evaluationStatusMessage');
const submitConsultationBtn = document.getElementById('submitConsultationBtn');
const investigationPanel = document.getElementById('investigationsPanel');
const investigationForm = document.getElementById('investigationForm');
const investigationSelect = document.getElementById('investigationSelect');
const requestInvestigationBtn = document.getElementById('requestInvestigationBtn');
const investigationStatus = document.getElementById('investigationStatus');
const investigationResults = document.getElementById('investigationResults');
const toggleAllRubricBtn = document.getElementById('toggleAllRubricBtn');
const installAppBtn = document.getElementById('installAppBtn');

// AI Engine Modal Elements
const aiModalBackdrop = document.getElementById('aiModalBackdrop');
const closeAiModalBtn = document.getElementById('closeAiModalBtn');
const advancedLocalDetails = document.getElementById('advancedLocalDetails');
const aiConfigFields = document.getElementById('aiConfigFields');
const byokServiceGroup = document.getElementById('byokServiceGroup');
const byokServiceSelect = document.getElementById('byokServiceSelect');
const serverGeminiBadge = document.getElementById('serverGeminiBadge');
const aiPresetsRow = document.getElementById('aiPresetsRow');
const aiBaseUrlGroup = document.getElementById('aiBaseUrlGroup');
const aiBaseUrlInput = document.getElementById('aiBaseUrlInput');
const scanModelsBtn = document.getElementById('scanModelsBtn');
const aiApiKeyGroup = document.getElementById('aiApiKeyGroup');
const aiApiKeyInput = document.getElementById('aiApiKeyInput');
const aiApiKeyOptional = document.getElementById('aiApiKeyOptional');
const aiModelSelectGroup = document.getElementById('aiModelSelectGroup');
const aiModelSelect = document.getElementById('aiModelSelect');
const aiModelInputGroup = document.getElementById('aiModelInputGroup');
const aiModelInput = document.getElementById('aiModelInput');
const aiRemoteLocalHint = document.getElementById('aiRemoteLocalHint');
const aiModalFeedback = document.getElementById('aiModalFeedback');
const resetAiAutoBtn = document.getElementById('resetAiAutoBtn');
const cancelAiModalBtn = document.getElementById('cancelAiModalBtn');
const saveAiConfigBtn = document.getElementById('saveAiConfigBtn');

const BYOK_SERVICES = {
  gemini: {
    label: 'Gemini',
    provider: 'custom_gemini',
    baseUrl: '',
    defaultModel: 'gemini-4-hydrogen',
    placeholder: 'gemini-4-hydrogen'
  },
  openai: {
    label: 'ChatGPT',
    provider: 'openai_compat',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'gpt-4o-mini, gpt-4.1-mini...'
  },
  anthropic: {
    label: 'Claude',
    provider: 'anthropic',
    baseUrl: '',
    defaultModel: 'claude-sonnet-4-5',
    placeholder: 'claude-sonnet-4-5, claude-haiku-4-5...'
  },
  grok: {
    label: 'Grok',
    provider: 'openai_compat',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    placeholder: 'grok-3-mini, grok-3...'
  },
  deepseek: {
    label: 'DeepSeek',
    provider: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    placeholder: 'deepseek-chat, deepseek-reasoner...'
  }
};

function detectByokServiceFromConfig(cfg) {
  if (!cfg) return null;
  if (cfg.provider === 'custom_gemini') return 'gemini';
  if (cfg.provider === 'anthropic') return 'anthropic';
  if (cfg.provider === 'openai_compat') {
    const url = (cfg.baseUrl || '').toLowerCase();
    if (url.includes('api.openai.com')) return 'openai';
    if (url.includes('api.x.ai')) return 'grok';
    if (url.includes('api.deepseek.com')) return 'deepseek';
  }
  return null;
}

// Internet Connectivity Banner
const connectivityBanner = document.getElementById('connectivityBanner');
const connectivityText = document.getElementById('connectivityText');
const bannerSwitchLocalBtn = document.getElementById('bannerSwitchLocalBtn');
const bannerRetryConnBtn = document.getElementById('bannerRetryConnBtn');

const INTERNET_RETRY_MSG = 'Internet connection issue detected. Switch to Local AI in the top-right AI menu or retry once your internet connection arrives.';

function showConnectivityIssue(customMessage) {
  if (connectivityText) connectivityText.textContent = customMessage || INTERNET_RETRY_MSG;
  if (connectivityBanner) connectivityBanner.classList.remove('hidden');
}

function clearConnectivityIssue() {
  if (connectivityBanner) connectivityBanner.classList.add('hidden');
}

function isUsingCloudProvider() {
  if (activeAiConfig.provider === 'server_gemini' || activeAiConfig.provider === 'custom_gemini' || activeAiConfig.provider === 'anthropic') return true;
  if (activeAiConfig.provider === 'auto') return Boolean(serverMeta.serverGeminiConfigured);
  if (activeAiConfig.baseUrl) {
    return !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(activeAiConfig.baseUrl.toLowerCase());
  }
  return false;
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installAppBtn) installAppBtn.classList.remove('hidden');
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (installAppBtn) installAppBtn.classList.add('hidden');
});

window.addEventListener('offline', () => {
  showConnectivityIssue('Your device appears to be offline. Rely on Local AI or retry once your internet connection arrives.');
});

window.addEventListener('online', () => {
  clearConnectivityIssue();
  checkAiConnection();
});

window.addEventListener('DOMContentLoaded', async () => {
  localStorage.removeItem('clinpath_learning_record_v2');
  localStorage.removeItem('clinpath_ai_progress_v3');
  localStorage.removeItem('clinpath_ai_progress_v4');
  localStorage.removeItem('clinpath_ai_progress_v5');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  initTheme();
  bindEvents();
  initCustomCaseBuilder();
  renderSavedCustomCases();
  await checkAiConnection();
});

function setNotice(node, message) {
  if (!node) return;
  if (message) {
    node.textContent = message;
    node.classList.remove('hidden');
  } else {
    node.textContent = '';
    node.classList.add('hidden');
  }
}

function stopSessionTimer() {
  if (sessionTimerId !== null) {
    clearInterval(sessionTimerId);
    sessionTimerId = null;
  }
}

function lockInterviewInputs(reasonText) {
  interviewEnded = true;
  chatQuestionInput.disabled = true;
  sendQuestionBtn.disabled = true;
  requestHintBtn.disabled = true;
  investigationSelect.disabled = true;
  requestInvestigationBtn.disabled = true;
  if (escalateBtn) escalateBtn.disabled = true;
  guidedQuestionsChips.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
  if (reasonText) {
    appendChatBubble('coach', reasonText);
  }
}

function startSessionTimer(version) {
  stopSessionTimer();
  sessionStartedAt = Date.now();
  const renderRemaining = () => {
    if (version !== encounterVersion) {
      stopSessionTimer();
      return;
    }
    const remainingMs = Math.max(0, activeSessionDurationMs - (Date.now() - sessionStartedAt));
    const totalSec = Math.ceil(remainingMs / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    sessionTimerText.textContent = remainingMs > 0 ? `${mins}:${secs}` : '00:00';
    const warnMs = activeSessionDurationMs <= 5 * 60 * 1000 ? 60 * 1000 : 5 * 60 * 1000;
    sessionTimerBadge.classList.toggle('timer-warn', remainingMs <= warnMs);
    if (remainingMs <= 0) {
      stopSessionTimer();
      if (!interviewEnded) {
        const minsLabel = Math.round(activeSessionDurationMs / 60000);
        lockInterviewInputs(`The ${minsLabel}-minute interview limit has been reached. You can still finish and submit your Clinical Reasoning Record.`);
      }
    }
  };
  renderRemaining();
  sessionTimerId = setInterval(renderRemaining, 1000);
}

function renderStatusPill(status) {
  aiOnline = Boolean(status.online);
  if (aiOnline) {
    aiStatusPill.classList.remove('offline');
    aiStatusDot.classList.remove('offline');
    if (status.provider === 'server_gemini') {
      statusText.textContent = 'ClinPath Cloud';
    } else {
      const byokKey = detectByokServiceFromConfig(activeAiConfig);
      const shortTag = byokKey
        ? BYOK_SERVICES[byokKey].label
        : status.provider === 'anthropic'
          ? 'Claude'
          : status.provider === 'custom_gemini'
            ? 'Gemini'
            : status.provider === 'openai_compat'
              ? 'Custom AI'
              : 'Local Ollama';
      statusText.textContent = `${shortTag} · ${status.model || 'Ready'}`;
    }
    setNotice(setupNoticeBanner, '');
  } else {
    aiStatusPill.classList.add('offline');
    aiStatusDot.classList.add('offline');
    statusText.textContent = 'AI Offline · Settings';
  }
}

async function checkAiConnection() {
  startConsultationBtn.disabled = true;
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (navigator.onLine !== false) clearConnectivityIssue();
    availableCasesByDifficulty = data.availableCasesByDifficulty || {};
    serverMeta = {
      serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      serverGeminiModel: data.serverGeminiModel || 'gemini-4-hydrogen',
      ollamaBaseUrl: data.ollamaBaseUrl || 'http://localhost:11434',
      localModels: Array.isArray(data.localModels) ? data.localModels : []
    };
    const total = data.availableCaseCount || 0;
    document.getElementById('heroCaseTotal').textContent = `${total} cases`;
    document.getElementById('countBeginner').textContent = availableCasesByDifficulty.Beginner ?? 0;
    document.getElementById('countIntermediate').textContent = availableCasesByDifficulty.Intermediate ?? 0;
    document.getElementById('countAdvanced').textContent = availableCasesByDifficulty.Advanced ?? 0;

    if (activeAiConfig.provider !== 'auto') {
      const checkRes = await fetch('/api/ai/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activeAiConfig)
      });
      const checkData = await checkRes.json();
      renderStatusPill(checkData);
    } else {
      renderStatusPill(data);
    }
    updateCaseReadiness();
  } catch {
    aiOnline = false;
    aiStatusPill.classList.add('offline');
    aiStatusDot.classList.add('offline');
    statusText.textContent = navigator.onLine === false ? 'No Internet' : 'Server Offline';
    const msg = navigator.onLine === false
      ? 'No internet connection detected. Switch to Local AI or retry once your internet connection arrives.'
      : 'Could not reach the ClinPath server. If you have an internet issue, switch to Local AI or retry once your connection arrives.';
    showConnectivityIssue(msg);
    document.getElementById('caseReadinessMessage').textContent = msg;
    updateCaseReadiness();
  }
}

function updateCaseReadiness() {
  const totalAvailable = Object.values(availableCasesByDifficulty).reduce((sum, count) => sum + Number(count || 0), 0);
  const levelCount = Number(availableCasesByDifficulty[selectedSupportLevel]) || 0;
  datasetCasesAvailable = levelCount > 0;
  startConsultationBtn.disabled = !datasetCasesAvailable || !aiOnline;
  if (!datasetCasesAvailable) {
    startBtnLabel.textContent = 'No complete cases at this level';
  } else if (!aiOnline) {
    startBtnLabel.textContent = 'Connect an AI Engine (Top Right)';
  } else {
    startBtnLabel.textContent = selectedTimeMode === 'rapid' ? `Begin 5-Min Rapid ${selectedSupportLevel} Case` : `Begin ${selectedSupportLevel} Case`;
  }
  const message = totalAvailable === 0
    ? 'No complete Cardiology cases are available. Check the dataset workbook for missing required fields.'
    : datasetCasesAvailable
      ? `${levelCount} ${selectedSupportLevel} Cardiology cases ready. Cases rotate automatically so encounters do not repeat back-to-back.`
      : `No complete ${selectedSupportLevel} Cardiology cases are available. Choose another consultation mode.`;
  document.getElementById('caseReadinessMessage').textContent = message;
}

function showView(viewName) {
  if (viewName !== 'interview') {
    stopSessionTimer();
  }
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
  navProgressBtn.addEventListener('click', () => showView('progress'));
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', toggleThemeWithCornerAnimation);
  }
  aiStatusPill.addEventListener('click', () => openAiModal());
  closeAiModalBtn.addEventListener('click', () => closeAiModal());
  if (cancelAiModalBtn) cancelAiModalBtn.addEventListener('click', () => closeAiModal());
  aiModalBackdrop.addEventListener('click', (e) => {
    if (e.target === aiModalBackdrop) closeAiModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (confirmModalBackdrop && !confirmModalBackdrop.classList.contains('hidden')) resolveConfirmDialog(false);
      else if (customCaseModalBackdrop && !customCaseModalBackdrop.classList.contains('hidden')) closeCustomCaseModal();
      else if (!aiModalBackdrop.classList.contains('hidden')) closeAiModal();
    }
  });

  if (installAppBtn) {
    installAppBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installAppBtn.classList.add('hidden');
    });
  }

  aiModalBackdrop.querySelectorAll('.provider-option').forEach(opt => {
    opt.addEventListener('click', () => {
      selectModalProvider(opt.dataset.provider, false);
    });
  });

  if (byokServiceSelect) {
    byokServiceSelect.addEventListener('change', () => {
      applyByokServiceFields(byokServiceSelect.value, false);
    });
  }

  aiPresetsRow.querySelectorAll('.preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      aiBaseUrlInput.value = chip.dataset.presetUrl || '';
      if (chip.dataset.presetModel) aiModelInput.value = chip.dataset.presetModel;
      updateRemoteLocalHint();
      scanAvailableModels();
    });
  });

  aiBaseUrlInput.addEventListener('input', updateRemoteLocalHint);

  aiModelSelect.addEventListener('change', () => {
    if (aiModelSelect.value) aiModelInput.value = aiModelSelect.value;
  });

  scanModelsBtn.addEventListener('click', () => scanAvailableModels());

  resetAiAutoBtn.addEventListener('click', async () => {
    saveAiConfig({ provider: 'auto', model: '', baseUrl: '', apiKey: '' });
    await checkAiConnection();
    setModalFeedback('Switched back to the site default AI engine.', 'ok');
    closeAiModal();
  });

  saveAiConfigBtn.addEventListener('click', async () => {
    await testAndApplyAiConfig();
  });

  if (bannerSwitchLocalBtn) {
    bannerSwitchLocalBtn.addEventListener('click', () => {
      openAiModal('ollama');
    });
  }

  if (bannerRetryConnBtn) {
    bannerRetryConnBtn.addEventListener('click', async () => {
      if (navigator.onLine === false) {
        showConnectivityIssue('Still offline. Rely on Local AI or retry once your internet connection arrives.');
        return;
      }
      clearConnectivityIssue();
      await checkAiConnection();
    });
  }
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

  if (timeModeToggle) {
    timeModeToggle.querySelectorAll('.pace-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedTimeMode = btn.dataset.timeMode === 'rapid' ? 'rapid' : 'standard';
        timeModeToggle.querySelectorAll('.pace-pill').forEach(b => b.classList.toggle('active', b === btn));
        updateCaseReadiness();
      });
    });
  }

  if (escalateBtn) {
    escalateBtn.addEventListener('click', handleUrgentEscalation);
  }

  if (openCustomCaseBtn) {
    openCustomCaseBtn.addEventListener('click', openCustomCaseModal);
  }
  if (closeCustomCaseModalBtn) closeCustomCaseModalBtn.addEventListener('click', closeCustomCaseModal);
  if (closeConfirmModalBtn) closeConfirmModalBtn.addEventListener('click', () => resolveConfirmDialog(false));
  if (confirmModalCancelBtn) confirmModalCancelBtn.addEventListener('click', () => resolveConfirmDialog(false));
  if (confirmModalOkBtn) confirmModalOkBtn.addEventListener('click', () => resolveConfirmDialog(true));
  if (confirmModalBackdrop) {
    confirmModalBackdrop.addEventListener('click', (e) => {
      if (e.target === confirmModalBackdrop) resolveConfirmDialog(false);
    });
  }
  if (cancelCustomCaseBtn) cancelCustomCaseBtn.addEventListener('click', closeCustomCaseModal);
  if (customCaseModalBackdrop) {
    customCaseModalBackdrop.addEventListener('click', (e) => {
      if (e.target === customCaseModalBackdrop) closeCustomCaseModal();
    });
  }
  if (saveCustomCaseBtn) {
    saveCustomCaseBtn.addEventListener('click', () => {
      const payload = readCustomCaseForm();
      if (!payload) return;
      saveCustomCaseLocal(payload);
      renderSavedCustomCases();
      setCustomCaseFeedback('Saved to your browser! Click "Play" on the setup screen or "Save & Start Case".', 'ok');
    });
  }
  if (customCaseForm) {
    customCaseForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = readCustomCaseForm();
      if (!payload) return;
      saveCustomCaseLocal(payload);
      renderSavedCustomCases();
      closeCustomCaseModal();
      await startCustomCaseSession(payload);
    });
  }

  startConsultationBtn.addEventListener('click', async () => {
    setNotice(setupNoticeBanner, '');
    if (navigator.onLine === false && (isRemoteHost() || isUsingCloudProvider())) {
      showConnectivityIssue(INTERNET_RETRY_MSG);
      setNotice(setupNoticeBanner, INTERNET_RETRY_MSG);
      return;
    }
    startConsultationBtn.disabled = true;
    startBtnLabel.textContent = 'Preparing Cardiology case...';

    try {
      activeSessionId = createSessionId();
      let previousVariants = {};
      try {
        previousVariants = JSON.parse(localStorage.getItem(PATIENT_VARIANTS_KEY)) || {};
      } catch {
        // Server also rotates variants when browser storage is unavailable.
      }
      const res = await fetch('/api/start-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionId,
          supportLevel: selectedSupportLevel,
          timeMode: selectedTimeMode,
          smartOrdering: true,
          previousVariants,
          aiConfig: activeAiConfig
        })
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.errorCode === 'INTERNET_UNAVAILABLE') showConnectivityIssue(data.error);
        setNotice(setupNoticeBanner, data.error || 'Failed to start the Cardiology case.');
        await checkAiConnection();
        return;
      }
      await checkAiConnection();
      launchInterviewWorkspace(data);
      const { caseId, variantId } = data.caseData.datasetMetadata || {};
      if (variantId) {
        try {
          localStorage.setItem(PATIENT_VARIANTS_KEY, JSON.stringify({ ...previousVariants, [caseId]: variantId }));
        } catch {
          // Current interview can continue without persisting the variant.
        }
      }
    } catch {
      showConnectivityIssue(INTERNET_RETRY_MSG);
      setNotice(setupNoticeBanner, INTERNET_RETRY_MSG);
    } finally {
      updateCaseReadiness();
    }
  });

  chatInputForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (interviewEnded) return;
    const q = chatQuestionInput.value.trim();
    if (!q) return;
    chatQuestionInput.value = '';
    await sendQuestionToPatient(q, false);
  });

  requestHintBtn.addEventListener('click', async () => {
    if (interviewEnded) return;
    const version = encounterVersion;
    requestHintBtn.disabled = true;
    try {
      const res = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeSessionId })
      });
      const data = await res.json();
      if (version !== encounterVersion) return;
      if (!res.ok) {
        appendChatBubble('coach', data.error || 'No hints remaining.');
        if (res.status === 408 || res.status === 409) lockInterviewInputs();
        return;
      }
      appendAgentStep(data.agent);
      const note = document.createElement('div');
      note.className = 'hint-note';
      note.textContent = `Hint ${data.hintsUsed}: ${data.hint}`;
      hintsListContainer.appendChild(note);

      const left = data.maxHints - data.hintsUsed;
      requestHintBtn.textContent = left > 0 ? `Request a hint (${left} left)` : 'All 5 hints used';
      requestHintBtn.disabled = left <= 0 || interviewEnded;
    } catch {
      if (version === encounterVersion && !interviewEnded) {
        requestHintBtn.disabled = false;
        showConnectivityIssue(INTERNET_RETRY_MSG);
        appendChatBubble('coach', INTERNET_RETRY_MSG);
      }
    }
  });

  logDifferentialBtn.addEventListener('click', logDifferentialRevision);
  submitConsultationBtn.addEventListener('click', submitAndEvaluate);

  investigationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (interviewEnded) return;
    const investigation = investigationSelect.value;
    if (!investigation) return;
    const version = encounterVersion;
    investigationSelect.disabled = true;
    requestInvestigationBtn.disabled = true;
    investigationStatus.textContent = '';

    try {
      const res = await fetch('/api/investigations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeSessionId, investigation })
      });
      const data = await res.json();
      if (version !== encounterVersion) return;
      if (!res.ok) {
        investigationStatus.textContent = data.error || 'Could not request the result.';
        if (res.status === 408) lockInterviewInputs();
        return;
      }

      const group = document.createElement('div');
      const label = document.createElement('dt');
      const result = document.createElement('dd');
      label.textContent = data.label;
      result.textContent = data.result || 'No result is documented for this case.';
      group.append(label);
      if (data.id === 'ecg' || data.ecgProfile) {
        group.append(buildEcgStripElement(data.ecgProfile || 'normal'));
      }
      group.append(result);
      investigationResults.append(group);
      investigationSelect.selectedOptions[0].disabled = true;
      investigationSelect.selectedIndex = 0;
    } catch {
      if (version === encounterVersion) {
        showConnectivityIssue(INTERNET_RETRY_MSG);
        investigationStatus.textContent = 'Connection issue requesting the result. Retry once connected or switch to Local AI.';
      }
    } finally {
      if (version === encounterVersion && !interviewEnded) {
        investigationSelect.disabled = false;
        requestInvestigationBtn.disabled = !Array.from(investigationSelect.options).some(option => !option.disabled);
      }
    }
  });

  toggleAllRubricBtn.addEventListener('click', () => {
    allRubricExpanded = !allRubricExpanded;
    document.querySelectorAll('#rubricFeedbackGrid .rubric-item').forEach(item => {
      item.classList.toggle('open', allRubricExpanded);
      const trigger = item.querySelector('.rubric-item-trigger');
      if (trigger) trigger.setAttribute('aria-expanded', String(allRubricExpanded));
    });
    toggleAllRubricBtn.textContent = allRubricExpanded ? 'Collapse all' : 'Expand all';
  });

  document.getElementById('reviewNewCaseBtn').addEventListener('click', () => showView('setup'));
  document.getElementById('reviewToProgressBtn').addEventListener('click', () => showView('progress'));

  document.getElementById('clearProgressBtn').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    renderProgressDashboard();
    showView('setup');
  });
}


function setModalFeedback(msg, tone) {
  aiModalFeedback.classList.remove('hidden', 'ok', 'err');
  if (!msg) {
    aiModalFeedback.textContent = '';
    aiModalFeedback.classList.add('hidden');
    return;
  }
  aiModalFeedback.textContent = msg;
  if (tone) aiModalFeedback.classList.add(tone);
}

function isRemoteHost() {
  const host = window.location.hostname;
  return host && host !== 'localhost' && host !== '127.0.0.1';
}

function updateRemoteLocalHint() {
  const urlVal = (aiBaseUrlInput.value || '').toLowerCase();
  const pointsLocal = /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(urlVal) || (modalSelectedProvider === 'ollama' && !urlVal);
  const show = isRemoteHost() && (modalSelectedProvider === 'ollama' || modalSelectedProvider === 'openai_compat') && pointsLocal;
  aiRemoteLocalHint.classList.toggle('hidden', !show);
}

function populateModelDropdown(models, preferred) {
  aiModelSelect.replaceChildren();
  if (!Array.isArray(models) || models.length === 0) {
    aiModelSelectGroup.classList.add('hidden');
    return;
  }
  const placeholder = new Option(`Select from ${models.length} detected model(s)...`, '');
  aiModelSelect.appendChild(placeholder);
  models.forEach(m => {
    const opt = new Option(m, m);
    if (m === preferred) opt.selected = true;
    aiModelSelect.appendChild(opt);
  });
  aiModelSelectGroup.classList.remove('hidden');
  if (!aiModelInput.value && models[0]) {
    aiModelInput.value = preferred && models.includes(preferred) ? preferred : models[0];
  }
}

function applyByokServiceFields(serviceKey, keepSavedValues) {
  const svc = BYOK_SERVICES[serviceKey] || BYOK_SERVICES.gemini;
  const savedKey = detectByokServiceFromConfig(activeAiConfig);
  const sameSaved = keepSavedValues && savedKey === serviceKey;
  aiApiKeyOptional.textContent = '(required)';
  aiApiKeyInput.value = sameSaved ? activeAiConfig.apiKey : '';
  aiModelInput.placeholder = svc.placeholder;
  aiModelInput.value = sameSaved && activeAiConfig.model ? activeAiConfig.model : svc.defaultModel;
  setModalFeedback('', '');
}

function selectModalProvider(provider, autoScan) {
  modalSelectedProvider = provider;
  aiModalBackdrop.querySelectorAll('.provider-option').forEach(opt => {
    const active = opt.dataset.provider === provider;
    opt.classList.toggle('selected', active);
    const radio = opt.querySelector('input');
    if (radio) radio.checked = active;
  });

  if (advancedLocalDetails && (provider === 'ollama' || provider === 'openai_compat')) {
    advancedLocalDetails.open = true;
  }

  const showFields = provider !== 'server_gemini';
  if (aiConfigFields) aiConfigFields.classList.toggle('hidden', !showFields);
  if (byokServiceGroup) byokServiceGroup.classList.toggle('hidden', provider !== 'byok');
  aiPresetsRow.classList.toggle('hidden', provider !== 'openai_compat');
  aiBaseUrlGroup.classList.toggle('hidden', !['ollama', 'openai_compat'].includes(provider));
  aiApiKeyGroup.classList.toggle('hidden', !['byok', 'openai_compat'].includes(provider));
  if (aiModelInputGroup) aiModelInputGroup.classList.toggle('hidden', !showFields);
  aiModelSelectGroup.classList.add('hidden');
  setModalFeedback('', '');

  const sameAsSaved = activeAiConfig.provider === provider;
  if (provider === 'server_gemini') {
    aiModelInput.value = '';
  } else if (provider === 'byok') {
    const savedService = detectByokServiceFromConfig(activeAiConfig) || 'gemini';
    if (byokServiceSelect) byokServiceSelect.value = savedService;
    applyByokServiceFields(savedService, true);
  } else if (provider === 'ollama') {
    aiBaseUrlInput.placeholder = serverMeta.ollamaBaseUrl || 'http://localhost:11434';
    aiBaseUrlInput.value = sameAsSaved && activeAiConfig.baseUrl ? activeAiConfig.baseUrl : serverMeta.ollamaBaseUrl;
    aiModelInput.placeholder = 'e.g., llama3.2:latest, qwen2.5:7b...';
    aiModelInput.value = sameAsSaved ? activeAiConfig.model : '';
    if (serverMeta.localModels.length && aiBaseUrlInput.value === serverMeta.ollamaBaseUrl) {
      populateModelDropdown(serverMeta.localModels, aiModelInput.value);
    }
    if (autoScan) scanAvailableModels();
  } else if (provider === 'openai_compat') {
    aiApiKeyOptional.textContent = '(optional for local servers)';
    aiBaseUrlInput.placeholder = 'http://127.0.0.1:1234/v1';
    const isSavedByok = Boolean(detectByokServiceFromConfig(activeAiConfig));
    aiBaseUrlInput.value = sameAsSaved && !isSavedByok && activeAiConfig.baseUrl ? activeAiConfig.baseUrl : 'http://127.0.0.1:1234/v1';
    aiApiKeyInput.value = sameAsSaved && !isSavedByok ? activeAiConfig.apiKey : '';
    aiModelInput.placeholder = 'Leave blank to auto-detect or enter model name';
    aiModelInput.value = sameAsSaved && !isSavedByok ? activeAiConfig.model : '';
    if (autoScan) scanAvailableModels();
  }
  updateRemoteLocalHint();
}

function openAiModal(preferredProvider) {
  serverGeminiBadge.textContent = serverMeta.serverGeminiConfigured ? 'Ready' : 'Unavailable';
  serverGeminiBadge.classList.toggle('ready', serverMeta.serverGeminiConfigured);

  let initialProvider = preferredProvider;
  if (!initialProvider) {
    if (activeAiConfig.provider === 'auto' || activeAiConfig.provider === 'server_gemini') {
      initialProvider = serverMeta.serverGeminiConfigured ? 'server_gemini' : 'ollama';
    } else if (detectByokServiceFromConfig(activeAiConfig)) {
      initialProvider = 'byok';
    } else {
      initialProvider = activeAiConfig.provider;
    }
  }
  if (advancedLocalDetails) {
    advancedLocalDetails.open = initialProvider === 'ollama' || initialProvider === 'openai_compat';
  }
  selectModalProvider(initialProvider, false);
  aiModalBackdrop.classList.remove('hidden');
  const modalBody = aiModalBackdrop.querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;
}

function closeAiModal() {
  aiModalBackdrop.classList.add('hidden');
}

function buildDraftAiConfig() {
  if (modalSelectedProvider === 'server_gemini') {
    return { provider: 'server_gemini', model: '', baseUrl: '', apiKey: '' };
  }
  if (modalSelectedProvider === 'byok') {
    const svcKey = byokServiceSelect ? byokServiceSelect.value : 'gemini';
    const svc = BYOK_SERVICES[svcKey] || BYOK_SERVICES.gemini;
    return {
      provider: svc.provider,
      model: aiModelInput.value.trim() || svc.defaultModel,
      baseUrl: svc.baseUrl,
      apiKey: aiApiKeyInput.value.trim()
    };
  }
  return {
    provider: modalSelectedProvider,
    model: aiModelInput.value.trim(),
    baseUrl: ['ollama', 'openai_compat'].includes(modalSelectedProvider) ? aiBaseUrlInput.value.trim() : '',
    apiKey: modalSelectedProvider === 'openai_compat' ? aiApiKeyInput.value.trim() : ''
  };
}

async function scanAvailableModels() {
  const draft = buildDraftAiConfig();
  scanModelsBtn.disabled = true;
  scanModelsBtn.textContent = 'Scanning...';
  setModalFeedback('Checking server for available models...', '');
  try {
    const res = await fetch('/api/ai/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft)
    });
    const data = await res.json();
    if (Array.isArray(data.models) && data.models.length > 0) {
      populateModelDropdown(data.models, draft.model || data.model);
      setModalFeedback(`Found ${data.models.length} model(s).`, 'ok');
    } else {
      aiModelSelectGroup.classList.add('hidden');
      setModalFeedback(data.error || 'No models found at that address. Make sure the server is running.', 'err');
    }
  } catch {
    setModalFeedback('Could not reach that server. Make sure it is running, or use ClinPath Cloud.', 'err');
  } finally {
    scanModelsBtn.disabled = false;
    scanModelsBtn.textContent = 'Scan models';
  }
}

async function testAndApplyAiConfig() {
  const draft = buildDraftAiConfig();
  if (modalSelectedProvider === 'byok' && !draft.apiKey) {
    setModalFeedback('Please paste your API key first.', 'err');
    aiApiKeyInput.focus();
    return;
  }
  if (navigator.onLine === false && (draft.provider === 'server_gemini' || draft.provider === 'custom_gemini' || draft.provider === 'anthropic')) {
    showConnectivityIssue(INTERNET_RETRY_MSG);
    setModalFeedback('No internet connection detected. Switch to a local server or try again when you are back online.', 'err');
    return;
  }
  saveAiConfigBtn.disabled = true;
  saveAiConfigBtn.textContent = 'Connecting...';
  setModalFeedback('Checking connection...', '');
  try {
    const res = await fetch('/api/ai/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft)
    });
    const data = await res.json();
    if (!data.online) {
      if (data.errorCode === 'INTERNET_UNAVAILABLE') showConnectivityIssue(data.error);
      setModalFeedback(data.error || 'Could not connect. Double-check your key or switch back to ClinPath Cloud.', 'err');
      return;
    }
    const finalConfig = draft.provider === 'server_gemini'
      ? { provider: 'auto', model: '', baseUrl: '', apiKey: '' }
      : { ...draft, model: draft.model || data.model || '' };
    saveAiConfig(finalConfig);
    renderStatusPill({ ...data, model: finalConfig.model || data.model });
    updateCaseReadiness();
    setModalFeedback(`Connected to ${data.providerLabel}.`, 'ok');
    closeAiModal();
  } catch {
    setModalFeedback('Connection check failed. Please try again or switch back to ClinPath Cloud.', 'err');
  } finally {
    saveAiConfigBtn.disabled = false;
    saveAiConfigBtn.textContent = 'Save & Connect';
  }
}

function launchInterviewWorkspace(data) {
  const c = data.caseData;
  encounterVersion += 1;
  interviewEnded = false;
  activeEscalated = false;
  activeSessionDurationMs = Number(data.maxDurationMs) || STANDARD_DURATION_MS;
  activeSessionMaxTurns = Number(data.maxTurns) || STANDARD_MAX_TURNS;
  setNotice(evaluationStatusMessage, '');

  if (activePaceBadge) {
    activePaceBadge.classList.toggle('hidden', data.timeMode !== 'rapid');
  }
  if (liveVitalsBadge) {
    liveVitalsBadge.classList.toggle('hidden', data.supportLevel !== 'Advanced');
  }
  if (telemetryBar) {
    telemetryBar.classList.remove('vitals-drifting', 'vitals-critical', 'vitals-stabilized');
  }
  if (escalateBtn) {
    const showEscalate = data.supportLevel !== 'Beginner';
    escalateBtn.classList.toggle('hidden', !showEscalate);
    escalateBtn.classList.remove('escalated');
    escalateBtn.disabled = !showEscalate;
    escalateBtn.textContent = 'Escalate Urgent Care';
  }

  const investigationOptions = c.investigationOptions || [];
  const placeholder = new Option('Select exam or investigation...', '', true, true);
  placeholder.disabled = true;
  investigationSelect.replaceChildren(placeholder, ...investigationOptions.map(({ id, label }) => new Option(label, id)));
  investigationSelect.disabled = false;
  investigationResults.replaceChildren();
  investigationStatus.textContent = '';
  investigationPanel.classList.toggle('hidden', investigationOptions.length === 0);
  requestInvestigationBtn.disabled = investigationOptions.length === 0;
  questionsCountBadge.textContent = `0 valid · 0/${activeSessionMaxTurns} turns`;

  chatQuestionInput.disabled = false;
  chatQuestionInput.value = '';
  sendQuestionBtn.disabled = false;
  sendQuestionBtn.textContent = 'Ask';
  submitConsultationBtn.disabled = false;
  submitConsultationBtn.textContent = 'Complete Consultation & Generate Review';

  activeDeptBadge.textContent = c.departmentTag;
  activeCaseTitle.textContent = c.title;
  activePatientPersona.textContent = c.patient;
  const datasetNotice = document.getElementById('activeDatasetNotice');
  const metadata = c.datasetMetadata || {};
  const reviewStatus = metadata.reviewStatus || 'Review status unavailable';
  datasetNotice.textContent = [
    metadata.caseId ? `Case ${metadata.caseId}` : '',
    metadata.variantId ? `Variant ${metadata.variantId}` : '',
    c.isCustomCase || /custom sandbox/i.test(reviewStatus)
      ? 'Custom sandbox case (saved locally in browser)'
      : (/^approved$/i.test(reviewStatus) ? `Review status: ${reviewStatus}` : 'Prototype draft · Educator review required')
  ].filter(Boolean).join(' · ');

  const levelLabels = {
    Beginner: 'Beginner · Guided learning',
    Intermediate: 'Intermediate · Triage & hints',
    Advanced: 'Advanced · Live telemetry'
  };
  activeSupportBadge.textContent = levelLabels[data.supportLevel] || data.supportLevel;

  vBp.textContent = c.vitals.bp;
  vHr.textContent = c.vitals.hr;
  vRr.textContent = c.vitals.rr;
  vTemp.textContent = c.vitals.temp;
  vSpo2.textContent = c.vitals.spo2;

  chatMessages.replaceChildren();
  hintsListContainer.replaceChildren();
  observationsInput.value = '';
  differentialsInput.value = '';
  diagnosisInput.value = '';
  currentTurnCount = 0;
  differentialRevisions = [];
  renderDifferentialRevisions();

  appendChatBubble('patient', c.opening, 'Patient · Opening Statement');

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
  startSessionTimer(encounterVersion);
}

function renderGuidedQuestionChips() {
  guidedQuestionsChips.replaceChildren();
  if (activeGuidedQuestions.length === 0) {
    const note = document.createElement('span');
    note.className = 'muted-small';
    note.textContent = `Starter questions complete — ask your own follow-ups below for up to ${RUBRIC_SCALE_MAX}/${RUBRIC_SCALE_MAX} History Taking credit.`;
    guidedQuestionsChips.appendChild(note);
    return;
  }

  activeGuidedQuestions.forEach((qText, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'guided-chip-btn';
    btn.disabled = interviewEnded;
    btn.textContent = `"${qText}"`;
    btn.addEventListener('click', async () => {
      if (interviewEnded) return;
      activeGuidedQuestions.splice(index, 1);
      renderGuidedQuestionChips();
      await sendQuestionToPatient(qText, true);
    });
    guidedQuestionsChips.appendChild(btn);
  });
}

function appendChatBubble(role, text, customSpeaker) {
  const entry = document.createElement('div');
  entry.className = `chat-entry ${role}`;

  const speaker = document.createElement('span');
  speaker.className = 'chat-speaker';
  const defaultSpeakers = { patient: 'Patient', doctor: 'Clinician', coach: 'Clinical Tutor' };
  speaker.textContent = customSpeaker || defaultSpeakers[role] || role;

  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${role}`;
  bubble.textContent = text;

  entry.append(speaker, bubble);
  chatMessages.appendChild(entry);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendTypingIndicator() {
  const wrap = document.createElement('div');
  wrap.className = 'typing-indicator';
  const dots = document.createElement('span');
  dots.className = 'typing-dots';
  dots.append(document.createElement('span'), document.createElement('span'), document.createElement('span'));
  const label = document.createElement('span');
  label.textContent = 'Patient is responding...';
  wrap.append(dots, label);
  chatMessages.appendChild(wrap);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return wrap;
}

function appendAgentStep(agent) {
  if (!agent) return;
  const labels = {
    answer_patient: 'Grounded in case facts',
    ask_clarifying_question: 'Clarification requested',
    offer_optional_hint: 'Optional hint provided',
    prompt_summary: 'Summary prompted',
    request_provisional_assessment: 'Assessment requested',
    end_interview: 'Interview concluded',
    safety_redirect: 'Safety redirect'
  };
  const note = document.createElement('div');
  note.className = 'agent-step-note';
  note.textContent = `${labels[agent.action] || agent.action} · ${agent.reason || 'Bounded tutor step'}`;
  chatMessages.appendChild(note);
}

async function sendQuestionToPatient(questionText, isGuided) {
  const version = encounterVersion;
  appendChatBubble('doctor', questionText);
  const typingNode = appendTypingIndicator();

  sendQuestionBtn.disabled = true;
  sendQuestionBtn.textContent = '…';

  if (navigator.onLine === false && (isRemoteHost() || isUsingCloudProvider())) {
    typingNode.remove();
    showConnectivityIssue(INTERNET_RETRY_MSG);
    appendChatBubble('coach', INTERNET_RETRY_MSG);
    sendQuestionBtn.textContent = 'Ask';
    if (!interviewEnded) sendQuestionBtn.disabled = false;
    return;
  }

  try {
    const res = await fetch('/api/patient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: activeSessionId,
        message: questionText,
        isGuidedQuestion: isGuided,
        aiConfig: activeAiConfig
      })
    });
    const data = await res.json();
    typingNode.remove();
    if (version !== encounterVersion) return;
    if (!res.ok) {
      if (data.errorCode === 'INTERNET_UNAVAILABLE') showConnectivityIssue(data.error);
      appendChatBubble('coach', data.error || INTERNET_RETRY_MSG);
      if (res.status === 408 || res.status === 409 || res.status === 429) {
        lockInterviewInputs();
      }
      return;
    }
    clearConnectivityIssue();

    appendAgentStep(data.agent);
    appendChatBubble(data.replyRole || 'patient', data.reply);
    if (data.vitals) {
      updateTelemetryDisplay(data.vitals, data.vitalsStatus, data.vitalsChanged || []);
    }
    const turns = data.learnerTurnCount || 0;
    currentTurnCount = turns;
    questionsCountBadge.textContent = `${data.validQuestionsCount || 0} valid · ${turns}/${activeSessionMaxTurns} turns`;
    if (data.agent?.action === 'end_interview' || turns >= activeSessionMaxTurns) {
      lockInterviewInputs();
    }
  } catch {
    typingNode.remove();
    if (version === encounterVersion) {
      showConnectivityIssue(INTERNET_RETRY_MSG);
      appendChatBubble('coach', INTERNET_RETRY_MSG);
    }
  } finally {
    if (version === encounterVersion) {
      sendQuestionBtn.textContent = 'Ask';
      if (!interviewEnded) {
        sendQuestionBtn.disabled = false;
        chatQuestionInput.focus();
      }
    }
  }
}


function logDifferentialRevision() {
  const text = differentialsInput.value.trim();
  if (text.length < 4) {
    differentialsInput.focus();
    return;
  }
  const last = differentialRevisions[differentialRevisions.length - 1];
  if (last && last.text === text) return;
  if (differentialRevisions.length >= 12) differentialRevisions.shift();
  differentialRevisions.push({ turn: currentTurnCount, text });
  renderDifferentialRevisions();
}

function renderDifferentialRevisions() {
  differentialRevisionsList.replaceChildren();
  if (differentialRevisions.length === 0) {
    differentialRevisionsList.classList.add('hidden');
    return;
  }
  differentialRevisionsList.classList.remove('hidden');
  differentialRevisions.forEach((rev, idx) => {
    const li = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = 'revision-turn';
    tag.textContent = `v${idx + 1} · T${rev.turn}`;
    const body = document.createElement('span');
    body.textContent = rev.text;
    li.append(tag, body);
    differentialRevisionsList.appendChild(li);
  });
}

async function submitAndEvaluate() {
  setNotice(evaluationStatusMessage, '');
  if (!diagnosisInput.value.trim()) {
    const proceed = await showConfirmDialog({
      kicker: 'Provisional Assessment Missing',
      title: 'Submit without a diagnosis?',
      message: 'You have not entered a provisional assessment yet. You can go back to type your leading diagnosis or submit the consultation as-is.',
      confirmLabel: 'Submit Anyway',
      cancelLabel: 'Go Back',
      tone: 'primary'
    });
    if (!proceed) {
      diagnosisInput.focus();
      return;
    }
  }

  if (navigator.onLine === false && (isRemoteHost() || isUsingCloudProvider())) {
    showConnectivityIssue(INTERNET_RETRY_MSG);
    setNotice(evaluationStatusMessage, `${INTERNET_RETRY_MSG} Your notes are safely preserved here.`);
    return;
  }

  const version = encounterVersion;
  submitConsultationBtn.disabled = true;
  submitConsultationBtn.textContent = 'Generating OSCE Consultation Review...';

  try {
    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: activeSessionId,
        observations: observationsInput.value,
        differentials: differentialsInput.value,
        diagnosis: diagnosisInput.value,
        differentialRevisions,
        aiConfig: activeAiConfig
      })
    });
    const report = await res.json();
    if (version !== encounterVersion) return;
    if (!res.ok) {
      if (report.errorCode === 'INTERNET_UNAVAILABLE') showConnectivityIssue(report.error);
      setNotice(evaluationStatusMessage, report.error || 'Evaluation failed.');
      return;
    }
    clearConnectivityIssue();
    stopSessionTimer();
    saveEncounterToProgress(report);
    renderConsultationReview(report);
    showView('review');
  } catch {
    if (version === encounterVersion) {
      showConnectivityIssue(INTERNET_RETRY_MSG);
      setNotice(evaluationStatusMessage, `${INTERNET_RETRY_MSG} Your notes are safely preserved here.`);
    }
  } finally {
    if (version === encounterVersion) {
      submitConsultationBtn.disabled = false;
      submitConsultationBtn.textContent = 'Complete Consultation & Generate Review';
    }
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
    `${r.supportLevel}${r.timeMode === 'rapid' ? ' · 5-Min Rapid' : ''} · ${r.supportActionsUsed} support action(s)`;

  const escCard = document.getElementById('escalationReviewCard');
  const escBadge = document.getElementById('escalationStatusBadge');
  const escSummary = document.getElementById('escalationSummaryText');
  if (escCard && r.escalationReview) {
    escCard.classList.remove('hidden');
    escBadge.textContent = r.escalationReview.badge || 'Reviewed';
    escBadge.className = 'decision-badge';
    if (r.escalationReview.status === 'appropriate' || r.escalationReview.status === 'reasonable') escBadge.classList.add('good');
    else if (r.escalationReview.status === 'late' || r.escalationReview.status === 'premature') escBadge.classList.add('warn');
    else if (r.escalationReview.status === 'missed') escBadge.classList.add('alert');
    escSummary.textContent = r.escalationReview.summary || '';
  } else if (escCard) {
    escCard.classList.add('hidden');
  }

  const stewBadge = document.getElementById('stewardshipVerdictBadge');
  const stewSummary = document.getElementById('stewardshipSummaryText');
  if (stewBadge && r.testStewardship) {
    stewBadge.textContent = r.testStewardship.verdict || 'Reviewed';
    stewBadge.className = 'decision-badge';
    if (/high-yield|targeted/i.test(r.testStewardship.verdict)) stewBadge.classList.add('good');
    else if (/broad|shotgun|no tests/i.test(r.testStewardship.verdict)) stewBadge.classList.add('warn');
    stewSummary.textContent = r.testStewardship.summary || '';
  }

  const clueGrid = document.getElementById('clueChecklistGrid');
  const clueCount = document.getElementById('clueCoverageCount');
  if (clueGrid) {
    clueGrid.replaceChildren();
    const items = Array.isArray(r.clueChecklist) ? r.clueChecklist : [];
    const foundCount = items.filter(i => i.uncovered).length;
    if (clueCount) clueCount.textContent = `${foundCount}/${items.length} uncovered`;
    items.forEach(item => {
      const card = document.createElement('article');
      card.className = `clue-item${item.uncovered ? ' uncovered' : ''}`;
      const top = document.createElement('div');
      top.className = 'clue-item-top';
      const lbl = document.createElement('span');
      lbl.className = 'clue-item-label';
      lbl.textContent = item.label;
      const pill = document.createElement('span');
      pill.className = `clue-pill ${item.uncovered ? 'found' : 'missed'}`;
      pill.textContent = item.uncovered ? '✓ Uncovered' : '○ Missed';
      top.append(lbl, pill);
      const det = document.createElement('p');
      det.className = 'clue-item-detail';
      det.textContent = item.detail;
      card.append(top, det);
      clueGrid.appendChild(card);
    });
  }

  const vbox = document.getElementById('verificationBox');
  const vpill = document.getElementById('verificationStatusPill');

  if (r.diagnosisCorrect) {
    vbox.classList.add('correct');
    vpill.classList.add('correct');
    vpill.textContent = 'Verified Diagnostic Formulation';
  } else {
    vbox.classList.remove('correct');
    vpill.classList.remove('correct');
    vpill.textContent = 'Diagnostic Formulation Needs Revision';
  }

  document.getElementById('reviewDefinitiveDiagnosis').textContent = r.definitiveDiagnosis;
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
    link.textContent = 'Open reference';
    sourceNode.append(document.createTextNode(source.sourceTitle ? ' · ' : ''), link);
  }
  sourceNode.append(document.createTextNode(source.sourceDate
    ? ` · ${source.sourceDate}`
    : ' · Source date flagged for follow-up'));

  const statusLabel = source.reviewStatus || 'Review status unavailable';
  document.getElementById('reviewCaseStatus').textContent = [
    source.caseId ? `Case ${source.caseId}` : '',
    source.variantId ? `Variant ${source.variantId}` : '',
    /custom sandbox/i.test(statusLabel) ? 'Custom sandbox case' : (/^approved$/i.test(statusLabel) ? `Review status: ${statusLabel}` : `Unreviewed prototype draft · ${statusLabel}`),
    source.reviewer ? `Reviewer: ${source.reviewer}${source.reviewerQualification ? ` (${source.reviewerQualification})` : ''}` : ''
  ].filter(Boolean).join(' · ');

  const anchorsList = document.getElementById('reviewAnchorsList');
  anchorsList.replaceChildren();
  r.anchors.forEach(a => {
    const li = document.createElement('li');
    li.textContent = a;
    anchorsList.appendChild(li);
  });

  const ruleOutsList = document.getElementById('reviewRuleOutsList');
  ruleOutsList.replaceChildren();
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
      const shown = Number.isInteger(score) ? `${score}/${RUBRIC_SCALE_MAX}` : '—';
      return `<div class="comp-pill"><strong>${shown}</strong><span>${label}</span></div>`;
    })
    .join('');

  allRubricExpanded = false;
  toggleAllRubricBtn.textContent = 'Expand all';

  const rubricGrid = document.getElementById('rubricFeedbackGrid');
  rubricGrid.replaceChildren();

  let openedFirst = false;
  for (const [key, label] of areaDefs) {
    const area = areas[key] || {};
    const hasScore = Number.isInteger(area.score);
    const pct = hasScore ? Math.round((area.score / RUBRIC_SCALE_MAX) * 100) : 0;
    const scoreText = hasScore ? `${area.score} / ${RUBRIC_SCALE_MAX}` : 'Not enough evidence';

    const item = document.createElement('article');
    item.className = 'rubric-item';
    const shouldOpen = !openedFirst && hasScore;
    if (shouldOpen) {
      item.classList.add('open');
      openedFirst = true;
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'rubric-item-trigger';
    trigger.setAttribute('aria-expanded', String(shouldOpen));

    const titleSpan = document.createElement('span');
    titleSpan.className = 'rubric-item-title';
    titleSpan.textContent = label;

    const bar = document.createElement('span');
    bar.className = 'rubric-mini-bar';
    const fill = document.createElement('span');
    fill.className = 'rubric-mini-fill';
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    const scoreSpan = document.createElement('span');
    scoreSpan.className = hasScore ? 'rubric-item-score' : 'rubric-item-score no-evidence';
    scoreSpan.textContent = scoreText;

    const chevron = document.createElement('span');
    chevron.className = 'rubric-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '▾';

    trigger.append(titleSpan, bar, scoreSpan, chevron);
    trigger.addEventListener('click', () => {
      const next = !item.classList.contains('open');
      item.classList.toggle('open', next);
      trigger.setAttribute('aria-expanded', String(next));
    });

    const body = document.createElement('div');
    body.className = 'rubric-item-body';

    const quoteField = document.createElement('p');
    quoteField.className = 'rubric-detail-field rubric-quote';
    const qLabel = document.createElement('strong');
    qLabel.textContent = 'Verified Interview Evidence';
    quoteField.append(qLabel, document.createTextNode(area.exampleFromInterview || 'Not enough verifiable evidence in this session.'));
    body.appendChild(quoteField);

    const fields = [
      ['Strength', area.whatWentWell],
      ['Gap Identified', area.missed],
      ['Next-Case Focus', area.actionableSuggestion]
    ];
    fields.forEach(([fieldLabel, value]) => {
      const p = document.createElement('p');
      p.className = 'rubric-detail-field';
      const strong = document.createElement('strong');
      strong.textContent = fieldLabel;
      p.append(strong, document.createTextNode(value || 'Not enough evidence in this session.'));
      body.appendChild(p);
    });

    item.append(trigger, body);
    rubricGrid.appendChild(item);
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
// PROGRESS RECORD (UNIFIED 0 TO 4 RUBRIC SCALE, ZERO NEGATIVE MARKS)
// ============================================================================
function getStoredProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function saveEncounterToProgress(report) {
  const s = report.scores || {};
  const records = getStoredProgress();
  records.push({
    supportLevel: report.supportLevel,
    supportActionsUsed: report.supportActionsUsed,
    scaleMax: RUBRIC_SCALE_MAX,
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
    document.getElementById('kpiIndependenceIndex').textContent = avgInd === null ? '—' : `${avgInd.toFixed(1)} / ${RUBRIC_SCALE_MAX}`;
    document.getElementById('advancedTrajectoryBox').textContent = avgInd === null
      ? `Completed ${advRecords.length} Advanced session(s), but there is not enough verifiable evidence to average independence scores yet.`
      : `Completed ${advRecords.length} Advanced session(s) with a mean independent reasoning score of ${avgInd.toFixed(1)} / ${RUBRIC_SCALE_MAX}.`;
  } else {
    document.getElementById('kpiIndependenceIndex').textContent = '—';
    document.getElementById('advancedTrajectoryBox').textContent =
      'Complete cases in Advanced mode to populate your independent reasoning trajectory.';
  }

  const levels = [
    { key: 'Beginner', sub: 'Guided questions' },
    { key: 'Intermediate', sub: 'On-demand hints' },
    { key: 'Advanced', sub: 'Unassisted' }
  ];

  const levelGrid = document.getElementById('levelBreakdownGrid');
  levelGrid.innerHTML = levels
    .map(lvl => {
      const subset = records.filter(r => r.supportLevel === lvl.key);
      const count = subset.length;
      if (count === 0) {
        return `
          <div class="level-card">
            <div class="level-card-head">
              <span class="level-card-title">${lvl.key}</span>
              <span class="level-card-sub">${lvl.sub}</span>
            </div>
            <div class="level-stat-row"><span>Encounters</span><strong>0</strong></div>
            <div class="level-stat-row"><span>Reasoning</span><strong>—</strong></div>
            <div class="level-stat-row"><span>Mean support used</span><strong>—</strong></div>
          </div>
        `;
      }
      const avgReason = averageScore(subset, 'clinicalReasoning');
      const avgClues = (
        subset.reduce((a, b) => a + (b.supportActionsUsed || 0), 0) / count
      ).toFixed(1);
      return `
        <div class="level-card">
          <div class="level-card-head">
            <span class="level-card-title">${lvl.key}</span>
            <span class="level-card-sub">${lvl.sub}</span>
          </div>
          <div class="level-stat-row"><span>Encounters</span><strong>${count}</strong></div>
          <div class="level-stat-row"><span>Reasoning</span><strong>${avgReason === null ? 'No evidence' : `${avgReason.toFixed(1)} / ${RUBRIC_SCALE_MAX}`}</strong></div>
          <div class="level-stat-row"><span>Mean support used</span><strong>${avgClues}</strong></div>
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
            <div class="skill-bar-track"><div class="skill-bar-fill" style="width: 0%"></div></div>
            <div class="skill-meta">0.0 / ${RUBRIC_SCALE_MAX} · No sessions yet</div>
          </div>
        `;
      }
      const avg = averageScore(records, sk.key);
      if (avg === null) {
        return `
          <div class="skill-row">
            <div class="skill-name">${sk.label}</div>
            <div class="skill-bar-track"><div class="skill-bar-fill" style="width: 0%"></div></div>
            <div class="skill-meta">Insufficient evidence</div>
          </div>
        `;
      }
      const pct = Math.min(100, Math.round((avg / RUBRIC_SCALE_MAX) * 100));
      const developing = avg >= 2.6;
      const statusLabel = developing ? 'Developing' : 'Priority focus';
      return `
        <div class="skill-row">
          <div class="skill-name">${sk.label}</div>
          <div class="skill-bar-track"><div class="skill-bar-fill${developing ? '' : ' priority'}" style="width: ${pct}%"></div></div>
          <div class="skill-meta">${avg.toFixed(1)} / ${RUBRIC_SCALE_MAX} · ${statusLabel}</div>
        </div>
      `;
    })
    .join('');
}


// ============================================================================
// V9 HELPERS: LIVE VITALS, ESCALATION, VISUAL ECG STRIPS & CUSTOM CASE MAKER
// ============================================================================
function updateTelemetryDisplay(vitals, status, changedKeys = []) {
  const map = [
    ['bp', vBp],
    ['hr', vHr],
    ['rr', vRr],
    ['temp', vTemp],
    ['spo2', vSpo2]
  ];
  map.forEach(([key, node]) => {
    if (!node || !vitals[key]) return;
    node.textContent = vitals[key];
    node.classList.remove('vital-shifted');
    if (changedKeys.includes(key)) {
      void node.offsetWidth;
      node.classList.add('vital-shifted');
    }
  });
  if (telemetryBar) {
    telemetryBar.classList.remove('vitals-drifting', 'vitals-critical', 'vitals-stabilized');
    if (status === 'drifting') telemetryBar.classList.add('vitals-drifting');
    else if (status === 'critical') telemetryBar.classList.add('vitals-critical');
    else if (status === 'stabilized') telemetryBar.classList.add('vitals-stabilized');
  }
  if (liveVitalsBadge) {
    if (status === 'critical') liveVitalsBadge.textContent = 'Live Telemetry · Unstable';
    else if (status === 'drifting') liveVitalsBadge.textContent = 'Live Telemetry · Trending';
    else if (status === 'stabilized') liveVitalsBadge.textContent = 'Live Telemetry · Stabilizing';
    else liveVitalsBadge.textContent = 'Live Telemetry';
  }
}

async function handleUrgentEscalation() {
  if (interviewEnded || activeEscalated) return;
  const ok = await showConfirmDialog({
    kicker: 'Acute Clinical Triage',
    title: 'Confirm Urgent Escalation',
    message: 'Flag this patient for urgent emergency escalation and stabilization now? You can still continue focused questions and complete your Clinical Reasoning Record afterward.',
    confirmLabel: 'Escalate Now',
    cancelLabel: 'Cancel',
    tone: 'danger'
  });
  if (!ok) return;
  const version = encounterVersion;
  escalateBtn.disabled = true;
  try {
    const res = await fetch('/api/escalate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: activeSessionId })
    });
    const data = await res.json();
    if (version !== encounterVersion) return;
    if (!res.ok) {
      appendChatBubble('coach', data.error || 'Could not log urgent escalation.');
      escalateBtn.disabled = false;
      return;
    }
    activeEscalated = true;
    escalateBtn.classList.add('escalated');
    escalateBtn.textContent = `Escalated · T${data.escalatedAtTurn}`;
    escalateBtn.disabled = true;
    if (data.vitals) {
      updateTelemetryDisplay(data.vitals, data.vitalsStatus || 'stabilized', []);
    }
    appendChatBubble('coach', data.message);
  } catch {
    if (version === encounterVersion && !interviewEnded) {
      escalateBtn.disabled = false;
      showConnectivityIssue(INTERNET_RETRY_MSG);
    }
  }
}

function buildEcgStripElement(profile) {
  const wrap = document.createElement('div');
  wrap.className = 'ecg-strip-card';

  const meta = document.createElement('div');
  meta.className = 'ecg-strip-meta';
  const left = document.createElement('span');
  left.textContent = 'RHYTHM STRIP · LEAD II / PRECORDIAL VIEW';
  const right = document.createElement('span');
  right.textContent = '25 mm/s · 10 mm/mV';
  meta.append(left, right);

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 600 100');
  svg.setAttribute('class', 'ecg-strip-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Simulated clinical ECG rhythm strip');

  const defs = document.createElementNS(svgNS, 'defs');
  const pat = document.createElementNS(svgNS, 'pattern');
  const patId = `ecgGrid-${Math.random().toString(36).slice(2, 8)}`;
  pat.setAttribute('id', patId);
  pat.setAttribute('width', '25');
  pat.setAttribute('height', '25');
  pat.setAttribute('patternUnits', 'userSpaceOnUse');

  const minorPath = document.createElementNS(svgNS, 'path');
  minorPath.setAttribute('d', 'M 5 0 L 5 25 M 10 0 L 10 25 M 15 0 L 15 25 M 20 0 L 20 25 M 0 5 L 25 5 M 0 10 L 25 10 M 0 15 L 25 15 M 0 20 L 25 20');
  minorPath.setAttribute('stroke', '#f8d7da');
  minorPath.setAttribute('stroke-width', '0.6');
  minorPath.setAttribute('fill', 'none');

  const majorPath = document.createElementNS(svgNS, 'path');
  majorPath.setAttribute('d', 'M 25 0 L 0 0 0 25');
  majorPath.setAttribute('stroke', '#eeb4ba');
  majorPath.setAttribute('stroke-width', '1');
  majorPath.setAttribute('fill', 'none');

  pat.append(minorPath, majorPath);
  defs.appendChild(pat);
  svg.appendChild(defs);

  const bg = document.createElementNS(svgNS, 'rect');
  bg.setAttribute('width', '600');
  bg.setAttribute('height', '100');
  bg.setAttribute('fill', `url(#${patId})`);
  svg.appendChild(bg);

  const trace = document.createElementNS(svgNS, 'path');
  trace.setAttribute('d', generateEcgPath(profile));
  trace.setAttribute('fill', 'none');
  trace.setAttribute('stroke', '#17191c');
  trace.setAttribute('stroke-width', '1.75');
  trace.setAttribute('stroke-linecap', 'round');
  trace.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(trace);

  wrap.append(meta, svg);
  return wrap;
}

function generateEcgPath(profile) {
  const base = 58;
  let d = `M 6 ${base} L 14 ${base} L 14 ${base - 24} L 24 ${base - 24} L 24 ${base} L 34 ${base}`;
  const addBeat = (x, opts = {}) => {
    const {
      pAmp = 5, prDep = 0, qAmp = 5, rAmp = 34, sAmp = 9,
      stShift = 0, stConcave = false, tAmp = 10, wide = false,
      noP = false, mShape = false, tInvert = false
    } = opts;
    const tHeight = tInvert ? -Math.abs(tAmp) : tAmp;
    if (!noP) {
      d += ` L ${x + 6} ${base} Q ${x + 12} ${base - pAmp} ${x + 18} ${base + prDep}`;
    } else {
      d += ` L ${x + 18} ${base}`;
    }
    if (wide) {
      d += ` L ${x + 22} ${base + 4} L ${x + 31} ${base - rAmp * 0.85} L ${x + 41} ${base + sAmp * 1.9} L ${x + 50} ${base + 3} Q ${x + 62} ${base + 14} ${x + 74} ${base}`;
    } else if (mShape) {
      d += ` L ${x + 24} ${base + 4} L ${x + 28} ${base - 18} L ${x + 31} ${base - 5} L ${x + 36} ${base - 26} L ${x + 40} ${base + 6} L ${x + 46} ${base} Q ${x + 58} ${base - tHeight} ${x + 70} ${base}`;
    } else {
      const qx = x + 23;
      const rx = x + 27;
      const sx = x + 31;
      const jx = x + 35;
      const jy = base - stShift;
      d += ` L ${qx} ${base + qAmp} L ${rx} ${base - rAmp} L ${sx} ${base + sAmp} L ${jx} ${jy}`;
      if (stShift >= 8 && !stConcave) {
        d += ` Q ${jx + 12} ${jy - 6} ${jx + 28} ${base - 4} L ${jx + 34} ${base}`;
      } else if (stConcave) {
        d += ` Q ${jx + 10} ${jy + 2} ${jx + 22} ${base - tHeight - 4} Q ${jx + 30} ${base - tHeight * 0.4} ${jx + 36} ${base}`;
      } else {
        d += ` L ${jx + 10} ${jy} Q ${jx + 20} ${base - tHeight} ${jx + 32} ${base}`;
      }
    }
  };

  if (profile === 'vtach') {
    for (let x = 36; x < 560; x += 38) {
      d += ` L ${x + 4} ${base + 12} L ${x + 15} ${base - 32} L ${x + 27} ${base + 24} L ${x + 36} ${base}`;
    }
  } else if (profile === 'afib') {
    const starts = [36, 98, 178, 232, 326, 384, 466, 518];
    let cur = 34;
    starts.forEach((sx, idx) => {
      while (cur + 10 < sx + 14) {
        const wob = ((cur + idx * 7) % 3) - 1;
        d += ` L ${cur + 5} ${base + wob * 2.2}`;
        cur += 10;
      }
      addBeat(sx, { noP: true, rAmp: 31, tAmp: 7 });
      cur = sx + 68;
    });
  } else if (profile === 'aflutter') {
    for (let x = 36; x < 540; x += 58) {
      d += ` L ${x + 7} ${base + 8} L ${x + 14} ${base - 5} L ${x + 21} ${base + 8} L ${x + 26} ${base - 30} L ${x + 30} ${base + 8} L ${x + 38} ${base - 5} L ${x + 45} ${base + 8} L ${x + 54} ${base - 5}`;
    }
  } else if (profile === 'svt') {
    for (let x = 34; x < 552; x += 42) {
      d += ` L ${x + 6} ${base} L ${x + 10} ${base + 4} L ${x + 14} ${base - 32} L ${x + 18} ${base + 7} L ${x + 24} ${base} Q ${x + 30} ${base - 7} ${x + 38} ${base}`;
    }
  } else if (profile === 'chb') {
    const qrsPositions = [110, 345, 520];
    let x = 40;
    while (x < 575) {
      const qHit = qrsPositions.find(q => Math.abs(q - x) < 16);
      if (qHit) {
        d += ` L ${qHit} ${base + 5} L ${qHit + 10} ${base - 28} L ${qHit + 22} ${base + 18} L ${qHit + 32} ${base} Q ${qHit + 44} ${base + 10} ${qHit + 56} ${base}`;
        x = qHit + 60;
      } else {
        d += ` L ${x + 6} ${base} Q ${x + 12} ${base - 7} ${x + 18} ${base}`;
        x += 62;
      }
    }
  } else if (profile === 'pvc') {
    const beats = [
      { x: 40, wide: false },
      { x: 140, wide: false },
      { x: 215, wide: true },
      { x: 355, wide: false },
      { x: 455, wide: false }
    ];
    beats.forEach(b => addBeat(b.x, b.wide ? { noP: true, wide: true, rAmp: 36, sAmp: 12 } : {}));
  } else if (profile === 'stemi') {
    for (let x = 40; x < 520; x += 92) addBeat(x, { stShift: 12, stConcave: false, rAmp: 34 });
  } else if (profile === 'pericarditis') {
    for (let x = 40; x < 520; x += 92) addBeat(x, { prDep: 3.5, stShift: 7, stConcave: true, tAmp: 11 });
  } else if (profile === 'nstemi') {
    for (let x = 40; x < 520; x += 92) addBeat(x, { stShift: -7, tInvert: true, tAmp: 9 });
  } else if (profile === 'arvc') {
    const xs = [40, 132, 224, 302, 412, 504];
    xs.forEach((x, i) => addBeat(x, i === 3 ? { noP: true, wide: true, rAmp: 30 } : { tInvert: true, tAmp: 10 }));
  } else if (profile === 'irbbb') {
    for (let x = 40; x < 520; x += 98) addBeat(x, { mShape: true });
  } else if (profile === 'nonspecific') {
    for (let x = 40; x < 520; x += 96) addBeat(x, { stShift: -2.5, tAmp: 3 });
  } else {
    for (let x = 40; x < 520; x += 102) addBeat(x, {});
  }

  d += ` L 594 ${base}`;
  return d;
}

// ============================================================================
// V10 HELPERS: IN-APP CONFIRMATION MODAL & ZERO-TYPING CUSTOM CASE BUILDER
// ============================================================================
function showConfirmDialog({ kicker = 'Confirm Action', title = 'Are you sure?', message = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'primary' } = {}) {
  if (!confirmModalBackdrop) return Promise.resolve(true);
  if (confirmModalResolver) {
    const prev = confirmModalResolver;
    confirmModalResolver = null;
    prev(false);
  }
  confirmModalKicker.textContent = kicker;
  confirmModalTitle.textContent = title;
  confirmModalMessage.textContent = message;
  confirmModalCancelBtn.textContent = cancelLabel;
  confirmModalOkBtn.textContent = confirmLabel;
  confirmModalOkBtn.className = tone === 'danger' ? 'btn-danger' : 'btn-primary';
  confirmModalBackdrop.classList.remove('hidden');
  confirmModalOkBtn.focus();
  return new Promise(resolve => {
    confirmModalResolver = resolve;
  });
}

function resolveConfirmDialog(answer) {
  if (confirmModalBackdrop) confirmModalBackdrop.classList.add('hidden');
  if (confirmModalResolver) {
    const fn = confirmModalResolver;
    confirmModalResolver = null;
    fn(Boolean(answer));
  }
}

const CUSTOM_NAME_POOLS = {
  male: ['Arjun Nair', 'Daniel Brooks', 'Karthik Rao', 'Omar Al-Harbi', 'Marcus Reid', 'Rohan Verma', 'David Kim'],
  female: ['Meera Menon', 'Hannah Patel', 'Nadia Hassan', 'Priya Iyer', 'Elena Morales', 'Claire Bennett', 'Sara Ahmed'],
  adult: ['Alex Morgan', 'Samira Kulkarni', 'Jordan Taylor', 'Robin Mathew', 'Casey Lin']
};

const CUSTOM_VITALS_PRESETS = {
  normal: { bpSys: 126, bpDia: 78, hr: 78, rr: 16, temp: 36.8, spo2: 98 },
  tachy: { bpSys: 112, bpDia: 72, hr: 158, rr: 21, temp: 36.9, spo2: 96 },
  shock: { bpSys: 86, bpDia: 54, hr: 124, rr: 26, temp: 36.7, spo2: 93 },
  htn: { bpSys: 214, bpDia: 122, hr: 112, rr: 26, temp: 36.9, spo2: 91 },
  brady: { bpSys: 94, bpDia: 58, hr: 36, rr: 17, temp: 36.6, spo2: 97 }
};

const CUSTOM_ONSET_TEXT = {
  acute_minutes: 'Started abruptly about 45 minutes ago while sitting still and has not eased up.',
  acute_hours: 'Began roughly 3 to 4 hours ago and has steadily become harder to ignore.',
  subacute_days: 'Has been building gradually over the past 4 days.',
  chronic_weeks: 'Has been recurring over the past few weeks, mainly during physical effort.',
  paroxysmal: 'Comes on out of nowhere in distinct episodes that start and stop suddenly.'
};

const CUSTOM_SEVERITY_TEXT = {
  mild: 'Mild and nagging, around 3–4/10 in intensity.',
  moderate: 'Moderate and clearly limiting usual activity, around 6/10.',
  severe: 'Severe and distressing, around 8–9/10 and hard to stay comfortable.'
};

const CUSTOM_CONDITION_TEMPLATES = {
  stemi: {
    label: 'Acute ST-Elevation MI (STEMI)',
    diagnosis: 'ST-Elevation Myocardial Infarction (STEMI)',
    aliases: ['STEMI', 'Acute MI', 'Myocardial infarction', 'Heart attack', 'ACS'],
    urgency: 'emergent',
    ecgProfile: 'stemi',
    onset: 'acute_minutes',
    severity: 'severe',
    vitals: { bpSys: 102, bpDia: 66, hr: 108, rr: 22, temp: 36.7, spo2: 95 },
    opening: "I've had a heavy, squeezing pressure right in the middle of my chest that won't let up.",
    symptoms: 'Crushing substernal chest pressure radiating toward the left shoulder and jaw, accompanied by cold sweats and nausea.',
    negatives: 'No fever, no sharp pleuritic catch with deep breaths, and no tearing back pain.',
    exam: 'Diaphoretic and uncomfortable; regular tachycardic rhythm with mild S4 gallop; lungs clear bilaterally.',
    ecg: 'Localized convex ST-segment elevation in leads II, III, and aVF with reciprocal ST depression in aVL.',
    troponin: 'Initial high-sensitivity troponin markedly elevated at 420 ng/L.',
    differentials: ['NSTEMI', 'Type A Aortic Dissection', 'Acute Pericarditis', 'Pulmonary Embolism']
  },
  nstemi: {
    label: 'Non-ST-Elevation MI (NSTEMI)',
    diagnosis: 'Non-ST-Elevation Myocardial Infarction (NSTEMI)',
    aliases: ['NSTEMI', 'Non-STEMI', 'Acute coronary syndrome', 'ACS'],
    urgency: 'emergent',
    ecgProfile: 'nstemi',
    onset: 'acute_hours',
    severity: 'moderate',
    vitals: { bpSys: 146, bpDia: 88, hr: 96, rr: 19, temp: 36.8, spo2: 97 },
    opening: "I've been getting a tight, heavy ache across my chest even while resting.",
    symptoms: 'Intermittent substernal chest tightness now occurring at rest, radiating to the left arm with mild breathlessness.',
    negatives: 'No fever, no relief from leaning forward, and no syncope.',
    exam: 'Alert, mild discomfort; heart sounds regular without murmur or friction rub; lungs clear.',
    ecg: 'Horizontal ST-segment depression and T-wave inversion in lateral leads without persistent ST elevation.',
    troponin: 'Initial high-sensitivity troponin elevated at 145 ng/L, rising on repeat sampling.',
    differentials: ['Unstable Angina', 'STEMI', 'Acute Pericarditis', 'GERD']
  },
  unstable_angina: {
    label: 'Unstable Angina',
    diagnosis: 'Unstable Angina',
    aliases: ['Unstable angina', 'Crescendo angina', 'ACS', 'Acute coronary syndrome'],
    urgency: 'emergent',
    ecgProfile: 'nonspecific',
    onset: 'subacute_days',
    severity: 'moderate',
    vitals: { bpSys: 140, bpDia: 84, hr: 88, rr: 18, temp: 36.8, spo2: 98 },
    opening: 'My usual chest tightness has started happening with much less effort and even while sitting.',
    symptoms: 'Crescendo exertional chest heaviness now occurring at rest for 15–20 minutes, partially eased by rest.',
    negatives: 'No fever, no cough, and no positional chest pain.',
    exam: 'Normal S1/S2 without murmurs or rubs; no peripheral edema; lungs clear.',
    ecg: 'Nonspecific ST-T wave flattening without persistent ST elevation.',
    troponin: 'Initial and repeat high-sensitivity troponin remain within the reference range.',
    differentials: ['NSTEMI', 'Stable Angina', 'Pericarditis']
  },
  stable_angina: {
    label: 'Stable Angina (Chronic Coronary Syndrome)',
    diagnosis: 'Stable Angina',
    aliases: ['Stable angina', 'Chronic coronary syndrome', 'Exertional angina', 'CAD'],
    urgency: 'stable',
    ecgProfile: 'normal',
    onset: 'chronic_weeks',
    severity: 'mild',
    vitals: { bpSys: 134, bpDia: 80, hr: 74, rr: 15, temp: 36.8, spo2: 98 },
    opening: 'Whenever I walk uphill or climb stairs quickly, my chest feels tight until I stop to catch my breath.',
    symptoms: 'Predictable substernal chest tightness provoked by exertion or cold air, reliably resolving within 5 minutes of rest.',
    negatives: 'No pain at rest, no diaphoresis, no syncope, and no nocturnal symptoms.',
    exam: 'Comfortable at rest; regular rate and rhythm, no murmurs, clear lungs, no ankle edema.',
    ecg: 'Resting 12-lead ECG while pain-free shows normal sinus rhythm with no acute ST-T changes.',
    differentials: ['Unstable Angina', 'Aortic Stenosis', 'Musculoskeletal chest pain']
  },
  pericarditis: {
    label: 'Acute Pericarditis',
    diagnosis: 'Acute Pericarditis',
    aliases: ['Pericarditis', 'Acute pericarditis'],
    urgency: 'stable',
    ecgProfile: 'pericarditis',
    onset: 'subacute_days',
    severity: 'moderate',
    vitals: { bpSys: 122, bpDia: 74, hr: 98, rr: 18, temp: 37.7, spo2: 98 },
    opening: 'I have a sharp chest pain that feels way worse when I lie flat or take a deep breath.',
    symptoms: 'Sharp central pleuritic chest pain worse when supine and coughing, noticeably relieved when sitting upright and leaning forward.',
    negatives: 'No tearing back pain, no crushing exertional pressure, and no leg swelling.',
    exam: 'Scratchy pericardial friction rub best heard along the left sternal border when leaning forward.',
    ecg: 'Widespread concave ST-segment elevation with PR-segment depression across multiple leads.',
    troponin: 'High-sensitivity troponin is within the normal reference range.',
    differentials: ['STEMI', 'Acute Myocarditis', 'Pulmonary Embolism']
  },
  tamponade: {
    label: 'Cardiac Tamponade',
    diagnosis: 'Cardiac Tamponade',
    aliases: ['Cardiac tamponade', 'Pericardial tamponade', 'Tamponade'],
    urgency: 'emergent',
    ecgProfile: 'normal',
    onset: 'acute_hours',
    severity: 'severe',
    vitals: { bpSys: 86, bpDia: 58, hr: 124, rr: 26, temp: 37.0, spo2: 94 },
    opening: "I feel dizzy, breathless, and like I'm about to pass out whenever I try to sit up.",
    symptoms: 'Rapidly worsening shortness of breath, lightheadedness, and dull chest fullness.',
    negatives: 'No productive cough, no unilateral leg swelling, and no tearing back pain.',
    exam: 'Distended neck veins, muffled heart sounds, hypotension, and pulsus paradoxus > 15 mmHg.',
    ecg: 'Sinus tachycardia with low QRS voltage and subtle electrical alternans.',
    echo: 'Large circumferential pericardial effusion with diastolic right ventricular collapse.',
    differentials: ['Pulmonary Embolism', 'Tension Pneumothorax', 'Cardiogenic Shock', 'STEMI']
  },
  dissection: {
    label: 'Type A Aortic Dissection',
    diagnosis: 'Type A Aortic Dissection',
    aliases: ['Aortic dissection', 'Type A dissection', 'Acute aortic syndrome'],
    urgency: 'emergent',
    ecgProfile: 'normal',
    onset: 'acute_minutes',
    severity: 'severe',
    vitals: { bpSys: 196, bpDia: 102, hr: 114, rr: 22, temp: 36.8, spo2: 96 },
    opening: 'Out of nowhere I got the worst ripping pain in my chest shooting straight between my shoulder blades.',
    symptoms: 'Abrupt, maximal-at-onset tearing chest pain radiating to the interscapular back with diaphoresis.',
    negatives: 'No fever, no pleuritic relief on leaning forward, and no gradual exertional buildup.',
    exam: 'Asymmetric radial pulses with a >20 mmHg systolic BP gap between arms and a new early diastolic decrescendo murmur.',
    ecg: 'Sinus tachycardia with left ventricular hypertrophy strain pattern; no acute localized ST elevation.',
    differentials: ['STEMI', 'Pulmonary Embolism', 'Acute Pericarditis']
  },
  afib: {
    label: 'Atrial Fibrillation (AFib)',
    diagnosis: 'Atrial Fibrillation',
    aliases: ['AFib', 'A-fib', 'Atrial fibrillation'],
    urgency: 'stable',
    ecgProfile: 'afib',
    onset: 'acute_hours',
    severity: 'mild',
    vitals: { bpSys: 126, bpDia: 78, hr: 132, rr: 18, temp: 36.8, spo2: 97 },
    opening: 'My heart feels like it is fluttering and beating completely out of rhythm.',
    symptoms: 'Irregular palpitations with mild fatigue and light exertional breathlessness.',
    negatives: 'No crushing chest pain, no syncope, and no fever.',
    exam: 'Irregularly irregular pulse with variable S1 intensity; lungs clear without crackles.',
    ecg: 'Irregularly irregular narrow-complex rhythm at ~130 bpm with absent discrete P waves.',
    differentials: ['Atrial Flutter', 'SVT (AVNRT)', 'Premature Ventricular Complexes']
  },
  aflutter: {
    label: 'Typical Atrial Flutter',
    diagnosis: 'Typical Atrial Flutter',
    aliases: ['Atrial flutter', 'Flutter', 'Typical atrial flutter'],
    urgency: 'stable',
    ecgProfile: 'aflutter',
    onset: 'acute_hours',
    severity: 'moderate',
    vitals: { bpSys: 130, bpDia: 80, hr: 150, rr: 19, temp: 36.8, spo2: 98 },
    opening: 'My heart started racing steadily and feels like it is stuck on fast forward.',
    symptoms: 'Persistent rapid regular palpitations with mild dizziness when standing quickly.',
    negatives: 'No crushing chest pressure, no fainting, and no fever.',
    exam: 'Regular rapid pulse near 150 bpm; heart sounds crisp without murmurs; clear lungs.',
    ecg: 'Regular narrow-complex tachycardia at 150 bpm with classic sawtooth flutter waves in inferior leads.',
    differentials: ['Atrial Fibrillation', 'AVNRT (SVT)', 'Sinus Tachycardia']
  },
  svt: {
    label: 'SVT (AVNRT)',
    diagnosis: 'Supraventricular Tachycardia (AVNRT)',
    aliases: ['SVT', 'AVNRT', 'Supraventricular tachycardia', 'PSVT'],
    urgency: 'stable',
    ecgProfile: 'svt',
    onset: 'paroxysmal',
    severity: 'moderate',
    vitals: { bpSys: 112, bpDia: 72, hr: 186, rr: 20, temp: 36.8, spo2: 99 },
    opening: 'My heart suddenly started pounding super fast out of nowhere like a switch flipped on.',
    symptoms: 'Abrupt-onset rapid pounding in the chest and neck with mild lightheadedness.',
    negatives: 'No chest pressure radiating to the arm, no syncope, and no fever.',
    exam: 'Very fast, strictly regular pulse near 186 bpm; clear lungs; normal perfusion.',
    ecg: 'Regular narrow-complex tachycardia at 186 bpm without clearly visible preceding P waves.',
    differentials: ['Atrial Flutter', 'Atrial Fibrillation', 'Ventricular Tachycardia']
  },
  vtach: {
    label: 'Sustained Ventricular Tachycardia (VTach)',
    diagnosis: 'Sustained Monomorphic Ventricular Tachycardia',
    aliases: ['VTach', 'VT', 'Ventricular tachycardia', 'Monomorphic VT'],
    urgency: 'emergent',
    ecgProfile: 'vtach',
    onset: 'acute_minutes',
    severity: 'severe',
    vitals: { bpSys: 96, bpDia: 62, hr: 172, rr: 23, temp: 36.8, spo2: 94 },
    opening: 'My heart is racing uncontrollably and the room feels like it is closing in on me.',
    symptoms: 'Sustained rapid palpitations with presyncope, chest tightness, and clammy skin.',
    negatives: 'No fever, no positional change, and no cough.',
    exam: 'Pale, diaphoretic, rapid weak pulse; variable S1 intensity; cool extremities.',
    ecg: 'Regular wide-complex tachycardia at 172 bpm with AV dissociation and occasional capture beats.',
    differentials: ['SVT with aberrancy', 'Atrial Flutter with BBB', 'STEMI']
  },
  chb: {
    label: 'Complete Heart Block (3rd-Degree AV Block)',
    diagnosis: 'Complete Atrioventricular Block',
    aliases: ['Complete heart block', 'Third-degree AV block', 'CHB', 'Complete AV block'],
    urgency: 'emergent',
    ecgProfile: 'chb',
    onset: 'acute_hours',
    severity: 'severe',
    vitals: { bpSys: 94, bpDia: 56, hr: 34, rr: 18, temp: 36.6, spo2: 96 },
    opening: 'I nearly blacked out twice today and feel completely wiped out even sitting down.',
    symptoms: 'Recurrent near-syncope, profound fatigue, and dizziness unrelated to meals or standing.',
    negatives: 'No chest tearing pain, no palpitations, and no fever.',
    exam: 'Markedly bradycardic regular pulse at 34 bpm with intermittent cannon A waves in the neck veins.',
    ecg: 'Complete AV dissociation with regular P waves independent of a slow regular escape rhythm at 34 bpm.',
    differentials: ['Sinus Node Dysfunction', 'Second-Degree AV Block', 'Vasovagal Syncope']
  },
  hfref: {
    label: 'Decompensated Heart Failure (HFrEF)',
    diagnosis: 'Heart Failure with Reduced Ejection Fraction (HFrEF)',
    aliases: ['Heart failure', 'HFrEF', 'CHF', 'Congestive heart failure', 'Decompensated heart failure'],
    urgency: 'stable',
    ecgProfile: 'nonspecific',
    onset: 'subacute_days',
    severity: 'moderate',
    vitals: { bpSys: 116, bpDia: 72, hr: 96, rr: 22, temp: 36.8, spo2: 93 },
    opening: "I've been waking up gasping for air at night and my shoes barely fit because my ankles are so swollen.",
    symptoms: 'Worsening exertional dyspnea, orthopnea needing three pillows, paroxysmal nocturnal dyspnea, and bilateral ankle swelling.',
    negatives: 'No fever, no sharp pleuritic pain, and no hemoptysis.',
    exam: 'Elevated JVP, bibasilar lung crackles, displaced apex beat with S3 gallop, and pitting bilateral leg edema.',
    echo: 'Dilated left ventricle with severely reduced ejection fraction (LVEF ~30%).',
    differentials: ['HFpEF', 'COPD exacerbation', 'Pneumonia', 'Nephrotic syndrome']
  },
  aortic_stenosis: {
    label: 'Severe Aortic Stenosis',
    diagnosis: 'Aortic Stenosis',
    aliases: ['Aortic stenosis', 'Severe aortic stenosis', 'AS'],
    urgency: 'stable',
    ecgProfile: 'normal',
    onset: 'chronic_weeks',
    severity: 'moderate',
    vitals: { bpSys: 124, bpDia: 78, hr: 72, rr: 17, temp: 36.7, spo2: 97 },
    opening: 'I get short of breath and nearly fainted when climbing the stairs yesterday.',
    symptoms: 'Exertional dyspnea, lightheadedness/presyncope on stairs, and occasional exertional chest tightness.',
    negatives: 'No fever, no orthopnea, and no tearing back pain.',
    exam: 'Harsh late-peaking crescendo-decrescendo systolic murmur at the right upper sternal border radiating to the carotids, with slow-rising pulse.',
    echo: 'Heavily calcified trileaflet aortic valve with severely restricted opening and high mean gradient.',
    differentials: ['Hypertrophic Cardiomyopathy', 'Stable Angina', 'Mitral Regurgitation']
  },
  endocarditis: {
    label: 'Infective Endocarditis',
    diagnosis: 'Infective Endocarditis',
    aliases: ['Endocarditis', 'Infective endocarditis', 'IE'],
    urgency: 'emergent',
    ecgProfile: 'normal',
    onset: 'subacute_days',
    severity: 'moderate',
    vitals: { bpSys: 108, bpDia: 66, hr: 110, rr: 20, temp: 38.8, spo2: 97 },
    opening: "I've had fevers, chills, and drenching night sweats for days and feel weaker every morning.",
    symptoms: 'Persistent high fevers, chills, night sweats, fatigue, and mild breathlessness following a recent dental procedure.',
    negatives: 'No tearing chest pain, no positional relief, and no wheezing.',
    exam: 'Febrile and tachycardic; new regurgitant heart murmur and splinter hemorrhages under the fingernails.',
    echo: 'Mobile echogenic vegetation attached to the mitral valve leaflet with moderate regurgitation.',
    differentials: ['Acute Pericarditis', 'Acute Myocarditis', 'Pneumonia / Sepsis']
  },
  myocarditis: {
    label: 'Acute Myocarditis',
    diagnosis: 'Acute Myocarditis',
    aliases: ['Myocarditis', 'Acute myocarditis'],
    urgency: 'emergent',
    ecgProfile: 'nonspecific',
    onset: 'subacute_days',
    severity: 'moderate',
    vitals: { bpSys: 112, bpDia: 70, hr: 106, rr: 20, temp: 37.5, spo2: 96 },
    opening: 'Ever since my flu-like bug last week, I have had dull chest discomfort and get winded walking across the room.',
    symptoms: 'Progressive exertional dyspnea, fatigue, intermittent palpitations, and dull chest ache following a recent viral illness.',
    negatives: 'No tearing back pain, no relief strictly by leaning forward, and no classic angina relief with rest.',
    exam: 'Tachycardic with soft S1 and subtle S3 gallop; mild bibasilar crackles.',
    ecg: 'Sinus tachycardia with diffuse nonspecific ST-T changes.',
    troponin: 'High-sensitivity troponin significantly elevated at 310 ng/L.',
    differentials: ['Acute Pericarditis', 'NSTEMI', 'Dilated Cardiomyopathy']
  }
};

function getSavedCustomCases() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_CASES_KEY));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomCaseLocal(item) {
  const list = getSavedCustomCases().filter(c => c.id !== item.id);
  list.unshift(item);
  try {
    localStorage.setItem(CUSTOM_CASES_KEY, JSON.stringify(list.slice(0, 15)));
  } catch {}
}

function deleteCustomCaseLocal(id) {
  const list = getSavedCustomCases().filter(c => c.id !== id);
  try {
    localStorage.setItem(CUSTOM_CASES_KEY, JSON.stringify(list));
  } catch {}
  renderSavedCustomCases();
}

function setCustomCaseFeedback(msg, tone) {
  if (!customCaseFeedback) return;
  customCaseFeedback.classList.remove('hidden', 'ok', 'err');
  if (!msg) {
    customCaseFeedback.textContent = '';
    customCaseFeedback.classList.add('hidden');
    return;
  }
  customCaseFeedback.textContent = msg;
  if (tone) customCaseFeedback.classList.add(tone);
}

function populateCustomNames(sex, keepCurrent = false) {
  const sel = document.getElementById('ccPatientNameSelect');
  if (!sel) return;
  const current = keepCurrent ? sel.value : '';
  const pool = CUSTOM_NAME_POOLS[sex] || CUSTOM_NAME_POOLS.adult;
  sel.replaceChildren(...pool.map(n => new Option(n, n)));
  if (current && pool.includes(current)) {
    sel.value = current;
  } else {
    sel.value = pool[Math.floor(Math.random() * pool.length)];
  }
}

function setVitalTag(el, text, tone) {
  if (!el) return;
  el.textContent = text;
  el.className = 'vital-status-tag';
  if (tone) el.classList.add(tone);
}

function syncCustomVitalReadouts() {
  const ageRange = document.getElementById('ccAgeRange');
  const sysRange = document.getElementById('ccBpSysRange');
  const diaRange = document.getElementById('ccBpDiaRange');
  const hrRange = document.getElementById('ccHrRange');
  const rrRange = document.getElementById('ccRrRange');
  const tempRange = document.getElementById('ccTempRange');
  const spo2Range = document.getElementById('ccSpo2Range');
  if (!sysRange || !diaRange) return;

  const age = Number(ageRange?.value || 58);
  const sys = Number(sysRange.value);
  let dia = Number(diaRange.value);
  if (dia >= sys - 10) {
    dia = Math.max(30, sys - 15);
    diaRange.value = String(dia);
  }
  const hr = Number(hrRange.value);
  const rr = Number(rrRange.value);
  const temp = Number(tempRange.value);
  const spo2 = Number(spo2Range.value);

  const setText = (id, txt) => {
    const n = document.getElementById(id);
    if (n) n.textContent = txt;
  };
  setText('ccAgeVal', `${age} yrs`);
  setText('ccBpSysVal', `${sys} mmHg`);
  setText('ccBpDiaVal', `${dia} mmHg`);
  setText('ccHrVal', `${hr} bpm`);
  setText('ccRrVal', `${rr} /min`);
  setText('ccTempVal', `${temp.toFixed(1)} °C`);
  setText('ccSpo2Val', `${spo2}%`);

  if (sys < 90) setVitalTag(document.getElementById('ccBpTag'), 'Hypotensive', 'alert');
  else if (sys >= 180 || dia >= 115) setVitalTag(document.getElementById('ccBpTag'), 'Severe HTN', 'alert');
  else if (sys >= 140 || dia >= 90) setVitalTag(document.getElementById('ccBpTag'), 'Elevated', 'warn');
  else setVitalTag(document.getElementById('ccBpTag'), 'Normal', '');

  if (hr < 50) setVitalTag(document.getElementById('ccHrTag'), 'Bradycardic', 'alert');
  else if (hr >= 130) setVitalTag(document.getElementById('ccHrTag'), 'Severe Tachy', 'alert');
  else if (hr > 100) setVitalTag(document.getElementById('ccHrTag'), 'Tachycardic', 'warn');
  else setVitalTag(document.getElementById('ccHrTag'), 'Normal', '');

  if (rr >= 24 || rr <= 10) setVitalTag(document.getElementById('ccRrTag'), rr >= 24 ? 'Tachypneic' : 'Bradypneic', 'alert');
  else if (rr > 20) setVitalTag(document.getElementById('ccRrTag'), 'Elevated', 'warn');
  else setVitalTag(document.getElementById('ccRrTag'), 'Normal', '');

  if (temp >= 38.0) setVitalTag(document.getElementById('ccTempTag'), 'Febrile', 'alert');
  else if (temp <= 35.5) setVitalTag(document.getElementById('ccTempTag'), 'Hypothermic', 'warn');
  else setVitalTag(document.getElementById('ccTempTag'), 'Normal', '');

  if (spo2 < 92) setVitalTag(document.getElementById('ccSpo2Tag'), 'Hypoxic', 'alert');
  else if (spo2 < 95) setVitalTag(document.getElementById('ccSpo2Tag'), 'Borderline', 'warn');
  else setVitalTag(document.getElementById('ccSpo2Tag'), 'Normal', '');
}

function applyCustomVitalsObject(v) {
  if (!v) return;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val != null) el.value = String(val);
  };
  setVal('ccBpSysRange', v.bpSys);
  setVal('ccBpDiaRange', v.bpDia);
  setVal('ccHrRange', v.hr);
  setVal('ccRrRange', v.rr);
  setVal('ccTempRange', v.temp);
  setVal('ccSpo2Range', v.spo2);
  syncCustomVitalReadouts();
}

function applyConditionTemplate(condKey) {
  const tpl = CUSTOM_CONDITION_TEMPLATES[condKey] || CUSTOM_CONDITION_TEMPLATES.stemi;
  const urg = document.getElementById('ccUrgency');
  const onset = document.getElementById('ccOnsetSelect');
  const sev = document.getElementById('ccSeveritySelect');
  const ecg = document.getElementById('ccEcgProfile');
  if (urg) urg.value = tpl.urgency;
  if (onset) onset.value = tpl.onset;
  if (sev) sev.value = tpl.severity;
  if (ecg) ecg.value = tpl.ecgProfile;
  applyCustomVitalsObject(tpl.vitals);
}

function initCustomCaseBuilder() {
  const condSelect = document.getElementById('ccConditionSelect');
  if (!condSelect) return;
  condSelect.replaceChildren(
    ...Object.entries(CUSTOM_CONDITION_TEMPLATES).map(([key, tpl]) => new Option(tpl.label, key))
  );
  condSelect.value = 'stemi';
  condSelect.addEventListener('change', () => applyConditionTemplate(condSelect.value));

  const sexSel = document.getElementById('ccSex');
  populateCustomNames(sexSel ? sexSel.value : 'male', false);
  if (sexSel) {
    sexSel.addEventListener('change', () => populateCustomNames(sexSel.value, false));
  }

  const shuffleBtn = document.getElementById('shuffleCustomNameBtn');
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', () => {
      const sel = document.getElementById('ccPatientNameSelect');
      const pool = CUSTOM_NAME_POOLS[sexSel ? sexSel.value : 'male'] || CUSTOM_NAME_POOLS.adult;
      if (!sel || pool.length < 2) return;
      const others = pool.filter(n => n !== sel.value);
      sel.value = others[Math.floor(Math.random() * others.length)];
    });
  }

  const riskChips = document.getElementById('ccRiskChips');
  if (riskChips) {
    riskChips.querySelectorAll('.risk-chip').forEach(chip => {
      chip.addEventListener('click', () => chip.classList.toggle('active'));
    });
  }

  const presetRow = document.getElementById('ccVitalsPresets');
  if (presetRow) {
    presetRow.querySelectorAll('.preset-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = CUSTOM_VITALS_PRESETS[btn.dataset.vpreset];
        if (preset) applyCustomVitalsObject(preset);
      });
    });
  }

  ['ccAgeRange', 'ccBpSysRange', 'ccBpDiaRange', 'ccHrRange', 'ccRrRange', 'ccTempRange', 'ccSpo2Range'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', syncCustomVitalReadouts);
  });

  if (customCaseModalBackdrop) {
    customCaseModalBackdrop.querySelectorAll('.stepper-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.target);
        if (!target) return;
        const step = Number(btn.dataset.delta || 1);
        const min = Number(target.min);
        const max = Number(target.max);
        const next = Math.min(max, Math.max(min, Number(target.value) + step));
        target.value = target.step && target.step.includes('.') ? next.toFixed(1) : String(Math.round(next));
        syncCustomVitalReadouts();
      });
    });
  }

  applyConditionTemplate('stemi');
}

function openCustomCaseModal() {
  setCustomCaseFeedback('', '');
  syncCustomVitalReadouts();
  if (customCaseModalBackdrop) {
    customCaseModalBackdrop.classList.remove('hidden');
    const body = customCaseModalBackdrop.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
  }
}

function closeCustomCaseModal() {
  if (customCaseModalBackdrop) customCaseModalBackdrop.classList.add('hidden');
}

function readCustomCaseForm() {
  const condKey = document.getElementById('ccConditionSelect')?.value || 'stemi';
  const tpl = CUSTOM_CONDITION_TEMPLATES[condKey] || CUSTOM_CONDITION_TEMPLATES.stemi;
  const patientName = document.getElementById('ccPatientNameSelect')?.value || 'Arjun Nair';
  const age = Number(document.getElementById('ccAgeRange')?.value || 58);
  const sex = document.getElementById('ccSex')?.value || 'male';
  const urgencyTier = document.getElementById('ccUrgency')?.value || tpl.urgency;
  const onsetKey = document.getElementById('ccOnsetSelect')?.value || tpl.onset;
  const sevKey = document.getElementById('ccSeveritySelect')?.value || tpl.severity;
  const ecgProfile = document.getElementById('ccEcgProfile')?.value || tpl.ecgProfile;

  const bpSys = Number(document.getElementById('ccBpSysRange')?.value || 128);
  let bpDia = Number(document.getElementById('ccBpDiaRange')?.value || 78);
  if (bpDia >= bpSys - 10) bpDia = Math.max(30, bpSys - 15);
  const hrNum = Number(document.getElementById('ccHrRange')?.value || 84);
  const rrNum = Number(document.getElementById('ccRrRange')?.value || 16);
  const tempNum = Number(document.getElementById('ccTempRange')?.value || 36.8);
  const spo2Num = Number(document.getElementById('ccSpo2Range')?.value || 98);

  const selectedRisks = [...document.querySelectorAll('#ccRiskChips .risk-chip.active')]
    .map(b => b.dataset.risk)
    .filter(Boolean);
  const pastHistory = selectedRisks.length
    ? `History notable for: ${selectedRisks.join(', ')}.`
    : 'No major chronic medical conditions or regular medications reported.';

  return {
    id: 'cc-' + Date.now().toString(36),
    title: `${patientName} · Custom Case`,
    conditionLabel: tpl.label,
    patientName,
    age,
    sex,
    urgencyTier,
    diagnosis: tpl.diagnosis,
    diagnosisAliases: tpl.aliases,
    opening: tpl.opening,
    symptoms: `${tpl.symptoms} Severity: ${CUSTOM_SEVERITY_TEXT[sevKey] || CUSTOM_SEVERITY_TEXT.moderate}`,
    onset: CUSTOM_ONSET_TEXT[onsetKey] || CUSTOM_ONSET_TEXT.acute_hours,
    negatives: tpl.negatives,
    pastHistory,
    bpSys,
    bpDia,
    hrNum,
    rrNum,
    tempNum,
    spo2Num,
    bp: `${bpSys}/${bpDia} mmHg`,
    hr: `${hrNum} bpm`,
    rr: `${rrNum}/min`,
    temp: `${tempNum.toFixed(1)} °C`,
    spo2: `${spo2Num}% room air`,
    exam: tpl.exam,
    ecgProfile,
    ecg: tpl.ecg || '',
    troponin: tpl.troponin || '',
    echo: tpl.echo || '',
    differentials: tpl.differentials
  };
}

function renderSavedCustomCases() {
  if (!savedCustomCasesWrap || !savedCustomCasesList) return;
  const list = getSavedCustomCases();
  savedCustomCasesList.replaceChildren();
  savedCustomCasesWrap.classList.toggle('hidden', list.length === 0);
  list.forEach(item => {
    const row = document.createElement('div');
    row.className = 'saved-custom-row';
    const meta = document.createElement('div');
    meta.className = 'saved-custom-meta';
    const title = document.createElement('strong');
    title.textContent = `${item.patientName}, ${item.age}y`;
    const sub = document.createElement('span');
    const acuityText = item.urgencyTier === 'emergent' ? 'Urgent / Emergency' : 'Stable / Outpatient';
    sub.textContent = `${acuityText} · ${item.bp || 'Custom vitals'}`;
    meta.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'saved-custom-actions';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-outline btn-sm';
    playBtn.textContent = 'Play';
    playBtn.addEventListener('click', () => startCustomCaseSession(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-ghost btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteCustomCaseLocal(item.id));

    actions.append(playBtn, delBtn);
    row.append(meta, actions);
    savedCustomCasesList.appendChild(row);
  });
}

async function startCustomCaseSession(customCase) {
  setNotice(setupNoticeBanner, '');
  if (!aiOnline) {
    setNotice(setupNoticeBanner, 'Connect an AI engine in the top-right AI Settings before starting a custom case.');
    return;
  }
  startConsultationBtn.disabled = true;
  startBtnLabel.textContent = 'Starting custom case...';
  try {
    activeSessionId = createSessionId();
    const res = await fetch('/api/start-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: activeSessionId,
        supportLevel: selectedSupportLevel,
        timeMode: selectedTimeMode,
        smartOrdering: true,
        customCase,
        aiConfig: activeAiConfig
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(setupNoticeBanner, data.error || 'Could not start custom case.');
      return;
    }
    launchInterviewWorkspace(data);
  } catch {
    showConnectivityIssue(INTERNET_RETRY_MSG);
    setNotice(setupNoticeBanner, INTERNET_RETRY_MSG);
  } finally {
    updateCaseReadiness();
  }
}


// ============================================================================
// DARK MODE THEME ENGINE (ANIMATED TOP-LEFT CORNER CIRCULAR REVEAL)
// ============================================================================
function getActiveTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.dataset.theme = 'dark';
  } else {
    delete document.documentElement.dataset.theme;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {}
  syncThemeToggleUi();
}

function syncThemeToggleUi() {
  const isDark = getActiveTheme() === 'dark';
  if (themeToggleBtn) {
    themeToggleBtn.setAttribute('aria-checked', String(isDark));
    themeToggleBtn.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    themeToggleBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#08101c' : '#162b49');
  }
}

function initTheme() {
  let saved = 'light';
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {}
  applyTheme(saved);
}

function toggleThemeWithCornerAnimation() {
  if (isThemeAnimating) return;
  const nextTheme = getActiveTheme() === 'dark' ? 'light' : 'dark';
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion) {
    applyTheme(nextTheme);
    return;
  }

  // Native smooth top-left corner (0, 0) circular sweep via View Transitions API
  if (typeof document.startViewTransition === 'function') {
    isThemeAnimating = true;
    const transition = document.startViewTransition(() => {
      applyTheme(nextTheme);
    });
    transition.ready.then(() => {
      const endRadius = Math.hypot(window.innerWidth, window.innerHeight);
      document.documentElement.animate(
        {
          clipPath: [
            'circle(0px at 0px 0px)',
            `circle(${endRadius}px at 0px 0px)`
          ]
        },
        {
          duration: 580,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    }).catch(() => {});
    transition.finished.finally(() => {
      isThemeAnimating = false;
    });
    return;
  }

  // Fallback top-left corner circular ripple for browsers without View Transitions
  isThemeAnimating = true;
  const ripple = document.createElement('div');
  ripple.className = 'theme-corner-ripple';
  ripple.style.backgroundColor = nextTheme === 'dark' ? '#08101c' : '#f7f5f0';
  document.body.appendChild(ripple);
  void ripple.offsetWidth;
  ripple.classList.add('expand');
  setTimeout(() => {
    applyTheme(nextTheme);
    ripple.classList.add('fade');
    setTimeout(() => {
      ripple.remove();
      isThemeAnimating = false;
    }, 240);
  }, 320);
}

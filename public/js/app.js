function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, function (m) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
  });
}

const activeModalReturnFocus = new WeakMap();
const MODAL_CLOSE_HANDLERS = {
  feedbackModal: () => closeFeedbackModal(),
  recorderModal: () => closeRecorderModal(),
  createFolderModal: () => closeCreateFolderModal(),
  createSuiteModal: () => closeCreateSuiteModal(),
  historyDetailModal: () => closeHistoryModal(),
  storyFormModal: () => closeStoryModal(),
  criterionFormModal: () => closeCriterionModal(),
  editTraceabilityModal: () => closeEditTraceabilityModal()
};

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
  ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
}

function getTopOpenModal() {
  const overlays = Array.from(document.querySelectorAll('.modal-overlay[role="dialog"]')).filter(
    (el) => el.style.display && el.style.display !== 'none'
  );
  if (overlays.length === 0) return null;
  overlays.sort((a, b) => (parseInt(a.style.zIndex || '0', 10) - parseInt(b.style.zIndex || '0', 10)));
  return overlays[overlays.length - 1];
}

function openAccessibleModal(modal, initialFocusEl) {
  if (!modal) return;
  if (document.activeElement && document.activeElement !== document.body && !modal.contains(document.activeElement)) {
    activeModalReturnFocus.set(modal, document.activeElement);
  }
  modal.style.display = 'flex';
  setTimeout(() => {
    const target = initialFocusEl || getFocusableElements(modal)[0];
    if (target && typeof target.focus === 'function') target.focus();
  }, 50);
}

function closeAccessibleModal(modal) {
  if (!modal) return;
  modal.style.display = 'none';
  const prev = activeModalReturnFocus.get(modal);
  activeModalReturnFocus.delete(modal);
  if (prev && prev.isConnected && typeof prev.focus === 'function') {
    prev.focus();
  }
}

document.addEventListener('keydown', (e) => {
  const modal = getTopOpenModal();
  if (!modal) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    const closer = MODAL_CLOSE_HANDLERS[modal.id];
    if (closer) closer();
    else closeAccessibleModal(modal);
    return;
  }
  if (e.key === 'Tab') {
    const focusables = getFocusableElements(modal);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }
});

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[role="tablist"]').forEach((tablist) => {
    tablist.addEventListener('keydown', (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1 || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      e.preventDefault();
      const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % tabs.length : (idx - 1 + tabs.length) % tabs.length;
      tabs[nextIdx].focus();
      tabs[nextIdx].click();
    });
  });
});

function showSnackbar(opts, secondArg, thirdArg) {
  let message = '';
  let title = '';
  let type = 'info';
  let duration = 3500;

  if (typeof opts === 'string') {
    message = opts;
    if (secondArg) type = secondArg;
    if (thirdArg) title = thirdArg;
  } else if (typeof opts === 'object' && opts !== null) {
    message = opts.message || opts.text || '';
    title = opts.title || '';
    type = opts.type || opts.icon || 'info';
    duration = opts.duration || opts.timer || 3500;
  }

  let container = document.getElementById('snackbarContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'snackbarContainer';
    document.body.appendChild(container);
  }

  const snackbar = document.createElement('div');
  snackbar.className = `snackbar snackbar-${type}`;

  let iconSvg = '';
  if (type === 'success') {
    iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  } else if (type === 'error') {
    iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>';
  } else if (type === 'warning') {
    iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
  } else {
    iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
  }

  const titleHtml = title ? `<div class="snackbar-title">${escapeHtml(title)}</div>` : '';
  const messageHtml = message ? `<div class="snackbar-message">${escapeHtml(message)}</div>` : '';

  snackbar.innerHTML = `
        <div class="snackbar-icon-wrapper">${iconSvg}</div>
        <div class="snackbar-content">
          ${titleHtml}
          ${messageHtml}
        </div>
        <button type="button" class="snackbar-close" aria-label="Close">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      `;

  container.appendChild(snackbar);

  requestAnimationFrame(() => {
    snackbar.classList.add('show');
  });

  const timer = setTimeout(() => {
    dismissSnackbar(snackbar);
  }, duration);

  const closeBtn = snackbar.querySelector('.snackbar-close');
  if (closeBtn) {
    closeBtn.onclick = () => {
      clearTimeout(timer);
      dismissSnackbar(snackbar);
    };
  }

  function dismissSnackbar(el) {
    el.classList.remove('show');
    el.classList.add('hide');
    setTimeout(() => {
      if (el.parentElement) el.parentElement.removeChild(el);
    }, 280);
  }
}
window.showSnackbar = showSnackbar;

let steps = [];
let isGeneratingScript = false;
let latestGeneratedCode = '';
let currentHistoryId = null;
let currentViewedHistory = null;
let appConfig = null;
let userFolders = []; // Projects
let userProjects = userFolders; // Alias
let currentProjectSuites = [];
let projectSuitesCache = new Map();
let suiteStoriesCache = new Map(); // suiteId -> SuiteStoryNode[]
let expandedStories = {}; // storyId -> bool

const CLIENT_CACHE_TTL_MS = 30000;
const projectSuitesLoadedAt = new Map();
const historyDetailCache = new Map();
let workspaceLoaded = false;
let workspaceCacheAt = 0;
let workspaceDirty = true;
let workspaceLoadPromise = null;

function markWorkspaceCacheDirty(historyId) {
  workspaceDirty = true;
  if (historyId === '*') {
    historyDetailCache.clear();
    projectSuitesLoadedAt.clear();
  } else if (historyId) {
    historyDetailCache.delete(historyId);
  }
}

function resetWorkspaceCaches() {
  allHistoryData = [];
  userFolders = [];
  userProjects = userFolders;
  currentProjectSuites = [];
  projectSuitesCache.clear();
  projectSuitesLoadedAt.clear();
  suiteStoriesCache.clear();
  historyDetailCache.clear();
  if (typeof allUserApiKeys !== 'undefined') allUserApiKeys = [];
  if (typeof apiKeysLoaded !== 'undefined') apiKeysLoaded = false;
  if (typeof apiKeysCacheAt !== 'undefined') apiKeysCacheAt = 0;
  if (typeof apiKeysDirty !== 'undefined') apiKeysDirty = true;
  workspaceLoaded = false;
  workspaceCacheAt = 0;
  workspaceDirty = true;
  workspaceLoadPromise = null;
}

function truncateSelectLabel(text, maxLen) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const limit = maxLen || 48;
  if (s.length <= limit) return s;
  return s.slice(0, Math.max(4, limit - 3)).trimEnd() + '...';
}

function syncSelectTitle(selectEl) {
  if (!selectEl) return;
  const opt = selectEl.options && selectEl.selectedIndex >= 0 ? selectEl.options[selectEl.selectedIndex] : null;
  const full = opt ? (opt.getAttribute('data-full-label') || opt.getAttribute('title') || opt.textContent || '') : '';
  selectEl.title = full;
}

/**
 * Load the current user's projects and populate the builder's project selector.
 * Keeps the current selection if it still exists.
 */
async function loadFolders() {
  const select = document.getElementById('folderSelect');
  if (!select || !authToken) return;
  const previous = select.value;
  try {
    const res = await fetch('/api/v1/projects', { headers: getAuthHeaders() });
    const data = await res.json();
    if (!data.success) return;
    userFolders = data.projects || data.folders || [];
    userProjects = userFolders;
    select.innerHTML = '<option value="">' + escapeHtml(t('opt_select_project_first')) + '</option>' +
      userFolders.map(f => {
        const fullLabel = f.name + ' (' + (f.scenarioCount || 0) + ')';
        const shortLabel = truncateSelectLabel(f.name, 38) + ' (' + (f.scenarioCount || 0) + ')';
        return '<option value="' + f.id + '" title="' + escapeHtml(fullLabel) + '" data-full-label="' + escapeHtml(fullLabel) + '">' + escapeHtml(shortLabel) + '</option>';
      }).join('');
    if (previous && userFolders.some(f => f.id === previous)) {
      select.value = previous;
    }
    syncSelectTitle(select);
    await onProjectChange();
  } catch (err) {
    // Non-fatal: leave the selector as-is.
  }
}
window.loadProjects = loadFolders;

async function onProjectChange() {
  const folderSelect = document.getElementById('folderSelect');
  const suiteSelect = document.getElementById('suiteSelect');
  const btnNewSuite = document.getElementById('btnNewSuite');
  if (!folderSelect || !suiteSelect) return;
  syncSelectTitle(folderSelect);
  const projectId = folderSelect.value;
  if (!projectId) {
    suiteSelect.disabled = true;
    if (btnNewSuite) btnNewSuite.disabled = true;
    suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_select_project_first')) + '</option>';
    currentProjectSuites = [];
    refreshBuilderTraceabilityControls('', null, null);
    return;
  }
  suiteSelect.disabled = false;
  if (btnNewSuite) btnNewSuite.disabled = false;
  await loadSuites(projectId);
}
window.onProjectChange = onProjectChange;

function getCriterionDisplayMap() {
  const map = new Map();
  for (const [suiteId, stories] of suiteStoriesCache.entries()) {
    for (const st of stories || []) {
      for (const ac of st.criteria || []) {
        map.set(ac.id, {
          acId: ac.id,
          acCode: ac.code || '',
          acDescription: ac.description || '',
          storyId: st.id,
          storyCode: st.code || '',
          storyTitle: st.title || '',
          suiteId
        });
      }
    }
  }
  return map;
}

function getActiveScenarioByAcMap(suiteId) {
  const map = new Map();
  if (!suiteId || !Array.isArray(allHistoryData)) return map;
  const latestByName = new Map();
  const inSuite = allHistoryData
    .filter(h => h.suiteId === suiteId)
    .slice()
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  for (const h of inSuite) {
    const key = (h.testSuite || '').trim().toLowerCase();
    if (!latestByName.has(key)) latestByName.set(key, h);
  }
  for (const h of latestByName.values()) {
    if (h.acId && !map.has(h.acId)) {
      map.set(h.acId, h);
    }
  }
  return map;
}

async function loadSuiteStories(suiteId, forceReload) {
  if (!suiteId || !authToken) return [];
  if (!forceReload && suiteStoriesCache.has(suiteId)) {
    return suiteStoriesCache.get(suiteId) || [];
  }
  try {
    const res = await fetch('/api/v1/suites/' + encodeURIComponent(suiteId) + '/stories', { headers: getAuthHeaders() });
    const data = await res.json();
    if (data.success && Array.isArray(data.stories)) {
      suiteStoriesCache.set(suiteId, data.stories);
      return data.stories;
    }
  } catch (e) { }
  return suiteStoriesCache.get(suiteId) || [];
}

function findStoryIdForAc(suiteId, acId) {
  if (!suiteId || !acId) return '';
  const stories = suiteStoriesCache.get(suiteId) || [];
  for (const st of stories) {
    if ((st.criteria || []).some(ac => ac.id === acId)) return st.id;
  }
  return '';
}

function populateStorySelect(selectEl, suiteId, currentStoryId) {
  if (!selectEl) return;
  const stories = suiteId ? (suiteStoriesCache.get(suiteId) || []) : [];
  if (!suiteId) {
    selectEl.innerHTML = '<option value="">' + escapeHtml(t('opt_select_suite_first')) + '</option>';
    selectEl.value = '';
    selectEl.disabled = true;
    syncSelectTitle(selectEl);
    return;
  }
  if (stories.length === 0) {
    selectEl.innerHTML = '<option value="">' + escapeHtml(t('opt_no_story_in_suite')) + '</option>';
    selectEl.value = '';
    selectEl.disabled = true;
    syncSelectTitle(selectEl);
    return;
  }

  selectEl.disabled = false;
  let html = '<option value="">' + escapeHtml(t('opt_all_stories')) + '</option>';
  stories.forEach(st => {
    const storyLabel = (st.code ? st.code + ': ' : '') + (st.title || '');
    const shortLabel = truncateSelectLabel(storyLabel, 44);
    html += '<option value="' + escapeHtml(st.id) + '" title="' + escapeHtml(storyLabel) + '" data-full-label="' + escapeHtml(storyLabel) + '">' + escapeHtml(shortLabel) + '</option>';
  });
  selectEl.innerHTML = html;
  if (currentStoryId && stories.some(st => st.id === currentStoryId)) {
    selectEl.value = currentStoryId;
  } else {
    selectEl.value = '';
  }
  syncSelectTitle(selectEl);
}

function populateAcSelect(selectEl, suiteId, currentAcId, currentScenarioName, filterStoryId) {
  if (!selectEl) return;
  const allStories = suiteId ? (suiteStoriesCache.get(suiteId) || []) : [];
  const stories = filterStoryId ? allStories.filter(st => st.id === filterStoryId) : allStories;
  const totalAcs = stories.reduce((sum, st) => sum + ((st.criteria || []).length), 0);
  if (!suiteId || totalAcs === 0) {
    let emptyText = t('opt_no_ac');
    if (suiteId) {
      emptyText = (filterStoryId || allStories.length > 0)
        ? t('opt_no_ac_in_story')
        : t('opt_no_ac_in_suite');
    }
    selectEl.innerHTML = '<option value="">' + escapeHtml(emptyText) + '</option>';
    selectEl.value = '';
    selectEl.disabled = true;
    syncSelectTitle(selectEl);
    return;
  }

  selectEl.disabled = false;
  const activeByAc = getActiveScenarioByAcMap(suiteId);
  const currentNorm = (currentScenarioName || '').trim().toLowerCase();
  const isModalSelect = selectEl.id === 'editTraceAcSelect';
  const groupMax = isModalSelect ? 48 : 40;
  const optionMax = isModalSelect ? 52 : 44;
  let html = '<option value="">' + escapeHtml(t('opt_no_ac')) + '</option>';

  stories.forEach(st => {
    const criteria = st.criteria || [];
    if (criteria.length === 0) return;
    const storyLabel = (st.code ? st.code + ': ' : '') + (st.title || '');
    html += '<optgroup label="' + escapeHtml(truncateSelectLabel(storyLabel, groupMax)) + '" title="' + escapeHtml(storyLabel) + '">';
    criteria.forEach(ac => {
      const claimed = activeByAc.get(ac.id);
      const claimedByOther = claimed &&
        ac.id !== currentAcId &&
        (!currentNorm || (claimed.testSuite || '').trim().toLowerCase() !== currentNorm);
      const acPrefix = ac.code ? ac.code + ' - ' : '';
      const suffix = claimedByOther ? ' [' + t('ac_claimed_by', { name: claimed.testSuite }) + ']' : '';
      const fullLabel = acPrefix + ac.description + suffix;
      const shortLabel = truncateSelectLabel(fullLabel, optionMax);
      html += '<option value="' + escapeHtml(ac.id) + '" title="' + escapeHtml(fullLabel) + '" data-full-label="' + escapeHtml(fullLabel) + '"' + (claimedByOther ? ' disabled' : '') + '>' +
        escapeHtml(shortLabel) +
        '</option>';
    });
    html += '</optgroup>';
  });

  selectEl.innerHTML = html;
  if (currentAcId && stories.some(st => (st.criteria || []).some(ac => ac.id === currentAcId))) {
    selectEl.value = currentAcId;
  } else {
    selectEl.value = '';
  }
  syncSelectTitle(selectEl);
}

function refreshBuilderTraceabilityControls(suiteId, preselectedStoryId, preselectedAcId) {
  const storySelect = document.getElementById('storySelect');
  const acSelect = document.getElementById('acSelect');
  const btnNewStory = document.getElementById('btnNewStory');
  const btnNewAc = document.getElementById('btnNewAc');
  const nameEl = document.getElementById('testSuite');
  const stories = suiteId ? (suiteStoriesCache.get(suiteId) || []) : [];
  const resolvedStoryId = preselectedStoryId || (preselectedAcId ? findStoryIdForAc(suiteId, preselectedAcId) : '');

  populateStorySelect(storySelect, suiteId, resolvedStoryId);
  const activeStoryId = storySelect ? storySelect.value : '';
  populateAcSelect(acSelect, suiteId, preselectedAcId || null, nameEl ? nameEl.value : '', activeStoryId);

  if (btnNewStory) btnNewStory.disabled = !suiteId;
  if (btnNewAc) btnNewAc.disabled = !suiteId || stories.length === 0;
}

function onStoryChange() {
  const suiteSelect = document.getElementById('suiteSelect');
  const storySelect = document.getElementById('storySelect');
  const acSelect = document.getElementById('acSelect');
  syncSelectTitle(storySelect);
  const suiteId = suiteSelect ? suiteSelect.value : '';
  const storyId = storySelect ? storySelect.value : '';
  const currentAcId = acSelect ? acSelect.value : '';
  const keepAcId = (!storyId || findStoryIdForAc(suiteId, currentAcId) === storyId) ? currentAcId : null;
  const nameEl = document.getElementById('testSuite');
  populateAcSelect(acSelect, suiteId, keepAcId, nameEl ? nameEl.value : '', storyId);
}
window.onStoryChange = onStoryChange;

function onAcChange() {
  const suiteSelect = document.getElementById('suiteSelect');
  const storySelect = document.getElementById('storySelect');
  const acSelect = document.getElementById('acSelect');
  syncSelectTitle(acSelect);
  const suiteId = suiteSelect ? suiteSelect.value : '';
  const acId = acSelect ? acSelect.value : '';
  if (!suiteId || !acId || !storySelect) return;
  const parentStoryId = findStoryIdForAc(suiteId, acId);
  if (parentStoryId && storySelect.value !== parentStoryId) {
    storySelect.value = parentStoryId;
    syncSelectTitle(storySelect);
    const nameEl = document.getElementById('testSuite');
    populateAcSelect(acSelect, suiteId, acId, nameEl ? nameEl.value : '', parentStoryId);
  }
}
window.onAcChange = onAcChange;

function openBuilderCreateStoryModal(event) {
  if (event) event.stopPropagation();
  if (!authToken) {
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in first.' });
    return;
  }
  const suiteId = (document.getElementById('suiteSelect') || {}).value || '';
  if (!suiteId) {
    showSnackbar({ type: 'warning', title: t('lbl_suite'), message: t('opt_select_suite') });
    return;
  }
  openCreateStoryModal(suiteId);
}
window.openBuilderCreateStoryModal = openBuilderCreateStoryModal;

function openBuilderCreateCriterionModal(event) {
  if (event) event.stopPropagation();
  if (!authToken) {
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in first.' });
    return;
  }
  const suiteId = (document.getElementById('suiteSelect') || {}).value || '';
  if (!suiteId) {
    showSnackbar({ type: 'warning', title: t('lbl_suite'), message: t('opt_select_suite') });
    return;
  }
  const stories = suiteStoriesCache.get(suiteId) || [];
  if (stories.length === 0) {
    openCreateStoryModal(suiteId);
    return;
  }
  const storySelect = document.getElementById('storySelect');
  let storyId = storySelect ? storySelect.value : '';
  if (!storyId && stories.length === 1) {
    storyId = stories[0].id;
    if (storySelect) {
      storySelect.value = storyId;
      onStoryChange();
    }
  }
  if (!storyId) {
    showSnackbar({ type: 'warning', title: t('lbl_user_story'), message: t('warn_select_story_first') });
    if (storySelect) storySelect.focus();
    return;
  }
  openCreateCriterionModal(storyId, suiteId);
}
window.openBuilderCreateCriterionModal = openBuilderCreateCriterionModal;

async function onSuiteChange(preselectedAcId, preselectedStoryId) {
  const suiteSelect = document.getElementById('suiteSelect');
  if (!suiteSelect) return;
  syncSelectTitle(suiteSelect);
  const suiteId = suiteSelect.value;
  if (!suiteId) {
    refreshBuilderTraceabilityControls('', null, null);
    return;
  }
  const tasks = [loadSuiteStories(suiteId)];
  if (authToken && (!Array.isArray(allHistoryData) || allHistoryData.length === 0)) {
    tasks.push(
      fetch('/api/v1/history', { headers: getAuthHeaders() })
        .then(r => r.json())
        .then(d => { if (d && d.success && Array.isArray(d.history)) allHistoryData = d.history; })
        .catch(() => { })
    );
  }
  await Promise.all(tasks);
  refreshBuilderTraceabilityControls(suiteId, preselectedStoryId || null, preselectedAcId || null);
}
window.onSuiteChange = onSuiteChange;

async function openBuilderWithTarget(projectId, suiteId, acId) {
  switchTab('builder');
  const folderSelect = document.getElementById('folderSelect');
  if (folderSelect && projectId) {
    folderSelect.value = projectId;
    const suiteSelect = document.getElementById('suiteSelect');
    const btnNewSuite = document.getElementById('btnNewSuite');
    if (suiteSelect) suiteSelect.disabled = false;
    if (btnNewSuite) btnNewSuite.disabled = false;
    await loadSuites(projectId, suiteId, acId || null);
  }
  currentHistoryId = null;
  isHistoryReplay = false;
  replaySourceResolvedSteps = [];
  const tcInput = document.getElementById('testCaseId');
  if (tcInput) tcInput.value = '';
  const nameInput = document.getElementById('testSuite');
  if (nameInput) {
    nameInput.value = '';
    nameInput.focus();
  }
}

async function createScenarioInSuite(projectId, suiteId, event) {
  if (event) event.stopPropagation();
  await openBuilderWithTarget(projectId, suiteId, null);
  resetGeneratedState();
  showSnackbar({ type: 'info', title: t('lbl_suite'), message: t('snack_suite_prefilled') });
}
window.createScenarioInSuite = createScenarioInSuite;

async function startScenarioFromCriterion(projectId, suiteId, acId, event) {
  if (event) event.stopPropagation();
  await openBuilderWithTarget(projectId, suiteId, acId);
  resetGeneratedState();
  showSnackbar({ type: 'info', title: t('lbl_ac_opt'), message: t('snack_ac_prefilled') });
}
window.startScenarioFromCriterion = startScenarioFromCriterion;

async function loadSuites(projectId, preselectedSuiteId, preselectedAcId, forceReload) {
  const suiteSelect = document.getElementById('suiteSelect');
  if (!suiteSelect) return;
  const previous = preselectedSuiteId || suiteSelect.value;
  const cachedAt = projectSuitesLoadedAt.get(projectId) || 0;
  const useCached = !forceReload && projectSuitesCache.has(projectId) && (Date.now() - cachedAt) < CLIENT_CACHE_TTL_MS;
  if (!useCached) {
    suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_loading_suites')) + '</option>';
  }
  try {
    if (useCached) {
      currentProjectSuites = projectSuitesCache.get(projectId) || [];
    } else {
      const res = await fetch('/api/v1/suites?projectId=' + encodeURIComponent(projectId), { headers: getAuthHeaders() });
      const data = await res.json();
      if (!data.success) {
        suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_failed_suites')) + '</option>';
        refreshBuilderTraceabilityControls('', null, null);
        return;
      }
      currentProjectSuites = data.suites || [];
      projectSuitesCache.set(projectId, currentProjectSuites);
      projectSuitesLoadedAt.set(projectId, Date.now());
    }
    if (currentProjectSuites.length === 0) {
      suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_no_suites')) + '</option>';
    } else {
      suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_select_suite')) + '</option>' +
        currentProjectSuites.map(s => {
          const fullLabel = s.name + ' (' + (s.scenarioCount || 0) + ')';
          const shortLabel = truncateSelectLabel(s.name, 38) + ' (' + (s.scenarioCount || 0) + ')';
          return '<option value="' + s.id + '" title="' + escapeHtml(fullLabel) + '" data-full-label="' + escapeHtml(fullLabel) + '">' + escapeHtml(shortLabel) + '</option>';
        }).join('');
      if (previous && currentProjectSuites.some(s => s.id === previous)) {
        suiteSelect.value = previous;
      } else if (currentProjectSuites.length === 1) {
        suiteSelect.value = currentProjectSuites[0].id;
      }
    }
    syncSelectTitle(suiteSelect);
    await onSuiteChange(preselectedAcId);
  } catch (err) {
    suiteSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_failed_suites')) + '</option>';
    syncSelectTitle(suiteSelect);
    refreshBuilderTraceabilityControls('', null, null);
  }
}
window.loadSuites = loadSuites;

function refreshProjectAndSuitePlaceholders() {
  const folderSelect = document.getElementById('folderSelect');
  if (folderSelect) {
    const firstOpt = folderSelect.querySelector('option[value=""]');
    if (firstOpt) firstOpt.textContent = t('opt_select_project_first');
  }
  const suiteSelect = document.getElementById('suiteSelect');
  if (suiteSelect) {
    const firstSuiteOpt = suiteSelect.querySelector('option[value=""]');
    if (firstSuiteOpt) {
      if (!folderSelect || !folderSelect.value) {
        firstSuiteOpt.textContent = t('opt_select_project_first');
      } else if (Array.isArray(currentProjectSuites) && currentProjectSuites.length === 0) {
        firstSuiteOpt.textContent = t('opt_no_suites');
      } else {
        firstSuiteOpt.textContent = t('opt_select_suite');
      }
    }
  }
  const sid = suiteSelect ? suiteSelect.value : '';
  const curStoryId = (document.getElementById('storySelect') || {}).value || '';
  const curAcId = (document.getElementById('acSelect') || {}).value || '';
  refreshBuilderTraceabilityControls(sid, curStoryId || null, curAcId || null);
}

function openCreateFolderModal() {
  if (!authToken) {
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in first.' });
    return;
  }
  const modal = document.getElementById('createFolderModal');
  document.getElementById('newFolderName').value = '';
  document.getElementById('newFolderDesc').value = '';
  openAccessibleModal(modal, document.getElementById('newFolderName'));
}
window.openCreateFolderModal = openCreateFolderModal;
window.openCreateProjectModal = openCreateFolderModal;

function closeCreateFolderModal() {
  closeAccessibleModal(document.getElementById('createFolderModal'));
}
window.closeCreateFolderModal = closeCreateFolderModal;
window.closeCreateProjectModal = closeCreateFolderModal;

async function submitCreateFolder(event) {
  event.preventDefault();
  const name = document.getElementById('newFolderName').value.trim();
  const description = document.getElementById('newFolderDesc').value.trim();
  if (!name) return;
  const btn = document.getElementById('btnSubmitFolder');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/v1/projects', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name, description })
    });
    const data = await res.json();
    const project = data.project || data.folder;
    if (data.success && project) {
      markWorkspaceCacheDirty();
      await loadFolders();
      const select = document.getElementById('folderSelect');
      if (select) {
        select.value = project.id;
        await onProjectChange();
      }
      resetGeneratedState();
      closeCreateFolderModal();
      showSnackbar({ type: 'success', title: 'Project Created', message: 'Project "' + project.name + '" is ready. Next, create a Test Suite!' });
      // Open create suite modal right away to guide the user smoothly
      setTimeout(() => {
        openCreateSuiteModal(project.id);
      }, 350);
    } else {
      showSnackbar({ type: 'error', title: 'Could Not Create Project', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not create project.' });
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.submitCreateFolder = submitCreateFolder;
window.submitCreateProject = submitCreateFolder;

let modalTargetProjectId = null;
function openCreateSuiteModal(targetProjectId, event) {
  if (event) event.stopPropagation();
  if (!authToken) {
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in first.' });
    return;
  }
  const folderSelect = document.getElementById('folderSelect');
  const projectId = targetProjectId || (folderSelect ? folderSelect.value : '');
  if (!projectId) {
    showSnackbar({ type: 'warning', title: 'Project Required', message: 'Please select or create a project first.' });
    openCreateFolderModal();
    return;
  }
  modalTargetProjectId = projectId;
  const project = userFolders.find(p => p.id === projectId);
  const targetLabel = document.getElementById('modalTargetProjectName');
  if (targetLabel) targetLabel.textContent = project ? project.name : 'Selected Project';

  const modal = document.getElementById('createSuiteModal');
  document.getElementById('newSuiteName').value = '';
  document.getElementById('newSuiteDesc').value = '';
  openAccessibleModal(modal, document.getElementById('newSuiteName'));
}
window.openCreateSuiteModal = openCreateSuiteModal;

function closeCreateSuiteModal() {
  closeAccessibleModal(document.getElementById('createSuiteModal'));
  modalTargetProjectId = null;
}
window.closeCreateSuiteModal = closeCreateSuiteModal;

async function submitCreateSuite(event) {
  event.preventDefault();
  const folderSelect = document.getElementById('folderSelect');
  const projectId = modalTargetProjectId || (folderSelect ? folderSelect.value : '');
  if (!projectId) {
    showSnackbar({ type: 'warning', title: 'Project Required', message: 'Please select or create a project first.' });
    return;
  }
  const name = document.getElementById('newSuiteName').value.trim();
  const description = document.getElementById('newSuiteDesc').value.trim();
  if (!name) return;
  const btn = document.getElementById('btnSubmitSuite');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/v1/suites', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ projectId, name, description })
    });
    const data = await res.json();
    if (data.success && data.suite) {
      closeCreateSuiteModal();
      markWorkspaceCacheDirty();
      projectSuitesLoadedAt.delete(projectId);
      // Update builder dropdown if currently selected project matches
      if (folderSelect && folderSelect.value === projectId) {
        await loadSuites(projectId, data.suite.id, null, true);
      }
      await loadAllProjectSuites();
      renderFolderTree();
      showSnackbar({ type: 'success', title: 'Suite Created', message: 'Suite "' + data.suite.name + '" is ready.' });
    } else {
      showSnackbar({ type: 'error', title: 'Could Not Create Suite', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not create suite.' });
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.submitCreateSuite = submitCreateSuite;

// True when the current builder state was loaded from a Flow History record.
// A run in this state is treated as repeated work and saved as a NEW history
// record instead of overwriting the loaded one.
let isHistoryReplay = false;
// Resolved steps carried over from the loaded history record, so the new
// replay record keeps the original matching scores for display.
let replaySourceResolvedSteps = [];

/**
 * Build the DSL payload from the current Scenario Builder state.
 * Shared by Generate Script and by the "run from history" path so both
 * produce an identical DSL shape.
 */
function buildDslPayload() {
  return {
    testSuite: document.getElementById('testSuite').value || 'Automated Test Suite',
    targetUrl: document.getElementById('targetUrl').value,
    framework: document.getElementById('framework').value,
    language: document.getElementById('language').value,
    steps: steps.map((s, i) => {
      const stepObj = {
        step: i + 1,
        action: s.action,
        description: s.description
      };
      if (s.targetLabel) stepObj.targetLabel = s.targetLabel;
      if (s.action === 'fill' || s.action === 'select' || s.action === 'upload') stepObj.value = s.value;
      if (s.action === 'assert_url') stepObj.expected = s.value;
      if (s.action === 'assert_text') {
        stepObj.expected = s.value;
        stepObj.targetLabel = s.targetLabel;
      }
      if (s.action === 'assert_value') {
        stepObj.expected = s.value;
        stepObj.targetLabel = s.targetLabel;
      }
      if (s.action === 'wait') stepObj.value = s.value;
      // US-36: carry step options (e.g. within) through to generation.
      if (s.options && Object.keys(s.options).length > 0) stepObj.options = s.options;
      return stepObj;
    })
  };
}

/**
 * Option B: allow user to edit the generated code inline (change value / targetUrl)
 * and run it directly, without regenerating from the DSL.
 * When enabled=true the #codeOutput box becomes contenteditable and the hint is shown.
 */
function setCodeEditable(enabled) {
  const codeOutput = document.getElementById('codeOutput');
  const codeEditHint = document.getElementById('codeEditHint');
  if (codeOutput) {
    codeOutput.setAttribute('contenteditable', enabled ? 'true' : 'false');
    codeOutput.setAttribute('data-editable', enabled ? 'true' : 'false');
  }
  if (codeEditHint) codeEditHint.style.display = enabled ? 'flex' : 'none';
}

/**
 * Returns the code currently shown in the editable box (user edits included).
 * Falls back to the last generated snapshot if the box is empty.
 */
function getEditableCode() {
  const codeOutput = document.getElementById('codeOutput');
  const boxCode = codeOutput ? codeOutput.textContent : '';
  if (boxCode && boxCode.trim()) return boxCode;
  return latestGeneratedCode;
}

function toggleSummaryTable() {
  const container = document.getElementById('summaryTableContainer');
  const btn = document.getElementById('btnToggleTable');
  if (container.style.display === 'none') {
    container.style.display = 'block';
    btn.innerText = t('btn_collapse');
  } else {
    container.style.display = 'none';
    btn.innerText = t('btn_expand');
  }
}

function toggleCodeContainer() {
  const container = document.getElementById('generatedCodeContainer');
  const btn = document.getElementById('btnToggleCode');
  if (container.style.display === 'none') {
    container.style.display = 'block';
    btn.innerText = t('btn_collapse');
  } else {
    container.style.display = 'none';
    btn.innerText = t('btn_expand');
  }
}

function openFeedbackModal() {
  if (!authToken || !currentUser) {
    closeFeedbackModal();
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in before submitting feedback.' });
    return;
  }
  document.getElementById('feedbackDetails').value = '';
  document.getElementById('feedbackAttachment').value = '';
  openAccessibleModal(document.getElementById('feedbackModal'), document.getElementById('feedbackType'));
}

function closeFeedbackModal() {
  closeAccessibleModal(document.getElementById('feedbackModal'));
}

async function submitFeedback() {
  if (!authToken || !currentUser) {
    closeFeedbackModal();
    checkAuthSession();
    showSnackbar({ type: 'error', title: 'Authentication Required', message: 'Please sign in before submitting feedback.' });
    return;
  }

  const type = document.getElementById('feedbackType').value;
  const details = document.getElementById('feedbackDetails').value.trim();
  const attachmentInput = document.getElementById('feedbackAttachment');

  if (!details) {
    showSnackbar({ type: 'warning', title: 'Missing Details', message: 'Please provide feedback details.' });
    return;
  }

  const file = attachmentInput.files[0];
  let fileBase64 = null;
  let filename = null;

  if (file) {
    // Validate size (client-side)
    if (file.size > 5242880) { // 5MB
      showSnackbar({ type: 'error', title: 'File Too Large', message: 'Attachment exceeds 5MB limit.' });
      return;
    }

    // Validate extension (client-side)
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.bmp'].includes(ext)) {
      showSnackbar({ type: 'error', title: 'Invalid Format', message: 'Only PNG, JPG, JPEG, and BMP are allowed.' });
      return;
    }

    // Read file as Base64
    fileBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = error => reject(error);
      reader.readAsDataURL(file);
    });
    filename = file.name;
  }

  const btnSubmit = document.getElementById('btnSubmitFeedback');
  const loader = document.getElementById('feedbackLoader');
  btnSubmit.disabled = true;
  loader.style.display = 'inline-block';

  try {
    const response = await fetch('/api/v1/feedback', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ type, details, fileBase64, filename })
    });

    if (response.status === 401) {
      authToken = '';
      currentUser = null;
      localStorage.removeItem('tester_jwt_token');
      checkAuthSession();
      showSnackbar({ type: 'error', title: 'Session Expired', message: 'Please sign in again to submit feedback.' });
      return;
    }

    if (response.status === 413) {
      showSnackbar({ type: 'error', title: 'File Too Large', message: 'Attachment exceeds the server upload limit.' });
      return;
    }

    const data = await response.json().catch(() => ({ success: false, error: `Server error (HTTP ${response.status}).` }));

    if (data.success) {
      closeFeedbackModal();
      showSnackbar({ type: 'success', title: 'Feedback Submitted', message: 'Thank you for your feedback!' });
    } else {
      showSnackbar({ type: 'error', title: 'Submission Failed', message: data.error || 'Unknown error occurred.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not connect to server.' });
  } finally {
    btnSubmit.disabled = false;
    loader.style.display = 'none';
  }
}

function parseSpecToSteps(code) {
  const parsedSteps = [];
  const lines = code.split('\n');

  let currentStep = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    const stepMatch = line.match(/\/\/\s*Step\s*\d+:\s*(.*)/i);
    if (stepMatch) {
      currentStep = {
        action: 'fill',
        targetLabel: '',
        value: '',
        description: stepMatch[1].trim()
      };

      const descMatch = currentStep.description.match(/^([a-z_]+)\s*->\s*(.*)/i);
      if (descMatch) {
        currentStep.action = descMatch[1].toLowerCase();
        currentStep.targetLabel = descMatch[2].trim();
      }
      continue;
    }

    if (currentStep) {
      if (line.includes('maestro.interact') || line.includes('legacyAction')) {
        const argsMatch = line.match(/'([^'\\]*(?:\\.[^'\\]*)*)'/g);
        if (argsMatch && argsMatch.length > 0) {
          const cleanedArgs = argsMatch.map(s => s.replace(/^'|'$/g, ''));
          if (!currentStep.targetLabel && cleanedArgs.length > 0) {
            currentStep.targetLabel = cleanedArgs[0];
          }
          if (cleanedArgs.length > 1) {
            // Try to guess if it's an action name like 'fill', 'click'
            const actionIdx = cleanedArgs.findIndex(a => ['fill', 'click', 'select', 'check'].includes(a));
            if (actionIdx !== -1) currentStep.action = cleanedArgs[actionIdx];

            // Usually the last arg is the value if it's a fill/select
            if (currentStep.action === 'fill' || currentStep.action === 'select') {
              currentStep.value = cleanedArgs[cleanedArgs.length - 1];
            }
          }
        }
        parsedSteps.push(currentStep);
        currentStep = null;
      } else if (line.includes('page.waitForTimeout(')) {
        const timeoutMatch = line.match(/waitForTimeout\((\d+)\)/);
        if (timeoutMatch) {
          currentStep.action = 'wait';
          currentStep.value = timeoutMatch[1];
        }
        parsedSteps.push(currentStep);
        currentStep = null;
      } else if (line.includes('expect(')) {
        currentStep.action = line.includes('toHaveURL') ? 'assert_url' : 'assert_text';
        const valMatch = line.match(/'([^']*)'/);
        if (valMatch) currentStep.value = valMatch[1];
        parsedSteps.push(currentStep);
        currentStep = null;
      }
    }
  }
  return parsedSteps;
}

function extractCallArgs(line, methodName) {
  const idx = line.indexOf(methodName + '(');
  if (idx === -1) return null;
  let start = idx + methodName.length + 1;
  let depth = 1;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let escaped = false;
  let args = [];
  let currentArg = '';

  for (let i = start; i < line.length; i++) {
    const char = line[i];

    if (escaped) {
      currentArg += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      currentArg += char;
      continue;
    }

    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
      currentArg += char;
      continue;
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      currentArg += char;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote) {
      if (char === '(') {
        depth++;
      } else if (char === ')') {
        depth--;
        if (depth === 0) {
          args.push(currentArg.trim());
          return args;
        }
      } else if (char === ',' && depth === 1) {
        args.push(currentArg.trim());
        currentArg = '';
        continue;
      }
    }

    currentArg += char;
  }
  if (currentArg.trim()) args.push(currentArg.trim());
  return args;
}

function parseGroovyToSteps(code, rsResolver) {
  if (!code || typeof code !== 'string') return [];
  const parsedSteps = [];

  // Normalize multiline statements (e.g. arguments split across lines)
  const rawLines = code.split('\n');
  const lines = [];
  let buffer = '';

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (buffer) {
      buffer += ' ' + trimmed;
    } else {
      buffer = trimmed;
    }

    // Count unquoted parens to detect if statement continues
    let inSQ = false, inDQ = false, esc = false, openParens = 0;
    for (let j = 0; j < buffer.length; j++) {
      const c = buffer[j];
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === "'" && !inDQ) inSQ = !inSQ;
      if (c === '"' && !inSQ) inDQ = !inDQ;
      if (!inSQ && !inDQ) {
        if (c === '(') openParens++;
        if (c === ')') openParens--;
      }
    }

    if (openParens <= 0 || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
      lines.push(buffer);
      buffer = '';
    }
  }
  if (buffer) lines.push(buffer);

  let currentDescription = '';

  function unquote(str) {
    if (!str) return '';
    const trimmed = str.trim();
    if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
      return trimmed.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
    return trimmed;
  }

  function cleanObjectName(rawName) {
    if (!rawName) return '';
    return rawName.replace(/^(?:input|button|btn|div|span|select|a|link|label|textarea|img|table)_/i, '');
  }

  function extractTarget(expr) {
    if (!expr) return '';
    let m = expr.match(/@data-testid=['"]([^'"]+)['"]/);
    if (m) return m[1];

    m = expr.match(/\/\/label\[contains\(\.,\s*['"]([^'"]+)['"]\)/);
    if (m) return m[1];

    m = expr.match(/@placeholder=['"]([^'"]+)['"]/);
    if (m) return m[1];

    m = expr.match(/\/\/(?:button|a)\[contains\(\.,\s*['"]([^'"]+)['"]\)/);
    if (m) return m[1];

    m = expr.match(/contains\(text\(\),\s*['"]([^'"]+)['"]\)/);
    if (m) return m[1];

    m = expr.match(/makeTestObject\s*\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/);
    if (m) {
      let sel = unquote(m[1]);
      if (sel.startsWith('//') || sel.startsWith('/*')) {
        const sub = extractTarget(sel);
        if (sub && sub !== sel) return sub;
      }
      return sel;
    }

    m = expr.match(/findTestObject\s*\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/);
    if (m) {
      const objPath = unquote(m[1]);
      // If a .rs resolver is available, prefer the real selector from the
      // Object Repository over the bare object name.
      if (typeof rsResolver === 'function') {
        const sel = rsResolver(objPath);
        if (sel && sel.value) return sel.value;
      }
      const parts = objPath.split('/');
      return cleanObjectName(parts[parts.length - 1]);
    }

    m = expr.match(/('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/);
    if (m) {
      return cleanObjectName(unquote(m[1]));
    }

    return cleanObjectName(expr.trim());
  }

  // Drop trailing FailureHandling.* / GlobalVariable-only timeout args so
  // argument positions match the Tester Lab dialect (target, value, ...).
  function stripNoiseArgs(args) {
    if (!args) return args;
    return args.filter(a => !/^FailureHandling\./.test(a.trim()));
  }

  // A value that is not string-literal and not numeric is a Groovy variable
  // (e.g. fixed_summary, GlobalVariable.x). Return the raw token so the
  // caller can flag it for manual attention instead of importing it as text.
  function isUnquotedExpr(arg) {
    if (arg == null) return false;
    const t = arg.trim();
    if (!t) return false;
    if (/^'(?:[^'\\]|\\.)*'$/.test(t) || /^"(?:[^"\\]|\\.)*"$/.test(t)) return false; // string literal
    if (/^-?\d+(\.\d+)?$/.test(t)) return false; // number
    return true;
  }

  let helperBraceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (helperBraceDepth > 0) {
      for (const char of line) {
        if (char === '{') helperBraceDepth++;
        else if (char === '}') helperBraceDepth--;
      }
      continue;
    }

    if (line.includes('TestObject makeTestObject') || line.includes('boolean waitForUrl')) {
      helperBraceDepth = 1;
      continue;
    }

    const stepCommentMatch = line.match(/\/\/\s*Step\s*\d+\s*:\s*(.*)/i);
    if (stepCommentMatch) {
      currentDescription = stepCommentMatch[1].trim();
      continue;
    }

    if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
      continue;
    }

    if (
      line.includes('WebUI.openBrowser') ||
      line.includes('WebUI.maximizeWindow') ||
      line.includes('WebUI.waitForPageLoad') ||
      line.includes('WebUI.closeBrowser') ||
      line.includes('WebUI.navigateToUrl') ||
      line.startsWith('waitForUrl(')
    ) {
      continue;
    }

    let stepObj = null;

    if (line.includes('WebUI.setText') || line.includes('WebUI.sendKeys') || line.includes('WebUI.setEncryptedText')) {
      const method = line.includes('WebUI.setEncryptedText') ? 'WebUI.setEncryptedText' :
        line.includes('WebUI.setText') ? 'WebUI.setText' : 'WebUI.sendKeys';
      const args = stripNoiseArgs(extractCallArgs(line, method));
      if (args && args.length >= 2) {
        const target = extractTarget(args[0]);
        const rawValue = args[1];
        const isEncrypted = method === 'WebUI.setEncryptedText';
        stepObj = {
          action: 'fill',
          targetLabel: target,
          // Katalon's encrypted value can only be decrypted inside Katalon
          // Studio, so it is useless here — clear it and flag for manual entry.
          value: isEncrypted ? '' : unquote(rawValue),
          description: currentDescription || `Fill ${target}`
        };
        if (isEncrypted) {
          stepObj.warning = `Encrypted value (Katalon setEncryptedText) can't be decrypted outside Katalon. Enter the real value manually.`;
        } else if (isUnquotedExpr(rawValue)) {
          stepObj.warning = `Value is a Groovy variable "${rawValue.trim()}". Set the actual value manually.`;
        }
      }
    } else if (line.includes('WebUI.selectOption')) {
      const method = line.includes('selectOptionByLabel') ? 'WebUI.selectOptionByLabel' :
        line.includes('selectOptionByValue') ? 'WebUI.selectOptionByValue' : 'WebUI.selectOptionByIndex';
      const args = stripNoiseArgs(extractCallArgs(line, method));
      if (args && args.length >= 2) {
        const target = extractTarget(args[0]);
        stepObj = {
          action: 'select',
          targetLabel: target,
          value: unquote(args[1]),
          description: currentDescription || `Select ${target}`
        };
      }
    } else if (line.includes('WebUI.click') || line.includes('WebUI.doubleClick') || line.includes('WebUI.rightClick')) {
      let method = 'WebUI.click';
      if (line.includes('WebUI.doubleClick')) method = 'WebUI.doubleClick';
      else if (line.includes('WebUI.rightClick')) method = 'WebUI.rightClick';

      const args = stripNoiseArgs(extractCallArgs(line, method));
      if (args && args.length >= 1) {
        const target = extractTarget(args[0]);
        stepObj = {
          action: 'click',
          targetLabel: target,
          value: '',
          description: currentDescription || `Click ${target}`
        };
      }
    } else if (line.includes('WebUI.check')) {
      const args = stripNoiseArgs(extractCallArgs(line, 'WebUI.check'));
      if (args && args.length >= 1) {
        const target = extractTarget(args[0]);
        stepObj = {
          action: 'check',
          targetLabel: target,
          value: '',
          description: currentDescription || `Check ${target}`
        };
      }
    } else if (line.includes('WebUI.uncheck')) {
      const args = stripNoiseArgs(extractCallArgs(line, 'WebUI.uncheck'));
      if (args && args.length >= 1) {
        const target = extractTarget(args[0]);
        stepObj = {
          action: 'uncheck',
          targetLabel: target,
          value: '',
          description: currentDescription || `Uncheck ${target}`
        };
      }
    } else if (line.includes('WebUI.uploadFile')) {
      const args = stripNoiseArgs(extractCallArgs(line, 'WebUI.uploadFile'));
      if (args && args.length >= 2) {
        const target = extractTarget(args[0]);
        stepObj = {
          action: 'upload',
          targetLabel: target,
          value: unquote(args[1]),
          description: currentDescription || `Upload file to ${target}`
        };
      }
    } else if (line.includes('WebUI.verifyMatch') && line.includes('WebUI.getUrl()')) {
      const args = extractCallArgs(line, 'WebUI.verifyMatch');
      let urlVal = '';
      if (args && args.length >= 2) {
        const patternArg = args[1];
        const concatMatch = patternArg.match(/'\.\*'\s*\+\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*\+\s*'\.\*'/);
        if (concatMatch) {
          urlVal = unquote(concatMatch[1]);
        } else {
          urlVal = unquote(patternArg).replace(/^\.\*|\.\*$/g, '');
        }
      }
      stepObj = {
        action: 'assert_url',
        targetLabel: '',
        value: urlVal,
        description: currentDescription || `Verify URL contains ${urlVal}`
      };
    } else if (line.includes('WebUI.verifyTextPresent')) {
      const args = stripNoiseArgs(extractCallArgs(line, 'WebUI.verifyTextPresent'));
      const txt = (args && args.length >= 1) ? unquote(args[0]) : '';
      stepObj = {
        action: 'assert_text',
        targetLabel: '',
        value: txt,
        description: currentDescription || `Verify text "${txt}"`
      };
    } else if (line.includes('WebUI.verifyElementText') || line.includes('WebUI.getText')) {
      // verifyElementText(obj, 'expected') -> assert_text; the object identifies
      // where, but Tester Lab's assert_text matches on the expected text.
      const method = line.includes('WebUI.verifyElementText') ? 'WebUI.verifyElementText' : 'WebUI.getText';
      const args = stripNoiseArgs(extractCallArgs(line, method));
      const txt = (args && args.length >= 2) ? unquote(args[1]) : '';
      stepObj = {
        action: 'assert_text',
        targetLabel: '',
        value: txt,
        description: currentDescription || `Verify text "${txt}"`
      };
    } else if (
      line.includes('WebUI.verifyElementPresent') ||
      line.includes('WebUI.verifyElementVisible') ||
      line.includes('WebUI.verifyElementClickable') ||
      line.includes('WebUI.waitForElementPresent') ||
      line.includes('WebUI.waitForElementVisible') ||
      line.includes('WebUI.waitForElementClickable')
    ) {
      let method = 'WebUI.verifyElementPresent';
      if (line.includes('WebUI.waitForElementClickable')) method = 'WebUI.waitForElementClickable';
      else if (line.includes('WebUI.waitForElementVisible')) method = 'WebUI.waitForElementVisible';
      else if (line.includes('WebUI.waitForElementPresent')) method = 'WebUI.waitForElementPresent';
      else if (line.includes('WebUI.verifyElementClickable')) method = 'WebUI.verifyElementClickable';
      else if (line.includes('WebUI.verifyElementVisible')) method = 'WebUI.verifyElementVisible';

      const args = stripNoiseArgs(extractCallArgs(line, method));
      const target = (args && args.length >= 1) ? extractTarget(args[0]) : '';
      stepObj = {
        action: 'assert_visible',
        targetLabel: target,
        value: '',
        description: currentDescription || `Verify ${target} is visible`
      };
    } else if (line.includes('WebUI.delay')) {
      const args = stripNoiseArgs(extractCallArgs(line, 'WebUI.delay'));
      let msVal = '1000';
      if (args && args.length >= 1) {
        const sec = parseFloat(args[0]);
        msVal = sec < 100 ? String(Math.round(sec * 1000)) : String(Math.round(sec));
      }
      stepObj = {
        action: 'wait',
        targetLabel: '',
        value: msVal,
        description: currentDescription || `Wait ${msVal}ms`
      };
    } else if (
      line.includes('WebUI.callTestCase') ||
      line.startsWith('CustomKeywords.') ||
      line.includes('CustomKeywords.')
    ) {
      // Constructs with no DSL equivalent: keep a visible placeholder so the
      // step is never silently dropped, and flag it for manual attention.
      const kind = line.includes('WebUI.callTestCase') ? 'callTestCase' : 'CustomKeywords';
      const snippet = line.length > 120 ? line.slice(0, 117) + '...' : line;
      stepObj = {
        action: 'wait',
        targetLabel: '',
        value: '0',
        description: currentDescription || `[UNSUPPORTED] ${kind}`,
        warning: `Unsupported Katalon construct (${kind}). Review manually: ${snippet}`
      };
    }

    if (stepObj) {
      const descMatch = stepObj.description.match(/^([a-z_]+)\s*->\s*(.*)/i);
      if (descMatch) {
        stepObj.action = descMatch[1].toLowerCase();
        if (!stepObj.targetLabel) stepObj.targetLabel = descMatch[2].trim();
      }
      parsedSteps.push(stepObj);
      currentDescription = '';
    }
  }

  return parsedSteps;
}

// Build a one-line summary of imported steps that need manual attention
// (unsupported constructs, Groovy-variable values). Returns null when clean,
// so the caller can skip the extra notification entirely.
function summarizeImportWarnings(parsedSteps) {
  if (!Array.isArray(parsedSteps)) return null;
  const flagged = parsedSteps.filter(function (s) { return s && s.warning; });
  if (flagged.length === 0) return null;
  return flagged.length + (flagged.length === 1 ? ' step needs' : ' steps need') +
    ' manual attention (unsupported Katalon construct or variable value).';
}

// Parse one Object Repository .rs XML string into a semantic selector for
// Tester Lab. Priority (property name, NOT Katalon's isSelected flag):
// placeholder -> id -> name -> text -> selectorCollection CSS -> xpath.
// Returns null when nothing usable is present. Never throws.
function parseRsSelector(xmlString) {
  if (!xmlString || typeof xmlString !== 'string') return null;

  // Decode the handful of XML/HTML entities Katalon writes into values.
  function decodeEntities(s) {
    return String(s)
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  // Extract every <webElementProperties> block's name/value/isSelected via
  // regex so the same logic runs in the browser and in headless tests.
  const props = [];
  const blockRe = /<webElementProperties\b[\s\S]*?<\/webElementProperties>/gi;
  const blocks = xmlString.match(blockRe) || [];
  for (const b of blocks) {
    const nameM = b.match(/<name>\s*([\s\S]*?)\s*<\/name>/i);
    const valM = b.match(/<value>\s*([\s\S]*?)\s*<\/value>/i);
    const selM = b.match(/<isSelected>\s*([\s\S]*?)\s*<\/isSelected>/i);
    if (!nameM) continue;
    props.push({
      name: nameM[1].trim().toLowerCase(),
      value: valM ? valM[1].trim() : '',
      isSelected: selM ? /true/i.test(selM[1]) : false
    });
  }

  // Extract selectorCollection entries (newer .rs format): key -> value.
  const coll = {};
  const collBlock = xmlString.match(/<selectorCollection\b[\s\S]*?<\/selectorCollection>/i);
  if (collBlock) {
    const entryRe = /<entry>[\s\S]*?<key>\s*([\s\S]*?)\s*<\/key>[\s\S]*?<value>\s*([\s\S]*?)\s*<\/value>[\s\S]*?<\/entry>/gi;
    let em;
    while ((em = entryRe.exec(collBlock[0])) !== null) {
      coll[em[1].trim().toUpperCase()] = decodeEntities(em[2].trim());
    }
  }

  if (props.length === 0 && Object.keys(coll).length === 0) return null;

  // Pick the best-valued, prefer isSelected as a tie-breaker for duplicates.
  function pick(propName) {
    const matches = props.filter(p => p.name === propName && p.value);
    if (matches.length === 0) return null;
    const sel = matches.find(p => p.isSelected);
    return (sel || matches[0]).value;
  }

  const placeholder = pick('placeholder');
  if (placeholder) return { kind: 'getByPlaceholder', value: placeholder };

  const id = pick('id');
  if (id) return { kind: 'css', value: '#' + id };

  const name = pick('name');
  if (name) return { kind: 'css', value: '[name="' + name + '"]' };

  const text = pick('text');
  if (text) return { kind: 'getByText', value: text };

  // Curated CSS from selectorCollection beats a raw xpath property.
  if (coll.CSS) return { kind: 'css', value: coll.CSS };

  const xpath = pick('xpath') || coll.XPATH;
  if (xpath) {
    // Katalon stores xpath sometimes as id("x"); normalize to real XPath.
    const idFuncM = xpath.match(/^id\(\s*["']([^"']+)["']\s*\)$/);
    if (idFuncM) return { kind: 'xpath', value: "//*[@id='" + idFuncM[1] + "']" };
    return { kind: 'xpath', value: xpath };
  }

  return null;
}

// Build an index from Object Repository .rs entries: normalized object path
// (no "Object Repository/" prefix, no ".rs" suffix) -> raw XML string.
// Non-.rs entries are ignored.
function buildRsIndex(entries) {
  const index = new Map();
  if (!Array.isArray(entries)) return index;
  for (const e of entries) {
    if (!e || typeof e.path !== 'string') continue;
    if (!/\.rs$/i.test(e.path)) continue;
    let key = e.path.replace(/\\/g, '/');
    key = key.replace(/^.*?Object Repository\//i, '');
    key = key.replace(/\.rs$/i, '');
    index.set(key, e.content);
  }
  return index;
}

// Build a resolver: findTestObject('path') -> semantic selector | null.
// Tries an exact index hit first, then a suffix match on the last segment,
// so a script path that omits leading folders still resolves.
function makeRsResolver(rsIndex) {
  if (!rsIndex || typeof rsIndex.get !== 'function' || typeof rsIndex.entries !== 'function') {
    return function () { return null; };
  }
  return function (objectPath) {
    if (!objectPath) return null;
    const norm = String(objectPath).replace(/\\/g, '/').replace(/\.rs$/i, '');
    let xml = rsIndex.get(norm);
    if (!xml) {
      const last = norm.split('/').pop();
      for (const [k, v] of rsIndex.entries()) {
        if (k === last || k.endsWith('/' + last)) { xml = v; break; }
      }
    }
    return xml ? parseRsSelector(xml) : null;
  };
}

// Find Katalon test cases among a list of zip entry paths. Katalon Studio
// stores the real Groovy under Scripts/<test case name>/Script*.groovy;
// older/sample projects put .groovy directly under Test Cases/. Support
// both, dedup by path. Each result: { path, name }.
function findKatalonTestCases(paths) {
  if (!Array.isArray(paths)) return [];
  const found = [];
  const seen = new Set();
  for (const raw of paths) {
    if (typeof raw !== 'string') continue;
    const p = raw.replace(/\\/g, '/');
    if (!/\.groovy$/i.test(p)) continue;

    let name = null;
    // Scripts/<name>/Script*.groovy -> name is the parent folder.
    const scriptsM = p.match(/(?:^|\/)Scripts\/([^/]+)\/[^/]+\.groovy$/i);
    if (scriptsM) {
      name = scriptsM[1];
    } else {
      // Test Cases/.../<file>.groovy -> name is the file (legacy layout).
      const tcM = p.match(/(?:^|\/)Test Cases\/(?:.*\/)?([^/]+)\.groovy$/i);
      if (tcM) name = tcM[1];
    }
    if (!name) continue;
    if (seen.has(p)) continue;
    seen.add(p);
    found.push({ path: raw, name: name });
  }
  return found;
}

// Classify an import by file name into one of the supported kinds, or
// 'unsupported'. Order matters: .spec.ts/.spec.js are spec before the
// bare .ts/.js check. Anything not listed (e.g. .rar, .7z) is rejected
// instead of silently falling through to the spec parser.
function classifyImportKind(fileName) {
  if (!fileName || typeof fileName !== 'string') return 'unsupported';
  const n = fileName.toLowerCase();
  if (n.endsWith('.json') || n.endsWith('.yaml') || n.endsWith('.yml')) return 'flow';
  if (n.endsWith('.groovy')) return 'katalon-groovy';
  if (n.endsWith('.zip')) return 'katalon-zip';
  if (n.endsWith('.spec.ts') || n.endsWith('.spec.js') || n.endsWith('.ts') || n.endsWith('.js')) return 'spec';
  return 'unsupported';
}

function loadSampleScenario() {
  if (appConfig && appConfig.sampleSteps && appConfig.sampleSteps.length > 0) {
    document.getElementById('testSuite').value = appConfig.sampleTestSuite || '';
    document.getElementById('targetUrl').value = appConfig.sampleTargetUrl || '';
    steps = JSON.parse(JSON.stringify(appConfig.sampleSteps));
    renderSteps();
  } else {
    showSnackbar({
      type: 'warning',
      title: 'No Sample Configuration',
      message: 'Admin has not configured the sample scenario yet. Please contact administrator.'
    });
  }
}

// Report a client-side event to the server's structured log (POC observability).
// Best-effort & fire-and-forget: never blocks or breaks the import flow.
function reportEvent(payload) {
  try {
    const token = localStorage.getItem('tester_jwt_token') || (typeof authToken !== 'undefined' ? authToken : '') || '';
    if (!token) return;
    fetch('/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify(payload)
    }).catch(function () {});
  } catch (e) { /* logging must never break the UI */ }
}

function handleImportFile(event) {
  const file = event.target.files[0];
  if (!file) return;

  const importKind = classifyImportKind(file.name);

  // Reject unknown types up front instead of letting them fall through to
  // the spec parser (which rendered binary garbage for e.g. .rar files).
  if (importKind === 'unsupported') {
    const ext = (file.name.match(/\.[^.]+$/) || [''])[0] || 'this file type';
    const isArchive = /\.(rar|7z|tar|gz|tgz|bz2)$/i.test(file.name);
    showSnackbar({
      type: 'error',
      title: 'Unsupported File',
      message: isArchive
        ? `${ext} archives are not supported. Zip the Katalon project as .zip (Send to > Compressed (zipped) folder) and try again.`
        : `${ext} is not a supported import. Use .json, .yaml, .groovy, a Katalon project .zip, or a .spec.ts/.js file.`
    });
    reportEvent({ action: 'import', result: 'error', format: 'unsupported', msg: ext });
    event.target.value = '';
    return;
  }

  // A .zip is a binary Katalon project — handle it before the text reader.
  if (importKind === 'katalon-zip') {
    handleKatalonZipImport(file).then(function () {
      reportEvent({ action: 'import', result: 'ok', format: 'katalon-zip' });
    }).catch(function (err) {
      console.error('Katalon zip import failed:', err);
      showSnackbar({ type: 'error', title: 'Import Failed', message: 'Could not read the Katalon project zip.' });
      reportEvent({ action: 'import', result: 'error', format: 'katalon-zip', msg: (err && err.message) || 'zip read failed' });
    });
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const content = e.target.result;
      const fileName = file.name.toLowerCase();

      if (fileName.endsWith('.json') || fileName.endsWith('.yaml') || fileName.endsWith('.yml')) {
        // Flow import logic
        let data;
        if (fileName.endsWith('.yaml') || fileName.endsWith('.yml')) {
          data = jsyaml.load(content);
        } else {
          data = JSON.parse(content);
        }

        if (data.testSuite) document.getElementById('testSuite').value = data.testSuite;
        if (data.targetUrl) document.getElementById('targetUrl').value = data.targetUrl;
        if (data.framework) {
          document.getElementById('framework').value = data.framework;
          onFrameworkChange(); // update language options
        }
        if (data.language) {
          // Need a tiny timeout because onFrameworkChange modifies the DOM options
          setTimeout(() => {
            document.getElementById('language').value = data.language;
          }, 10);
        }

        if (Array.isArray(data.steps)) {
          steps = data.steps.map(s => ({
            action: s.action || 'fill',
            targetLabel: s.targetLabel || '',
            // map expected to value for assert actions
            value: s.value !== undefined ? s.value : (s.expected !== undefined ? s.expected : ''),
            description: s.description || ''
          }));
          renderSteps();
        }

        showSnackbar({
          type: 'success',
          title: 'Flow File Loaded',
          message: `Successfully imported "${file.name}".`
        });
        reportEvent({ action: 'import', result: 'ok', format: 'flow', steps: Array.isArray(steps) ? steps.length : 0 });

      } else if (fileName.endsWith('.groovy')) {
        // AC-11.12 to AC-11.16: Katalon Groovy import logic
        if (!content || !content.trim()) {
          showSnackbar({ type: 'warning', title: 'Empty File', message: 'The uploaded spec file is empty.' });
          return;
        }
        applyKatalonImport(content, file.name);
        reportEvent({ action: 'import', result: 'ok', format: 'katalon-groovy' });

      } else {
        // Spec import logic (.spec.ts, .spec.js, .ts, .js)
        if (!content || !content.trim()) {
          showSnackbar({ type: 'warning', title: 'Empty File', message: 'The uploaded spec file is empty.' });
          return;
        }

        // Attempt to parse back the UI steps
        const parsedSteps = parseSpecToSteps(content);
        if (parsedSteps.length > 0) {
          steps = parsedSteps;
          renderSteps(true);
        }

        resetTerminalOutput();
        latestGeneratedCode = content;
        const generatedCodeCard = document.getElementById('generatedCodeCard');
        if (generatedCodeCard) generatedCodeCard.style.display = 'flex';
        setOutputEmptyStateVisible(false);
        const codeOutput = document.getElementById('codeOutput');
        if (codeOutput) codeOutput.textContent = content;
        setCodeEditable(true);

        showSnackbar({
          type: 'success',
          title: 'Spec File Loaded',
          message: `Successfully imported "${file.name}". Click "Run Script Now" to execute.`
        });

        // Attempt to extract Test Suite Name
        const testSuiteMatch = content.match(/test\(['"](.*?)['"]/) || content.match(/describe\(['"](.*?)['"]/);
        if (testSuiteMatch) {
          const suiteInput = document.getElementById('testSuite');
          if (suiteInput) suiteInput.value = testSuiteMatch[1];
        }

        // Attempt to extract Target URL
        const targetUrlMatch = content.match(/page\.goto\(['"](.*?)['"]\)/) || content.match(/cy\.visit\(['"](.*?)['"]\)/);
        if (targetUrlMatch) {
          const urlInput = document.getElementById('targetUrl');
          if (urlInput) urlInput.value = targetUrlMatch[1];
        }

        // Set language selection based on extension
        const langSelect = document.getElementById('language');
        if (langSelect) {
          if (fileName.endsWith('.js')) {
            langSelect.value = 'javascript';
          } else {
            langSelect.value = 'typescript';
          }
        }

        const statusBadgeContainer = document.getElementById('statusBadgeContainer');
        if (statusBadgeContainer) {
          statusBadgeContainer.innerHTML = `<span class="status-chip chip-pass">${escapeHtml(t('chip_spec_loaded'))}</span>`;
        }

        Swal.fire({
          icon: 'success',
          title: 'Spec File Loaded',
          text: `Successfully imported "${file.name}". Click "Run Script Now" to execute.`,
          timer: 2500,
          showConfirmButton: false,
          toast: true,
          position: 'top-end'
        });

        // Enable actions
        const btnCopyCode = document.getElementById('btnCopyCode');
        const btnDownloadCode = document.getElementById('btnDownloadCode');
        const btnRunTest = document.getElementById('btnRunTest');
        if (btnCopyCode) btnCopyCode.disabled = false;
        if (btnDownloadCode) btnDownloadCode.disabled = false;
        if (btnRunTest) btnRunTest.disabled = false;
        reportEvent({ action: 'import', result: 'ok', format: 'spec', steps: Array.isArray(steps) ? steps.length : 0 });
      }

    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Import Failed', text: 'Failed to read/parse file: ' + err.message, confirmButtonColor: '#005bbf' });
      reportEvent({ action: 'import', result: 'error', format: importKind, msg: (err && err.message) || 'parse failed' });
    }
  };
  reader.readAsText(file);

  // Reset input value to allow importing the same file again
  event.target.value = '';
}

// Apply a parsed Katalon .groovy script to the Scenario Builder + editor.
// Shared by the single-file .groovy path and the .zip project path; the
// optional rsResolver lets the zip path substitute real Object Repository
// selectors. displayName is what the notifications show.
function applyKatalonImport(content, displayName, rsResolver) {
  const fwSelect = document.getElementById('framework');
  if (fwSelect) {
    fwSelect.value = 'katalon';
    onFrameworkChange();
  }
  setTimeout(() => {
    const langSelect = document.getElementById('language');
    if (langSelect) langSelect.value = 'groovy';
  }, 10);

  const katalonSuiteMatch = content.match(/Katalon Studio Test Case:\s*(.+)/);
  const suiteInput = document.getElementById('testSuite');
  if (suiteInput) {
    if (katalonSuiteMatch) {
      suiteInput.value = katalonSuiteMatch[1].trim();
    } else if (displayName) {
      suiteInput.value = displayName.replace(/\.groovy$/i, '');
    }
  }

  const katalonUrlMatch = content.match(/WebUI\.navigateToUrl\(['"](.+?)['"]\)/) ||
    content.match(/WebUI\.openBrowser\(['"](https?:\/\/.+?)['"]\)/);
  if (katalonUrlMatch) {
    const urlInput = document.getElementById('targetUrl');
    if (urlInput) urlInput.value = katalonUrlMatch[1];
  }

  const parsedSteps = parseGroovyToSteps(content, rsResolver);
  if (parsedSteps.length > 0) {
    steps = parsedSteps;
    renderSteps(true);
  }
  const importWarning = summarizeImportWarnings(parsedSteps);

  resetTerminalOutput();
  latestGeneratedCode = content;
  const generatedCodeCard = document.getElementById('generatedCodeCard');
  if (generatedCodeCard) generatedCodeCard.style.display = 'flex';
  setOutputEmptyStateVisible(false);
  const codeOutput = document.getElementById('codeOutput');
  if (codeOutput) codeOutput.textContent = content;
  setCodeEditable(true);

  const okMsg = `Successfully imported "${displayName}".`;
  const warnMsg = `Imported "${displayName}". ${importWarning}`;
  showSnackbar({
    type: importWarning ? 'warning' : 'success',
    title: 'Katalon File Loaded',
    message: importWarning ? warnMsg : okMsg
  });

  const statusBadgeContainer = document.getElementById('statusBadgeContainer');
  if (statusBadgeContainer) {
    statusBadgeContainer.innerHTML = `<span class="status-chip chip-pass">${escapeHtml(t('chip_katalon_loaded'))}</span>`;
  }

  Swal.fire({
    icon: importWarning ? 'warning' : 'success',
    title: 'Katalon File Loaded',
    text: importWarning ? warnMsg : okMsg,
    timer: importWarning ? 4500 : 2500,
    showConfirmButton: false,
    toast: true,
    position: 'top-end'
  });

  const btnCopyCode = document.getElementById('btnCopyCode');
  const btnDownloadCode = document.getElementById('btnDownloadCode');
  const btnRunTest = document.getElementById('btnRunTest');
  if (btnCopyCode) btnCopyCode.disabled = false;
  if (btnDownloadCode) btnDownloadCode.disabled = false;
  if (btnRunTest) btnRunTest.disabled = false;
}

// Import a zipped Katalon project: unzip, index Object Repository .rs files,
// let the user pick one test case, then apply it with a .rs-backed resolver.
async function handleKatalonZipImport(file) {
  if (typeof JSZip === 'undefined') {
    showSnackbar({ type: 'error', title: 'Import Failed', message: 'Zip support failed to load. Check your connection and retry.' });
    return;
  }

  const zip = await JSZip.loadAsync(file);

  // Collect every entry path, then detect test cases (Scripts/ and Test
  // Cases/ layouts) and .rs entries from that list.
  const allPaths = [];
  const rsEntries = [];
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    allPaths.push(relativePath);
    if (/\.rs$/i.test(relativePath.replace(/\\/g, '/'))) rsEntries.push(relativePath);
  });

  const testCases = findKatalonTestCases(allPaths);
  if (testCases.length === 0) {
    showSnackbar({
      type: 'error',
      title: 'Not a Katalon Project',
      message: 'No test case (.groovy) found under a "Scripts" or "Test Cases" folder in the zip.'
    });
    return;
  }

  // Build the .rs index from the zip contents.
  const rsPairs = [];
  for (const rsPath of rsEntries) {
    const xml = await zip.file(rsPath).async('string');
    rsPairs.push({ path: rsPath, content: xml });
  }
  const rsResolver = makeRsResolver(buildRsIndex(rsPairs));

  // Let the user pick one test case when there is more than one.
  let chosen = testCases[0];
  if (testCases.length > 1) {
    const options = {};
    testCases.forEach((tc) => { options[tc.path] = tc.name; });
    const res = await Swal.fire({
      title: 'Pilih Test Case',
      input: 'select',
      inputOptions: options,
      inputPlaceholder: 'Pilih satu test case',
      showCancelButton: true,
      confirmButtonText: 'Import',
      confirmButtonColor: '#005bbf'
    });
    if (!res.isConfirmed || !res.value) return;
    chosen = testCases.find((tc) => tc.path === res.value) || testCases[0];
  }

  const groovy = await zip.file(chosen.path).async('string');
  if (!groovy || !groovy.trim()) {
    showSnackbar({ type: 'warning', title: 'Empty Test Case', message: 'The selected test case is empty.' });
    return;
  }
  applyKatalonImport(groovy, chosen.name, rsResolver);
}

function setOutputEmptyStateVisible(visible) {
  const emptyEl = document.getElementById('outputEmptyState');
  if (emptyEl) emptyEl.style.display = visible ? 'flex' : 'none';
}

function resetGeneratedState() {
  latestGeneratedCode = ''; // Ensure memory is cleared
  const generatedCodeCard = document.getElementById('generatedCodeCard');
  const codeOutput = document.getElementById('codeOutput');
  const summarySection = document.getElementById('summarySection');
  const statusBadgeContainer = document.getElementById('statusBadgeContainer');

  if (generatedCodeCard) generatedCodeCard.style.display = 'none';
  if (codeOutput) codeOutput.textContent = '';
  setCodeEditable(false);
  if (summarySection) summarySection.style.display = 'none';
  if (statusBadgeContainer) statusBadgeContainer.innerHTML = '';
  setOutputEmptyStateVisible(true);

  const btnCopyCode = document.getElementById('btnCopyCode');
  const btnDownloadCode = document.getElementById('btnDownloadCode');
  const btnRunTest = document.getElementById('btnRunTest');
  if (btnCopyCode) btnCopyCode.disabled = true;
  if (btnDownloadCode) btnDownloadCode.disabled = true;
  if (btnRunTest) btnRunTest.disabled = true;

  // Reset Terminal
  const terminalOutput = document.getElementById('terminalOutput');
  const terminalTitle = document.getElementById('terminalTitle');
  const cliTerminalCard = document.getElementById('cliTerminalCard');

  if (terminalOutput) {
    delete terminalOutput.dataset.hasOutput;
    terminalOutput.textContent = t('terminal_ready');
    terminalOutput.style.color = '#34d399';
  }
  if (terminalTitle) terminalTitle.textContent = t('terminal_output_title');
  if (cliTerminalCard) cliTerminalCard.classList.remove('highlight-red');

  // Reset Video Recording
  const videoContainer = document.getElementById('videoContainer');
  const videoPlayer = document.getElementById('videoPlayer');
  if (videoContainer) videoContainer.style.display = 'none';
  if (videoPlayer) videoPlayer.src = '';
}

function addStep() {
  steps.push({ action: 'fill', targetLabel: '', value: '', description: '' });
  renderSteps();
}

function removeStep(index) {
  steps.splice(index, 1);
  renderSteps();
}

let dragSrcIndex = null;

function handleDragStart(e, index) {
  dragSrcIndex = index;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', index);
  e.currentTarget.classList.add('dragging');
}

function handleDragOver(e, index) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  return false;
}

function handleDragEnter(e, index) {
  if (index !== dragSrcIndex) {
    e.currentTarget.classList.add('drag-over');
  }
}

function handleDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
}

function handleDrop(e, targetIndex) {
  e.stopPropagation();
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');

  if (dragSrcIndex !== null && dragSrcIndex !== targetIndex) {
    const draggedItem = steps.splice(dragSrcIndex, 1)[0];
    steps.splice(targetIndex, 0, draggedItem);
    renderSteps();
  }
  return false;
}

function handleDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  document.querySelectorAll('.step-item').forEach(item => {
    item.classList.remove('drag-over');
    item.classList.remove('dragging');
  });
}

function updateStep(index, field, val) {
  steps[index][field] = val;
  resetGeneratedState();
}

// US-36: set/clear options.within (scope a click to the row containing this text).
function updateStepWithin(index, val) {
  const marker = (val || '').trim();
  if (!steps[index].options) steps[index].options = {};
  if (marker) {
    steps[index].options.within = marker;
  } else {
    delete steps[index].options.within;
    if (Object.keys(steps[index].options).length === 0) delete steps[index].options;
  }
  resetGeneratedState();
}

function moveStepUp(index) {
  if (index > 0) {
    const temp = steps[index];
    steps[index] = steps[index - 1];
    steps[index - 1] = temp;
    renderSteps();
  }
}

function moveStepDown(index) {
  if (index < steps.length - 1) {
    const temp = steps[index];
    steps[index] = steps[index + 1];
    steps[index + 1] = temp;
    renderSteps();
  }
}

function renderSteps(skipReset = false) {
  if (!skipReset) resetGeneratedState();
  const container = document.getElementById('stepList');
  const badge = document.getElementById('stepCountBadge');
  container.innerHTML = '';
  if (badge) {
    badge.textContent = steps.length === 1 ? t('step_count_one') : t('step_count_many', { n: steps.length });
  }

  steps.forEach((step, idx) => {
    const item = document.createElement('div');
    item.className = 'step-item';
    item.draggable = true;
    item.setAttribute('ondragstart', `handleDragStart(event, ${idx})`);
    item.setAttribute('ondragover', `handleDragOver(event, ${idx})`);
    item.setAttribute('ondragenter', `handleDragEnter(event, ${idx})`);
    item.setAttribute('ondragleave', `handleDragLeave(event)`);
    item.setAttribute('ondrop', `handleDrop(event, ${idx})`);
    item.setAttribute('ondragend', `handleDragEnd(event)`);

    item.innerHTML = `
          <div class="step-row-top">
            <div class="drag-handle" title="${escapeHtml(t('step_drag_title'))}">⠿</div>
            <div class="step-num">${idx + 1}</div>
            <select aria-label="Step ${idx + 1} action" onchange="updateStep(${idx}, 'action', this.value); renderSteps();" style="width: 150px;">
              <option value="fill" ${step.action === 'fill' ? 'selected' : ''}>${escapeHtml(t('step_action_fill'))}</option>
              <option value="click" ${step.action === 'click' ? 'selected' : ''}>${escapeHtml(t('step_action_click'))}</option>
              <option value="select" ${step.action === 'select' ? 'selected' : ''}>${escapeHtml(t('step_action_select'))}</option>
              <option value="upload" ${step.action === 'upload' ? 'selected' : ''}>${escapeHtml(t('step_action_upload'))}</option>
              <option value="check" ${step.action === 'check' ? 'selected' : ''}>${escapeHtml(t('step_action_check'))}</option>
              <option value="uncheck" ${step.action === 'uncheck' ? 'selected' : ''}>${escapeHtml(t('step_action_uncheck'))}</option>
              <option value="assert_url" ${step.action === 'assert_url' ? 'selected' : ''}>${escapeHtml(t('step_action_assert_url'))}</option>
              <option value="assert_text" ${step.action === 'assert_text' ? 'selected' : ''}>${escapeHtml(t('step_action_assert_text'))}</option>
              <option value="assert_visible" ${step.action === 'assert_visible' ? 'selected' : ''}>${escapeHtml(t('step_action_assert_visible'))}</option>
              <option value="assert_value" ${step.action === 'assert_value' ? 'selected' : ''}>${escapeHtml(t('step_action_assert_value'))}</option>
              <option value="wait" ${step.action === 'wait' ? 'selected' : ''}>${escapeHtml(t('step_action_wait'))}</option>
            </select>
            <div style="display: flex; gap: 4px; margin-left: auto;">
              <button type="button" class="btn-pill-outline" onclick="moveStepUp(${idx})" ${idx === 0 ? 'disabled' : ''} title="${escapeHtml(t('step_move_up'))}" aria-label="Move step ${idx + 1} up" style="padding: 4px 8px;">↑</button>
              <button type="button" class="btn-pill-outline" onclick="moveStepDown(${idx})" ${idx === steps.length - 1 ? 'disabled' : ''} title="${escapeHtml(t('step_move_down'))}" aria-label="Move step ${idx + 1} down" style="padding: 4px 8px;">↓</button>
              <button type="button" class="btn-remove" onclick="removeStep(${idx})" aria-label="Remove step ${idx + 1}">${escapeHtml(t('step_remove'))}</button>
            </div>
          </div>

          <div class="grid-2">
            ${step.action !== 'assert_url' && step.action !== 'wait' ? `
            <div class="form-group">
              <label for="step-target-${idx}">${escapeHtml(t('step_target_lbl'))}</label>
              <input id="step-target-${idx}" type="text" value="${escapeHtml(step.targetLabel || '')}" placeholder="${escapeHtml(step.action === 'upload' ? t('step_target_upload_ph') : t('step_target_ph'))}" onchange="updateStep(${idx}, 'targetLabel', this.value)">
            </div>` : ''}

            ${step.action === 'fill' || step.action === 'select' || step.action === 'upload' || step.action === 'assert_url' || step.action === 'assert_text' || step.action === 'assert_value' || step.action === 'wait' ? `
            <div class="form-group">
              <label for="step-value-${idx}">${escapeHtml(step.action === 'assert_url' ? t('step_val_url') : step.action === 'assert_text' ? t('step_val_text') : step.action === 'assert_value' ? t('step_val_contains') : step.action === 'wait' ? t('step_val_delay') : step.action === 'upload' ? t('step_val_file') : t('step_val_input'))}</label>
              <input id="step-value-${idx}" type="text" value="${escapeHtml(step.value || '')}" placeholder="${escapeHtml(step.action === 'assert_value' ? t('step_val_ph_contains') : step.action === 'upload' ? t('step_val_ph_file') : t('step_val_ph_default'))}" onchange="updateStep(${idx}, 'value', this.value)">
            </div>` : ''}
          </div>

          ${step.action === 'click' ? `
          <div class="form-group">
            <label for="step-within-${idx}">${escapeHtml(t('step_within_lbl'))}</label>
            <input id="step-within-${idx}" type="text" value="${escapeHtml((step.options && step.options.within) || '')}" placeholder="${escapeHtml(t('step_within_ph'))}" onchange="updateStepWithin(${idx}, this.value)">
            <p style="font-size: 11px; color: var(--slate); margin: 4px 0 0;">${escapeHtml(t('step_within_help'))}</p>
          </div>` : ''}

          <div class="form-group">
            <label for="step-desc-${idx}">${escapeHtml(t('step_desc_lbl'))}</label>
            <input id="step-desc-${idx}" type="text" value="${escapeHtml(step.description || '')}" placeholder="${escapeHtml(t('step_desc_ph'))}" onchange="updateStep(${idx}, 'description', this.value)">
          </div>
        `;
    container.appendChild(item);
  });
}

function onFrameworkChange() {
  const fw = document.getElementById('framework').value;
  const langSelect = document.getElementById('language');
  const badge = document.querySelector('.badge-tag');

  if (fw === 'playwright') {
    langSelect.innerHTML = `
          <option value="typescript">TypeScript (.spec.ts)</option>
          <option value="javascript">JavaScript (.spec.js)</option>
        `;
    if (badge) badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fw) });
  } else if (fw === 'cypress') {
    langSelect.innerHTML = `
          <option value="javascript">JavaScript (cy.js)</option>
        `;
    if (badge) badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fw) });
  } else if (fw === 'selenium') {
    langSelect.innerHTML = `
          <option value="python">Python (.py)</option>
          <option value="java">Java (TestNG .java)</option>
        `;
    if (badge) badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fw) });
  } else if (fw === 'robotframework') {
    langSelect.innerHTML = `
          <option value="robot">Robot Framework (.robot)</option>
        `;
    if (badge) badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fw) });
  } else if (fw === 'katalon') {
    langSelect.innerHTML = `
          <option value="groovy">Groovy (.groovy)</option>
        `;
    if (badge) badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fw) });
  }
  updateOutputLabels();
  resetTerminalOutput();
}

// File extension for the generated code, keyed by the selected language.
// Single source of truth shared by the export label and the download name.
function codeExtForLanguage(lang) {
  const map = {
    javascript: 'spec.js',
    typescript: 'spec.ts',
    python: 'py',
    java: 'java',
    robot: 'robot',
    groovy: 'groovy'
  };
  return map[lang] || 'spec.ts';
}

// Human-readable framework name for output titles.
function frameworkDisplayName(fw) {
  const map = {
    playwright: 'Playwright',
    cypress: 'Cypress',
    selenium: 'Selenium',
    robotframework: 'Robot Framework',
    katalon: 'Katalon'
  };
  return map[fw] || 'Test';
}

// Keep the output-area labels in sync with the chosen framework/language:
// the card title, the export dropdown's "Code" option, and the console title.
function updateOutputLabels() {
  const fw = (document.getElementById('framework') || {}).value || 'playwright';
  const lang = (document.getElementById('language') || {}).value || 'typescript';
  const fwName = frameworkDisplayName(fw);

  const cardTitle = document.getElementById('generatedCodeTitle');
  if (cardTitle) cardTitle.textContent = t('gen_code_fmt', { fw: fwName });

  const codeOption = document.querySelector('#exportFormat option[value="code"]');
  if (codeOption) codeOption.textContent = t('code_format_opt', { ext: codeExtForLanguage(lang) });

  const consoleTitle = document.getElementById('consoleTitle');
  if (consoleTitle && !isGeneratingScript) {
    consoleTitle.textContent = t('console_spec_fmt', { fw: fwName });
  }
}
window.updateOutputLabels = updateOutputLabels;

function resetTerminalOutput() {
  const terminalTitle = document.getElementById('terminalTitle');
  const terminalOutput = document.getElementById('terminalOutput');
  const videoContainer = document.getElementById('videoContainer');
  const videoPlayer = document.getElementById('videoPlayer');
  const fw = (document.getElementById('framework') || {}).value || 'playwright';
  const lang = (document.getElementById('language') || {}).value || 'typescript';
  const fwName = frameworkDisplayName(fw);

  if (terminalTitle) terminalTitle.textContent = t('terminal_output_title');
  if (terminalOutput) {
    delete terminalOutput.dataset.hasOutput;
    if (fw !== 'playwright') {
      terminalOutput.textContent = t('terminal_non_pw', { fw: fwName, ext: codeExtForLanguage(lang) });
      terminalOutput.style.color = '#94a3b8';
    } else {
      terminalOutput.textContent = t('terminal_ready');
      terminalOutput.style.color = '#34d399';
    }
  }
  if (videoContainer) videoContainer.style.display = 'none';
  if (videoPlayer) videoPlayer.src = '';
}

async function generateScript() {
  const btn = document.getElementById('btnGenerate');
  const loader = document.getElementById('btnLoader');
  const codeOutput = document.getElementById('codeOutput');
  const summarySection = document.getElementById('summarySection');
  const summaryTableBody = document.getElementById('summaryTableBody');
  const statusBadgeContainer = document.getElementById('statusBadgeContainer');
  const consoleTitle = document.getElementById('consoleTitle');

  // 0. FRONTEND SUITE NAME & TARGET URL VALIDATION
  const testSuiteInput = document.getElementById('testSuite');
  const testSuite = testSuiteInput ? testSuiteInput.value.trim() : '';
  if (!testSuite) {
    showSnackbar({
      type: 'warning',
      title: 'Test Suite Name Required',
      message: 'Please enter a Test Suite Name before generating the script.'
    });
    if (testSuiteInput) {
      testSuiteInput.focus();
      testSuiteInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }

  const targetUrlInput = document.getElementById('targetUrl');
  const targetUrl = targetUrlInput ? targetUrlInput.value.trim() : '';
  if (!targetUrl) {
    showSnackbar({
      type: 'warning',
      title: 'Target URL Required',
      message: 'Please enter a Target Web Application URL before generating the script.'
    });
    if (targetUrlInput) {
      targetUrlInput.focus();
      targetUrlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }

  if (steps.length === 0) {
    showSnackbar({
      type: 'warning',
      title: 'Execution Steps Required',
      message: 'Please add at least one execution step before generating the script.'
    });
    return;
  }

  // 1. FRONTEND STEP VALIDATION
  let isValid = true;
  let firstInvalidIndex = -1;
  document.querySelectorAll('.step-error-msg').forEach(el => el.remove());
  document.querySelectorAll('.step-item').forEach(el => el.style.border = '');

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    let errorMsg = '';

    if (!s.action) {
      errorMsg = 'Action must be selected.';
    } else if (['fill', 'click', 'select', 'upload', 'check', 'uncheck', 'assert_text', 'assert_visible'].includes(s.action) && !s.targetLabel) {
      errorMsg = 'Target Element Label / ID is required for this action.';
    } else if (['fill', 'select', 'upload'].includes(s.action) && !s.value) {
      errorMsg = 'Input Value / File Path is required for this action.';
    } else if (s.action === 'assert_url' && !s.value) {
      errorMsg = 'Expected URL Path is required.';
    } else if (s.action === 'assert_text' && !s.value) {
      errorMsg = 'Expected Text is required.';
    } else if (s.action === 'wait' && !s.value) {
      errorMsg = 'Delay (ms) is required.';
    }

    if (errorMsg) {
      isValid = false;
      const stepElements = document.querySelectorAll('.step-item');
      if (stepElements[i]) {
        stepElements[i].style.border = '1px solid var(--coral)';
        const errorDiv = document.createElement('div');
        errorDiv.className = 'step-error-msg';
        errorDiv.style.color = 'var(--coral)';
        errorDiv.style.fontSize = '12px';
        errorDiv.style.marginTop = '10px';
        errorDiv.style.paddingTop = '10px';
        errorDiv.style.borderTop = '1px dashed var(--coral)';
        errorDiv.style.fontWeight = '500';
        errorDiv.textContent = 'Action Required: ' + errorMsg;
        stepElements[i].appendChild(errorDiv);

        if (firstInvalidIndex === -1) {
          firstInvalidIndex = i;
          stepElements[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }

  if (!isValid) {
    return;
  }

  // 1. AUTO-CLEAN PREVIOUS RESULTS IMMEDIATELY
  summarySection.style.display = 'none';
  summaryTableBody.innerHTML = '';
  statusBadgeContainer.innerHTML = `<span class="status-chip" style="background: var(--soft-stone); color: var(--slate); border: 1px solid var(--hairline);">${escapeHtml(t('chip_processing'))}</span>`;
  resetTerminalOutput();

  const dslPayload = buildDslPayload();

  if (!authToken) {
    checkAuthSession();
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in to generate test scripts.' });
    return;
  }

  // Projects and Suites are mandatory: user must pick or create both before generating.
  const selectedFolderId = (document.getElementById('folderSelect') || {}).value || '';
  if (!selectedFolderId) {
    showSnackbar({ type: 'warning', title: 'Project Required', message: 'Select or create a project before generating a script.' });
    const fg = document.getElementById('folderSelectGroup');
    if (fg) fg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const selectedSuiteId = (document.getElementById('suiteSelect') || {}).value || '';
  if (!selectedSuiteId) {
    showSnackbar({ type: 'warning', title: 'Suite Required', message: 'Select or create a test suite before generating a script.' });
    const sg = document.getElementById('suiteSelectGroup') || document.getElementById('folderSelectGroup');
    if (sg) sg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  btn.disabled = true;
  const btnText = btn.querySelector('span:not(.loader)');
  if (btnText) btnText.textContent = t('btn_generating');
  loader.style.display = 'inline-block';
  isGeneratingScript = true;
  latestGeneratedCode = '';

  const btnRunTest = document.getElementById('btnRunTest');
  if (btnRunTest) btnRunTest.disabled = true;

  // UX Improvements: Disable steps and highlight container
  const stepInputs = document.querySelectorAll('#stepList input, #stepList select, #stepList button');
  stepInputs.forEach(el => el.disabled = true);
  const btnAddStep = document.getElementById('btnAddStep');
  if (btnAddStep) btnAddStep.disabled = true;
  document.querySelectorAll('.step-item').forEach(el => el.setAttribute('draggable', 'false'));

  const generalInputs = document.querySelectorAll('#testSuite, #testCaseId, #storySelect, #btnNewStory, #acSelect, #btnNewAc, #targetUrl, #framework, #language, #dryRun, #btnGenerate');
  generalInputs.forEach(el => el.disabled = true);
  const topButtons = document.querySelectorAll('#scenarioBuilderCard .card-header button');
  topButtons.forEach(el => el.disabled = true);

  const btnCopyCode = document.getElementById('btnCopyCode');
  const btnDownloadCode = document.getElementById('btnDownloadCode');
  if (btnCopyCode) btnCopyCode.disabled = true;
  if (btnDownloadCode) btnDownloadCode.disabled = true;

  const scenarioCard = document.getElementById('scenarioBuilderCard');
  if (scenarioCard) scenarioCard.classList.add('highlight-green');

  const outputCard = document.getElementById('outputSpecCard');
  if (outputCard) {
    outputCard.classList.add('highlight-blue');
    setTimeout(() => {
      outputCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  // 2. REALTIME MONITORING PROCESS DISPLAY
  const targetUrlVal = dslPayload.targetUrl;
  const isDryRun = document.getElementById('dryRun').checked;

  if (consoleTitle) consoleTitle.textContent = 'REALTIME BACKGROUND MONITOR';

  const generatedCodeCard = document.getElementById('generatedCodeCard');
  if (generatedCodeCard) generatedCodeCard.style.display = 'flex';
  setOutputEmptyStateVisible(false);

  codeOutput.textContent =
    `[1/4] INITIALIZING GENERATION PIPELINE...
[2/4] CRAWLER: Navigating to ${targetUrlVal} & inspecting state transition DOM elements...
[3/4] HEURISTIC MATCHER: Scoring candidates & ranking Playwright selectors...
[4/4] ${isDryRun ? 'DRY-RUN ENGINE: Executing headless Playwright test verification...' : 'GENERATOR: Emitting final code output...'}`;

  let currentStep = 2;
  const progressTimer = setInterval(() => {
    if (currentStep === 2) {
      codeOutput.textContent =
        `[1/4] INITIALIZING PIPELINE... [DONE]
[2/4] CRAWLER: Navigating to ${targetUrlVal} & evaluating interactive DOM elements... [ACTIVE]
[3/4] HEURISTIC MATCHER: Scoring candidates... [PENDING]
[4/4] GENERATOR: Emitting script & Dry-Run... [PENDING]`;
      currentStep = 3;
    } else if (currentStep === 3) {
      codeOutput.textContent =
        `[1/4] INITIALIZING PIPELINE... [DONE]
[2/4] CRAWLER: Candidate extraction complete. [DONE]
[3/4] HEURISTIC MATCHER: Calculating scores & choosing optimal Playwright locators... [ACTIVE]
[4/4] GENERATOR: ${isDryRun ? 'Executing Playwright Headless Dry-Run...' : 'Formatting code string via Handlebars & Prettier...'} [ACTIVE]`;
      currentStep = 4;
    }
  }, 1200);

  try {
    const selectedTestCaseId = ((document.getElementById('testCaseId') || {}).value || '').trim() || null;
    const selectedAcId = ((document.getElementById('acSelect') || {}).value || '').trim() || null;
    const response = await fetch('/api/v1/generate-script', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        dsl: dslPayload,
        dryRun: isDryRun,
        folderId: selectedFolderId,
        projectId: selectedFolderId,
        suiteId: selectedSuiteId,
        testCaseId: selectedTestCaseId,
        acId: selectedAcId
      })
    });

    clearInterval(progressTimer);
    const data = await response.json();

    if (consoleTitle) consoleTitle.textContent = frameworkDisplayName(document.getElementById('framework').value).toUpperCase() + ' TEST OUTPUT CONSOLE';

    if (!data.success) {
      statusBadgeContainer.innerHTML = `<span class="status-chip chip-fail" data-i18n="chip_gen_failed">${escapeHtml(t('chip_gen_failed'))}</span>`;
      showSnackbar({ type: 'error', title: 'Generation Failed', message: (data.errors ? data.errors.join(', ') : data.error) });
      codeOutput.textContent = '// Generation failed.\n' + (data.errors ? data.errors.join('\n') : data.error);
      return;
    }

    latestGeneratedCode = data.code;
    currentHistoryId = data.historyId;
    isHistoryReplay = false; // fresh generate owns its own history record
    codeOutput.textContent = data.code;
    setCodeEditable(true);
    markWorkspaceCacheDirty(data.historyId);

    // Silently refresh history summaries in background so Builder AC availability
    // and scenario list stay accurate without blocking current generation.
    if (authToken) {
      fetch('/api/v1/history', { headers: getAuthHeaders() })
        .then(r => r.json())
        .then(histData => {
          if (histData && histData.success && Array.isArray(histData.history)) {
            allHistoryData = histData.history;
            const selectedStoryId = ((document.getElementById('storySelect') || {}).value || '').trim() || null;
            refreshBuilderTraceabilityControls(
              selectedSuiteId,
              selectedStoryId,
              data.acId ?? selectedAcId
            );
          }
        })
        .catch(() => { });
    }

    // UX Improvements: auto-scroll to Generated Code after success
    if (generatedCodeCard) {
      generatedCodeCard.classList.add('highlight-purple');
      setTimeout(() => {
        generatedCodeCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => {
          generatedCodeCard.classList.remove('highlight-purple');
        }, 3000);
      }, 100);
    }

    // Render Summary Table with Fresh Results
    summarySection.style.display = 'block';
    summaryTableBody.innerHTML = '';

    data.resolvedSteps.forEach((s) => {
      const tr = document.createElement('tr');
      // pageText (page-wide text search) does not score an element; show N/A.
      const isScored = s.selectorType !== 'pageText';
      const isPassScore = s.matchScore >= 80;
      const scoreCell = isScored
        ? `<span style="font-weight: 600; color: ${isPassScore ? 'var(--deep-green)' : 'var(--coral)'};">${s.matchScore}</span>`
        : `<span style="font-weight: 600; color: var(--slate);">N/A</span>`;
      tr.innerHTML = `
            <td data-label="Step"><span style="font-family: var(--font-mono); font-weight: 500;" data-step-num="${s.step}">${escapeHtml(t('step_word'))} ${s.step}</span></td>
            <td data-label="Action"><span style="font-family: var(--font-mono); color: var(--action-blue);">${s.action}</span></td>
            <td data-label="Matched Selector"><span style="font-family: var(--font-mono);">${s.selectorType}('${s.selectorValue}')</span></td>
            <td data-label="Score">${scoreCell}</td>
          `;
      summaryTableBody.appendChild(tr);
    });

    // Render Status Badge
    if (isDryRun) {
      if (data.dryRunPassed) {
        statusBadgeContainer.innerHTML = `<span class="status-chip chip-pass" data-i18n="chip_dryrun_pass">${escapeHtml(t('chip_dryrun_pass'))}</span>`;
      } else {
        statusBadgeContainer.innerHTML = `<span class="status-chip chip-fail" data-i18n="chip_dryrun_fail">${escapeHtml(t('chip_dryrun_fail'))}</span>`;
      }
    } else {
      statusBadgeContainer.innerHTML = `<span class="status-chip chip-pass" data-i18n="chip_script_gen">${escapeHtml(t('chip_script_gen'))}</span>`;
    }

  } catch (err) {
    clearInterval(progressTimer);
    if (consoleTitle) consoleTitle.textContent = frameworkDisplayName(document.getElementById('framework').value).toUpperCase() + ' TEST OUTPUT CONSOLE';
    statusBadgeContainer.innerHTML = `<span class="status-chip chip-fail" data-i18n="chip_conn_error">${escapeHtml(t('chip_conn_error'))}</span>`;
    showSnackbar({ type: 'error', title: 'Connection Error', message: 'Failed to connect to API server: ' + err.message });
  } finally {
    isGeneratingScript = false;
    btn.disabled = false;
    const btnText = btn.querySelector('span:not(.loader)');
    if (btnText) btnText.textContent = t('btn_generate');
    loader.style.display = 'none';
    if (btnRunTest) btnRunTest.disabled = false;

    // UX Improvements: Re-enable steps and remove highlight
    const stepInputs = document.querySelectorAll('#stepList input, #stepList select, #stepList button');
    stepInputs.forEach(el => el.disabled = false);
    const btnAddStep = document.getElementById('btnAddStep');
    if (btnAddStep) btnAddStep.disabled = false;
    document.querySelectorAll('.step-item').forEach(el => el.setAttribute('draggable', 'true'));

    const generalInputs = document.querySelectorAll('#testSuite, #testCaseId, #targetUrl, #framework, #language, #dryRun, #btnGenerate');
    generalInputs.forEach(el => el.disabled = false);
    const sid = (document.getElementById('suiteSelect') || {}).value || '';
    const stEl = document.getElementById('storySelect');
    const acEl = document.getElementById('acSelect');
    refreshBuilderTraceabilityControls(sid, stEl ? stEl.value : '', acEl ? acEl.value : '');
    const topButtons = document.querySelectorAll('#scenarioBuilderCard .card-header button');
    topButtons.forEach(el => el.disabled = false);

    const btnCopyCode = document.getElementById('btnCopyCode');
    const btnDownloadCode = document.getElementById('btnDownloadCode');
    if (btnCopyCode) btnCopyCode.disabled = false;
    if (btnDownloadCode) btnDownloadCode.disabled = false;

    const scenarioCard = document.getElementById('scenarioBuilderCard');
    if (scenarioCard) scenarioCard.classList.remove('highlight-green');

    const outputCard = document.getElementById('outputSpecCard');
    if (outputCard) outputCard.classList.remove('highlight-blue');
  }
}

function copyCode() {
  const format = document.getElementById('exportFormat') ? document.getElementById('exportFormat').value : 'code';
  let contentToCopy = '';
  if (format === 'code') {
    contentToCopy = document.getElementById('codeOutput').textContent;
  } else {
    const data = {
      testSuite: document.getElementById('testSuite').value,
      targetUrl: document.getElementById('targetUrl').value,
      framework: document.getElementById('framework').value,
      language: document.getElementById('language').value,
      steps: steps.map(s => {
        const out = { action: s.action, targetLabel: s.targetLabel, description: s.description };
        if (s.value) out.value = s.value;
        if (s.options) out.options = s.options;
        return out;
      })
    };
    if (format === 'yaml') {
      contentToCopy = jsyaml.dump(data, { indent: 2, lineWidth: -1 });
    } else if (format === 'json') {
      contentToCopy = JSON.stringify(data, null, 2);
    }
  }

  navigator.clipboard.writeText(contentToCopy).then(() => {
    showSnackbar({ type: 'success', title: 'Copied!', message: 'Content copied to clipboard!' });
  });
}

function downloadCode() {
  const format = document.getElementById('exportFormat') ? document.getElementById('exportFormat').value : 'code';
  const testSuiteName = document.getElementById('testSuite').value;

  let baseFilename = testSuiteName.trim().replace(/\s+/g, '_');
  if (!baseFilename) {
    baseFilename = 'test-spec';
  }

  let content = '';
  let filename = '';
  let mimeType = 'text/plain';

  if (format === 'code') {
    content = document.getElementById('codeOutput').textContent;
    const lang = document.getElementById('language').value;
    // Extension follows the selected language so the downloaded file matches
    // its actual contents (e.g. Selenium Python is .py, Selenium Java is .java).
    filename = `${baseFilename}.${codeExtForLanguage(lang)}`;
  } else {
    const data = {
      testSuite: document.getElementById('testSuite').value,
      targetUrl: document.getElementById('targetUrl').value,
      framework: document.getElementById('framework').value,
      language: document.getElementById('language').value,
      steps: steps.map(s => {
        const out = { action: s.action, targetLabel: s.targetLabel, description: s.description };
        if (s.value) out.value = s.value;
        if (s.options) out.options = s.options;
        return out;
      })
    };
    if (format === 'yaml') {
      content = jsyaml.dump(data, { indent: 2, lineWidth: -1 });
      filename = `${baseFilename}.yaml`;
      mimeType = 'text/yaml';
    } else if (format === 'json') {
      content = JSON.stringify(data, null, 2);
      filename = `${baseFilename}.json`;
      mimeType = 'application/json';
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}

async function runGeneratedTest() {
  const btn = document.getElementById('btnRunTest');
  const terminalOutput = document.getElementById('terminalOutput');
  const terminalTitle = document.getElementById('terminalTitle');
  const mode = document.getElementById('runMode').value;
  const language = document.getElementById('language').value;

  if (!authToken) {
    checkAuthSession();
    showSnackbar({ type: 'warning', title: 'Authentication Required', message: 'Please sign in to execute tests.' });
    return;
  }

  if (isGeneratingScript) {
    showSnackbar({
      type: 'warning',
      title: 'Generation in Progress',
      message: 'Please wait until script generation finishes before running the test.'
    });
    return;
  }

  // Option B: run whatever is currently in the (editable) code box, including user edits.
  const code = getEditableCode();
  // Keep the in-memory snapshot consistent with what we are about to run.
  latestGeneratedCode = code;

  if (!code || !code.trim() || code.startsWith('//') || code.includes('[1/4] INITIALIZING')) {
    // AC-14.09: Scenario has no generated code yet.
    showSnackbar({
      type: 'warning',
      title: 'Not Yet Generated Code',
      message: 'Please Generate First.'
    });
    return;
  }

  // AC-14.10 & AC-14.11: Only Playwright test scripts are executed on the server.
  const currentFw = (document.getElementById('framework') || {}).value || 'playwright';
  if (currentFw !== 'playwright' || !['typescript', 'javascript'].includes(language)) {
    const fwName = frameworkDisplayName(currentFw);
    const ext = codeExtForLanguage(language);
    showSnackbar({
      type: 'warning',
      title: 'Execution Rejected',
      message: `Only Playwright scripts are executed on the server. You can download the ${fwName} script (.${ext}) to run it independently.`
    });
    if (terminalTitle) terminalTitle.textContent = t('term_title_rejected');
    if (terminalOutput) {
      terminalOutput.dataset.hasOutput = '1';
      terminalOutput.style.color = '#f87171';
      terminalOutput.textContent = t('terminal_non_pw', { fw: fwName, ext });
    }
    return;
  }

  btn.disabled = true;
  terminalTitle.textContent = t('term_title_running', { mode: mode.toUpperCase() });
  terminalOutput.dataset.hasOutput = '1';
  terminalOutput.style.color = '#60a5fa';
  terminalOutput.textContent = `[TERMINAL] Initiating Playwright Test Runner...\n[TERMINAL] Mode: ${mode.toUpperCase()}\n[TERMINAL] Environment: Node.js / Playwright\n[TERMINAL] Executing script...\n`;

  const cliTerminalCard = document.getElementById('cliTerminalCard');
  if (cliTerminalCard) cliTerminalCard.classList.add('highlight-red');

  // Disable Execution Steps so they cannot be changed during run
  const stepListInputs = document.querySelectorAll('#stepList input, #stepList select, #stepList button');
  stepListInputs.forEach(el => el.disabled = true);
  const generalInputs = document.querySelectorAll('#testSuite, #testCaseId, #storySelect, #btnNewStory, #acSelect, #btnNewAc, #targetUrl, #framework, #language, #dryRun, #btnGenerate');
  generalInputs.forEach(el => el.disabled = true);
  const topButtons = document.querySelectorAll('#scenarioBuilderCard .card-header button');
  topButtons.forEach(el => el.disabled = true);
  const btnAddStep = document.getElementById('btnAddStep');
  if (btnAddStep) btnAddStep.disabled = true;

  // Refresh (hide/clear) previous Video Recording
  const videoContainer = document.getElementById('videoContainer');
  const videoPlayer = document.getElementById('videoPlayer');
  const oldMultiVideo = document.getElementById('multiVideoWrap');
  if (oldMultiVideo) oldMultiVideo.remove();
  if (videoContainer) videoContainer.style.display = 'none';
  if (videoPlayer) videoPlayer.src = '';
  // Clear any previous failure snapshot too.
  showRunSnapshot(null);

  // When running a scenario loaded from Flow History, treat it as repeated
  // work: ask the backend to save a NEW history record instead of
  // overwriting the loaded one.
  const runPayload = {
    code,
    mode,
    language,
    historyId: currentHistoryId
  };
  if (isHistoryReplay) {
    const dsl = buildDslPayload();
    runPayload.saveAsNewHistory = true;
    runPayload.testSuite = dsl.testSuite;
    runPayload.targetUrl = dsl.targetUrl;
    runPayload.rawDsl = dsl;
    runPayload.resolvedSteps = replaySourceResolvedSteps;
    // Keep the re-run in the same project & suite as the loaded scenario.
    const fSel = document.getElementById('folderSelect');
    if (fSel && fSel.value) {
      runPayload.folderId = fSel.value;
      runPayload.projectId = fSel.value;
    }
    const sSel = document.getElementById('suiteSelect');
    if (sSel && sSel.value) {
      runPayload.suiteId = sSel.value;
    }
    const tcEl = document.getElementById('testCaseId');
    if (tcEl) {
      runPayload.testCaseId = tcEl.value.trim() || null;
    }
    const acEl = document.getElementById('acSelect');
    if (acEl) {
      runPayload.acId = acEl.value.trim() || null;
    }
  }

  try {
    const response = await fetch('/api/v1/run-test', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(runPayload)
    });

    const data = await response.json();

    // If a new history record was created for this replay run, adopt its id
    // so subsequent runs update that new record rather than the old one.
    if (data.historyId) {
      currentHistoryId = data.historyId;
      isHistoryReplay = false;
    }
    markWorkspaceCacheDirty(currentHistoryId || '*');

    if (data.success) {
      terminalTitle.textContent = `${t('terminal_output_title')} [PASS - ${data.durationMs}ms]`;
      terminalOutput.style.color = '#34d399';
      terminalOutput.textContent = `[PASS] Test Execution Completed Successfully (${data.durationMs}ms)\n\n${data.logs}`;
    } else {
      terminalTitle.textContent = `${t('terminal_output_title')} [FAIL - ${data.durationMs}ms]`;
      terminalOutput.style.color = '#f87171';
      terminalOutput.textContent = `[FAIL] Test Execution Failed (${data.durationMs}ms)\n\n${data.logs || data.error}`;
    }

    // Failure snapshot (intent AC-19.03): show a clickable thumbnail below
    // the terminal only when execution failed (backend also returns the final
    // step's screenshotUrl on pass for suite reports).
    showRunSnapshot(data.success ? null : data.screenshotUrl);

    // A run that switches tabs records one video per tab. When the runner
    // merged them into one (data.videoMerged), show that single recording of
    // the whole flow. Otherwise show each tab's recording, labelled per tab,
    // so the evidence still covers the whole flow. Falls back to the single
    // videoUrl for older runs.
    // Only display execution video in headed mode; headless runs show terminal output only.
    const allVideos = mode === 'headed'
      ? (data.videoMerged && data.videoUrl
        ? [data.videoUrl]
        : (Array.isArray(data.videos) && data.videos.length
          ? data.videos.map((v) => v.url)
          : (data.videoUrl ? [data.videoUrl] : [])))
      : [];
    if (allVideos.length) {
      const videoContainer = document.getElementById('videoContainer');
      const videoPlayer = document.getElementById('videoPlayer');
      if (videoContainer && videoPlayer) {
        if (allVideos.length === 1) {
          videoPlayer.src = allVideos[0];
          videoPlayer.style.display = '';
        } else {
          // Multiple tabs: replace the single player with one per tab.
          videoPlayer.style.display = 'none';
          const old = document.getElementById('multiVideoWrap');
          if (old) old.remove();
          const wrap = document.createElement('div');
          wrap.id = 'multiVideoWrap';
          wrap.innerHTML = allVideos.map((url, i) =>
            '<div style="margin-bottom:12px;">' +
            '<div style="font-size:12px; color:var(--slate); margin-bottom:4px;">' + escapeHtml(t('video_tab_label', { n: i + 1 })) + '</div>' +
            '<video src="' + url + '" controls style="width:100%; border-radius:8px; border:1px solid var(--hairline);"></video>' +
            '</div>'
          ).join('');
          videoPlayer.parentNode.insertBefore(wrap, videoPlayer.nextSibling);
        }
        videoContainer.style.display = 'block';
        setTimeout(() => {
          videoContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
      }
    } else {
      const cliTerminalCard = document.getElementById('cliTerminalCard');
      if (cliTerminalCard) {
        setTimeout(() => {
          cliTerminalCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
      }
    }
  } catch (err) {
    terminalTitle.textContent = `${t('terminal_output_title')} [ERROR]`;
    terminalOutput.style.color = '#f87171';
    terminalOutput.textContent = `[ERROR] Failed to communicate with runner service: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = t('btn_run_now');
    const cliTerminalCard = document.getElementById('cliTerminalCard');
    if (cliTerminalCard) cliTerminalCard.classList.remove('highlight-red');

    // Re-enable Execution Steps
    const stepListInputs = document.querySelectorAll('#stepList input, #stepList select, #stepList button');
    stepListInputs.forEach(el => el.disabled = false);
    const generalInputs = document.querySelectorAll('#testSuite, #testCaseId, #targetUrl, #framework, #language, #dryRun, #btnGenerate');
    generalInputs.forEach(el => el.disabled = false);
    const sid = (document.getElementById('suiteSelect') || {}).value || '';
    const stEl = document.getElementById('storySelect');
    const acEl = document.getElementById('acSelect');
    refreshBuilderTraceabilityControls(sid, stEl ? stEl.value : '', acEl ? acEl.value : '');
    const topButtons = document.querySelectorAll('#scenarioBuilderCard .card-header button');
    topButtons.forEach(el => el.disabled = false);
    const btnAddStep = document.getElementById('btnAddStep');
    if (btnAddStep) btnAddStep.disabled = false;
  }
}

// Auth & User Session State
let authToken = localStorage.getItem('tester_jwt_token') || '';
let currentUser = null;

function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  return headers;
}

function setAuthenticatedLayout(isAuthenticated) {
  const topBar = document.getElementById('topAnnouncementBar');
  const header = document.getElementById('appHeader');
  const appNav = document.getElementById('appNav');
  const unauthView = document.getElementById('unauthLoginView');
  const mainApp = document.getElementById('mainAppContainer');
  const feedbackBtn = document.getElementById('floatingFeedbackBtn');

  if (topBar) topBar.style.display = isAuthenticated ? 'flex' : 'none';
  if (header) header.style.display = isAuthenticated ? 'flex' : 'none';
  if (appNav) appNav.style.display = isAuthenticated ? 'block' : 'none';
  if (unauthView) unauthView.style.display = isAuthenticated ? 'none' : 'flex';
  if (mainApp) mainApp.style.display = isAuthenticated ? 'flex' : 'none';
  if (feedbackBtn) feedbackBtn.style.display = isAuthenticated ? 'inline-flex' : 'none';

  if (!isAuthenticated) {
    closeFeedbackModal();
  }
}

async function checkAuthSession() {
  if (!authToken) {
    document.documentElement.classList.remove('has-auth-token');
    renderLoggedOutBar();
    setAuthenticatedLayout(false);
    return;
  }

  try {
    const response = await fetch('/api/v1/auth/me', {
      headers: getAuthHeaders()
    });
    const data = await response.json();
    document.documentElement.classList.remove('has-auth-token');
    if (data.success) {
      currentUser = data.user;
      renderLoggedInBar();
      setAuthenticatedLayout(true);

      await Promise.all([
        loadAppConfig(),
        loadWorkspaceData({ force: true, syncBuilder: true }).catch(() => null)
      ]);
      if (!workspaceLoaded) {
        await loadFolders();
      }
    } else {
      authToken = '';
      currentUser = null;
      localStorage.removeItem('tester_jwt_token');
      renderLoggedOutBar();
      setAuthenticatedLayout(false);
    }
  } catch (err) {
    document.documentElement.classList.remove('has-auth-token');
    currentUser = null;
    renderLoggedOutBar();
    setAuthenticatedLayout(false);
  }
}

function showRegisterSection() {
  const loginSec = document.getElementById('heroLoginSection');
  const regSec = document.getElementById('heroRegisterSection');
  if (loginSec) loginSec.style.display = 'none';
  if (regSec) regSec.style.display = 'block';
}

function showLoginSection() {
  const loginSec = document.getElementById('heroLoginSection');
  const regSec = document.getElementById('heroRegisterSection');
  if (loginSec) loginSec.style.display = 'block';
  if (regSec) regSec.style.display = 'none';
}

function renderLoggedOutBar() {
  const authUserBar = document.getElementById('authUserBar');
  if (!authUserBar) return;
  authUserBar.innerHTML = '';
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    btn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1e3a8a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
  } else {
    input.type = 'password';
    btn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1e3a8a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
  }
}

function renderLoggedInBar() {
  const authUserBar = document.getElementById('authUserBar');
  if (!authUserBar || !currentUser) return;

  let adminBtn = '';
  if (currentUser.role === 'admin') {
    adminBtn = `<a href="/admin" class="btn-pill-outline" style="border-color: #39ff14; color: #39ff14; text-decoration: none; font-weight: 600;">${escapeHtml(t('admin_console'))}</a>`;
  }

  authUserBar.innerHTML = `
        <span style="font-family: var(--font-mono); font-size: 12px; font-weight: 500; color: var(--ink); background: var(--soft-stone); padding: 6px 14px; border-radius: 9999px; border: 1px solid var(--hairline);">
          ${escapeHtml(currentUser.username)}
        </span>
        ${adminBtn}
        <button type="button" class="btn-pill-outline" onclick="handleLogout()">${escapeHtml(t('btn_signout'))}</button>
      `;

  // Hide API Keys tab in Workspace if the user is an admin (Admin manages API keys in Admin Console)
  const navApiKeys = document.getElementById('navApiKeys');
  if (navApiKeys) {
    navApiKeys.style.display = currentUser.role === 'admin' ? 'none' : 'inline-block';
  }
}

// Removed legacy openAuthModal & switchHeroAuthTab functions as they are replaced by heroLoginSection inline flow

// Forgot password (US-C): ask for the email, POST it, show the generic reply.
async function promptForgotPassword(event) {
  if (event) event.preventDefault();
  const form = await Swal.fire({
    title: 'Reset your password',
    text: 'Enter the email on your account and we will send a reset link.',
    input: 'email',
    inputPlaceholder: 'you@example.com',
    showCancelButton: true,
    confirmButtonText: 'Send reset link',
    confirmButtonColor: '#005bbf',
    cancelButtonColor: '#66666e',
    reverseButtons: true
  });
  if (!form.isConfirmed || !form.value) return;
  try {
    const res = await fetch('/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.value })
    });
    const data = await res.json();
    Swal.fire({
      icon: 'success',
      title: 'Check your email',
      text: data.message || 'If the email is registered, a reset link has been sent.',
      confirmButtonColor: '#005bbf'
    });
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error', text: err.message, confirmButtonColor: '#005bbf' });
  }
}
window.promptForgotPassword = promptForgotPassword;

// If the page was opened from a reset link (?token=...), show the reset form.
async function handleResetPasswordFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');
  if (!token || !window.location.pathname.includes('reset-password')) return;
  const form = await Swal.fire({
    title: 'Set a new password',
    html:
      '<input id="swal-new-pass" type="password" class="swal2-input" placeholder="New password (min 6 characters)">' +
      '<input id="swal-confirm-pass" type="password" class="swal2-input" placeholder="Confirm new password">',
    focusConfirm: false,
    allowOutsideClick: false,
    confirmButtonText: 'Reset password',
    confirmButtonColor: '#005bbf',
    preConfirm: () => {
      const p1 = (document.getElementById('swal-new-pass') || {}).value || '';
      const p2 = (document.getElementById('swal-confirm-pass') || {}).value || '';
      if (p1 !== p2) { Swal.showValidationMessage('Passwords do not match.'); return false; }
      if (p1.length < 6) { Swal.showValidationMessage('Password must be at least 6 characters long.'); return false; }
      return { password: p1 };
    }
  });
  if (!form.isConfirmed) return;
  try {
    const res = await fetch('/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: form.value.password })
    });
    const data = await res.json();
    if (data.success) {
      await Swal.fire({ icon: 'success', title: 'Password reset', text: data.message, confirmButtonColor: '#005bbf' });
      window.location.replace('/');
    } else {
      Swal.fire({ icon: 'error', title: 'Reset failed', text: data.error, confirmButtonColor: '#005bbf' });
    }
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error', text: err.message, confirmButtonColor: '#005bbf' });
  }
}
// Run the reset check on load.
document.addEventListener('DOMContentLoaded', handleResetPasswordFromUrl);

async function handleHeroLoginSubmit(event) {
  event.preventDefault();
  const username = document.getElementById('heroLoginUsername').value;
  const password = document.getElementById('heroLoginPassword').value;

  try {
    const response = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();

    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Login Failed', message: data.error });
      return;
    }

    authToken = data.token;
    localStorage.setItem('tester_jwt_token', authToken);
    currentUser = data.user;
    renderLoggedInBar();
    checkAuthSession();

    showSnackbar({
      type: 'success',
      title: `Welcome, ${currentUser.username}!`,
      message: 'Authentication successful.'
    });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Connection Error', message: err.message });
  }
}

async function handleHeroRegisterSubmit(event) {
  event.preventDefault();
  const username = document.getElementById('heroRegUsername').value;
  const email = document.getElementById('heroRegEmail').value;
  const password = document.getElementById('heroRegPassword').value;

  try {
    const response = await fetch('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password })
    });
    const data = await response.json();

    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Registration Failed', message: data.error });
      return;
    }

    // Reset form and switch to login view immediately
    const regForm = document.getElementById('heroRegisterForm');
    if (regForm) regForm.reset();
    showLoginSection();

    // Optionally prefill login username
    const loginUserInput = document.getElementById('heroLoginUsername');
    if (loginUserInput) {
      loginUserInput.value = username;
    }

    showSnackbar({
      type: 'info',
      title: 'Request Submitted',
      message: 'Registration request submitted. Please wait for an Admin to approve your account.'
    });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Connection Error', message: err.message });
  }
}

// Legacy handleLoginSubmit & handleRegisterSubmit removed

function handleLogout() {
  authToken = '';
  currentUser = null;
  localStorage.removeItem('tester_jwt_token');
  resetWorkspaceCaches();
  checkAuthSession();
  showSnackbar({
    type: 'info',
    title: 'Signed Out',
    message: 'You have been signed out successfully.'
  });
}

// --- Flow Navigation & Tab Logic ---
function switchTab(tabId) {
  const tabBuilder = document.getElementById('tabBuilder');
  const tabHistory = document.getElementById('tabHistory');
  const tabApiKeys = document.getElementById('tabApiKeys');
  const navBuilder = document.getElementById('navBuilder');
  const navHistory = document.getElementById('navHistory');
  const navApiKeys = document.getElementById('navApiKeys');

  // Hide all tabs
  if (tabBuilder) tabBuilder.style.display = 'none';
  if (tabHistory) tabHistory.style.display = 'none';
  if (tabApiKeys) tabApiKeys.style.display = 'none';

  // Reset all nav tab styles
  [navBuilder, navHistory, navApiKeys].forEach(nav => {
    if (nav) {
      nav.classList.remove('active');
      nav.setAttribute('aria-selected', 'false');
      nav.style.color = 'var(--slate)';
      nav.style.borderBottom = 'none';
    }
  });

  if (tabId === 'history') {
    if (tabHistory) tabHistory.style.display = 'block';
    if (navHistory) {
      navHistory.classList.add('active');
      navHistory.setAttribute('aria-selected', 'true');
      navHistory.style.color = 'var(--primary)';
      navHistory.style.borderBottom = '2px solid var(--primary)';
    }
    loadHistory({ force: false });
  } else if (tabId === 'apikeys') {
    if (tabApiKeys) tabApiKeys.style.display = 'flex';
    if (navApiKeys) {
      navApiKeys.classList.add('active');
      navApiKeys.setAttribute('aria-selected', 'true');
      navApiKeys.style.color = 'var(--primary)';
      navApiKeys.style.borderBottom = '2px solid var(--primary)';
    }
    loadUserApiKeys({ force: false });
  } else {
    if (tabBuilder) tabBuilder.style.display = 'flex';
    if (navBuilder) {
      navBuilder.classList.add('active');
      navBuilder.setAttribute('aria-selected', 'true');
      navBuilder.style.color = 'var(--primary)';
      navBuilder.style.borderBottom = '2px solid var(--primary)';
    }
  }
}

// --- Flow History State ---
let allHistoryData = [];
let historySearchQuery = '';
let historySortKey = 'timestamp';
let historySortDesc = true;
let historyCurrentPage = 1;
const HISTORY_PAGE_SIZE = 20;
// Ids of history records selected via the per-row checkboxes, for bulk
// delete / move. A Set so toggling is O(1) and order does not matter.
const selectedHistoryIds = new Set();
// Filter for the history view:
// historyProjectFilter: null = all, 'none' = uncategorized, or a projectId
// historySuiteFilter: null = all in project, 'none' = unassigned in project, or a suiteId
let historyProjectFilter = null;
let historySuiteFilter = null;
let historyViewMode = 'explorer'; // 'explorer' | 'table'
let historyStatusFilter = 'ALL'; // 'ALL' | 'SUCCESS' | 'FAILED' | 'GENERATED'
let explorerMobilePane = 'list'; // 'list' | 'detail'
let expandedProjects = {}; // projectId -> bool
let expandedSuites = {}; // suiteId -> bool
let expandedUnassigned = {}; // projectId -> bool
let expandedLegacyUncat = false;

// Backward compat alias
let expandedFolders = expandedProjects;
let historyFolderFilter = historyProjectFilter;

function setExplorerMobilePane(paneMode) {
  explorerMobilePane = paneMode === 'detail' ? 'detail' : 'list';
  const splitEl = document.getElementById('historyExplorerPane');
  if (splitEl) splitEl.setAttribute('data-mobile-pane', explorerMobilePane);
}

function explorerBackToList() {
  setExplorerMobilePane('list');
}
window.explorerBackToList = explorerBackToList;

function statusBadgeHtml(status) {
  let cls = 'status-badge-pill ';
  if (status === 'SUCCESS') cls += 'status-badge-success';
  else if (status === 'FAILED') cls += 'status-badge-failed';
  else if (status === 'RUNNING') cls += 'status-badge-running';
  else cls += 'status-badge-generated';
  return '<span class="' + cls + '">' + escapeHtml(status || 'GENERATED') + '</span>';
}

function countUniqueScenarioNames(records) {
  const seen = new Set();
  for (const r of records || []) {
    if (r && typeof r.testSuite === 'string') seen.add(r.testSuite);
  }
  return seen.size;
}

function updateHistoryFilterChip() {
  const chipEl = document.getElementById('historyFilterChip');
  if (!chipEl) return;
  if (historyViewMode !== 'table' || (historyProjectFilter === null && historySuiteFilter === null)) {
    chipEl.style.display = 'none';
    chipEl.innerHTML = '';
    return;
  }
  let label = '';
  if (historyProjectFilter === 'none') {
    label = t('tree_legacy_uncat');
  } else {
    const p = userFolders.find(f => f.id === historyProjectFilter);
    const pName = p ? p.name : 'Project';
    if (historySuiteFilter === 'none') {
      label = pName + ' > ' + t('tree_unassigned_suite');
    } else if (historySuiteFilter) {
      let sName = 'Suite';
      for (const suites of projectSuitesCache.values()) {
        const s = suites.find(item => item.id === historySuiteFilter);
        if (s) { sName = s.name; break; }
      }
      label = pName + ' > ' + sName;
    } else {
      label = pName;
    }
  }
  chipEl.style.display = 'inline-flex';
  chipEl.innerHTML = '<span>' + escapeHtml(label) + '</span>' +
    '<button type="button" onclick="selectHistoryAll()" aria-label="' + escapeHtml(t('hist_clear_scope')) + '">&times;</button>';
}

function setHistoryViewMode(mode) {
  historyViewMode = mode === 'table' ? 'table' : 'explorer';
  const explorerPane = document.getElementById('historyExplorerPane');
  const tablePane = document.getElementById('historyTablePane');
  const btnExplorer = document.getElementById('btnHistoryViewExplorer');
  const btnTable = document.getElementById('btnHistoryViewTable');
  const statusSel = document.getElementById('historyStatusFilter');
  const isExplorer = historyViewMode === 'explorer';

  if (explorerPane) explorerPane.style.display = isExplorer ? '' : 'none';
  if (tablePane) tablePane.style.display = isExplorer ? 'none' : 'block';
  if (btnExplorer) {
    btnExplorer.classList.toggle('active', isExplorer);
    btnExplorer.setAttribute('aria-selected', isExplorer ? 'true' : 'false');
  }
  if (btnTable) {
    btnTable.classList.toggle('active', !isExplorer);
    btnTable.setAttribute('aria-selected', !isExplorer ? 'true' : 'false');
  }
  if (statusSel) statusSel.style.display = isExplorer ? 'none' : '';
  updateHistoryFilterChip();
  if (isExplorer) {
    renderFolderTree();
  } else {
    renderHistoryTable();
  }
}
window.setHistoryViewMode = setHistoryViewMode;

function setHistoryStatusFilter(status) {
  historyStatusFilter = status || 'ALL';
  historyCurrentPage = 1;
  renderHistoryTable();
}
window.setHistoryStatusFilter = setHistoryStatusFilter;

function resetHistorySearchInput() {
  historySearchQuery = '';
  const inp = document.getElementById('historySearchInput');
  if (inp) inp.value = '';
  historyCurrentPage = 1;
  renderFolderTree();
  renderHistoryTable();
}
window.resetHistorySearchInput = resetHistorySearchInput;

async function applyWorkspacePayload(data, opts) {
  const options = opts || {};
  userFolders = Array.isArray(data.projects) ? data.projects : [];
  userProjects = userFolders;
  allHistoryData = Array.isArray(data.history) ? data.history : [];

  const nextSuitesByProj = data.suitesByProject && typeof data.suitesByProject === 'object' ? data.suitesByProject : {};
  const nextStoriesBySuite = data.storiesBySuite && typeof data.storiesBySuite === 'object' ? data.storiesBySuite : {};
  const now = Date.now();

  projectSuitesCache.clear();
  projectSuitesLoadedAt.clear();
  for (const p of userFolders) {
    const suites = Array.isArray(nextSuitesByProj[p.id]) ? nextSuitesByProj[p.id] : [];
    projectSuitesCache.set(p.id, suites);
    projectSuitesLoadedAt.set(p.id, now);
  }

  suiteStoriesCache.clear();
  for (const [suiteId, stories] of Object.entries(nextStoriesBySuite)) {
    suiteStoriesCache.set(suiteId, Array.isArray(stories) ? stories : []);
  }

  workspaceLoaded = true;
  workspaceCacheAt = now;
  workspaceDirty = false;

  if (options.syncBuilder) {
    const folderSelect = document.getElementById('folderSelect');
    if (folderSelect) {
      const previousProj = folderSelect.value;
      folderSelect.innerHTML = '<option value="">' + escapeHtml(t('opt_select_project_first')) + '</option>' +
        userFolders.map(f => {
          const fullLabel = f.name + ' (' + (f.scenarioCount || 0) + ')';
          const shortLabel = truncateSelectLabel(f.name, 38) + ' (' + (f.scenarioCount || 0) + ')';
          return '<option value="' + f.id + '" title="' + escapeHtml(fullLabel) + '" data-full-label="' + escapeHtml(fullLabel) + '">' + escapeHtml(shortLabel) + '</option>';
        }).join('');
      if (previousProj && userFolders.some(f => f.id === previousProj)) {
        folderSelect.value = previousProj;
      }
      syncSelectTitle(folderSelect);
      await onProjectChange();
    }
  } else {
    const activeSid = (document.getElementById('suiteSelect') || {}).value || '';
    if (activeSid) {
      refreshBuilderTraceabilityControls(
        activeSid,
        (document.getElementById('storySelect') || {}).value || null,
        (document.getElementById('acSelect') || {}).value || null
      );
    }
  }
}

async function loadWorkspaceDataLegacyFallback(options) {
  const [histRes] = await Promise.all([
    fetch('/api/v1/history', { headers: getAuthHeaders() }).then(r => r.json()),
    options.syncBuilder ? loadFolders() : Promise.resolve()
  ]);
  if (!histRes || !histRes.success) {
    throw new Error((histRes && histRes.error) || 'Failed to load history');
  }
  allHistoryData = histRes.history || [];
  await Promise.all(userFolders.map(p =>
    fetch('/api/v1/suites?projectId=' + encodeURIComponent(p.id), { headers: getAuthHeaders() })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          projectSuitesCache.set(p.id, d.suites || []);
          projectSuitesLoadedAt.set(p.id, Date.now());
        }
      })
      .catch(() => { })
  ));
  const storyPromises = [];
  for (const suites of projectSuitesCache.values()) {
    for (const s of suites || []) {
      storyPromises.push(loadSuiteStories(s.id, !!options.force));
    }
  }
  await Promise.all(storyPromises);
  workspaceLoaded = true;
  workspaceCacheAt = Date.now();
  workspaceDirty = false;
  return { success: true, history: allHistoryData, projects: userFolders };
}

async function loadWorkspaceData(opts) {
  const options = opts || {};
  if (!authToken) return null;
  if (workspaceLoadPromise && !options.force) {
    return workspaceLoadPromise;
  }
  const url = '/api/v1/history/workspace' + (options.force ? '?refresh=1' : '');
  const task = (async () => {
    const res = await fetch(url, { headers: getAuthHeaders() });
    if (res.status === 404) {
      return loadWorkspaceDataLegacyFallback(options);
    }
    const data = await res.json();
    if (!data || !data.success) {
      throw new Error((data && data.error) || 'Failed to load workspace data');
    }
    await applyWorkspacePayload(data, { syncBuilder: !!options.syncBuilder });
    return data;
  })();

  workspaceLoadPromise = task;
  try {
    return await task;
  } finally {
    if (workspaceLoadPromise === task) {
      workspaceLoadPromise = null;
    }
  }
}

async function loadAllProjectSuites() {
  if (!authToken) return;
  try {
    await loadWorkspaceData({ force: true, syncBuilder: false });
  } catch (e) { }
}

async function loadHistory(opts) {
  const tbody = document.getElementById('historyTableBody');
  if (!tbody || !authToken) return;

  const force = !!(opts === true || (opts && opts.force));
  if (force) {
    historyDetailCache.clear();
  }
  const cacheAge = Date.now() - workspaceCacheAt;
  const isFresh = workspaceLoaded && !workspaceDirty && cacheAge < CLIENT_CACHE_TTL_MS;

  if (!force && isFresh) {
    updateHistoryFilterChip();
    renderFolderTree();
    renderHistoryTable();
    return;
  }

  if (!force && workspaceLoaded) {
    updateHistoryFilterChip();
    renderFolderTree();
    renderHistoryTable();
    try {
      await loadWorkspaceData({ force: workspaceDirty, syncBuilder: true });
      updateHistoryFilterChip();
      renderFolderTree();
      renderHistoryTable();
    } catch (err) { }
    return;
  }

  if (!workspaceLoaded || allHistoryData.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; color: var(--slate);" data-i18n="loading_history">${escapeHtml(t('loading_history'))}</td></tr>`;
  }

  try {
    await loadWorkspaceData({ force: force, syncBuilder: true });
    historyCurrentPage = 1;
    updateHistoryFilterChip();
    renderFolderTree();
    renderHistoryTable();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--coral);" data-i18n="failed_load_history">${escapeHtml(t('failed_load_history'))}</td></tr>`;
  }
}

window.handleHistorySearch = function (e) {
  historySearchQuery = (e.target.value || '').toLowerCase();
  historyCurrentPage = 1;
  if (historyViewMode === 'explorer') {
    renderFolderTree();
  }
  renderHistoryTable();
};

window.handleHistorySort = function (key) {
  if (historySortKey === key) {
    historySortDesc = !historySortDesc;
  } else {
    historySortKey = key;
    historySortDesc = key === 'timestamp'; // default desc for timestamp, asc for others
  }
  renderHistoryTable();
};

window.changeHistoryPage = function (delta) {
  historyCurrentPage += delta;
  renderHistoryTable();
};

function countInProject(projectId) {
  if (projectId === 'none') return allHistoryData.filter(h => !h.folderId).length;
  return allHistoryData.filter(h => h.folderId === projectId).length;
}

function countInSuite(suiteId) {
  return allHistoryData.filter(h => h.suiteId === suiteId).length;
}

function countUnassignedInProject(projectId) {
  return allHistoryData.filter(h => h.folderId === projectId && !h.suiteId).length;
}

window.selectHistoryAll = function (openDetailOnMobile) {
  historyProjectFilter = null;
  historySuiteFilter = null;
  historyFolderFilter = null;
  historyCurrentPage = 1;
  if (openDetailOnMobile) setExplorerMobilePane('detail');
  updateHistoryFilterChip();
  renderFolderTree();
  renderHistoryTable();
};

window.selectHistoryProject = function (id) {
  historyProjectFilter = id;
  historySuiteFilter = null;
  historyFolderFilter = id;
  if (id && id !== 'none') expandedProjects[id] = true;
  historyCurrentPage = 1;
  setExplorerMobilePane('detail');
  updateHistoryFilterChip();
  renderFolderTree();
  renderHistoryTable();
};
window.selectHistoryFolder = window.selectHistoryProject;

window.selectHistorySuite = function (suiteId, projectId, event) {
  if (event) event.stopPropagation();
  historyProjectFilter = projectId;
  historySuiteFilter = suiteId;
  historyFolderFilter = projectId;
  if (projectId) expandedProjects[projectId] = true;
  historyCurrentPage = 1;
  setExplorerMobilePane('detail');
  updateHistoryFilterChip();
  renderFolderTree();
  renderHistoryTable();
};

window.selectHistoryUnassigned = function (projectId, event) {
  if (event) event.stopPropagation();
  historyProjectFilter = projectId;
  historySuiteFilter = 'none';
  historyFolderFilter = projectId;
  if (projectId) expandedProjects[projectId] = true;
  historyCurrentPage = 1;
  setExplorerMobilePane('detail');
  updateHistoryFilterChip();
  renderFolderTree();
  renderHistoryTable();
};

window.toggleProjectExpand = function (id, event) {
  if (event) event.stopPropagation();
  expandedProjects[id] = !expandedProjects[id];
  renderFolderTree();
};
window.toggleFolderExpand = window.toggleProjectExpand;

window.toggleSuiteExpand = function (id, event) {
  if (event) event.stopPropagation();
  expandedSuites[id] = !expandedSuites[id];
  renderFolderTree();
};

window.toggleStoryExpand = function (id, event) {
  if (event) event.stopPropagation();
  expandedStories[id] = (expandedStories[id] === false);
  renderFolderTree();
};

window.toggleUnassignedExpand = function (projectId, event) {
  if (event) event.stopPropagation();
  expandedUnassigned[projectId] = !expandedUnassigned[projectId];
  renderFolderTree();
};

window.toggleLegacyUncatExpand = function (event) {
  if (event) event.stopPropagation();
  expandedLegacyUncat = !expandedLegacyUncat;
  renderFolderTree();
};

function renderFolderTree() {
  const tree = document.getElementById('folderTree');
  if (!tree) return;
  const total = allHistoryData.length;
  let html = '';

  const isAllActive = historyProjectFilter === null && historySuiteFilter === null;
  html += '<div class="folder-row' + (isAllActive ? ' is-active' : '') + '" onclick="selectHistoryAll(true)">' +
    '<span class="nav-level-tag">' + escapeHtml(t('hist_node_all')) + '</span>' +
    '<span class="tree-row-name" style="flex:1; min-width:0; font-size:13.5px; font-weight:600; color:var(--ink);">' + escapeHtml(t('tree_all_scenarios')) + '</span>' +
    '<span class="nav-count-pill">' + total + '</span>' +
    '</div>';

  userFolders.forEach(p => {
    const pCount = countInProject(p.id);
    const isPExpanded = !!expandedProjects[p.id];
    const isPActive = historyProjectFilter === p.id && historySuiteFilter === null;
    const suites = projectSuitesCache.get(p.id) || [];
    const unassignedCount = countUnassignedInProject(p.id);

    const caret = '<span onclick="toggleProjectExpand(\'' + p.id + '\', event)" aria-label="Toggle project suites" style="cursor:pointer; width:18px; display:inline-block; text-align:center; color:var(--slate); font-size:12px; flex-shrink:0;">' + (isPExpanded ? '&#9662;' : '&#9656;') + '</span>';

    html += '<div class="folder-row' + (isPActive ? ' is-active' : '') + '" onclick="selectHistoryProject(\'' + p.id + '\')">' +
      caret +
      '<span class="nav-level-tag">' + escapeHtml(t('hist_node_project')) + '</span>' +
      '<span class="tree-row-name" style="flex:1; min-width:0; font-size:13.5px; font-weight:600; color:var(--ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="' + escapeHtml(p.name) + '">' + escapeHtml(p.name) + '</span>' +
      '<span class="nav-count-pill">' + pCount + '</span>' +
      '</div>';

    if (isPExpanded) {
      if (suites.length === 0 && unassignedCount === 0) {
        html += '<div style="padding:8px 14px 8px 34px; font-size:12px; color:var(--slate); font-style:italic; border-bottom:1px solid var(--hairline); background:var(--surface-2);">' +
          escapeHtml(t('tree_no_suites')) +
          '</div>';
      } else {
        suites.forEach(s => {
          const sCount = countInSuite(s.id);
          const stories = suiteStoriesCache.get(s.id) || [];
          const isSActive = historySuiteFilter === s.id;
          const usBadge = stories.length > 0
            ? '<span class="nav-us-pill">' + stories.length + ' US</span>'
            : '';

          html += '<div class="suite-row' + (isSActive ? ' is-active' : '') + '" onclick="selectHistorySuite(\'' + s.id + '\', \'' + p.id + '\', event)">' +
            '<span class="nav-level-tag">' + escapeHtml(t('hist_node_suite')) + '</span>' +
            '<span class="tree-row-name" style="flex:1; min-width:0; font-size:13px; font-weight:500; color:var(--ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="' + escapeHtml(s.name) + '">' + escapeHtml(s.name) + '</span>' +
            usBadge +
            '<span class="nav-count-pill">' + sCount + '</span>' +
            '</div>';
        });

        if (unassignedCount > 0) {
          const isUActive = historyProjectFilter === p.id && historySuiteFilter === 'none';
          html += '<div class="suite-row' + (isUActive ? ' is-active' : '') + '" onclick="selectHistoryUnassigned(\'' + p.id + '\', event)">' +
            '<span style="flex:1; font-size:13px; font-style:italic; color:var(--slate);">' + escapeHtml(t('tree_unassigned_suite')) + '</span>' +
            '<span class="nav-count-pill">' + unassignedCount + '</span>' +
            '</div>';
        }
      }
    }
  });

  const legacyCount = countInProject('none');
  if (legacyCount > 0) {
    const isLActive = historyProjectFilter === 'none';
    html += '<div class="folder-row' + (isLActive ? ' is-active' : '') + '" onclick="selectHistoryProject(\'none\')">' +
      '<span style="flex:1; font-size:13px; font-style:italic; color:var(--slate);">' + escapeHtml(t('tree_legacy_uncat')) + '</span>' +
      '<span class="nav-count-pill">' + legacyCount + '</span>' +
      '</div>';
  }

  tree.innerHTML = html;
  renderExplorerDetailPane();
}

function buildMoveOptionsHtml(h) {
  let moveOptions = '<option value="">' + escapeHtml(t('tree_move_to')) + '</option>';
  userFolders.forEach(p => {
    const suites = projectSuitesCache.get(p.id) || [];
    const projName = String(p.name || '');
    moveOptions += '<optgroup label="' + escapeHtml(truncateSelectLabel(projName, 34)) + '" title="' + escapeHtml(projName) + '">';
    suites.forEach(s => {
      const isCurrent = h.suiteId === s.id;
      const suiteName = String(s.name || '');
      moveOptions += '<option value="suite:' + s.id + '" title="' + escapeHtml(suiteName) + '" data-full-label="' + escapeHtml(suiteName) + '"' + (isCurrent ? ' disabled' : '') + '>' + escapeHtml(truncateSelectLabel(suiteName, 34)) + '</option>';
    });
    const unassignedLabel = t('tree_unassigned_in', { name: projName });
    moveOptions += '<option value="project:' + p.id + '" title="' + escapeHtml(unassignedLabel) + '" data-full-label="' + escapeHtml(unassignedLabel) + '"' + (h.folderId === p.id && !h.suiteId ? ' disabled' : '') + '>' + escapeHtml(truncateSelectLabel(unassignedLabel, 36)) + '</option>';
    moveOptions += '</optgroup>';
  });
  if (h.folderId) {
    moveOptions += '<option value="none">' + escapeHtml(t('tree_uncat_no_proj')) + '</option>';
  }
  return moveOptions;
}

function scenarioRowHtml(h, indentLevel, reorder, extraOpts) {
  const moveOptions = buildMoveOptionsHtml(h);
  let reorderCtrl = '';
  let dragAttrs = '';
  if (reorder && typeof reorder.index === 'number') {
    const nm = escapeHtml(h.testSuite || 'Untitled').replace(/'/g, "\\'");
    const upDisabled = reorder.index === 0 ? 'disabled' : '';
    const downDisabled = reorder.index === reorder.total - 1 ? 'disabled' : '';
    reorderCtrl =
      '<span class="drag-handle" title="' + escapeHtml(t('tree_drag_hint')) + '" style="cursor:grab; color:var(--slate); font-size:14px; padding:4px 2px;">&#8942;&#8942;</span>' +
      '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-reorder" onclick="moveScenarioInSuite(\'' + reorder.suiteId + '\', \'' + nm + '\', -1, event)" ' + upDisabled + ' title="' + escapeHtml(t('step_move_up')) + '">&uarr;</button>' +
      '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-reorder" onclick="moveScenarioInSuite(\'' + reorder.suiteId + '\', \'' + nm + '\', 1, event)" ' + downDisabled + ' title="' + escapeHtml(t('step_move_down')) + '">&darr;</button>';
    dragAttrs = ' draggable="true"' +
      ' ondragstart="handleScenarioDragStart(event, \'' + reorder.suiteId + '\', ' + reorder.index + ')"' +
      ' ondragover="event.preventDefault()"' +
      ' ondrop="handleScenarioDrop(event, \'' + reorder.suiteId + '\', ' + reorder.index + ')"';
  }

  const tcBadge = h.testCaseId
    ? '<span class="trace-pill tc" style="flex-shrink:0;">' + escapeHtml(h.testCaseId) + '</span>'
    : '';
  const subLocation = (extraOpts && extraOpts.locationLabel)
    ? '<div style="width:100%; font-size:12px; color:var(--slate); margin-top:2px;">' + escapeHtml(extraOpts.locationLabel) + '</div>'
    : '';

  return '<div' + dragAttrs + ' class="explorer-scenario-item scenario-tree-row">' +
    '<div class="explorer-scenario-main">' +
      reorderCtrl +
      tcBadge +
      '<span class="explorer-scenario-name tree-row-name" title="' + escapeHtml(h.testSuite || 'Untitled') + '">' + escapeHtml(h.testSuite || 'Untitled') + '</span>' +
      statusBadgeHtml(h.status) +
      subLocation +
    '</div>' +
    '<span class="tree-row-actions" style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap; flex-shrink:0;">' +
      '<span style="font-size:12px; font-family:var(--font-mono); color:var(--slate);">' + new Date(h.timestamp).toLocaleDateString() + '</span>' +
      '<select class="tree-move-select" aria-label="Move scenario" onchange="handleScenarioMove(\'' + h.id + '\', this.value)">' + moveOptions + '</select>' +
      '<button type="button" class="btn-pill-outline btn-tree-action" onclick="openEditTraceabilityModal(\'' + h.id + '\', event)">' + escapeHtml(t('btn_edit_trace')) + '</button>' +
      '<button type="button" class="btn-pill-outline btn-tree-action" onclick="viewHistory(\'' + h.id + '\')">' + escapeHtml(t('btn_view')) + '</button>' +
    '</span>' +
    '</div>';
}

function explorerBackBtnHtml() {
  return '<button type="button" class="btn-pill-outline btn-tree-action explorer-mobile-back" onclick="explorerBackToList()">&larr; ' + escapeHtml(t('hist_back_list')) + '</button>';
}

function renderExplorerDetailPane() {
  const pane = document.getElementById('explorerDetailPane');
  if (!pane) return;

  const critDisplayMap = getCriterionDisplayMap();
  if (historySearchQuery && historySearchQuery.trim()) {
    pane.innerHTML = renderExplorerSearchHtml(critDisplayMap);
    return;
  }

  if (historySuiteFilter && historySuiteFilter !== 'none') {
    let foundSuite = null;
    let foundProj = null;
    for (const [pId, suites] of projectSuitesCache.entries()) {
      const s = (suites || []).find(item => item.id === historySuiteFilter);
      if (s) {
        foundSuite = s;
        foundProj = userFolders.find(p => p.id === pId) || null;
        break;
      }
    }
    if (foundSuite) {
      pane.innerHTML = renderSuiteDetailHtml(foundSuite, foundProj, critDisplayMap);
      return;
    }
  }

  if (historySuiteFilter === 'none' && historyProjectFilter && historyProjectFilter !== 'none') {
    const p = userFolders.find(f => f.id === historyProjectFilter);
    if (p) {
      pane.innerHTML = renderUnassignedDetailHtml(p);
      return;
    }
  }

  if (historyProjectFilter === 'none') {
    pane.innerHTML = renderUncategorizedDetailHtml();
    return;
  }

  if (historyProjectFilter) {
    const p = userFolders.find(f => f.id === historyProjectFilter);
    if (p) {
      pane.innerHTML = renderProjectDetailHtml(p);
      return;
    }
  }

  pane.innerHTML = renderOverviewDetailHtml();
}

function renderExplorerSearchHtml(critDisplayMap) {
  const matches = getFilteredHistory(critDisplayMap);
  const rowsHtml = matches.length === 0
    ? '<div class="explorer-note-banner">' + escapeHtml(t('no_flow_history')) + '</div>'
    : '<div class="explorer-scenario-list">' + matches.slice(0, 50).map(h => {
        const proj = userFolders.find(p => p.id === h.folderId);
        const sObj = h.suiteId ? findSuiteByIdFromCache(h.suiteId) : null;
        const acMeta = h.acId ? critDisplayMap.get(h.acId) : null;
        const crumbs = [];
        if (proj) crumbs.push(proj.name);
        if (sObj) crumbs.push(sObj.name);
        if (acMeta) crumbs.push((acMeta.storyCode ? acMeta.storyCode + ' > ' : '') + (acMeta.acCode || acMeta.acDescription.slice(0, 28)));
        return scenarioRowHtml(h, 0, null, { locationLabel: crumbs.join(' > ') || t('tree_uncategorized') });
      }).join('') + '</div>';

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb">' + escapeHtml(t('hist_search_results')) + '</div>' +
        '<h3 class="explorer-detail-title">"' + escapeHtml(historySearchQuery.trim()) + '"</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(t('hist_search_count', { n: matches.length })) + '</p>' +
      '</div>' +
      '<div class="explorer-detail-actions">' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="resetHistorySearchInput()">' + escapeHtml(t('hist_clear_search')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="setHistoryViewMode(\'table\')">' + escapeHtml(t('hist_mode_table')) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + rowsHtml + '</div>';
}

function renderOverviewDetailHtml() {
  const totalScenarios = allHistoryData.length;
  const legacyCount = countInProject('none');

  let bodyHtml = '';
  if (userFolders.length === 0 && legacyCount === 0) {
    bodyHtml = '<div class="explorer-note-banner">' +
      '<div style="font-weight:600; color:var(--ink); margin-bottom:6px;">' + escapeHtml(t('hist_empty_projects')) + '</div>' +
      '<button type="button" class="btn-pill-primary" onclick="openCreateFolderModal()">' + escapeHtml(t('btn_new_project')) + '</button>' +
      '</div>';
  } else {
    bodyHtml += '<div class="explorer-overview-grid">';
    userFolders.forEach(p => {
      const pCount = countInProject(p.id);
      const suites = projectSuitesCache.get(p.id) || [];
      const chipsHtml = suites.length === 0
        ? '<span style="font-size:12.5px; color:var(--slate); font-style:italic;">' + escapeHtml(t('tree_no_suites')) + '</span>'
        : suites.map(s =>
            '<button type="button" class="explorer-suite-chip" onclick="selectHistorySuite(\'' + s.id + '\', \'' + p.id + '\', event)">' +
              '<span>' + escapeHtml(s.name) + '</span>' +
              '<span style="font-family:var(--font-mono); color:var(--slate);">(' + countInSuite(s.id) + ')</span>' +
            '</button>'
          ).join('');

      bodyHtml += '<div class="explorer-entity-card">' +
        '<div class="explorer-entity-head">' +
          '<h4 class="explorer-entity-title">' + escapeHtml(p.name) + '</h4>' +
          '<span class="nav-count-pill">' + escapeHtml(t('tree_scenarios_count', { n: pCount })) + '</span>' +
        '</div>' +
        '<div class="explorer-entity-meta">' + escapeHtml(t('hist_suites_count', { n: suites.length })) + '</div>' +
        '<div class="explorer-suite-chips">' + chipsHtml + '</div>' +
        '<div class="tree-row-actions" style="display:flex; gap:8px; flex-wrap:wrap; margin-top:auto; padding-top:4px;">' +
          '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-accent" onclick="openCreateSuiteModal(\'' + p.id + '\', event)">' + escapeHtml(t('tree_btn_add_suite')) + '</button>' +
          '<button type="button" class="btn-pill-outline btn-tree-action" onclick="selectHistoryProject(\'' + p.id + '\')">' + escapeHtml(t('hist_open_detail')) + '</button>' +
        '</div>' +
      '</div>';
    });

    if (legacyCount > 0) {
      bodyHtml += '<div class="explorer-entity-card">' +
        '<div class="explorer-entity-head">' +
          '<h4 class="explorer-entity-title" style="font-style:italic; color:var(--slate);">' + escapeHtml(t('tree_legacy_uncat')) + '</h4>' +
          '<span class="nav-count-pill">' + legacyCount + '</span>' +
        '</div>' +
        '<div class="tree-row-actions" style="display:flex; gap:8px; margin-top:auto;">' +
          '<button type="button" class="btn-pill-outline btn-tree-action" onclick="selectHistoryProject(\'none\')">' + escapeHtml(t('hist_open_detail')) + '</button>' +
        '</div>' +
      '</div>';
    }
    bodyHtml += '</div>';
  }

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb">' + escapeHtml(t('hist_node_all')) + ' &rsaquo; ' + escapeHtml(t('tree_scenarios_count', { n: totalScenarios })) + '</div>' +
        '<h3 class="explorer-detail-title">' + escapeHtml(t('hist_overview_title')) + '</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(t('hist_overview_desc')) + '</p>' +
      '</div>' +
      '<div class="explorer-detail-actions">' +
        '<button type="button" class="btn-pill-primary" onclick="openCreateFolderModal()">' + escapeHtml(t('btn_new_project')) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + bodyHtml + '</div>';
}

function renderProjectDetailHtml(p) {
  const suites = projectSuitesCache.get(p.id) || [];
  const pCount = countInProject(p.id);
  const unassigned = allHistoryData.filter(h => h.folderId === p.id && !h.suiteId);

  let suitesHtml = '';
  if (suites.length === 0) {
    suitesHtml = '<div class="explorer-note-banner">' +
      escapeHtml(t('tree_no_suites')) + ' ' +
      '<a href="javascript:void(0)" onclick="openCreateSuiteModal(\'' + p.id + '\', event)" style="color:var(--action-blue); text-decoration:underline; font-weight:500;">' + escapeHtml(t('tree_create_suite')) + '</a>' +
      '</div>';
  } else {
    suitesHtml = '<div class="explorer-overview-grid">' + suites.map(s => {
      const sScenarios = allHistoryData.filter(h => h.suiteId === s.id);
      const stories = suiteStoriesCache.get(s.id) || [];
      const totalAcs = stories.reduce((sum, st) => sum + ((st.criteria || []).length), 0);
      const sNameJs = escapeHtml(s.name).replace(/'/g, "\\'");
      const uniqueCount = countUniqueScenarioNames(sScenarios);
      const metaParts = [];
      if (stories.length > 0) metaParts.push(stories.length + ' US · ' + totalAcs + ' AC');
      metaParts.push(escapeHtml(t('hist_unique_scenarios', { u: uniqueCount, total: sScenarios.length })));

      return '<div class="explorer-entity-card">' +
        '<div class="explorer-entity-head">' +
          '<h4 class="explorer-entity-title" style="cursor:pointer;" onclick="selectHistorySuite(\'' + s.id + '\', \'' + p.id + '\', event)">' + escapeHtml(s.name) + '</h4>' +
          '<span class="nav-count-pill">' + sScenarios.length + '</span>' +
        '</div>' +
        '<div class="explorer-entity-meta">' + metaParts.join(' · ') + '</div>' +
        '<div class="tree-row-actions" style="display:flex; gap:8px; flex-wrap:wrap; margin-top:auto; padding-top:4px;">' +
          '<button type="button" class="btn-suite-run btn-tree-action" data-suite-id="' + s.id + '" onclick="runSuitePrompt(\'' + s.id + '\', \'' + sNameJs + '\', event)"><span class="run-label">' + escapeHtml(t('tree_btn_run')) + '</span></button>' +
          '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-accent" onclick="selectHistorySuite(\'' + s.id + '\', \'' + p.id + '\', event)">' + escapeHtml(t('hist_open_detail')) + '</button>' +
          '<button type="button" class="btn-pill-outline btn-tree-action" onclick="showSuiteRunHistory(\'' + s.id + '\', \'' + sNameJs + '\', event)">' + escapeHtml(t('tree_btn_run_history')) + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  let unassignedHtml = '';
  if (unassigned.length > 0) {
    unassignedHtml = '<div class="explorer-story-card">' +
      '<div class="explorer-story-head">' +
        '<div class="explorer-story-info"><div class="explorer-story-title">' + escapeHtml(t('tree_unassigned_suite')) + ' (' + unassigned.length + ')</div></div>' +
      '</div>' +
      '<div class="explorer-scenario-list" style="border:none; border-radius:0;">' +
        unassigned.map(h => scenarioRowHtml(h, 0)).join('') +
      '</div>' +
    '</div>';
  }

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb"><a href="javascript:void(0)" onclick="selectHistoryAll(true)" style="color:var(--action-blue); text-decoration:none;">' + escapeHtml(t('tree_all_scenarios')) + '</a> &rsaquo; <span>' + escapeHtml(p.name) + '</span></div>' +
        '<h3 class="explorer-detail-title"><span class="nav-level-tag" style="vertical-align:middle; margin-right:8px;">' + escapeHtml(t('hist_node_project')) + '</span>' + escapeHtml(p.name) + '</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(t('hist_suites_count', { n: suites.length })) + ' &middot; ' + escapeHtml(t('tree_scenarios_count', { n: pCount })) + '</p>' +
      '</div>' +
      '<div class="explorer-detail-actions">' +
        '<button type="button" class="btn-pill-primary" onclick="openCreateSuiteModal(\'' + p.id + '\', event)">' + escapeHtml(t('tree_btn_add_suite')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="renameProjectPrompt(\'' + p.id + '\', event)">' + escapeHtml(t('tree_btn_rename')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-danger" onclick="deleteProjectPrompt(\'' + p.id + '\', event)">' + escapeHtml(t('tree_btn_delete')) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + suitesHtml + unassignedHtml + '</div>';
}

function renderSuiteDetailHtml(s, p) {
  const scenarios = allHistoryData.filter(h => h.suiteId === s.id);
  const stories = suiteStoriesCache.get(s.id) || [];
  const order = Array.isArray(s.scenarioOrder) ? s.scenarioOrder : [];
  const rank = (name) => { const i = order.indexOf(name); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };
  const pId = p ? p.id : s.projectId;
  const pName = p ? p.name : 'Project';
  const sNameJs = escapeHtml(s.name).replace(/'/g, "\\'");
  const uniqueCount = countUniqueScenarioNames(scenarios);

  let bodyHtml = '';
  if (stories.length === 0) {
    bodyHtml += '<div class="explorer-note-banner">' + escapeHtml(t('hist_suite_legacy_note')) + '</div>';
    if (scenarios.length === 0) {
      bodyHtml += '<div class="explorer-note-banner" style="background:transparent;">' +
        '<div style="margin-bottom:10px;">' + escapeHtml(t('tree_no_scenarios')) + '</div>' +
        '<button type="button" class="btn-pill-primary" onclick="createScenarioInSuite(\'' + pId + '\', \'' + s.id + '\', event)">' + escapeHtml(t('hist_add_scenario_btn')) + '</button>' +
        '</div>';
    } else {
      const ordered = scenarios.slice().sort((a, b) => rank(a.testSuite) - rank(b.testSuite));
      bodyHtml += '<div class="explorer-scenario-list">' +
        ordered.map((h, i) => scenarioRowHtml(h, 0, { suiteId: s.id, index: i, total: ordered.length })).join('') +
        '</div>';
    }
  } else {
    const activeByAc = getActiveScenarioByAcMap(s.id);
    const suiteAcIds = new Set();

    stories.forEach(st => {
      const criteria = Array.isArray(st.criteria) ? st.criteria : [];
      criteria.forEach(ac => suiteAcIds.add(ac.id));
      const isStExpanded = expandedStories[st.id] !== false;
      const linkedCount = criteria.filter(ac => activeByAc.has(ac.id)).length;

      let acListHtml = '';
      if (isStExpanded) {
        if (criteria.length === 0) {
          acListHtml = '<div class="explorer-note-banner" style="margin:12px 16px;">' + escapeHtml(t('tree_no_criteria')) + '</div>';
        } else {
          acListHtml = '<div class="explorer-ac-list">' + criteria.map(ac => {
            const linkedScenario = activeByAc.get(ac.id);
            const slotHtml = linkedScenario
              ? '<div class="explorer-ac-scenario-slot">' +
                  '<div class="explorer-scenario-main">' +
                    (linkedScenario.testCaseId ? '<span class="trace-pill tc">' + escapeHtml(linkedScenario.testCaseId) + '</span>' : '') +
                    '<span class="explorer-scenario-name">' + escapeHtml(linkedScenario.testSuite || 'Untitled') + '</span>' +
                    statusBadgeHtml(linkedScenario.status) +
                  '</div>' +
                  '<div class="tree-row-actions" style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
                    '<span style="font-size:12px; font-family:var(--font-mono); color:var(--slate);">' + new Date(linkedScenario.timestamp).toLocaleDateString() + '</span>' +
                    '<select class="tree-move-select" aria-label="Move scenario" onchange="handleScenarioMove(\'' + linkedScenario.id + '\', this.value)">' + buildMoveOptionsHtml(linkedScenario) + '</select>' +
                    '<button type="button" class="btn-pill-outline btn-tree-action" onclick="openEditTraceabilityModal(\'' + linkedScenario.id + '\', event)">' + escapeHtml(t('btn_edit_trace')) + '</button>' +
                    '<button type="button" class="btn-pill-outline btn-tree-action" onclick="viewHistory(\'' + linkedScenario.id + '\')">' + escapeHtml(t('btn_view')) + '</button>' +
                  '</div>' +
                '</div>'
              : '<div class="explorer-ac-scenario-slot is-empty">' +
                  '<span style="font-size:13px; color:var(--slate); font-style:italic;">' + escapeHtml(t('tree_no_scenario_ac')) + '</span>' +
                  '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-accent" onclick="startScenarioFromCriterion(\'' + pId + '\', \'' + s.id + '\', \'' + ac.id + '\', event)">' + escapeHtml(t('tree_btn_add_scenario')) + '</button>' +
                '</div>';

            return '<div class="explorer-ac-row">' +
              '<div class="explorer-ac-head">' +
                (ac.code ? '<span class="trace-pill ac">' + escapeHtml(ac.code) + '</span>' : '') +
                '<div class="explorer-ac-desc">' + escapeHtml(ac.description) + '</div>' +
                '<div class="tree-row-actions" style="display:inline-flex; gap:6px; flex-shrink:0;">' +
                  '<button type="button" class="btn-pill-outline btn-tree-action" onclick="openEditCriterionModal(\'' + ac.id + '\', \'' + s.id + '\', event)">' + escapeHtml(t('btn_edit')) + '</button>' +
                  '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-danger" onclick="deleteCriterionPrompt(\'' + ac.id + '\', \'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_delete')) + '</button>' +
                '</div>' +
              '</div>' +
              slotHtml +
              '</div>';
          }).join('') + '</div>';
        }
      }

      bodyHtml += '<div class="explorer-story-card">' +
        '<div class="explorer-story-head" onclick="toggleStoryExpand(\'' + st.id + '\', event)" style="cursor:pointer;">' +
          '<div class="explorer-story-info">' +
            '<div class="explorer-story-title-line">' +
              '<span style="color:var(--slate); font-size:12px;">' + (isStExpanded ? '&#9662;' : '&#9656;') + '</span>' +
              '<span class="trace-pill story">' + escapeHtml(st.code || 'STORY') + '</span>' +
              '<span class="explorer-story-title">' + escapeHtml(st.title) + '</span>' +
              '<span class="nav-count-pill">' + linkedCount + '/' + criteria.length + ' AC</span>' +
            '</div>' +
            (st.narrative ? '<div class="explorer-story-narrative">' + escapeHtml(st.narrative) + '</div>' : '') +
          '</div>' +
          '<div class="tree-row-actions" style="display:inline-flex; gap:6px; flex-wrap:wrap; flex-shrink:0;">' +
            '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-accent" onclick="openCreateCriterionModal(\'' + st.id + '\', \'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_add_ac')) + '</button>' +
            '<button type="button" class="btn-pill-outline btn-tree-action" onclick="openEditStoryModal(\'' + st.id + '\', \'' + s.id + '\', event)">' + escapeHtml(t('btn_edit')) + '</button>' +
            '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-danger" onclick="deleteStoryPrompt(\'' + st.id + '\', \'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_delete')) + '</button>' +
          '</div>' +
        '</div>' +
        acListHtml +
      '</div>';
    });

    const unlinkedScenarios = scenarios.filter(h => !h.acId || !suiteAcIds.has(h.acId));
    if (unlinkedScenarios.length > 0) {
      const orderedUnlinked = unlinkedScenarios.slice().sort((a, b) => rank(a.testSuite) - rank(b.testSuite));
      bodyHtml += '<div class="explorer-story-card">' +
        '<div class="explorer-story-head">' +
          '<div class="explorer-story-info">' +
            '<div class="explorer-story-title">' + escapeHtml(t('tree_unlinked_group', { n: orderedUnlinked.length })) + '</div>' +
            '<div class="explorer-story-narrative">' + escapeHtml(t('hist_unlinked_note')) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="explorer-scenario-list" style="border:none; border-radius:0;">' +
          orderedUnlinked.map((h, i) => scenarioRowHtml(h, 0, { suiteId: s.id, index: i, total: orderedUnlinked.length })).join('') +
        '</div>' +
      '</div>';
    }
  }

  const totalAcs = stories.reduce((sum, st) => sum + ((st.criteria || []).length), 0);
  const subtitleParts = [];
  if (stories.length > 0) subtitleParts.push(stories.length + ' User Story · ' + totalAcs + ' AC');
  subtitleParts.push(t('hist_unique_scenarios', { u: uniqueCount, total: scenarios.length }));
  if (s.description) subtitleParts.push(s.description);

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb">' +
          '<a href="javascript:void(0)" onclick="selectHistoryAll(true)" style="color:var(--action-blue); text-decoration:none;">' + escapeHtml(t('tree_all_scenarios')) + '</a> &rsaquo; ' +
          '<a href="javascript:void(0)" onclick="selectHistoryProject(\'' + pId + '\')" style="color:var(--action-blue); text-decoration:none;">' + escapeHtml(pName) + '</a> &rsaquo; ' +
          '<span>' + escapeHtml(s.name) + '</span>' +
        '</div>' +
        '<h3 class="explorer-detail-title"><span class="nav-level-tag" style="vertical-align:middle; margin-right:8px;">' + escapeHtml(t('hist_node_suite')) + '</span>' + escapeHtml(s.name) + '</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(subtitleParts.join(' · ')) + '</p>' +
      '</div>' +
      '<div class="explorer-detail-actions">' +
        '<button type="button" class="btn-suite-run btn-tree-action" data-suite-id="' + s.id + '" onclick="runSuitePrompt(\'' + s.id + '\', \'' + sNameJs + '\', event)"><span class="run-label">' + escapeHtml(t('tree_btn_run')) + '</span></button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-accent" onclick="openCreateStoryModal(\'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_add_story')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="createScenarioInSuite(\'' + pId + '\', \'' + s.id + '\', event)">' + escapeHtml(t('hist_add_scenario_btn')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="showSuiteRunHistory(\'' + s.id + '\', \'' + sNameJs + '\', event)">' + escapeHtml(t('tree_btn_run_history')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action" onclick="renameSuitePrompt(\'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_rename')) + '</button>' +
        '<button type="button" class="btn-pill-outline btn-tree-action btn-tree-danger" onclick="deleteSuitePrompt(\'' + s.id + '\', event)">' + escapeHtml(t('tree_btn_delete')) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + bodyHtml + '</div>';
}

function renderUnassignedDetailHtml(p) {
  const unassigned = allHistoryData.filter(h => h.folderId === p.id && !h.suiteId);
  const bodyHtml = unassigned.length === 0
    ? '<div class="explorer-note-banner">' + escapeHtml(t('tree_no_scenarios')) + '</div>'
    : '<div class="explorer-scenario-list">' + unassigned.map(h => scenarioRowHtml(h, 0)).join('') + '</div>';

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb"><a href="javascript:void(0)" onclick="selectHistoryProject(\'' + p.id + '\')" style="color:var(--action-blue); text-decoration:none;">' + escapeHtml(p.name) + '</a> &rsaquo; <span>' + escapeHtml(t('tree_unassigned_suite')) + '</span></div>' +
        '<h3 class="explorer-detail-title">' + escapeHtml(t('tree_unassigned_suite')) + '</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(t('tree_scenarios_count', { n: unassigned.length })) + '</p>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + bodyHtml + '</div>';
}

function renderUncategorizedDetailHtml() {
  const legacyScenarios = allHistoryData.filter(h => !h.folderId);
  const bodyHtml = legacyScenarios.length === 0
    ? '<div class="explorer-note-banner">' + escapeHtml(t('no_flow_history')) + '</div>'
    : '<div class="explorer-scenario-list">' + legacyScenarios.map(h => scenarioRowHtml(h, 0)).join('') + '</div>';

  return '<div class="explorer-detail-header">' +
      '<div>' +
        explorerBackBtnHtml() +
        '<div class="explorer-breadcrumb"><a href="javascript:void(0)" onclick="selectHistoryAll(true)" style="color:var(--action-blue); text-decoration:none;">' + escapeHtml(t('tree_all_scenarios')) + '</a> &rsaquo; <span>' + escapeHtml(t('tree_legacy_uncat')) + '</span></div>' +
        '<h3 class="explorer-detail-title">' + escapeHtml(t('tree_legacy_uncat')) + '</h3>' +
        '<p class="explorer-detail-subtitle">' + escapeHtml(t('tree_scenarios_count', { n: legacyScenarios.length })) + '</p>' +
      '</div>' +
    '</div>' +
    '<div class="explorer-detail-body">' + bodyHtml + '</div>';
}

window.handleScenarioMove = async function (id, targetValue) {
  if (!targetValue) return;
  try {
    if (targetValue.startsWith('suite:')) {
      const suiteId = targetValue.replace('suite:', '');
      const res = await fetch('/api/v1/history/' + id + '/suite', {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ suiteId })
      });
      const data = await res.json();
      if (data.success) {
        const rec = allHistoryData.find(h => h.id === id);
        if (rec) {
          if (rec.suiteId !== suiteId) rec.acId = null;
          rec.suiteId = suiteId;
          // Find suite's parent project
          for (const [pId, suites] of projectSuitesCache.entries()) {
            if (suites.some(s => s.id === suiteId)) {
              rec.folderId = pId;
              break;
            }
          }
        }
        markWorkspaceCacheDirty(id);
        await loadAllProjectSuites();
        renderFolderTree();
        renderHistoryTable();
        showSnackbar({ type: 'success', title: 'Moved', message: 'Scenario assigned to suite.' });
      } else {
        showSnackbar({ type: 'error', title: 'Move Failed', message: data.error || 'Unknown error.' });
      }
    } else if (targetValue.startsWith('project:')) {
      const projectId = targetValue.replace('project:', '');
      const res = await fetch('/api/v1/history/' + id + '/project', {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ projectId })
      });
      const data = await res.json();
      if (data.success) {
        const rec = allHistoryData.find(h => h.id === id);
        if (rec) {
          rec.folderId = projectId;
          rec.suiteId = null;
          rec.acId = null;
        }
        markWorkspaceCacheDirty(id);
        await loadAllProjectSuites();
        renderFolderTree();
        renderHistoryTable();
        showSnackbar({ type: 'success', title: 'Moved', message: 'Scenario moved to project.' });
      } else {
        showSnackbar({ type: 'error', title: 'Move Failed', message: data.error || 'Unknown error.' });
      }
    } else if (targetValue === 'none') {
      const res = await fetch('/api/v1/history/' + id + '/project', {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ projectId: null })
      });
      const data = await res.json();
      if (data.success) {
        const rec = allHistoryData.find(h => h.id === id);
        if (rec) {
          rec.folderId = null;
          rec.suiteId = null;
          rec.acId = null;
        }
        markWorkspaceCacheDirty(id);
        renderFolderTree();
        renderHistoryTable();
        showSnackbar({ type: 'success', title: 'Moved', message: 'Scenario uncategorized.' });
      } else {
        showSnackbar({ type: 'error', title: 'Move Failed', message: data.error || 'Unknown error.' });
      }
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not move scenario.' });
  }
};
window.moveScenarioToFolder = window.handleScenarioMove;
window.moveScenarioToSuite = window.handleScenarioMove;

window.renameProjectPrompt = async function (id, event) {
  if (event) event.stopPropagation();
  const project = userFolders.find(f => f.id === id);
  if (!project) return;
  const result = await Swal.fire({
    title: 'Rename Project',
    input: 'text',
    inputValue: project.name,
    showCancelButton: true,
    confirmButtonText: 'Rename',
    confirmButtonColor: '#005bbf',
    inputValidator: v => (!v || !v.trim()) ? 'Name cannot be empty' : undefined
  });
  if (!result.isConfirmed) return;
  try {
    const res = await fetch('/api/v1/projects/' + id, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name: result.value.trim() })
    });
    const data = await res.json();
    if (data.success) {
      markWorkspaceCacheDirty('*');
      await loadFolders();
      await loadAllProjectSuites();
      renderFolderTree();
      renderHistoryTable();
      showSnackbar({ type: 'success', title: 'Renamed', message: 'Project renamed.' });
    } else {
      showSnackbar({ type: 'error', title: 'Rename Failed', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not rename project.' });
  }
};
window.renameFolderPrompt = window.renameProjectPrompt;

window.deleteProjectPrompt = async function (id, event) {
  if (event) event.stopPropagation();
  const project = userFolders.find(f => f.id === id);
  if (!project) return;
  const count = countInProject(id);
  const result = await Swal.fire({
    icon: 'warning',
    title: 'Delete Project?',
    html: 'Delete project <b>' + escapeHtml(project.name) + '</b>?' + (count > 0 ? '<br>The ' + count + ' scenario(s) inside will become uncategorized, not deleted.' : ''),
    showCancelButton: true,
    confirmButtonText: 'Delete',
    confirmButtonColor: '#dc3545'
  });
  if (!result.isConfirmed) return;
  try {
    const res = await fetch('/api/v1/projects/' + id, { method: 'DELETE', headers: getAuthHeaders() });
    const data = await res.json();
    if (data.success) {
      if (historyProjectFilter === id) historyProjectFilter = null;
      allHistoryData.forEach(h => {
        if (h.folderId === id) {
          h.folderId = null;
          h.suiteId = null;
          h.acId = null;
        }
      });
      const deletedSuites = projectSuitesCache.get(id) || [];
      deletedSuites.forEach(s => suiteStoriesCache.delete(s.id));
      projectSuitesCache.delete(id);
      markWorkspaceCacheDirty('*');
      await loadFolders();
      renderFolderTree();
      renderHistoryTable();
      showSnackbar({ type: 'success', title: 'Project Deleted', message: 'Scenarios inside are now uncategorized.' });
    } else {
      showSnackbar({ type: 'error', title: 'Delete Failed', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not delete project.' });
  }
};
window.deleteFolderPrompt = window.deleteProjectPrompt;

window.renameSuitePrompt = async function (suiteId, event) {
  if (event) event.stopPropagation();
  let foundSuite = null;
  for (const suites of projectSuitesCache.values()) {
    const s = suites.find(item => item.id === suiteId);
    if (s) { foundSuite = s; break; }
  }
  if (!foundSuite) return;

  const result = await Swal.fire({
    title: 'Rename Test Suite',
    input: 'text',
    inputValue: foundSuite.name,
    showCancelButton: true,
    confirmButtonText: 'Rename',
    confirmButtonColor: '#005bbf',
    inputValidator: v => (!v || !v.trim()) ? 'Name cannot be empty' : undefined
  });
  if (!result.isConfirmed) return;

  try {
    const res = await fetch('/api/v1/suites/' + suiteId, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name: result.value.trim() })
    });
    const data = await res.json();
    if (data.success) {
      markWorkspaceCacheDirty('*');
      await loadAllProjectSuites();
      renderFolderTree();
      renderHistoryTable();
      showSnackbar({ type: 'success', title: 'Renamed', message: 'Test suite renamed.' });
    } else {
      showSnackbar({ type: 'error', title: 'Rename Failed', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not rename suite.' });
  }
};

// US-15: current ordered scenario names for a suite, from the saved order
// plus any scenarios not yet in the order (appended, stable).
function currentSuiteOrder(suiteId) {
  let suite = null;
  for (const suites of projectSuitesCache.values()) {
    const s = suites.find(x => x.id === suiteId);
    if (s) { suite = s; break; }
  }
  const saved = suite && Array.isArray(suite.scenarioOrder) ? suite.scenarioOrder.slice() : [];
  const namesInSuite = [...new Set(allHistoryData.filter(h => h.suiteId === suiteId).map(h => h.testSuite || 'Untitled'))];
  const rank = (name) => { const i = saved.indexOf(name); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };
  return namesInSuite.slice().sort((a, b) => rank(a) - rank(b));
}

function getUnlinkedScenarioPartition(suiteId) {
  const allNames = currentSuiteOrder(suiteId);
  const stories = suiteStoriesCache.get(suiteId) || [];
  if (stories.length === 0) {
    return { hasStories: false, linked: [], unlinked: allNames };
  }
  const suiteAcIds = new Set();
  stories.forEach(st => {
    (st.criteria || []).forEach(ac => suiteAcIds.add(ac.id));
  });
  const activeByAc = getActiveScenarioByAcMap(suiteId);
  const linkedNames = new Set();
  for (const [acId, sc] of activeByAc.entries()) {
    if (suiteAcIds.has(acId)) linkedNames.add(sc.testSuite || 'Untitled');
  }
  return {
    hasStories: true,
    linked: allNames.filter(n => linkedNames.has(n)),
    unlinked: allNames.filter(n => !linkedNames.has(n))
  };
}

async function saveSuiteScenarioOrder(suiteId, orderedNames) {
  try {
    const res = await fetch('/api/v1/suites/' + suiteId + '/scenario-order', {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ order: orderedNames })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showSnackbar({ type: 'error', title: 'Reorder Failed', message: data.error || 'Could not save scenario order.' });
      return false;
    }
    // Reflect new order locally, then re-render the tree.
    for (const suites of projectSuitesCache.values()) {
      const s = suites.find(x => x.id === suiteId);
      if (s) { s.scenarioOrder = orderedNames; break; }
    }
    renderFolderTree();
    return true;
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not save scenario order.' });
    return false;
  }
}

window.moveScenarioInSuite = async function (suiteId, scenarioName, direction, event) {
  if (event) event.stopPropagation();
  const part = getUnlinkedScenarioPartition(suiteId);
  const list = part.unlinked;
  const from = list.indexOf(scenarioName);
  if (from === -1) return;
  const to = from + direction;
  if (to < 0 || to >= list.length) return;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  await saveSuiteScenarioOrder(suiteId, part.hasStories ? part.linked.concat(list) : list);
};

let scenarioDrag = null;
window.handleScenarioDragStart = function (event, suiteId, index) {
  scenarioDrag = { suiteId, index };
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
};
window.handleScenarioDrop = async function (event, suiteId, index) {
  event.preventDefault();
  if (!scenarioDrag || scenarioDrag.suiteId !== suiteId) { scenarioDrag = null; return; }
  const from = scenarioDrag.index;
  scenarioDrag = null;
  if (from === index) return;
  const part = getUnlinkedScenarioPartition(suiteId);
  const list = part.unlinked;
  if (from < 0 || from >= list.length || index < 0 || index >= list.length) return;
  const [moved] = list.splice(from, 1);
  list.splice(index, 0, moved);
  await saveSuiteScenarioOrder(suiteId, part.hasStories ? part.linked.concat(list) : list);
};

window.deleteSuitePrompt = async function (suiteId, event) {
  if (event) event.stopPropagation();
  let foundSuite = null;
  for (const suites of projectSuitesCache.values()) {
    const s = suites.find(item => item.id === suiteId);
    if (s) { foundSuite = s; break; }
  }
  if (!foundSuite) return;

  const count = countInSuite(suiteId);
  const result = await Swal.fire({
    icon: 'warning',
    title: 'Delete Test Suite?',
    html: 'Delete suite <b>' + escapeHtml(foundSuite.name) + '</b>?' + (count > 0 ? '<br>The ' + count + ' scenario(s) inside will remain in the project as unassigned.' : ''),
    showCancelButton: true,
    confirmButtonText: 'Delete',
    confirmButtonColor: '#dc3545'
  });
  if (!result.isConfirmed) return;

  try {
    const res = await fetch('/api/v1/suites/' + suiteId, { method: 'DELETE', headers: getAuthHeaders() });
    const data = await res.json();
    if (data.success) {
      if (historySuiteFilter === suiteId) historySuiteFilter = null;
      allHistoryData.forEach(h => {
        if (h.suiteId === suiteId) {
          h.suiteId = null;
          h.acId = null;
        }
      });
      suiteStoriesCache.delete(suiteId);
      markWorkspaceCacheDirty('*');
      await loadAllProjectSuites();
      if ((document.getElementById('suiteSelect') || {}).value === suiteId) {
        await onProjectChange();
      }
      renderFolderTree();
      renderHistoryTable();
      showSnackbar({ type: 'success', title: 'Suite Deleted', message: 'Scenarios remain in project as unassigned.' });
    } else {
      showSnackbar({ type: 'error', title: 'Delete Failed', message: data.error || 'Unknown error.' });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Could not delete suite.' });
  }
};

// --- User Story, Acceptance Criteria & Scenario Traceability Modals ---
let storyModalState = { mode: 'create', suiteId: null, storyId: null };
let criterionModalState = { mode: 'create', suiteId: null, storyId: null, criterionId: null };
let editTraceHistoryId = null;

function findSuiteByIdFromCache(suiteId) {
  for (const suites of projectSuitesCache.values()) {
    const found = (suites || []).find(s => s.id === suiteId);
    if (found) return found;
  }
  return (currentProjectSuites || []).find(s => s.id === suiteId) || null;
}

window.openCreateStoryModal = function (suiteId, event) {
  if (event) event.stopPropagation();
  if (!authToken || !suiteId) return;
  storyModalState = { mode: 'create', suiteId, storyId: null };
  const suite = findSuiteByIdFromCache(suiteId);
  const suiteNameEl = document.getElementById('storyTargetSuiteName');
  if (suiteNameEl) suiteNameEl.textContent = suite ? suite.name : suiteId;
  const titleEl = document.getElementById('storyFormModalTitle');
  if (titleEl) titleEl.textContent = t('modal_story_title');
  document.getElementById('storyCodeInput').value = '';
  document.getElementById('storyTitleInput').value = '';
  document.getElementById('storyNarrativeInput').value = '';
  openAccessibleModal(document.getElementById('storyFormModal'), document.getElementById('storyTitleInput'));
};

window.openEditStoryModal = function (storyId, suiteId, event) {
  if (event) event.stopPropagation();
  const stories = suiteStoriesCache.get(suiteId) || [];
  const story = stories.find(st => st.id === storyId);
  if (!story) return;
  storyModalState = { mode: 'edit', suiteId, storyId };
  const suite = findSuiteByIdFromCache(suiteId);
  const suiteNameEl = document.getElementById('storyTargetSuiteName');
  if (suiteNameEl) suiteNameEl.textContent = suite ? suite.name : suiteId;
  const titleEl = document.getElementById('storyFormModalTitle');
  if (titleEl) titleEl.textContent = t('modal_story_edit_title');
  document.getElementById('storyCodeInput').value = story.code || '';
  document.getElementById('storyTitleInput').value = story.title || '';
  document.getElementById('storyNarrativeInput').value = story.narrative || '';
  openAccessibleModal(document.getElementById('storyFormModal'), document.getElementById('storyTitleInput'));
};

window.closeStoryModal = function () {
  closeAccessibleModal(document.getElementById('storyFormModal'));
  storyModalState = { mode: 'create', suiteId: null, storyId: null };
};

window.submitStoryForm = async function (event) {
  event.preventDefault();
  const code = document.getElementById('storyCodeInput').value.trim();
  const title = document.getElementById('storyTitleInput').value.trim();
  const narrative = document.getElementById('storyNarrativeInput').value.trim();
  if (!title) return;

  const btn = document.getElementById('btnSubmitStory');
  if (btn) btn.disabled = true;
  try {
    const isEdit = storyModalState.mode === 'edit' && storyModalState.storyId;
    const url = isEdit
      ? '/api/v1/stories/' + encodeURIComponent(storyModalState.storyId)
      : '/api/v1/suites/' + encodeURIComponent(storyModalState.suiteId) + '/stories';
    const method = isEdit ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify({ code, title, narrative })
    });
    const data = await res.json();
    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Error', message: data.error || 'Failed to save User Story.' });
      return;
    }
    const targetSuiteId = storyModalState.suiteId;
    const savedStoryId = data.story ? data.story.id : storyModalState.storyId;
    if (targetSuiteId) {
      expandedSuites[targetSuiteId] = true;
      if (savedStoryId) expandedStories[savedStoryId] = true;
      await loadSuiteStories(targetSuiteId, true);
      if ((document.getElementById('suiteSelect') || {}).value === targetSuiteId) {
        const nextAcId = isEdit ? ((document.getElementById('acSelect') || {}).value || null) : null;
        const nextStoryId = isEdit ? ((document.getElementById('storySelect') || {}).value || savedStoryId) : savedStoryId;
        await onSuiteChange(nextAcId, nextStoryId);
      }
    }
    closeStoryModal();
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: t('modal_story_title'), message: t('snack_story_saved') });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Failed to save User Story.' });
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.deleteStoryPrompt = async function (storyId, suiteId, event) {
  if (event) event.stopPropagation();
  const resConfirm = await Swal.fire({
    title: t('confirm_delete_story_title'),
    text: t('confirm_delete_story_text'),
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: t('btn_delete'),
    cancelButtonText: t('btn_cancel')
  });
  if (!resConfirm.isConfirmed) return;
  try {
    const res = await fetch('/api/v1/stories/' + encodeURIComponent(storyId), {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Delete Failed', message: data.error || 'Failed to delete story.' });
      return;
    }
    const prevStories = suiteStoriesCache.get(suiteId) || [];
    const deletedStory = prevStories.find(st => st.id === storyId);
    if (deletedStory && Array.isArray(deletedStory.criteria)) {
      const removedAcIds = new Set(deletedStory.criteria.map(c => c.id));
      allHistoryData.forEach(h => { if (h.acId && removedAcIds.has(h.acId)) h.acId = null; });
    }
    await loadSuiteStories(suiteId, true);
    if ((document.getElementById('suiteSelect') || {}).value === suiteId) {
      await onSuiteChange(null);
    }
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: t('btn_delete'), message: t('snack_story_deleted') });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Failed to delete story.' });
  }
};

window.openCreateCriterionModal = function (storyId, suiteId, event) {
  if (event) event.stopPropagation();
  const stories = suiteStoriesCache.get(suiteId) || [];
  const story = stories.find(st => st.id === storyId);
  criterionModalState = { mode: 'create', suiteId, storyId, criterionId: null };
  const targetEl = document.getElementById('acTargetStoryName');
  if (targetEl) targetEl.textContent = story ? ((story.code ? story.code + ': ' : '') + story.title) : storyId;
  const titleEl = document.getElementById('criterionFormModalTitle');
  if (titleEl) titleEl.textContent = t('modal_ac_title');
  document.getElementById('criterionCodeInput').value = '';
  document.getElementById('criterionDescInput').value = '';
  openAccessibleModal(document.getElementById('criterionFormModal'), document.getElementById('criterionDescInput'));
};

window.openEditCriterionModal = function (criterionId, suiteId, event) {
  if (event) event.stopPropagation();
  const stories = suiteStoriesCache.get(suiteId) || [];
  let foundStory = null;
  let foundAc = null;
  for (const st of stories) {
    const ac = (st.criteria || []).find(c => c.id === criterionId);
    if (ac) { foundStory = st; foundAc = ac; break; }
  }
  if (!foundAc || !foundStory) return;
  criterionModalState = { mode: 'edit', suiteId, storyId: foundStory.id, criterionId };
  const targetEl = document.getElementById('acTargetStoryName');
  if (targetEl) targetEl.textContent = (foundStory.code ? foundStory.code + ': ' : '') + foundStory.title;
  const titleEl = document.getElementById('criterionFormModalTitle');
  if (titleEl) titleEl.textContent = t('modal_ac_edit_title');
  document.getElementById('criterionCodeInput').value = foundAc.code || '';
  document.getElementById('criterionDescInput').value = foundAc.description || '';
  openAccessibleModal(document.getElementById('criterionFormModal'), document.getElementById('criterionDescInput'));
};

window.closeCriterionModal = function () {
  closeAccessibleModal(document.getElementById('criterionFormModal'));
  criterionModalState = { mode: 'create', suiteId: null, storyId: null, criterionId: null };
};

window.submitCriterionForm = async function (event) {
  event.preventDefault();
  const code = document.getElementById('criterionCodeInput').value.trim();
  const description = document.getElementById('criterionDescInput').value.trim();
  if (!description) return;

  const btn = document.getElementById('btnSubmitCriterion');
  if (btn) btn.disabled = true;
  try {
    const isEdit = criterionModalState.mode === 'edit' && criterionModalState.criterionId;
    const url = isEdit
      ? '/api/v1/acceptance-criteria/' + encodeURIComponent(criterionModalState.criterionId)
      : '/api/v1/stories/' + encodeURIComponent(criterionModalState.storyId) + '/criteria';
    const method = isEdit ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify({ code, description })
    });
    const data = await res.json();
    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Error', message: data.error || 'Failed to save Acceptance Criteria.' });
      return;
    }
    const targetSuiteId = criterionModalState.suiteId;
    const targetStoryId = criterionModalState.storyId;
    const savedCriterionId = (data.criterion && data.criterion.id) || criterionModalState.criterionId;
    if (targetSuiteId) {
      expandedSuites[targetSuiteId] = true;
      if (targetStoryId) expandedStories[targetStoryId] = true;
      await loadSuiteStories(targetSuiteId, true);
      if ((document.getElementById('suiteSelect') || {}).value === targetSuiteId) {
        const nextAcId = !isEdit && savedCriterionId ? savedCriterionId : ((document.getElementById('acSelect') || {}).value || null);
        await onSuiteChange(nextAcId, targetStoryId);
      }
    }
    closeCriterionModal();
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: t('modal_ac_title'), message: t('snack_ac_saved') });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Failed to save Acceptance Criteria.' });
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.deleteCriterionPrompt = async function (criterionId, suiteId, event) {
  if (event) event.stopPropagation();
  const resConfirm = await Swal.fire({
    title: t('confirm_delete_ac_title'),
    text: t('confirm_delete_ac_text'),
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: t('btn_delete'),
    cancelButtonText: t('btn_cancel')
  });
  if (!resConfirm.isConfirmed) return;
  try {
    const res = await fetch('/api/v1/acceptance-criteria/' + encodeURIComponent(criterionId), {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Delete Failed', message: data.error || 'Failed to delete AC.' });
      return;
    }
    allHistoryData.forEach(h => { if (h.acId === criterionId) h.acId = null; });
    await loadSuiteStories(suiteId, true);
    if ((document.getElementById('suiteSelect') || {}).value === suiteId) {
      await onSuiteChange(null, (document.getElementById('storySelect') || {}).value || null);
    }
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: t('btn_delete'), message: t('snack_ac_deleted') });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Failed to delete AC.' });
  }
};

function updateEditTraceAcPreview() {
  const acSel = document.getElementById('editTraceAcSelect');
  const preview = document.getElementById('editTraceAcPreview');
  if (!acSel) return;
  syncSelectTitle(acSel);
  if (!preview) return;
  const acId = acSel.value;
  const acMeta = acId ? getCriterionDisplayMap().get(acId) : null;
  if (!acMeta) {
    preview.innerHTML = '';
    preview.style.display = 'none';
    return;
  }
  preview.innerHTML =
    '<div class="hist-trace-item">' +
      '<span class="trace-pill story">' + escapeHtml(acMeta.storyCode || 'STORY') + '</span>' +
      '<span class="hist-trace-text">' + escapeHtml(acMeta.storyTitle || '') + '</span>' +
    '</div>' +
    '<div class="hist-trace-item">' +
      '<span class="trace-pill ac">' + escapeHtml(acMeta.acCode || 'AC') + '</span>' +
      '<span class="hist-trace-text">' + escapeHtml(acMeta.acDescription || '') + '</span>' +
    '</div>';
  preview.style.display = 'flex';
}
window.updateEditTraceAcPreview = updateEditTraceAcPreview;

window.openEditTraceabilityModal = async function (historyId, event) {
  if (event) event.stopPropagation();
  const record = allHistoryData.find(h => h.id === historyId) ||
    (currentViewedHistory && currentViewedHistory.id === historyId ? currentViewedHistory : null);
  if (!record) return;
  editTraceHistoryId = historyId;
  const nameEl = document.getElementById('traceScenarioName');
  if (nameEl) nameEl.textContent = record.testSuite || 'Untitled Scenario';
  document.getElementById('editTraceTcIdInput').value = record.testCaseId || '';

  const acSel = document.getElementById('editTraceAcSelect');
  const hintEl = document.getElementById('editTraceAcHint');
  if (record.suiteId) {
    await loadSuiteStories(record.suiteId);
    populateAcSelect(acSel, record.suiteId, record.acId || null, record.testSuite);
    if (hintEl) hintEl.textContent = (suiteStoriesCache.get(record.suiteId) || []).length === 0 ? t('hint_trace_no_stories') : '';
  } else {
    populateAcSelect(acSel, '', null, record.testSuite);
    if (hintEl) hintEl.textContent = t('hint_trace_need_suite');
  }
  updateEditTraceAcPreview();
  openAccessibleModal(document.getElementById('editTraceabilityModal'), document.getElementById('editTraceTcIdInput'));
};

window.openCurrentHistoryTraceabilityModal = function () {
  if (!currentViewedHistory) return;
  openEditTraceabilityModal(currentViewedHistory.id);
};

window.closeEditTraceabilityModal = function () {
  closeAccessibleModal(document.getElementById('editTraceabilityModal'));
  editTraceHistoryId = null;
  const preview = document.getElementById('editTraceAcPreview');
  if (preview) {
    preview.innerHTML = '';
    preview.style.display = 'none';
  }
};

window.submitEditTraceability = async function (event) {
  event.preventDefault();
  if (!editTraceHistoryId) return;
  const testCaseId = document.getElementById('editTraceTcIdInput').value.trim() || null;
  const acSel = document.getElementById('editTraceAcSelect');
  const acId = (acSel && !acSel.disabled) ? (acSel.value.trim() || null) : undefined;

  const body = { testCaseId };
  if (acId !== undefined) body.acId = acId;

  const btn = document.getElementById('btnSubmitTraceability');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/v1/history/' + encodeURIComponent(editTraceHistoryId) + '/traceability', {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!data.success) {
      showSnackbar({ type: 'error', title: 'Error', message: data.error || 'Failed to update traceability.' });
      return;
    }
    const updated = data.data || {};
    const rec = allHistoryData.find(h => h.id === editTraceHistoryId);
    if (rec) {
      rec.testCaseId = updated.testCaseId ?? null;
      rec.acId = updated.acId ?? null;
    }
    if (currentViewedHistory && currentViewedHistory.id === editTraceHistoryId) {
      currentViewedHistory.testCaseId = updated.testCaseId ?? null;
      currentViewedHistory.acId = updated.acId ?? null;
      renderViewedHistoryTraceability(currentViewedHistory);
    }
    if (rec && rec.suiteId && (document.getElementById('suiteSelect') || {}).value === rec.suiteId) {
      await onSuiteChange(
        (document.getElementById('acSelect') || {}).value || null,
        (document.getElementById('storySelect') || {}).value || null
      );
    }
    markWorkspaceCacheDirty(editTraceHistoryId);
    closeEditTraceabilityModal();
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: t('modal_trace_title'), message: t('snack_trace_saved') });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Failed to update traceability.' });
  } finally {
    if (btn) btn.disabled = false;
  }
};

// Run every scenario in a suite sequentially (Run Suite, POC). Streams
// per-scenario progress (US-16) as newline-delimited JSON so a large suite
// shows which scenario is running instead of a frozen "Running...", then
// shows the same summary modal on completion.
window.runSuitePrompt = async function (suiteId, suiteName, event) {
  if (event) event.stopPropagation();

  const runBtns = Array.from(document.querySelectorAll('.btn-suite-run[data-suite-id="' + suiteId + '"]'));
  if (runBtns.some(btn => btn.dataset.running === '1')) return; // guard double-click
  const firstLabel = runBtns[0] ? runBtns[0].querySelector('.run-label') : null;
  const restore = firstLabel ? firstLabel.textContent : 'Run';
  runBtns.forEach(btn => {
    btn.dataset.running = '1';
    btn.disabled = true;
    const lbl = btn.querySelector('.run-label');
    if (lbl) lbl.textContent = 'Running...';
  });

  let progressOpen = false;
  try {
    const res = await fetch('/api/v1/suites/' + suiteId + '/run', {
      method: 'POST',
      headers: getAuthHeaders()
    });

    // A guard rejection (empty suite, 403, etc.) is plain JSON, not a stream.
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || contentType.indexOf('application/x-ndjson') === -1) {
      let msg = 'Could not run this suite.';
      try { const data = await res.json(); msg = data.error || msg; } catch (e) { }
      showSnackbar({ type: 'error', title: 'Run Suite Failed', message: msg });
      return;
    }

    // Read the NDJSON stream line by line.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalData = null;
    let streamError = null;
    let total = 0;

    const handleEvent = function (ev) {
      if (!ev || !ev.type) return;
      if (ev.type === 'queued') {
        // The run is waiting its turn in the server queue (FIFO) before the
        // first scenario starts. Show a non-blocking hint so it isn't silent.
        showSnackbar({ type: 'info', title: 'Antre', message: 'Server sedang sibuk — run suite ini menunggu giliran. Akan mulai otomatis.' });
      } else if (ev.type === 'start') {
        total = ev.total;
        openSuiteProgress(suiteName, ev);
        progressOpen = true;
      } else if (ev.type === 'scenario_start') {
        markScenarioRunning(ev.index, ev.name, total);
      } else if (ev.type === 'scenario_done') {
        markScenarioResult(ev.index, ev.result);
      } else if (ev.type === 'done') {
        finalData = ev;
      } else if (ev.type === 'error') {
        streamError = ev.error || 'Run failed mid-stream.';
      }
    };

    for (; ;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch (e) { continue; }
        handleEvent(ev);
      }
    }

    if (streamError) {
      showSnackbar({ type: 'error', title: 'Run Suite Failed', message: streamError });
      if (Swal.isVisible()) Swal.close();
      return;
    }

    if (finalData) {
      showRunSuiteResult(suiteName, finalData, suiteId); // reuses the existing summary modal
    } else {
      if (Swal.isVisible()) Swal.close();
      showSnackbar({ type: 'error', title: 'Run Suite', message: 'The run ended without a final result.' });
    }
    // Statuses may have changed; refresh the history view.
    try {
      markWorkspaceCacheDirty('*');
      await loadHistory({ force: true });
    } catch (e) { }
  } catch (err) {
    if (progressOpen && Swal.isVisible()) Swal.close();
    showSnackbar({ type: 'error', title: 'Network Error', message: 'Connection to the server was lost while running this suite.' });
  } finally {
    document.querySelectorAll('.btn-suite-run[data-suite-id="' + suiteId + '"]').forEach(b => {
      b.dataset.running = '';
      b.disabled = false;
      const l = b.querySelector('.run-label');
      if (l) l.textContent = restore;
    });
  }
};

function resolveProjectNameForSuite(suiteId) {
  if (!suiteId) return '';
  for (const [projectId, suites] of projectSuitesCache.entries()) {
    if ((suites || []).some(s => s.id === suiteId)) {
      const proj = userFolders.find(p => p.id === projectId);
      if (proj) return proj.name;
    }
  }
  return '';
}

function suiteProgressRowHtml(s, idx, meta, isLast) {
  const tcBadge = (meta && meta.testCaseId)
    ? '<span class="trace-pill tc" style="flex-shrink:0;">' + escapeHtml(meta.testCaseId) + '</span>'
    : '';
  return '<div id="suiteProgRow-' + idx + '" style="display:flex; align-items:center; gap:8px; padding:7px 0;' +
    (isLast ? '' : ' border-bottom:1px solid var(--hairline);') + '">' +
    '<span id="suiteProgIcon-' + idx + '" style="width:16px; text-align:center; font-size:14px; color:var(--slate);">&#8226;</span>' +
    tcBadge +
    '<span style="flex:1; min-width:0; font-size:13.5px; color:var(--ink);">' + escapeHtml(s.name || ('Scenario ' + idx)) + '</span>' +
    '<span id="suiteProgStatus-' + idx + '" style="font-size:11px; font-weight:600; color:var(--slate); flex-shrink:0;">' + escapeHtml(t('run_status_waiting')) + '</span>' +
    '</div>';
}

// Open the live progress modal listing every scenario in execution order,
// each starting as "waiting" (US-16). When the suite has User Stories, groups
// progress under Project -> User Stories -> Acceptance Criteria -> Scenario.
function openSuiteProgress(suiteName, startEvent) {
  const scenarios = Array.isArray(startEvent.scenarios) ? startEvent.scenarios : [];
  const total = startEvent.total || scenarios.length;
  const storyGroups = Array.isArray(startEvent.storyGroups) ? startEvent.storyGroups : [];
  const scenarioMeta = (startEvent.scenarioMeta && typeof startEvent.scenarioMeta === 'object') ? startEvent.scenarioMeta : {};
  const projectName = startEvent.projectName || '';

  const contextHeader = projectName
    ? '<div class="suite-hier-header">' + escapeHtml(projectName) + ' &rsaquo; ' + escapeHtml(suiteName) + '</div>'
    : '';

  let listHtml = '';
  if (storyGroups.length > 0) {
    const usedIndices = new Set();
    const findScenarioIdx = (ac) => {
      for (let i = 0; i < scenarios.length; i++) {
        if (usedIndices.has(i)) continue;
        const sc = scenarios[i];
        const m = scenarioMeta[sc.id];
        if ((m && m.acId === ac.acId) || (ac.scenarioName && sc.name === ac.scenarioName && (!m || !m.acId))) {
          usedIndices.add(i);
          return i;
        }
      }
      return -1;
    };

    listHtml += storyGroups.map(function (st) {
      const stCode = st.storyCode ? '<span class="trace-pill story">' + escapeHtml(st.storyCode) + '</span>' : '';
      const criteria = Array.isArray(st.criteria) ? st.criteria : [];
      const acHtml = criteria.length === 0
        ? '<div class="suite-hier-missing">' + escapeHtml(t('tree_no_criteria')) + '</div>'
        : criteria.map(function (ac) {
            const acTag = ac.acCode ? '<span class="trace-pill ac">' + escapeHtml(ac.acCode) + '</span>' : '';
            const scIdx = findScenarioIdx(ac);
            let inner = '';
            if (scIdx !== -1) {
              const sc = scenarios[scIdx];
              inner = suiteProgressRowHtml(sc, scIdx + 1, scenarioMeta[sc.id], true);
            } else {
              inner = '<div class="suite-hier-missing">(' + escapeHtml(t('tree_no_scenario_ac')) + ')</div>';
            }
            return '<div class="suite-hier-ac">' +
              '<div class="suite-hier-ac-head">' + acTag + '<span>' + escapeHtml(ac.acDescription || '') + '</span></div>' +
              inner +
              '</div>';
          }).join('');

      return '<div class="suite-hier-story">' +
        '<div class="suite-hier-story-head">' + stCode + '<span>' + escapeHtml(st.storyTitle || '') + '</span></div>' +
        acHtml +
        '</div>';
    }).join('');

    const unlinkedIndices = [];
    for (let i = 0; i < scenarios.length; i++) {
      if (!usedIndices.has(i)) unlinkedIndices.push(i);
    }
    if (unlinkedIndices.length > 0) {
      listHtml += '<div class="suite-hier-story">' +
        '<div class="suite-hier-story-head"><span class="trace-pill">' + escapeHtml(t('run_unlinked_title')) + '</span></div>' +
        unlinkedIndices.map(function (idx0, pos) {
          const sc = scenarios[idx0];
          return suiteProgressRowHtml(sc, idx0 + 1, scenarioMeta[sc.id], pos === unlinkedIndices.length - 1);
        }).join('') +
        '</div>';
    }
  } else {
    listHtml = scenarios.map(function (s, i) {
      return suiteProgressRowHtml(s, i + 1, scenarioMeta[s.id], i === scenarios.length - 1);
    }).join('');
  }

  const html =
    '<div style="text-align:left;">' +
    contextHeader +
    '<div id="suiteProgHead" style="font-size:12px; color:var(--slate); margin-bottom:8px;">' + escapeHtml(t('run_preparing', { n: total })) + '</div>' +
    '<div style="max-height:58vh; overflow-y:auto; padding-right:4px;">' + listHtml + '</div>' +
    '</div>';

  Swal.fire({
    title: 'Run Suite: ' + escapeHtml(suiteName),
    html: html,
    width: storyGroups.length > 0 ? 580 : 480,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false
  });
}

// Mark a scenario as currently running and update the "X dari N" header.
function markScenarioRunning(index, name, total) {
  const icon = document.getElementById('suiteProgIcon-' + index);
  const status = document.getElementById('suiteProgStatus-' + index);
  const head = document.getElementById('suiteProgHead');
  if (icon) { icon.innerHTML = '&#8635;'; icon.style.color = 'var(--action-blue)'; }
  if (status) { status.textContent = t('run_status_running'); status.style.color = 'var(--action-blue)'; }
  if (head && total) head.textContent = t('run_executing', { i: index, total, name: name || '' });
}

// Fill in a scenario's final status once it completes.
function markScenarioResult(index, result) {
  if (!result) return;
  const icon = document.getElementById('suiteProgIcon-' + index);
  const status = document.getElementById('suiteProgStatus-' + index);
  const map = {
    SUCCESS: { icon: '&#10003;', color: 'var(--deep-green)' },
    FAILED: { icon: '&#10007;', color: 'var(--coral)' },
    SKIPPED: { icon: '&#8211;', color: 'var(--slate)' }
  };
  const m = map[result.status] || map.SKIPPED;
  if (icon) { icon.innerHTML = m.icon; icon.style.color = m.color; }
  if (status) { status.textContent = result.status; status.style.color = m.color; }
}

// Show (or hide) the single-run failure snapshot below the CLI terminal.
// Creates its container lazily and reuses it across runs.
function showRunSnapshot(url) {
  let card = document.getElementById('runSnapshotCard');
  if (!url) { if (card) card.style.display = 'none'; return; }
  if (!card) {
    card = document.createElement('div');
    card.id = 'runSnapshotCard';
    card.style.cssText = 'margin-top:12px;';
    card.innerHTML =
      '<div style="font-size:12px; color:var(--slate); margin-bottom:6px;">Snapshot saat gagal</div>' +
      '<img id="runSnapshotImg" alt="Snapshot kegagalan" ' +
      'style="max-width:100%; border:1px solid var(--hairline); border-radius:8px; cursor:zoom-in; display:block;" />';
    const anchor = document.getElementById('videoContainer') || document.getElementById('cliTerminalCard');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor.nextSibling);
    else document.body.appendChild(card);
    card.querySelector('#runSnapshotImg').addEventListener('click', function () {
      openSnapshotLightbox(this.src);
    });
  }
  card.querySelector('#runSnapshotImg').src = url;
  card.style.display = 'block';
}

// Open a failure snapshot full-size in a lightbox (intent AC-19.01).
window.openSnapshotLightbox = function (src) {
  if (!src) return;
  // Own overlay (not Swal): SweetAlert2 is single-instance, so opening a
  // second Swal would replace the Run Suite modal instead of layering over
  // it. A dedicated overlay sits ABOVE the modal and, when closed, leaves
  // the modal untouched underneath.
  let ov = document.getElementById('snapshotLightbox');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'snapshotLightbox';
    ov.style.cssText =
      'position:fixed; inset:0; z-index:20000; display:flex; align-items:center; justify-content:center;' +
      'background:rgba(0,0,0,0.78); padding:32px; box-sizing:border-box; cursor:zoom-out;';
    ov.innerHTML =
      '<img id="snapshotLightboxImg" alt="Snapshot kegagalan" ' +
      'style="max-width:95vw; max-height:90vh; border-radius:8px; box-shadow:0 8px 40px rgba(0,0,0,0.5); cursor:default;" />' +
      '<button id="snapshotLightboxClose" aria-label="Tutup" ' +
      'style="position:absolute; top:18px; right:22px; width:38px; height:38px; border:none; border-radius:50%;' +
      'background:rgba(255,255,255,0.9); color:#111; font-size:20px; line-height:1; cursor:pointer;">&times;</button>';
    document.body.appendChild(ov);
    const close = function () { ov.style.display = 'none'; };
    // Click on the backdrop (not the image) closes; so does the button and Esc.
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#snapshotLightboxClose').addEventListener('click', close);
    ov.querySelector('#snapshotLightboxImg').addEventListener('click', function (e) { e.stopPropagation(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && ov.style.display !== 'none') close();
    });
  }
  ov.querySelector('#snapshotLightboxImg').src = src;
  ov.style.display = 'flex';
};

// Render the Run Suite summary modal: job status + per-scenario status.
function showRunSuiteResult(suiteName, data, suiteId) {
  const jobStatus = data.jobStatus || 'SKIPPED';
  const results = Array.isArray(data.results) ? data.results : [];

  const jobStyle = {
    PASSED: 'background:var(--pale-green); color:var(--deep-green); border-color:var(--deep-green);',
    PARTIAL: 'background:#faeeda; color:#854f0b; border-color:#ef9f27;',
    FAILED: 'background:var(--coral-soft); color:#993c1d; border-color:var(--coral);',
    SKIPPED: 'background:var(--surface-2); color:var(--slate); border-color:var(--hairline);'
  }[jobStatus] || '';

  const rowIcon = {
    SUCCESS: '<span style="color:var(--deep-green);">&#10003;</span>',
    FAILED: '<span style="color:var(--coral);">&#10007;</span>',
    SKIPPED: '<span style="color:var(--slate);">&#8211;</span>'
  };
  const rowColor = { SUCCESS: 'var(--deep-green)', FAILED: '#993c1d', SKIPPED: 'var(--slate)' };

  const ranCount = results.filter(r => r.status === 'SUCCESS' || r.status === 'FAILED').length;
  const subtitle = t('run_suite_ran_count', { n: ranCount });
  const storyGroups = Array.isArray(data.storyGroups) ? data.storyGroups : [];
  const projectName = data.projectName || resolveProjectNameForSuite(suiteId);

  function renderResultItemHtml(r, isLast) {
    const reason = r.reason ? '<div style="font-size:11px; color:var(--slate); margin-top:2px;">' + escapeHtml(r.reason) + '</div>' : '';
    const errorBlock = (r.status === 'FAILED' && r.error)
      ? '<details style="margin-top:6px;">' +
      '<summary style="font-size:11px; color:var(--action-blue); cursor:pointer;">' + escapeHtml(t('run_view_failure')) + '</summary>' +
      '<pre style="margin:6px 0 0; padding:8px 10px; background:var(--surface-2); border:1px solid var(--hairline); border-radius:6px; font-family:var(--font-mono); font-size:11px; line-height:1.5; color:var(--ink); white-space:pre-wrap; word-break:break-word; max-height:180px; overflow:auto;">' + escapeHtml(r.error) + '</pre>' +
      '</details>'
      : '';
    const shotLabel = r.status === 'FAILED' ? t('run_shot_fail') : t('run_shot_pass');
    const shotBlock = ((r.status === 'FAILED' || r.status === 'SUCCESS') && r.screenshotUrl)
      ? '<div style="margin-top:6px;">' +
      '<div style="font-size:11px; color:var(--slate); margin-bottom:4px;">' + escapeHtml(shotLabel) + '</div>' +
      '<img src="' + encodeURI(r.screenshotUrl) + '" alt="Snapshot" ' +
      'onclick="openSnapshotLightbox(this.src)" ' +
      'style="max-width:100%; max-height:220px; border:1px solid var(--hairline); border-radius:6px; cursor:zoom-in; display:block;" />' +
      '</div>'
      : '';
    const shotByStep = {};
    if (Array.isArray(r.stepShots)) {
      r.stepShots.forEach(function (s) { if (s && typeof s.step === 'number') shotByStep[s.step] = s.url; });
    }
    let stepsBlock = '';
    if (Array.isArray(r.steps) && r.steps.length > 0) {
      const stepRows = r.steps.map(function (st) {
        const stepIcon = st.status === 'OK'
          ? '<span style="color:var(--deep-green);">&#10003;</span>'
          : (st.status === 'FAILED'
            ? '<span style="color:var(--coral);">&#10007;</span>'
            : '<span style="color:var(--slate);">&#8226;</span>');
        const shotUrl = shotByStep[st.step];
        const thumb = shotUrl
          ? '<img src="' + encodeURI(shotUrl) + '" alt="Snapshot step ' + st.step + '" ' +
          'onclick="openSnapshotLightbox(this.src)" ' +
          'style="width:52px; height:34px; object-fit:cover; border-radius:4px; cursor:zoom-in; ' +
          'border:2px solid ' + (st.status === 'FAILED' ? 'var(--coral)' : 'var(--hairline)') + ';" />'
          : '';
        return '<div style="display:flex; align-items:center; gap:8px; padding:4px 0; font-size:11.5px;">' +
          '<span style="width:14px; text-align:center;">' + stepIcon + '</span>' +
          '<span style="color:var(--slate); min-width:44px;">' + escapeHtml(t('step_word')) + ' ' + st.step + '</span>' +
          '<span style="color:var(--ink); flex:1;">' + escapeHtml(st.description || '') + '</span>' +
          thumb +
          '</div>';
      }).join('');
      const okCount = r.steps.filter(function (st) { return st.status === 'OK'; }).length;
      stepsBlock = '<details style="margin-top:6px;">' +
        '<summary style="font-size:11px; color:var(--action-blue); cursor:pointer;">' + escapeHtml(t('run_view_steps', { ok: okCount, total: r.steps.length })) + '</summary>' +
        '<div style="margin:6px 0 0; padding:6px 10px; background:var(--surface-2); border:1px solid var(--hairline); border-radius:6px;">' + stepRows + '</div>' +
        '</details>';
    }
    const tcBadge = r.testCaseId
      ? '<span class="trace-pill tc" style="margin-right:6px;">' + escapeHtml(r.testCaseId) + '</span>'
      : '';
    return '<div style="display:flex; align-items:flex-start; gap:10px; padding:10px 0;' + (isLast ? '' : ' border-bottom:1px solid var(--hairline);') + '">' +
      '<span style="font-size:15px; line-height:1.3; width:16px; text-align:center;">' + (rowIcon[r.status] || '') + '</span>' +
      '<div style="flex:1; min-width:0;">' + tcBadge + '<span style="font-size:14px; color:var(--ink);">' + escapeHtml(r.name || 'Scenario') + '</span>' + reason + stepsBlock + errorBlock + shotBlock + '</div>' +
      '<span style="font-size:11px; font-weight:600; color:' + (rowColor[r.status] || 'var(--slate)') + ';">' + escapeHtml(r.status) + '</span>' +
      '</div>';
  }

  let rows = '';
  if (storyGroups.length > 0) {
    const usedIndices = new Set();
    const takeMatchedResult = (ac) => {
      for (let i = 0; i < results.length; i++) {
        if (usedIndices.has(i)) continue;
        const r = results[i];
        if (r && (r.acId === ac.acId || (ac.scenarioName && r.name === ac.scenarioName && !r.acId))) {
          usedIndices.add(i);
          return r;
        }
      }
      return null;
    };

    rows += storyGroups.map(function (st) {
      const stCode = st.storyCode ? '<span class="trace-pill story">' + escapeHtml(st.storyCode) + '</span>' : '';
      const criteria = Array.isArray(st.criteria) ? st.criteria : [];
      const acHtml = criteria.length === 0
        ? '<div class="suite-hier-missing">' + escapeHtml(t('tree_no_criteria')) + '</div>'
        : criteria.map(function (ac) {
            const acTag = ac.acCode ? '<span class="trace-pill ac">' + escapeHtml(ac.acCode) + '</span>' : '';
            const matched = takeMatchedResult(ac);
            const body = matched
              ? renderResultItemHtml(matched, true)
              : '<div class="suite-hier-missing">(' + escapeHtml(t('tree_no_scenario_ac')) + ')</div>';
            return '<div class="suite-hier-ac">' +
              '<div class="suite-hier-ac-head">' + acTag + '<span>' + escapeHtml(ac.acDescription || '') + '</span></div>' +
              body +
              '</div>';
          }).join('');
      return '<div class="suite-hier-story">' +
        '<div class="suite-hier-story-head">' + stCode + '<span>' + escapeHtml(st.storyTitle || '') + '</span></div>' +
        acHtml +
        '</div>';
    }).join('');

    const unlinked = results.filter((_, idx) => !usedIndices.has(idx));
    if (unlinked.length > 0) {
      rows += '<div class="suite-hier-story">' +
        '<div class="suite-hier-story-head"><span class="trace-pill">' + escapeHtml(t('run_unlinked_title')) + '</span></div>' +
        unlinked.map((r, i) => renderResultItemHtml(r, i === unlinked.length - 1)).join('') +
        '</div>';
    }
  } else if (results.length === 0) {
    rows = '<div style="padding:14px 0; font-size:13px; color:var(--slate);">' + escapeHtml(t('run_no_scenarios')) + '</div>';
  } else {
    results.forEach((r, i) => {
      rows += renderResultItemHtml(r, i === results.length - 1);
    });
  }

  const projectContextLine = projectName
    ? '<div class="suite-hier-header">' + escapeHtml(projectName) + ' &rsaquo; ' + escapeHtml(suiteName) + '</div>'
    : '';

  const html =
    '<div style="text-align:left; padding:0 4px;">' +
    projectContextLine +
    '<div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid var(--hairline);">' +
    '<span style="font-size:13px; color:var(--slate);">' + escapeHtml(subtitle) + '</span>' +
    '<span style="display:inline-block; padding:4px 14px; border:1px solid; border-radius:12px; font-size:12px; font-weight:600; ' + jobStyle + '">' + escapeHtml(jobStatus) + '</span>' +
    '</div>' +
    '<div style="max-height:60vh; overflow-y:auto; padding-right:4px;">' + rows + '</div>' +
    '</div>';

  // Export is available only for a persisted run (data.suiteRunId). The
  // endpoints stream an attachment, so a plain anchor download is enough.
  const exportFooter = data.suiteRunId
    ? '<div style="display:flex; align-items:center; gap:10px; font-size:13px; flex-wrap:wrap;">' +
    '<button type="button" id="btnViewSuiteHtml" class="btn-pill-outline">' + escapeHtml(t('run_view_report')) + '</button>' +
    '<span style="color:var(--slate);">Export:</span>' +
    '<button type="button" id="btnExportSuiteHtml" class="btn-pill-outline">HTML</button>' +
    '<button type="button" id="btnExportSuitePdf" class="btn-pill-outline">PDF</button>' +
    '</div>'
    : undefined;

  Swal.fire({
    title: 'Run Suite: ' + escapeHtml(suiteName),
    html: html,
    confirmButtonText: t('btn_close'),
    confirmButtonColor: '#005bbf',
    width: storyGroups.length > 0 ? 720 : 640,
    padding: '1.75em',
    footer: exportFooter,
    didOpen: () => {
      if (!data.suiteRunId || !suiteId) return;
      const download = (format) => downloadSuiteReport(suiteId, data.suiteRunId, suiteName, format);
      const viewBtn = document.getElementById('btnViewSuiteHtml');
      const htmlBtn = document.getElementById('btnExportSuiteHtml');
      const pdfBtn = document.getElementById('btnExportSuitePdf');
      if (viewBtn) viewBtn.addEventListener('click', () => viewSuiteReport(suiteId, data.suiteRunId));
      if (htmlBtn) htmlBtn.addEventListener('click', () => download('html'));
      if (pdfBtn) pdfBtn.addEventListener('click', () => download('pdf'));
    }
  });
}

// Fetch a suite report export with the JWT and hand the browser a download.
// A link cannot carry the Authorization header, so fetch the blob first.
async function downloadSuiteReport(suiteId, runId, suiteName, format) {
  const btnId = format === 'pdf' ? 'btnExportSuitePdf' : 'btnExportSuiteHtml';
  const btn = document.getElementById(btnId);
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan...'; }
  try {
    const res = await fetch('/api/v1/suites/' + encodeURIComponent(suiteId) +
      '/report.' + format + '?runId=' + encodeURIComponent(runId), {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (!res.ok) throw new Error('Export failed (' + res.status + ')');
    const blob = await res.blob();
    const safe = (suiteName || 'suite').replace(/[^a-zA-Z0-9]+/g, '_');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safe + '_report.' + format;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Export gagal', message: err.message || 'Tidak dapat mengunduh report.' });
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

// Open the HTML report in a new tab. window.open cannot carry the JWT header,
// so fetch the HTML with auth, then open it as a blob URL. The report is
// requested with disposition=inline so the browser displays it (and runs its
// lightbox script) instead of downloading; a blob URL loads it as a real
// document, which document.write into about:blank does not (scripts there do
// not run). The tab is opened synchronously so it is not treated as a popup.
async function viewSuiteReport(suiteId, runId) {
  const tab = window.open('', '_blank');
  if (tab) {
    try { tab.document.write('<!doctype html><title>Loading report…</title><p style="font:14px system-ui;padding:24px">Menyiapkan report…</p>'); } catch (e) { }
  }
  try {
    const res = await fetch('/api/v1/suites/' + encodeURIComponent(suiteId) +
      '/report.html?disposition=inline&runId=' + encodeURIComponent(runId), {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (!res.ok) throw new Error('View failed (' + res.status + ')');
    const blob = await res.blob();
    const url = URL.createObjectURL(new Blob([blob], { type: 'text/html' }));
    if (tab) { tab.location.href = url; } else { window.open(url, '_blank'); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (err) {
    if (tab) tab.close();
    showSnackbar({ type: 'error', title: 'Gagal menampilkan report', message: err.message || 'Tidak dapat membuka report.' });
  }
}

const SUITE_RUN_STATUS_STYLE = {
  PASSED: 'background:var(--pale-green); color:var(--deep-green); border-color:var(--deep-green);',
  PARTIAL: 'background:#faeeda; color:#854f0b; border-color:#ef9f27;',
  FAILED: 'background:var(--coral-soft); color:#993c1d; border-color:var(--coral);',
  SKIPPED: 'background:var(--surface-2); color:var(--slate); border-color:var(--hairline);'
};

// Run Suite history: list persisted runs for a suite, each with a report export.
window.showSuiteRunHistory = async function (suiteId, suiteName, event) {
  if (event) event.stopPropagation();
  try {
    const res = await fetch('/api/v1/suites/' + encodeURIComponent(suiteId) + '/runs', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Gagal memuat riwayat run.');

    const runs = Array.isArray(data.runs) ? data.runs : [];
    let body;
    if (runs.length === 0) {
      body = '<div style="padding:24px 8px; color:var(--slate); font-size:13px; text-align:center;">Belum ada Run Suite tersimpan. Jalankan suite ini untuk membuat riwayat.</div>';
    } else {
      const rows = runs.map((r) => {
        const style = SUITE_RUN_STATUS_STYLE[r.jobStatus] || SUITE_RUN_STATUS_STYLE.SKIPPED;
        const when = new Date(r.createdAt).toLocaleString();
        return '<div style="display:flex; align-items:center; gap:10px; padding:10px 0; border-bottom:1px solid var(--hairline);">' +
          '<span style="display:inline-block; padding:2px 10px; border:1px solid; border-radius:12px; font-size:11px; font-weight:600; ' + style + '">' + escapeHtml(r.jobStatus) + '</span>' +
          '<div style="flex:1; min-width:0;">' +
          '<div style="font-size:13px; color:var(--ink);">' + escapeHtml(when) + '</div>' +
          '<div style="font-size:11px; color:var(--slate);">' + r.count + ' scenario</div>' +
          '</div>' +
          '<button type="button" class="btn-pill-outline btn-run-view" data-run-id="' + r.id + '" style="padding:3px 12px; font-size:11px;">View</button>' +
          '<button type="button" class="btn-pill-outline btn-run-report" data-run-id="' + r.id + '" data-format="html" style="padding:3px 12px; font-size:11px;">HTML</button>' +
          '<button type="button" class="btn-pill-outline btn-run-report" data-run-id="' + r.id + '" data-format="pdf" style="padding:3px 12px; font-size:11px;">PDF</button>' +
          '</div>';
      }).join('');
      body = '<div style="text-align:left; max-height:60vh; overflow-y:auto; padding:0 4px;">' + rows + '</div>';
    }

    Swal.fire({
      title: 'Riwayat Run Suite: ' + escapeHtml(suiteName),
      html: body,
      confirmButtonText: 'Tutup',
      confirmButtonColor: '#005bbf',
      width: 620,
      padding: '1.75em',
      didOpen: () => {
        document.querySelectorAll('.btn-run-view').forEach((btn) => {
          btn.addEventListener('click', () => {
            viewSuiteReport(suiteId, btn.getAttribute('data-run-id'));
          });
        });
        document.querySelectorAll('.btn-run-report').forEach((btn) => {
          btn.addEventListener('click', () => {
            downloadSuiteReport(suiteId, btn.getAttribute('data-run-id'), suiteName, btn.getAttribute('data-format'));
          });
        });
      }
    });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Riwayat Run Suite', message: err.message || 'Gagal memuat riwayat.' });
  }
};

function getFilteredHistory(critDisplayMap) {
  const map = critDisplayMap || getCriterionDisplayMap();
  let filtered = allHistoryData;
  if (historySuiteFilter === 'none') {
    filtered = filtered.filter(h => h.folderId === historyProjectFilter && !h.suiteId);
  } else if (historySuiteFilter) {
    filtered = filtered.filter(h => h.suiteId === historySuiteFilter);
  } else if (historyProjectFilter === 'none') {
    filtered = filtered.filter(h => !h.folderId);
  } else if (historyProjectFilter) {
    filtered = filtered.filter(h => h.folderId === historyProjectFilter);
  }

  if (historyViewMode === 'table' && historyStatusFilter && historyStatusFilter !== 'ALL') {
    filtered = filtered.filter(h => h.status === historyStatusFilter);
  }

  if (historySearchQuery) {
    filtered = filtered.filter(h => {
      const acMeta = h.acId ? map.get(h.acId) : null;
      return (
        (h.testSuite || '').toLowerCase().includes(historySearchQuery) ||
        (h.targetUrl || '').toLowerCase().includes(historySearchQuery) ||
        (h.status || '').toLowerCase().includes(historySearchQuery) ||
        (h.testCaseId || '').toLowerCase().includes(historySearchQuery) ||
        (acMeta && (
          (acMeta.acCode || '').toLowerCase().includes(historySearchQuery) ||
          (acMeta.acDescription || '').toLowerCase().includes(historySearchQuery) ||
          (acMeta.storyCode || '').toLowerCase().includes(historySearchQuery) ||
          (acMeta.storyTitle || '').toLowerCase().includes(historySearchQuery)
        ))
      );
    });
  }

  return filtered.slice().sort((a, b) => {
    let valA = a[historySortKey] || '';
    let valB = b[historySortKey] || '';
    if (historySortKey === 'timestamp') {
      valA = new Date(valA).getTime();
      valB = new Date(valB).getTime();
    } else {
      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
    }
    if (valA < valB) return historySortDesc ? 1 : -1;
    if (valA > valB) return historySortDesc ? -1 : 1;
    return 0;
  });
}

function renderHistoryTable() {
  const tbody = document.getElementById('historyTableBody');
  if (!tbody) return;

  const critDisplayMap = getCriterionDisplayMap();
  const filtered = getFilteredHistory(critDisplayMap);

  // Update Sort Icons
  ['timestamp', 'testSuite', 'targetUrl', 'status'].forEach(k => {
    const icon = document.getElementById(`sort-icon-${k}`);
    if (icon) {
      if (historySortKey === k) {
        icon.textContent = historySortDesc ? '↓' : '↑';
      } else {
        icon.textContent = '';
      }
    }
  });

  // Pagination
  const totalItems = filtered.length;
  const totalPages = Math.ceil(totalItems / HISTORY_PAGE_SIZE) || 1;
  if (historyCurrentPage > totalPages) historyCurrentPage = totalPages;
  if (historyCurrentPage < 1) historyCurrentPage = 1;

  const startIndex = (historyCurrentPage - 1) * HISTORY_PAGE_SIZE;
  const endIndex = Math.min(startIndex + HISTORY_PAGE_SIZE, totalItems);
  const paginated = filtered.slice(startIndex, endIndex);

  // Update Pagination UI
  const pageInfo = document.getElementById('historyPageInfo');
  if (pageInfo) {
    pageInfo.textContent = totalItems === 0
      ? t('pagination_zero')
      : t('pagination_range', { start: startIndex + 1, end: endIndex, total: totalItems });
  }
  const btnPrev = document.getElementById('btnHistoryPrev');
  if (btnPrev) btnPrev.disabled = historyCurrentPage === 1;
  const btnNext = document.getElementById('btnHistoryNext');
  if (btnNext) btnNext.disabled = historyCurrentPage === totalPages;

  // Render rows
  if (paginated.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; color: var(--slate);" data-i18n="no_flow_history">${escapeHtml(t('no_flow_history'))}</td></tr>`;
    updateHistoryBulkBar(paginated);
    return;
  }

  tbody.innerHTML = '';
  paginated.forEach(h => {
    let badgeClass = 'status-badge-pill';
    if (h.status === 'SUCCESS') badgeClass += ' status-badge-success';
    else if (h.status === 'FAILED') badgeClass += ' status-badge-failed';
    else if (h.status === 'RUNNING') badgeClass += ' status-badge-running';
    else if (h.status === 'GENERATED') badgeClass += ' status-badge-generated';
    else badgeClass += ' status-badge-generated';

    // Project and Suite label tags
    const project = userFolders.find(p => p.id === h.folderId);
    let suiteName = null;
    if (h.suiteId) {
      for (const suites of projectSuitesCache.values()) {
        const s = suites.find(item => item.id === h.suiteId);
        if (s) { suiteName = s.name; break; }
      }
    }
    const locationTag = project
      ? `<div style="font-size: 12px; color: var(--slate); margin-top: 2px;">${escapeHtml(project.name)}${suiteName ? ' &nbsp;&rsaquo;&nbsp; ' + escapeHtml(suiteName) : ''}</div>`
      : `<div style="font-size: 12px; color: var(--slate); margin-top: 2px; font-style: italic;">${escapeHtml(t('tree_uncategorized'))}</div>`;

    const acMeta = h.acId ? critDisplayMap.get(h.acId) : null;
    const tracePills = [];
    if (h.testCaseId) {
      tracePills.push(`<span class="trace-pill tc">${escapeHtml(h.testCaseId)}</span>`);
    }
    if (acMeta) {
      const acTag = acMeta.acCode || acMeta.acDescription.slice(0, 24);
      tracePills.push(`<span class="trace-pill ac" title="${escapeHtml((acMeta.storyCode ? acMeta.storyCode + ': ' : '') + acMeta.storyTitle)}">${escapeHtml(acTag)}</span>`);
    }
    const traceLine = tracePills.length > 0
      ? `<div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px;">${tracePills.join('')}</div>`
      : '';

    const tr = document.createElement('tr');
    const isChecked = selectedHistoryIds.has(h.id) ? ' checked' : '';
    tr.innerHTML = `
          <td data-label="Select" style="text-align: center; vertical-align: middle;"><input type="checkbox" class="history-row-check" data-id="${h.id}" onclick="toggleHistoryRow('${h.id}', this.checked)"${isChecked} style="cursor: pointer;" /></td>
          <td data-label="Date & Time" style="vertical-align: middle;"><span style="font-size: 12px; font-family: var(--font-mono); color: var(--slate);">${new Date(h.timestamp).toLocaleString()}</span></td>
          <td data-label="Scenario Name" style="vertical-align: middle;">
            <div style="font-size: 14px; font-weight: 500; color: var(--ink);">${escapeHtml(h.testSuite || 'Untitled Scenario')}</div>
            ${locationTag}
            ${traceLine}
          </td>
          <td data-label="Target URL" style="vertical-align: middle;"><span style="font-family: var(--font-mono); font-size: 12px; color: var(--body-muted); word-break: break-all;">${escapeHtml(h.targetUrl || '-')}</span></td>
          <td data-label="Status" style="text-align: center; vertical-align: middle;"><span class="${badgeClass}">${h.status}</span></td>
          <td data-label="Action" style="text-align: center; vertical-align: middle;">
            <div class="history-action-row">
              <button type="button" class="btn-pill-outline history-action-btn" onclick="openEditTraceabilityModal('${h.id}')">${escapeHtml(t('btn_edit_trace'))}</button>
              <button type="button" class="btn-pill-outline history-action-btn" onclick="viewHistory('${h.id}')">${escapeHtml(t('btn_view'))}</button>
              <button type="button" class="btn-pill-outline history-action-btn" onclick="deleteHistory('${h.id}')" style="color: var(--coral); border-color: var(--coral);">${escapeHtml(t('btn_delete'))}</button>
            </div>
          </td>
        `;
    tbody.appendChild(tr);
  });

  // Keep the bulk toolbar and the header "select all" in sync with the rows
  // now on screen (this page, current filter).
  updateHistoryBulkBar(paginated);
}

// --- Flow History bulk selection (delete / move many at once) ---

// Toggle one row's selection. Called from the per-row checkbox.
window.toggleHistoryRow = function (id, checked) {
  if (checked) selectedHistoryIds.add(id);
  else selectedHistoryIds.delete(id);
  renderHistoryTable();
};

// Select or clear every row on the current page (visible + filtered only, so
// it never silently touches rows on other pages).
window.toggleHistorySelectAll = function (checked) {
  const visible = currentHistoryPageIds();
  visible.forEach((id) => {
    if (checked) selectedHistoryIds.add(id);
    else selectedHistoryIds.delete(id);
  });
  renderHistoryTable();
};

window.clearHistorySelection = function () {
  selectedHistoryIds.clear();
  renderHistoryTable();
};

// The history ids shown on the current page under the active filter/sort.
// Mirrors the filter+sort+paginate logic of renderHistoryTable so "select
// all" and the count agree with what the user sees.
function currentHistoryPageIds() {
  const filtered = getFilteredHistory();
  const startIndex = (historyCurrentPage - 1) * HISTORY_PAGE_SIZE;
  const endIndex = Math.min(startIndex + HISTORY_PAGE_SIZE, filtered.length);
  return filtered.slice(startIndex, endIndex).map((h) => h.id);
}

// Refresh the toolbar (count, visibility, move options) and the header
// "select all" checkbox state from the current selection + page.
function updateHistoryBulkBar(pageRows) {
  const bar = document.getElementById('historyBulkBar');
  const countEl = document.getElementById('historyBulkCount');
  const selectAll = document.getElementById('historySelectAll');
  const count = selectedHistoryIds.size;

  if (bar) bar.style.display = count > 0 ? 'flex' : 'none';
  if (countEl) countEl.textContent = t('bulk_count', { n: count });

  // Header checkbox: checked only when every row on this page is selected;
  // indeterminate when some (but not all) are.
  if (selectAll) {
    const pageIds = Array.isArray(pageRows) ? pageRows.map((h) => h.id) : currentHistoryPageIds();
    const selectedOnPage = pageIds.filter((id) => selectedHistoryIds.has(id)).length;
    selectAll.checked = pageIds.length > 0 && selectedOnPage === pageIds.length;
    selectAll.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length;
  }

  // Populate the move dropdown with the same targets as the per-row move.
  const moveSel = document.getElementById('historyBulkMoveSelect');
  if (moveSel) {
    let opts = '<option value="">' + escapeHtml(t('tree_move_to')) + '</option>';
    for (const p of userFolders) {
      const suites = projectSuitesCache.get(p.id) || [];
      for (const s of suites) {
        const fullTarget = String(p.name || '') + ' › ' + String(s.name || '');
        opts += '<option value="suite:' + s.id + '" title="' + escapeHtml(fullTarget) + '" data-full-label="' + escapeHtml(fullTarget) + '">' + escapeHtml(truncateSelectLabel(fullTarget, 38)) + '</option>';
      }
      const unassignedLabel = t('tree_unassigned_in', { name: p.name });
      opts += '<option value="project:' + p.id + '" title="' + escapeHtml(unassignedLabel) + '" data-full-label="' + escapeHtml(unassignedLabel) + '">' + escapeHtml(truncateSelectLabel(unassignedLabel, 38)) + '</option>';
    }
    opts += '<option value="none">' + escapeHtml(t('tree_uncategorized')) + '</option>';
    moveSel.innerHTML = opts;
    moveSel.value = '';
    syncSelectTitle(moveSel);
  }
}

// Bulk delete: one confirmation, then DELETE each selected id. Uses
// allSettled so one failure does not abort the rest; reports a summary.
window.handleBulkDelete = async function () {
  const ids = Array.from(selectedHistoryIds);
  if (ids.length === 0) return;
  const isId = (typeof currentAppLang !== 'undefined' && currentAppLang === 'id');
  const confirmResult = await Swal.fire({
    title: isId ? ('Hapus ' + ids.length + ' scenario?') : ('Delete ' + ids.length + ' scenario(s)?'),
    text: isId
      ? 'Tindakan ini juga menghapus video yang terkait dan tidak bisa dibatalkan.'
      : 'This will also permanently delete any recorded videos for these scenarios.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#66666e',
    confirmButtonText: isId ? 'Ya, hapus' : 'Delete'
  });
  if (!confirmResult.isConfirmed) return;

  const results = await Promise.allSettled(
    ids.map((id) =>
      fetch('/api/v1/history/' + id, { method: 'DELETE', headers: getAuthHeaders() })
        .then((r) => r.json())
        .then((d) => { if (!d.success) throw new Error(d.error || 'failed'); })
    )
  );
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.length - ok;
  selectedHistoryIds.clear();
  if (failed === 0) {
    showSnackbar({
      type: 'success',
      title: isId ? 'Terhapus' : 'Deleted',
      message: isId ? (ok + ' scenario dihapus.') : (ok + ' scenario(s) deleted.')
    });
  } else {
    showSnackbar({
      type: 'error',
      title: isId ? 'Sebagian gagal' : 'Partial failure',
      message: isId ? (ok + ' terhapus, ' + failed + ' gagal.') : (ok + ' deleted, ' + failed + ' failed.')
    });
  }
  loadHistory({ force: true });
};

// Bulk move: reuse the per-row move endpoints for each selected id, then one
// refresh. allSettled so a single failure does not stop the others.
window.handleBulkMove = async function (targetValue) {
  if (!targetValue) return;
  const ids = Array.from(selectedHistoryIds);
  if (ids.length === 0) return;

  const moveOne = async (id) => {
    let url, body;
    if (targetValue.startsWith('suite:')) {
      url = '/api/v1/history/' + id + '/suite';
      body = { suiteId: targetValue.replace('suite:', '') };
    } else if (targetValue.startsWith('project:')) {
      url = '/api/v1/history/' + id + '/project';
      body = { projectId: targetValue.replace('project:', '') };
    } else { // 'none'
      url = '/api/v1/history/' + id + '/project';
      body = { projectId: null };
    }
    const res = await fetch(url, { method: 'PATCH', headers: getAuthHeaders(), body: JSON.stringify(body) });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'gagal');
  };

  const results = await Promise.allSettled(ids.map(moveOne));
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.length - ok;
  selectedHistoryIds.clear();
  markWorkspaceCacheDirty('*');
  await loadHistory({ force: true });
  if (failed === 0) {
    showSnackbar({ type: 'success', title: 'Dipindahkan', message: ok + ' scenario dipindahkan.' });
  } else {
    showSnackbar({ type: 'error', title: 'Sebagian gagal', message: ok + ' dipindahkan, ' + failed + ' gagal.' });
  }
};

function renderViewedHistoryTraceability(h) {
  const box = document.getElementById('histTraceBadges');
  const row = document.getElementById('histTraceabilityRow');
  if (!box) return;
  const rows = [];
  if (h && h.testCaseId) {
    rows.push(
      '<div class="hist-trace-item">' +
        '<span class="trace-pill tc">' + escapeHtml(h.testCaseId) + '</span>' +
        '<span class="hist-trace-text" style="color:var(--body-muted);">Test Case ID</span>' +
      '</div>'
    );
  }
  const critMap = getCriterionDisplayMap();
  const acMeta = (h && h.acId) ? critMap.get(h.acId) : null;
  if (acMeta) {
    rows.push(
      '<div class="hist-trace-item">' +
        '<span class="trace-pill story">' + escapeHtml(acMeta.storyCode || 'STORY') + '</span>' +
        '<span class="hist-trace-text">' + escapeHtml(acMeta.storyTitle || '') + '</span>' +
      '</div>'
    );
    rows.push(
      '<div class="hist-trace-item">' +
        '<span class="trace-pill ac">' + escapeHtml(acMeta.acCode || 'AC') + '</span>' +
        '<span class="hist-trace-text">' + escapeHtml(acMeta.acDescription || '') + '</span>' +
      '</div>'
    );
  }
  if (row) {
    row.classList.toggle('is-empty', rows.length === 0);
  }
  if (rows.length === 0) {
    box.innerHTML = '<span class="hist-trace-empty">' + escapeHtml(t('hist_trace_none')) + '</span>';
  } else {
    box.innerHTML = rows.join('');
  }
}

async function viewHistory(id, forceReload) {
  try {
    let h = null;
    const cached = !forceReload ? historyDetailCache.get(id) : null;
    if (cached && (Date.now() - cached.fetchedAt) < CLIENT_CACHE_TTL_MS) {
      h = cached.data;
    } else {
      const response = await fetch(`/api/v1/history/${id}`, { headers: getAuthHeaders() });
      const data = await response.json();
      if (!data.success) {
        showSnackbar({ type: 'error', title: 'Error', message: data.error });
        return;
      }
      h = data.data;
      if (historyDetailCache.size >= 50) {
        const oldestKey = historyDetailCache.keys().next().value;
        if (oldestKey !== undefined) historyDetailCache.delete(oldestKey);
      }
      historyDetailCache.set(id, { data: h, fetchedAt: Date.now() });
    }
    currentViewedHistory = h;
    if (h.suiteId) await loadSuiteStories(h.suiteId);

    document.getElementById('histSuite').textContent = h.testSuite;
    document.getElementById('histUrl').textContent = h.targetUrl;
    document.getElementById('histDate').textContent = new Date(h.timestamp).toLocaleString();
    renderViewedHistoryTraceability(h);

    let modalBadgeClass = 'status-badge-pill';
    if (h.status === 'SUCCESS') modalBadgeClass += ' status-badge-success';
    else if (h.status === 'FAILED') modalBadgeClass += ' status-badge-failed';
    else if (h.status === 'RUNNING') modalBadgeClass += ' status-badge-running';
    else if (h.status === 'GENERATED') modalBadgeClass += ' status-badge-generated';
    else modalBadgeClass += ' status-badge-generated';

    document.getElementById('histStatus').innerHTML = `<span class="${modalBadgeClass}">${h.status}</span>`;
    document.getElementById('histCode').textContent = h.generatedCode || t('hist_no_code');
    // Always open the detail in read-only mode; enable Edit only when there is code to edit.
    resetHistCodeEditUI(!!h.generatedCode);

    // Render Steps
    const stepsBody = document.getElementById('histStepsBody');
    stepsBody.innerHTML = '';
    if (h.resolvedSteps && h.resolvedSteps.length > 0) {
      h.resolvedSteps.forEach(s => {
        const tr = document.createElement('tr');
        // pageText (page-wide text search) does not score an element; show N/A.
        const isScored = s.selectorType !== 'pageText';
        const isPassScore = s.matchScore >= 80;
        const scoreCell = isScored
          ? `<span style="font-weight: 600; color: ${isPassScore ? 'var(--deep-green)' : 'var(--coral)'};">${s.matchScore}</span>`
          : `<span style="font-weight: 600; color: var(--slate);">N/A</span>`;
        tr.innerHTML = `
              <td data-label="Step"><span style="font-family: var(--font-mono); font-weight: 500;" data-step-num="${s.step}">${escapeHtml(t('step_word'))} ${s.step}</span></td>
              <td data-label="Action"><span style="font-family: var(--font-mono); color: var(--action-blue);">${s.action}</span></td>
              <td data-label="Matched Selector"><span style="font-family: var(--font-mono);">${s.selectorType}('${s.selectorValue}')</span></td>
              <td data-label="Score">${scoreCell}</td>
            `;
        stepsBody.appendChild(tr);
      });
    } else {
      stepsBody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--slate);" data-i18n="hist_no_steps">${escapeHtml(t('hist_no_steps'))}</td></tr>`;
    }

    // Render Video
    const vidSec = document.getElementById('historyVideoSection');
    const vidPlayer = document.getElementById('historyVideoPlayer');
    if (h.videoUrl) {
      vidPlayer.src = h.videoUrl;
      vidSec.style.display = 'block';
    } else {
      vidPlayer.src = '';
      vidSec.style.display = 'none';
    }

    openAccessibleModal(document.getElementById('historyDetailModal'));
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: 'Failed to load details' });
  }
}

function closeHistoryModal() {
  cancelEditHistCode();
  closeAccessibleModal(document.getElementById('historyDetailModal'));
  document.getElementById('historyVideoPlayer').pause();
}

/**
 * Put the history code panel back to read-only. `hasCode` gates the Edit
 * button: no script means nothing to edit.
 */
function resetHistCodeEditUI(hasCode) {
  const code = document.getElementById('histCode');
  if (code) code.setAttribute('contenteditable', 'false');
  const editBtn = document.getElementById('histEditBtn');
  const saveBtn = document.getElementById('histSaveBtn');
  const cancelBtn = document.getElementById('histCancelBtn');
  const hint = document.getElementById('histEditHint');
  if (editBtn) editBtn.style.display = hasCode ? 'inline-flex' : 'none';
  if (saveBtn) saveBtn.style.display = 'none';
  if (cancelBtn) cancelBtn.style.display = 'none';
  if (hint) hint.style.display = 'none';
}

window.startEditHistCode = function () {
  const code = document.getElementById('histCode');
  if (!code) return;
  code.setAttribute('contenteditable', 'true');
  code.focus();
  const editBtn = document.getElementById('histEditBtn');
  const saveBtn = document.getElementById('histSaveBtn');
  const cancelBtn = document.getElementById('histCancelBtn');
  const hint = document.getElementById('histEditHint');
  if (editBtn) editBtn.style.display = 'none';
  if (saveBtn) saveBtn.style.display = 'inline-flex';
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';
  if (hint) hint.style.display = 'block';
};

window.cancelEditHistCode = function () {
  const code = document.getElementById('histCode');
  // Restore the last-loaded script, discarding any unsaved edit.
  if (code && currentViewedHistory) {
    code.textContent = currentViewedHistory.generatedCode || 'No code generated';
  }
  resetHistCodeEditUI(!!(currentViewedHistory && currentViewedHistory.generatedCode));
};

window.saveHistCode = async function () {
  if (!currentViewedHistory) return;
  const id = currentViewedHistory.id;
  const code = document.getElementById('histCode');
  const newCode = code ? code.textContent : '';
  const saveBtn = document.getElementById('histSaveBtn');
  if (saveBtn) saveBtn.disabled = true;
  try {
    const response = await fetch(`/api/v1/history/${id}/code`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ code: newCode })
    });
    const data = await response.json();
    if (!data.success) {
      const detail = Array.isArray(data.violations) && data.violations.length
        ? `${data.error} (${data.violations.join('; ')})`
        : data.error;
      showSnackbar({ type: 'error', title: 'Save Rejected', message: detail || 'Failed to save code.' });
      return;
    }
    // Persist locally so Cancel/reopen shows the saved version, and reflect
    // the status reset (GENERATED) in the badge.
    currentViewedHistory.generatedCode = newCode.trim();
    currentViewedHistory.status = (data.data && data.data.status) || 'GENERATED';
    historyDetailCache.set(id, { data: { ...currentViewedHistory }, fetchedAt: Date.now() });
    const summaryRec = allHistoryData.find(item => item.id === id);
    if (summaryRec) summaryRec.status = currentViewedHistory.status;
    markWorkspaceCacheDirty();
    code.textContent = currentViewedHistory.generatedCode;
    const statusEl = document.getElementById('histStatus');
    if (statusEl) statusEl.innerHTML = `<span class="status-badge-pill status-badge-generated">${currentViewedHistory.status}</span>`;
    resetHistCodeEditUI(true);
    renderFolderTree();
    renderHistoryTable();
    showSnackbar({ type: 'success', title: 'Saved', message: 'Scenario code updated. Run Suite will use this version.' });
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: 'Failed to save code.' });
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
};

async function loadHistoryToBuilder() {
  if (!currentViewedHistory) return;
  const h = currentViewedHistory;

  // Populate basic info
  document.getElementById('testSuite').value = h.testSuite || '';
  document.getElementById('targetUrl').value = h.targetUrl || '';
  const tcEl = document.getElementById('testCaseId');
  if (tcEl) tcEl.value = h.testCaseId || '';

  if (h.rawDsl) {
    if (h.rawDsl.framework) document.getElementById('framework').value = h.rawDsl.framework;
    onFrameworkChange(); // update language options
    if (h.rawDsl.language) {
      setTimeout(() => {
        document.getElementById('language').value = h.rawDsl.language;
        updateOutputLabels();
      }, 10);
    }

    if (Array.isArray(h.rawDsl.steps)) {
      steps = h.rawDsl.steps.map(s => ({
        action: s.action || 'fill',
        targetLabel: s.targetLabel || '',
        value: s.value !== undefined ? s.value : (s.expected !== undefined ? s.expected : ''),
        description: s.description || ''
      }));
    }
  } else {
    // Fallback for older history records without rawDsl
    const isKatalon = h.framework === 'katalon' || (h.generatedCode && h.generatedCode.includes('WebUI.'));
    const parsed = isKatalon ? parseGroovyToSteps(h.generatedCode) : parseSpecToSteps(h.generatedCode);
    if (parsed.length > 0) steps = parsed;
  }

  renderSteps();

  // Select the project and suite this scenario belongs to, if they still exist.
  const folderSelect = document.getElementById('folderSelect');
  if (folderSelect && h.folderId && userFolders.some(f => f.id === h.folderId)) {
    folderSelect.value = h.folderId;
    const suiteSelect = document.getElementById('suiteSelect');
    const btnNewSuite = document.getElementById('btnNewSuite');
    if (suiteSelect) suiteSelect.disabled = false;
    if (btnNewSuite) btnNewSuite.disabled = false;
    await loadSuites(h.folderId, h.suiteId, h.acId || null);
  }

  // Populate Code output
  latestGeneratedCode = h.generatedCode;
  currentHistoryId = h.id;
  isHistoryReplay = true; // running this replay creates a new history record
  replaySourceResolvedSteps = Array.isArray(h.resolvedSteps) ? h.resolvedSteps : [];

  const generatedCodeCard = document.getElementById('generatedCodeCard');
  if (generatedCodeCard) generatedCodeCard.style.display = 'flex';
  setOutputEmptyStateVisible(false);
  const codeOutput = document.getElementById('codeOutput');
  if (codeOutput) codeOutput.textContent = h.generatedCode || '// No code available';
  setCodeEditable(!!h.generatedCode);

  const statusBadgeContainer = document.getElementById('statusBadgeContainer');
  if (statusBadgeContainer) {
    statusBadgeContainer.innerHTML = `<span class="status-chip chip-pass" data-i18n="chip_loaded_history">${escapeHtml(t('chip_loaded_history'))}</span>`;
  }

  // Enable action buttons
  const btnCopyCode = document.getElementById('btnCopyCode');
  const btnDownloadCode = document.getElementById('btnDownloadCode');
  const btnRunTest = document.getElementById('btnRunTest');
  if (btnCopyCode) btnCopyCode.disabled = false;
  if (btnDownloadCode) btnDownloadCode.disabled = false;
  if (btnRunTest) btnRunTest.disabled = false;

  // Switch back to builder tab
  closeHistoryModal();
  switchTab('builder');

  showSnackbar({
    type: 'success',
    title: 'Loaded',
    message: 'Scenario successfully loaded into the builder.'
  });
}

async function deleteHistory(id) {
  const confirmResult = await Swal.fire({
    title: 'Delete Flow History?',
    text: "Are you sure you want to delete this flow history? This will also delete any associated videos.",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#66666e',
    confirmButtonText: 'Yes, delete it!'
  });

  if (!confirmResult.isConfirmed) return;
  try {
    const response = await fetch(`/api/v1/history/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await response.json();
    if (data.success) {
      markWorkspaceCacheDirty(id);
      showSnackbar({ type: 'success', title: 'Deleted', message: 'History record deleted.' });
      loadHistory({ force: true });
    } else {
      showSnackbar({ type: 'error', title: 'Error', message: data.error });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: 'Failed to delete record' });
  }
}

// --- CONFIGURATION MODAL (ADMIN ONLY) ---
async function loadAppConfig() {
  try {
    const res = await fetch('/api/v1/config', { headers: getAuthHeaders() });
    const data = await res.json();
    if (data.success) {
      appConfig = data.data;
    }
  } catch (err) {
    console.error('Failed to load app config', err);
  }
}

// --- API KEYS MANAGEMENT ---
let allUserApiKeys = [];
let apiKeysLoaded = false;
let apiKeysCacheAt = 0;
let apiKeysDirty = true;

async function loadUserApiKeys(opts) {
  const tbody = document.getElementById('apiKeyTableBody');
  if (!tbody) return;
  const force = !!(opts === true || (opts && opts.force));
  if (!force && apiKeysLoaded && !apiKeysDirty && (Date.now() - apiKeysCacheAt) < CLIENT_CACHE_TTL_MS) {
    renderUserApiKeys();
    return;
  }
  if (!apiKeysLoaded) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--slate);" data-i18n="loading_api_keys">${escapeHtml(t('loading_api_keys'))}</td></tr>`;
  }

  try {
    const res = await fetch('/api/v1/api-keys', { headers: getAuthHeaders() });
    const data = await res.json();
    if (!data.success) {
      tbody.innerHTML = `<tr><td colspan="7" style="color: var(--coral); text-align: center;">${escapeHtml(data.error)}</td></tr>`;
      return;
    }

    allUserApiKeys = data.data || [];
    apiKeysLoaded = true;
    apiKeysCacheAt = Date.now();
    apiKeysDirty = false;
    renderUserApiKeys();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" style="color: var(--coral); text-align: center;">${escapeHtml(t('failed_api_keys', { err: err.message }))}</td></tr>`;
  }
}

function renderUserApiKeys() {
  const tbody = document.getElementById('apiKeyTableBody');
  if (!tbody) return;
  const keys = allUserApiKeys || [];
  if (keys.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--slate); padding: 24px;" data-i18n="empty_api_keys">${escapeHtml(t('empty_api_keys'))}</td></tr>`;
    return;
  }

  tbody.innerHTML = '';
  keys.forEach((k) => {
    const tr = document.createElement('tr');
    const isRevoked = k.status === 'revoked';
    const statusBadge = isRevoked
      ? `<span class="status-badge-pill status-badge-failed">${escapeHtml(t('ak_revoked'))}</span>`
      : `<span class="status-badge-pill status-badge-success">${escapeHtml(t('ak_active'))}</span>`;

    const actionBtn = isRevoked
      ? `<button class="btn-pill-outline" onclick="handleDeleteApiKey('${k.id}')" style="padding: 4px 10px; font-size: 11px; color: var(--coral); border-color: var(--coral);">${escapeHtml(t('btn_delete'))}</button>`
      : `<button class="btn-pill-outline" onclick="handleRevokeApiKey('${k.id}')" style="padding: 4px 10px; font-size: 11px; color: var(--coral); border-color: var(--coral);">${escapeHtml(t('btn_revoke'))}</button>`;

    const rawKey = k.keyPrefix || '';
    const displayKey = (rawKey.length > 22 && !rawKey.includes('...'))
      ? `${rawKey.substring(0, 15)}...${rawKey.substring(rawKey.length - 4)}`
      : rawKey;

    const u = k.usage || { total: 0, generated: 0, success: 0, failed: 0 };
    const usageHtml = `
            <div style="display: flex; flex-direction: column; gap: 3px;">
              <div style="font-weight: 600; font-size: 12px; color: var(--ink);">
                ${u.total} <span style="font-size: 10px; font-weight: 400; color: var(--body-muted);">${escapeHtml(t('ak_total'))}</span>
              </div>
              <div style="display: flex; gap: 6px; font-size: 10px; font-family: var(--font-mono); line-height: 1;">
                <span style="color: #3b82f6;" title="Generated Scripts">${u.generated} ${escapeHtml(t('ak_gen'))}</span>
                <span style="color: #10b981;" title="Passed Tests">${u.success} ${escapeHtml(t('ak_pass'))}</span>
                <span style="color: #ef4444;" title="Failed">${u.failed} ${escapeHtml(t('ak_fail'))}</span>
              </div>
            </div>
          `;

    tr.innerHTML = `
            <td data-label="Key Name"><strong>${escapeHtml(k.name)}</strong></td>
            <td data-label="API Key Token">
              <div style="display: flex; align-items: center; gap: 8px;">
                <code style="font-family: var(--font-mono); font-size: 12px; background: var(--surface-2); padding: 4px 8px; border-radius: 6px; border: 1px solid var(--hairline);">${escapeHtml(displayKey)}</code>
                <button type="button" class="btn-icon" onclick="copyTableKey('${escapeHtml(rawKey)}')" title="Copy API Key" aria-label="Copy API Key">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                </button>
              </div>
            </td>
            <td data-label="Usage (Monthly)">${usageHtml}</td>
            <td data-label="Created"><span style="font-size: 12px;">${new Date(k.createdAt).toLocaleDateString()}</span></td>
            <td data-label="Last Used"><span style="font-size: 12px; color: var(--body-muted);">${k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : escapeHtml(t('ak_never'))}</span></td>
            <td data-label="Status">${statusBadge}</td>
            <td data-label="Action">${actionBtn}</td>
          `;
    tbody.appendChild(tr);
  });
}

function copyTableKey(rawKey) {
  if (!rawKey) return;
  navigator.clipboard.writeText(rawKey);
  if (rawKey.includes('...')) {
    showSnackbar({
      type: 'warning',
      title: 'Legacy Key',
      message: 'This older key only has the prefix saved. Please generate a new key to copy in full.'
    });
  } else {
    showSnackbar({
      type: 'success',
      title: 'Full API Key Copied!',
      message: 'Full API key copied to clipboard.'
    });
  }
}

function copySnippetCode(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const text = el.textContent || el.innerText;
  navigator.clipboard.writeText(text);
  showSnackbar({
    type: 'success',
    title: 'Copied to Clipboard!',
    message: 'Code snippet copied successfully.'
  });
}

async function promptCreateApiKey() {
  const { value: keyName } = await Swal.fire({
    title: 'Generate New API Key',
    input: 'text',
    inputLabel: 'API Key Name / Description',
    inputValue: '',
    inputPlaceholder: 'e.g. CI/CD Pipeline, Staging Automation',
    showCancelButton: true,
    confirmButtonText: 'Generate Key',
    confirmButtonColor: '#005bbf',
    inputValidator: (value) => {
      if (!value || !value.trim()) {
        return 'Please enter a name for this API key';
      }
      const isDuplicate = (allUserApiKeys || []).some(k => k.name.trim().toLowerCase() === value.trim().toLowerCase());
      if (isDuplicate) {
        return `An API key named "${value.trim()}" already exists. Please choose a unique name.`;
      }
    }
  });

  if (!keyName) return;

  try {
    const res = await fetch('/api/v1/api-keys', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name: keyName.trim() })
    });
    const data = await res.json();
    if (data.success && data.data) {
      // Cache full key for current user session
      localStorage.setItem('tester_apikey_' + data.data.id, data.data.rawKey);
      localStorage.setItem('tester_apikey_prefix_' + data.data.keyPrefix, data.data.rawKey);

      const banner = document.getElementById('newKeyBanner');
      const input = document.getElementById('newKeyInput');
      if (banner && input) {
        input.value = data.data.rawKey;
        banner.style.display = 'block';
      }
      apiKeysDirty = true;
      await loadUserApiKeys({ force: true });
      showSnackbar({ type: 'success', title: 'API Key Created', message: 'New API key generated successfully.' });
    } else {
      showSnackbar({ type: 'error', title: 'Generation Failed', message: data.error });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: err.message });
  }
}

function copyNewApiKey() {
  const input = document.getElementById('newKeyInput');
  if (!input || !input.value) return;
  navigator.clipboard.writeText(input.value);
  showSnackbar({
    type: 'success',
    title: 'Copied to Clipboard!',
    message: 'API key copied successfully.'
  });
}

async function handleRevokeApiKey(id) {
  const result = await Swal.fire({
    title: 'Revoke API Key?',
    text: 'Any automation script or integration using this key will immediately stop working.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: 'Yes, Revoke Key'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch(`/api/v1/api-keys/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (data.success) {
      showSnackbar({ type: 'success', title: 'Revoked', message: 'API Key has been revoked.' });
      apiKeysDirty = true;
      await loadUserApiKeys({ force: true });
    } else {
      showSnackbar({ type: 'error', title: 'Failed', message: data.error });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: err.message });
  }
}

async function handleDeleteApiKey(id) {
  const result = await Swal.fire({
    title: 'Delete Record?',
    text: 'Permanently remove this revoked key record?',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: 'Delete'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch(`/api/v1/api-keys/${id}/delete`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (data.success) {
      showSnackbar({ type: 'success', title: 'Deleted', message: 'API Key record deleted.' });
      apiKeysDirty = true;
      await loadUserApiKeys({ force: true });
    } else {
      showSnackbar({ type: 'error', title: 'Failed', message: data.error });
    }
  } catch (err) {
    showSnackbar({ type: 'error', title: 'Error', message: err.message });
  }
}

// --- INTERACTIVE STEP RECORDER LOGIC ---
let recordedStepsBuffer = [];

async function fetchScopedMediaToken() {
  try {
    const res = await fetch('/api/v1/auth/media-token', {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (data && data.success && data.token) return data.token;
  } catch { /* fall through */ }
  return '';
}

async function openRecorderModal() {
  const targetUrlInput = document.getElementById('targetUrl');
  const targetUrl = targetUrlInput ? targetUrlInput.value.trim() : '';

  if (!targetUrl) {
    showSnackbar({
      type: 'warning',
      title: 'Target URL Required',
      message: 'Please enter a Target Web Application URL before starting the recorder.'
    });
    if (targetUrlInput) targetUrlInput.focus();
    return;
  }

  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    showSnackbar({
      type: 'warning',
      title: 'Invalid URL Format',
      message: 'Please enter a valid HTTP or HTTPS URL (e.g. https://example.com).'
    });
    return;
  }

  recordedStepsBuffer = [];
  updateRecorderStatsUI();

  const latestEl = document.getElementById('recorderLatestStepText');
  if (latestEl) {
    latestEl.textContent = t('rec_ready');
  }

  const mediaToken = await fetchScopedMediaToken();
  if (!mediaToken) {
    showSnackbar({
      type: 'error',
      title: 'Session Required',
      message: 'Unable to obtain a recorder session token. Please sign in again.'
    });
    return;
  }
  const proxyUrl = `/api/v1/recorder/proxy?url=${encodeURIComponent(targetUrl)}&token=${encodeURIComponent(mediaToken)}`;
  const iframe = document.getElementById('recorderIframe');
  if (iframe) {
    iframe.src = proxyUrl;
  }

  const modal = document.getElementById('recorderModal');
  openAccessibleModal(modal);
}

function closeRecorderModal() {
  closeAccessibleModal(document.getElementById('recorderModal'));
  const iframe = document.getElementById('recorderIframe');
  if (iframe) {
    iframe.src = 'about:blank';
  }
}

function clearRecordedSteps() {
  recordedStepsBuffer = [];
  updateRecorderStatsUI();
  const latestEl = document.getElementById('recorderLatestStepText');
  if (latestEl) {
    latestEl.textContent = t('rec_cleared');
  }
}

function updateRecorderStatsUI() {
  const countEl = document.getElementById('recorderLiveStepCount');
  const countText = recordedStepsBuffer.length === 1
    ? t('rec_count_one')
    : t('rec_count_many', { n: recordedStepsBuffer.length });
  if (countEl) countEl.textContent = countText;
}

function applyRecordedSteps() {
  if (recordedStepsBuffer.length === 0) {
    showSnackbar({
      type: 'warning',
      title: 'No Steps Recorded',
      message: 'No actions have been captured yet. Interact with the target page first.'
    });
    return;
  }

  const startingIndex = steps.length;
  recordedStepsBuffer.forEach((recStep, idx) => {
    steps.push({
      step: startingIndex + idx + 1,
      action: recStep.action,
      targetLabel: recStep.targetLabel,
      value: recStep.value || '',
      description: recStep.description || `${recStep.action.toUpperCase()} on ${recStep.targetLabel}`
    });
  });

  renderSteps();
  closeRecorderModal();

  showSnackbar({
    type: 'success',
    title: 'Steps Applied',
    message: `Successfully added ${recordedStepsBuffer.length} recorded step(s) to Execution Steps.`
  });
}

function handleIncomingRecordedStep(payload) {
  if (!payload || !payload.action) return;

  // De-duplicate by stepId (AC-09.01): the agent emits each action over several
  // channels at once (postMessage + BroadcastChannel both reach this same-origin
  // window), so without this a single click would be buffered twice. Mirrors the
  // unit-tested reducer in src/server/services/recorder-dedupe.ts — keep in sync.
  if (payload.stepId !== undefined && recordedStepsBuffer.some(s => s.stepId === payload.stepId)) {
    return;
  }

  // If the last step was a fill action on the same targetLabel, update its value
  // (a debounced input can emit several fills for one field).
  const lastStep = recordedStepsBuffer[recordedStepsBuffer.length - 1];
  if (lastStep && lastStep.action === 'fill' && payload.action === 'fill' && lastStep.targetLabel === payload.targetLabel) {
    lastStep.stepId = payload.stepId !== undefined ? payload.stepId : lastStep.stepId;
    lastStep.value = payload.value || '';
    lastStep.description = payload.description || `Type ${lastStep.value} into ${lastStep.targetLabel}`;
  } else {
    const newStep = {
      step: recordedStepsBuffer.length + 1,
      stepId: payload.stepId,
      action: payload.action,
      targetLabel: payload.targetLabel || 'Element',
      value: payload.value || '',
      description: payload.description || `${payload.action.toUpperCase()} on ${payload.targetLabel}`
    };
    recordedStepsBuffer.push(newStep);
  }

  updateRecorderStatsUI();

  const latestEl = document.getElementById('recorderLatestStepText');
  const currentLast = recordedStepsBuffer[recordedStepsBuffer.length - 1];
  if (latestEl && currentLast) {
    latestEl.textContent = `Captured: ${currentLast.description}`;
  }
}

// Global window exports for HTML event handlers
window.openRecorderModal = openRecorderModal;
window.closeRecorderModal = closeRecorderModal;
window.clearRecordedSteps = clearRecordedSteps;
window.applyRecordedSteps = applyRecordedSteps;

// Global listener for postMessage events from the injected recorder-agent.js
window.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;

  if (event.data.type === 'TESTER_LAB_RECORD_STEP') {
    handleIncomingRecordedStep(event.data.payload);
  }
});

// Cross-tab BroadcastChannel listener
if (typeof BroadcastChannel !== 'undefined') {
  try {
    const bc = new BroadcastChannel('tester_lab_recorder_channel');
    bc.onmessage = (event) => {
      if (event.data && event.data.type === 'TESTER_LAB_RECORD_STEP') {
        handleIncomingRecordedStep(event.data.payload);
      }
    };
  } catch { }
}

// --- THEME SWITCHER LOGIC ---
function initTheme() {
  const savedTheme = localStorage.getItem('tester_lab_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcons(savedTheme);
}

window.toggleTheme = function () {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', current);
  localStorage.setItem('tester_lab_theme', current);
  updateThemeIcons(current);
};

function updateThemeIcons(theme) {
  const sunIcons = document.querySelectorAll('.theme-icon-sun');
  const moonIcons = document.querySelectorAll('.theme-icon-moon');
  sunIcons.forEach(el => el.style.display = theme === 'dark' ? 'block' : 'none');
  moonIcons.forEach(el => el.style.display = theme === 'dark' ? 'none' : 'block');
}

// --- LANGUAGE SWITCHER & DEEP-LINK AUTH STATE ---
const APP_I18N = {
  en: {
    back_home: '← Back to Home',
    login_welcome: 'Welcome',
    login_subtitle: 'Sign in to Tester Lab',
    label_username: 'USERNAME',
    label_email: 'EMAIL ADDRESS',
    label_password: 'PASSWORD',
    ph_username: 'Enter your username',
    ph_password: 'Enter password',
    ph_reg_username: 'Choose a username',
    ph_reg_password: 'Minimum 6 characters',
    btn_signin: 'Sign In',
    forgot_password: 'Forgot password?',
    no_account: "Don't have an account yet?",
    btn_req_access: 'Request Account Access',
    reg_note: 'Note: New registrations require Administrator approval before accessing the platform.',
    btn_submit_req: 'Submit Request',
    have_account: 'Already have an approved account?',
    btn_back_signin: 'Back to Sign In',
    top_banner_text: 'NON-LLM HEURISTIC AUTOMATED PLAYWRIGHT TEST GENERATOR',
    brand_subtitle: 'Automated Test Generator & Heuristic Engine',
    admin_console: 'Admin Console',
    btn_signout: 'Sign Out',
    btn_feedback: 'Feedback',
    badge_engine: '{fw} Engine',
    nav_builder: 'Scenario Builder',
    nav_history: 'Flow History',
    nav_apikeys: 'API Keys',
    builder_title: 'Scenario Builder',
    btn_import_file: 'Import File',
    btn_load_sample: 'Load Sample Flow',
    lbl_project: 'Project',
    opt_select_project_first: 'Select a project first...',
    opt_loading_suites: 'Loading suites...',
    opt_failed_suites: 'Failed to load suites',
    opt_no_suites: 'No suites yet - click + New Suite',
    opt_select_suite: 'Select a suite...',
    btn_new_project: '+ New Project',
    help_project: 'Project that groups your test suites.',
    lbl_suite: 'Test Suite',
    btn_new_suite: '+ New Suite',
    help_suite: 'Suite packaging related scenarios together.',
    lbl_scenario_name: 'Scenario Name',
    ph_scenario_name: 'e.g. User Login Flow',
    lbl_target_framework: 'Target Framework',
    lbl_target_url: 'Target Web Application URL',
    lbl_language_syntax: 'Language / Syntax Format',
    exec_steps_title: 'Execution Steps',
    step_count_one: '1 STEP',
    step_count_many: '{n} STEPS',
    btn_record_steps: 'Record Steps',
    btn_add_step: '+ Add Step',
    lbl_dry_run: 'Run Headless Dry-Run Verification',
    btn_generate: 'Generate Script',
    btn_generating: 'Generating Script...',
    step_word: 'Step',
    step_action_fill: 'Fill Input',
    step_action_click: 'Click Element',
    step_action_select: 'Select Option',
    step_action_upload: 'Upload File',
    step_action_check: 'Check',
    step_action_uncheck: 'Uncheck',
    step_action_assert_url: 'Assert URL',
    step_action_assert_text: 'Assert Text',
    step_action_assert_visible: 'Assert Visible',
    step_action_assert_value: 'Assert Value',
    step_action_wait: 'Wait Delay',
    step_drag_title: 'Drag and drop to reorder step',
    step_move_up: 'Move Up',
    step_move_down: 'Move Down',
    step_remove: 'Remove',
    step_target_lbl: 'Target Element Label / ID',
    step_target_ph: 'e.g. Email / Username',
    step_target_upload_ph: 'e.g. Upload KTP / Document',
    step_val_url: 'Expected URL Path',
    step_val_text: 'Expected Text',
    step_val_contains: 'Expected Value (contains)',
    step_val_delay: 'Delay (ms)',
    step_val_file: 'File Path to Attach',
    step_val_input: 'Input Value',
    step_val_ph_contains: 'e.g. 800.000',
    step_val_ph_file: 'e.g. fixtures/ktp.pdf',
    step_val_ph_default: 'e.g. user@example.com',
    step_within_lbl: 'Within Row (Optional)',
    step_within_ph: 'e.g. a unique cell text like an ID, to target the button inside that row',
    step_within_help: 'Scope this click to the row or card that contains this unique text. Leave empty to click anywhere on the page.',
    step_desc_lbl: 'Description (Optional)',
    step_desc_ph: 'Description of step action...',
    output_spec_title: 'Output Spec & Matching',
    output_empty_lead: 'Configure your scenario and run generation to preview matched selectors, confidence scores, and Playwright output.',
    output_guide_1: 'Choose a <strong>Project</strong> and <strong>Test Suite</strong> in Scenario Builder.',
    output_guide_2: 'Add steps manually, import a scenario file, or click <strong>Record Steps</strong>.',
    output_guide_3: 'Click <strong>Generate Script</strong> to inspect locator scores and runnable test code.',
    matching_strategy_lbl: 'Matching Strategy & Scores:',
    btn_collapse: 'Collapse',
    btn_expand: 'Expand',
    th_step: 'Step',
    th_action: 'Action',
    th_matched_selector: 'Matched Selector',
    th_score: 'Score',
    gen_code_fmt: 'Generated {fw} Code',
    code_format_opt: 'Code (.{ext})',
    console_spec_fmt: '{fw} Code Spec',
    btn_copy: 'Copy',
    btn_download: 'Download',
    code_edit_hint: '<span class="code-edit-dot"></span> Editable: update values or URLs directly here, then click <strong>Run Script Now</strong> without regenerating.',
    chip_processing: 'Processing...',
    chip_gen_failed: 'Generation Failed',
    chip_dryrun_pass: 'Dry-Run Passed',
    chip_dryrun_fail: 'Dry-Run Failed',
    chip_script_gen: 'Script Generated',
    chip_conn_error: 'Connection Error',
    chip_spec_loaded: 'Spec File Loaded',
    chip_katalon_loaded: 'Katalon File Loaded',
    chip_loaded_history: 'Loaded from History',
    terminal_card_title: 'Built-in Terminal Console',
    opt_headless: 'Headless Mode',
    opt_headed: 'Headed Mode (Visual Browser)',
    btn_run_now: 'Run Script Now',
    terminal_output_title: 'CLI Terminal Output',
    term_title_rejected: 'CLI Terminal Output [Execution Rejected]',
    term_title_running: 'CLI Terminal Output [Running {mode}...]',
    terminal_ready: "// Terminal ready. Click 'Run Script Now' to execute the generated Playwright test script directly in the terminal...",
    terminal_non_pw: '// [INFO]: Only Playwright scripts are executed on the server.\n// {fw} script (.{ext}) can be downloaded to run independently in your {fw} environment.',
    video_player_label: 'Visual Browser Execution Recording Video:',
    video_tab_label: 'Tab {n} recording',
    hist_card_title: 'My Flow History',
    ph_search_history: 'Search history...',
    btn_refresh: 'Refresh',
    loading_projects_tree: 'Loading projects & suites...',
    bulk_count: '{n} selected',
    bulk_delete: 'Delete selected',
    bulk_clear: 'Clear selection',
    th_datetime: 'Date & Time',
    th_scenario_name: 'Scenario Name',
    th_target_url: 'Target URL',
    th_status: 'Status',
    th_action: 'Action',
    loading_history: 'Loading history...',
    no_flow_history: 'No flow history found.',
    failed_load_history: 'Failed to load history',
    pagination_zero: 'Showing 0 to 0 of 0 entries',
    pagination_range: 'Showing {start} to {end} of {total} entries',
    btn_previous: 'Previous',
    btn_next: 'Next',
    tree_all_scenarios: 'All Scenarios',
    tree_scenarios_count: '{n} scenarios',
    tree_no_suites: 'No test suites yet in this project.',
    tree_create_suite: 'Create a suite',
    tree_btn_add_suite: '+ Suite',
    tree_btn_rename: 'Rename',
    tree_btn_delete: 'Delete',
    tree_btn_run: 'Run',
    tree_btn_run_history: 'Run History',
    tree_no_scenarios: 'No scenarios in this suite yet.',
    tree_unassigned_suite: 'Unassigned to Suite',
    tree_legacy_uncat: 'Legacy Uncategorized',
    tree_move_to: 'Move to...',
    tree_unassigned_in: 'Unassigned in {name}',
    tree_uncat_no_proj: 'Uncategorized (No Project)',
    tree_uncategorized: 'Uncategorized',
    tree_drag_hint: 'Drag to reorder',
    btn_view: 'View',
    btn_delete: 'Delete',
    btn_revoke: 'Revoke',
    ak_title: 'Developer API Keys',
    ak_subtitle: 'Manage programmatic API keys to integrate Tester Lab into CI/CD pipelines, CLI, or automation workflows.',
    btn_gen_key: '+ Generate New Key',
    ak_new_banner_title: 'New API Key Generated',
    ak_new_banner_desc: 'Please copy this key now. For your security, you will not be able to view it again.',
    th_key_name: 'Key Name',
    th_key_token: 'API Key Token',
    th_usage_monthly: 'Usage (Monthly)',
    th_created: 'Created',
    th_last_used: 'Last Used',
    loading_api_keys: 'Loading API keys...',
    empty_api_keys: 'No API keys generated yet. Click "+ Generate New Key" above.',
    failed_api_keys: 'Failed to load API keys: {err}',
    ak_never: 'Never',
    ak_total: 'total',
    ak_active: 'ACTIVE',
    ak_revoked: 'REVOKED',
    ak_gen: 'gen',
    ak_pass: 'pass',
    ak_fail: 'fail',
    guide_title: 'Quick Integration Guide',
    guide_subtitle: 'Pass your API key in the <code>X-API-Key</code> or <code>Authorization: Bearer &lt;key&gt;</code> header.',
    guide_snip_gen: 'Generate Playwright Test Script (POST /api/v1/generate-script)',
    guide_snip_run: 'Execute Test Script on Server (POST /api/v1/run-test)',
    modal_fb_title: 'Submit Feedback',
    modal_fb_type: 'Feedback Type',
    fb_opt_functional: 'Functional (Bug / Logic Error)',
    fb_opt_defect: 'Defect (Crash / Error Page)',
    fb_opt_cosmetic: 'Cosmetic (UI / Design Issue)',
    modal_fb_details: 'Information Details',
    ph_fb_details: 'Describe the issue or suggestion...',
    modal_fb_attach: 'Attach File (Optional)',
    modal_fb_formats: 'Accepted formats: .png, .jpg, .jpeg, .bmp. Max size: 5MB',
    btn_cancel: 'Cancel',
    btn_submit: 'Submit',
    modal_rec_title: 'Interactive Step Recorder',
    modal_rec_active: 'Recording Active',
    rec_count_one: '1 step recorded',
    rec_count_many: '{n} steps recorded',
    btn_apply_steps: 'Apply Recorded Steps',
    rec_ready: 'Ready. Interact with the target page below to capture test steps automatically.',
    rec_cleared: 'Cleared. Interact with the target page below to capture test steps automatically.',
    btn_clear: 'Clear',
    modal_proj_title: 'New Project',
    lbl_proj_name: 'Project Name',
    ph_proj_name: 'e.g. Core Banking System',
    lbl_desc_opt: 'Description (optional)',
    ph_proj_desc: 'Short description of this project',
    btn_create_proj: 'Create Project',
    modal_suite_title: 'New Test Suite',
    lbl_suite_name: 'Suite Name',
    ph_suite_name: 'e.g. User Authentication & Security',
    ph_suite_desc: 'Short description of this suite',
    btn_create_suite: 'Create Suite',
    modal_hist_title: 'Flow History Details',
    modal_hist_video: 'Execution Recording',
    hist_lbl_suite: 'Test Suite:',
    hist_lbl_url: 'Target URL:',
    hist_lbl_date: 'Date:',
    hist_lbl_status: 'Status:',
    btn_load_builder: 'Load to Builder',
    hist_gen_code: 'Generated Code',
    btn_edit: 'Edit',
    btn_save: 'Save',
    hist_edit_hint: 'Editing script. Save overwrites this scenario and resets its status to GENERATED so Run Suite uses the new version.',
    hist_steps_lbl: 'Resolved Steps & Matching Scores',
    hist_no_code: 'No code generated',
    hist_no_steps: 'No steps recorded',
    lbl_tc_id_opt: 'Test Case ID (optional)',
    ph_tc_id: 'e.g. TC-001',
    lbl_story_opt: 'User Story (optional)',
    btn_new_story: '+ New Story',
    btn_new_ac: '+ New AC',
    opt_select_suite_first: 'Select a suite first...',
    opt_all_stories: 'All User Stories (Optional)',
    opt_no_story_in_suite: 'None (Add via + New Story)',
    lbl_ac_opt: 'Acceptance Criteria (optional)',
    opt_no_ac: 'None (No Acceptance Criteria)',
    opt_no_ac_in_suite: 'None (Add User Story / AC via + buttons)',
    opt_no_ac_in_story: 'None (No AC in this Story yet)',
    warn_select_story_first: 'Please select or create a User Story first.',
    ac_claimed_by: 'Used by: {name}',
    snack_ac_prefilled: 'Project, Suite, and Acceptance Criteria have been preselected.',
    snack_suite_prefilled: 'Project and Test Suite have been preselected.',
    hist_hierarchy_guide: 'Hierarchy: Project > Test Suite > User Story (optional) > Acceptance Criteria (optional) > Scenario',
    hist_mode_explorer: 'Hierarchy Explorer',
    hist_mode_table: 'Execution Log',
    hist_status_all: 'All Statuses',
    hist_clear_scope: 'Clear filter',
    hist_back_list: 'Back to List',
    hist_node_all: 'ALL',
    hist_node_project: 'PROJECT',
    hist_node_suite: 'SUITE',
    hist_search_results: 'Search Results',
    hist_search_count: '{n} matching scenario record(s)',
    hist_clear_search: 'Clear search',
    hist_empty_projects: 'No projects yet. Create a Project to organize suites, optional User Stories, and Acceptance Criteria.',
    hist_suites_count: '{n} suite(s)',
    hist_open_detail: 'Open',
    hist_unique_scenarios: '{u} unique scenarios ({total} records)',
    hist_suite_legacy_note: 'This suite does not use User Stories yet. All scenarios below run in order when you click Run Suite. Click + User Story anytime if you want BA traceability.',
    hist_add_scenario_btn: '+ Add Scenario',
    hist_unlinked_note: 'Scenarios not linked to any Acceptance Criteria. They still run during Run Suite and can be linked via Edit TC / AC.',
    hist_overview_title: 'All Projects & Traceability Overview',
    hist_overview_desc: 'Select a Project or Suite on the left to manage User Stories, Acceptance Criteria, and Scenarios, or jump straight from the cards below.',
    tree_btn_add_story: '+ User Story',
    tree_btn_add_ac: '+ AC',
    tree_btn_add_scenario: '+ Scenario',
    tree_no_criteria: 'No acceptance criteria in this story yet.',
    tree_no_scenario_ac: 'No scenario yet',
    tree_unlinked_group: 'Without AC ({n})',
    modal_story_title: 'New User Story',
    modal_story_edit_title: 'Edit User Story',
    lbl_story_code_opt: 'Story Code (optional)',
    ph_story_code: 'e.g. US-01',
    lbl_story_title: 'Story Title',
    ph_story_title: 'e.g. User Authentication',
    lbl_story_narrative_opt: 'Narrative / Notes (optional)',
    ph_story_narrative: 'As a ..., I want ..., so that ...',
    snack_story_saved: 'User Story saved.',
    confirm_delete_story_title: 'Delete User Story?',
    confirm_delete_story_text: 'All Acceptance Criteria inside it will be deleted. Linked scenarios remain in the suite without AC.',
    snack_story_deleted: 'User Story deleted.',
    modal_ac_title: 'New Acceptance Criteria',
    modal_ac_edit_title: 'Edit Acceptance Criteria',
    lbl_user_story: 'User Story',
    lbl_ac_code_opt: 'AC Code (optional)',
    ph_ac_code: 'e.g. AC-01.01',
    lbl_ac_desc: 'Acceptance Criteria Description',
    ph_ac_desc: 'Given ..., When ..., Then ...',
    snack_ac_saved: 'Acceptance Criteria saved.',
    confirm_delete_ac_title: 'Delete Acceptance Criteria?',
    confirm_delete_ac_text: 'Any linked scenario will remain in the suite without AC.',
    snack_ac_deleted: 'Acceptance Criteria deleted.',
    hist_lbl_trace: 'Traceability:',
    hist_trace_none: 'No Test Case ID or AC linked yet',
    btn_edit_trace: 'Edit TC / AC',
    modal_trace_title: 'Edit Scenario Traceability',
    hint_trace_no_stories: 'This suite has no User Story / AC yet. Add one from the Suite row in History.',
    hint_trace_need_suite: 'Assign this scenario to a suite first to link an Acceptance Criteria.',
    snack_trace_saved: 'Scenario traceability updated.',
    run_status_waiting: 'waiting',
    run_status_running: 'running...',
    run_preparing: 'Preparing {n} scenarios...',
    run_executing: 'Running {i} of {total}: {name}',
    run_suite_ran_count: '{n} scenarios run sequentially',
    run_no_scenarios: 'No scenarios to run.',
    run_view_failure: 'View failure details',
    run_shot_fail: 'Failure snapshot',
    run_shot_pass: 'Result snapshot (matched element highlighted)',
    run_view_steps: 'View step details ({ok}/{total})',
    run_view_report: 'View Report',
    run_unlinked_title: 'Without AC',
    btn_close: 'Close',
    foot_built_by: 'Built by'
  },
  id: {
    back_home: '← Kembali ke Beranda',
    login_welcome: 'Selamat Datang',
    login_subtitle: 'Masuk ke Tester Lab',
    label_username: 'USERNAME',
    label_email: 'ALAMAT EMAIL',
    label_password: 'PASSWORD',
    ph_username: 'Masukkan username Anda',
    ph_password: 'Masukkan password',
    ph_reg_username: 'Pilih username',
    ph_reg_password: 'Minimal 6 karakter',
    btn_signin: 'Masuk',
    forgot_password: 'Lupa password?',
    no_account: 'Belum punya akun?',
    btn_req_access: 'Ajukan Akses Akun',
    reg_note: 'Catatan: Pendaftaran baru memerlukan persetujuan Administrator sebelum dapat mengakses platform.',
    btn_submit_req: 'Kirim Permintaan',
    have_account: 'Sudah punya akun yang disetujui?',
    btn_back_signin: 'Kembali ke Masuk',
    top_banner_text: 'GENERATOR TEST OTOMATIS PLAYWRIGHT HEURISTIK NON-LLM',
    brand_subtitle: 'Generator Test Otomatis & Mesin Heuristik',
    admin_console: 'Konsol Admin',
    btn_signout: 'Keluar',
    btn_feedback: 'Masukan',
    badge_engine: 'Mesin {fw}',
    nav_builder: 'Penyusun Skenario',
    nav_history: 'Riwayat Flow',
    nav_apikeys: 'API Keys',
    builder_title: 'Penyusun Skenario',
    btn_import_file: 'Impor File',
    btn_load_sample: 'Muat Contoh Alur',
    lbl_project: 'Proyek',
    opt_select_project_first: 'Pilih proyek dulu...',
    opt_loading_suites: 'Memuat suite...',
    opt_failed_suites: 'Gagal memuat suite',
    opt_no_suites: 'Belum ada suite - klik + Suite Baru',
    opt_select_suite: 'Pilih suite...',
    btn_new_project: '+ Proyek Baru',
    help_project: 'Proyek untuk mengelompokkan test suite Anda.',
    lbl_suite: 'Test Suite',
    btn_new_suite: '+ Suite Baru',
    help_suite: 'Suite untuk mengelompokkan skenario terkait.',
    lbl_scenario_name: 'Nama Skenario',
    ph_scenario_name: 'cth. Alur Login Pengguna',
    lbl_target_framework: 'Framework Target',
    lbl_target_url: 'URL Aplikasi Web Target',
    lbl_language_syntax: 'Bahasa / Format Sintaks',
    exec_steps_title: 'Langkah Eksekusi',
    step_count_one: '1 LANGKAH',
    step_count_many: '{n} LANGKAH',
    btn_record_steps: 'Rekam Langkah',
    btn_add_step: '+ Tambah Langkah',
    lbl_dry_run: 'Jalankan Verifikasi Dry-Run Headless',
    btn_generate: 'Buat Skrip',
    btn_generating: 'Membuat Skrip...',
    step_word: 'Langkah',
    step_action_fill: 'Isi Input',
    step_action_click: 'Klik Elemen',
    step_action_select: 'Pilih Opsi',
    step_action_upload: 'Unggah File',
    step_action_check: 'Centang',
    step_action_uncheck: 'Batal Centang',
    step_action_assert_url: 'Pastikan URL',
    step_action_assert_text: 'Pastikan Teks',
    step_action_assert_visible: 'Pastikan Terlihat',
    step_action_assert_value: 'Pastikan Nilai',
    step_action_wait: 'Tunggu Jeda',
    step_drag_title: 'Seret untuk mengurutkan posisi langkah',
    step_move_up: 'Naik',
    step_move_down: 'Turun',
    step_remove: 'Hapus',
    step_target_lbl: 'Label / ID Elemen Target',
    step_target_ph: 'cth. Email / Username',
    step_target_upload_ph: 'cth. Unggah KTP / Dokumen',
    step_val_url: 'Path URL yang Diharapkan',
    step_val_text: 'Teks yang Diharapkan',
    step_val_contains: 'Nilai yang Diharapkan (memuat)',
    step_val_delay: 'Jeda (ms)',
    step_val_file: 'Path File Lampiran',
    step_val_input: 'Nilai Input',
    step_val_ph_contains: 'cth. 800.000',
    step_val_ph_file: 'cth. fixtures/ktp.pdf',
    step_val_ph_default: 'cth. user@example.com',
    step_within_lbl: 'Dalam Baris (Opsional)',
    step_within_ph: 'cth. teks sel unik seperti ID untuk menarget tombol di baris itu',
    step_within_help: 'Batasi klik ke baris atau kartu yang memuat teks unik ini. Kosongkan untuk klik di mana saja pada halaman.',
    step_desc_lbl: 'Deskripsi (Opsional)',
    step_desc_ph: 'Deskripsi tindakan langkah...',
    output_spec_title: 'Spesifikasi Output & Pencocokan',
    output_empty_lead: 'Lengkapi konfigurasi skenario lalu buat skrip untuk melihat selector cocok, skor keyakinan, dan output Playwright.',
    output_guide_1: 'Pilih <strong>Proyek</strong> dan <strong>Test Suite</strong> di Penyusun Skenario.',
    output_guide_2: 'Tambahkan langkah manual, impor file skenario, atau klik <strong>Rekam Langkah</strong>.',
    output_guide_3: 'Klik <strong>Buat Skrip</strong> untuk memeriksa skor locator dan kode test siap jalan.',
    matching_strategy_lbl: 'Strategi Pencocokan & Skor:',
    btn_collapse: 'Tutup',
    btn_expand: 'Buka',
    th_step: 'Langkah',
    th_action: 'Aksi',
    th_matched_selector: 'Selektor Cocok',
    th_score: 'Skor',
    gen_code_fmt: 'Kode {fw} Dihasilkan',
    code_format_opt: 'Kode (.{ext})',
    console_spec_fmt: 'Spesifikasi Kode {fw}',
    btn_copy: 'Salin',
    btn_download: 'Unduh',
    code_edit_hint: '<span class="code-edit-dot"></span> Dapat diedit: ubah nilai atau URL langsung di sini, lalu klik <strong>Jalankan Skrip</strong> tanpa buat ulang.',
    chip_processing: 'Memproses...',
    chip_gen_failed: 'Gagal Membuat Skrip',
    chip_dryrun_pass: 'Dry-Run Lulus',
    chip_dryrun_fail: 'Dry-Run Gagal',
    chip_script_gen: 'Skrip Dibuat',
    chip_conn_error: 'Koneksi Bermasalah',
    chip_spec_loaded: 'File Spec Dimuat',
    chip_katalon_loaded: 'File Katalon Dimuat',
    chip_loaded_history: 'Dimuat dari Riwayat',
    terminal_card_title: 'Konsol Terminal Bawaan',
    opt_headless: 'Mode Headless',
    opt_headed: 'Mode Headed (Browser Visual)',
    btn_run_now: 'Jalankan Skrip',
    terminal_output_title: 'Output Terminal CLI',
    term_title_rejected: 'Output Terminal CLI [Eksekusi Ditolak]',
    term_title_running: 'Output Terminal CLI [Menjalankan {mode}...]',
    terminal_ready: "// Terminal siap. Klik 'Jalankan Skrip' untuk mengeksekusi skrip test Playwright langsung di terminal...",
    terminal_non_pw: '// [INFO]: Hanya skrip Playwright yang dieksekusi di server.\n// Skrip {fw} (.{ext}) dapat diunduh untuk dijalankan mandiri di environment {fw} Anda.',
    video_player_label: 'Video Rekaman Eksekusi Browser Visual:',
    video_tab_label: 'Rekaman tab {n}',
    hist_card_title: 'Riwayat Flow Saya',
    ph_search_history: 'Cari riwayat...',
    btn_refresh: 'Muat Ulang',
    loading_projects_tree: 'Memuat proyek & suite...',
    bulk_count: '{n} dipilih',
    bulk_delete: 'Hapus terpilih',
    bulk_clear: 'Batalkan pilihan',
    th_datetime: 'Tanggal & Waktu',
    th_scenario_name: 'Nama Skenario',
    th_target_url: 'URL Target',
    th_status: 'Status',
    th_action: 'Aksi',
    loading_history: 'Memuat riwayat...',
    no_flow_history: 'Belum ada riwayat flow.',
    failed_load_history: 'Gagal memuat riwayat',
    pagination_zero: 'Menampilkan 0 sampai 0 dari 0 entri',
    pagination_range: 'Menampilkan {start} sampai {end} dari {total} entri',
    btn_previous: 'Sebelumnya',
    btn_next: 'Berikutnya',
    tree_all_scenarios: 'Semua Skenario',
    tree_scenarios_count: '{n} skenario',
    tree_no_suites: 'Belum ada test suite di proyek ini.',
    tree_create_suite: 'Buat suite',
    tree_btn_add_suite: '+ Suite',
    tree_btn_rename: 'Ubah Nama',
    tree_btn_delete: 'Hapus',
    tree_btn_run: 'Jalankan',
    tree_btn_run_history: 'Riwayat Run',
    tree_no_scenarios: 'Belum ada skenario di suite ini.',
    tree_unassigned_suite: 'Belum Masuk Suite',
    tree_legacy_uncat: 'Tanpa Proyek',
    tree_move_to: 'Pindahkan ke...',
    tree_unassigned_in: 'Belum masuk suite di {name}',
    tree_uncat_no_proj: 'Tanpa Kategori (Tanpa Proyek)',
    tree_uncategorized: 'Tanpa Kategori',
    tree_drag_hint: 'Seret untuk mengurutkan',
    btn_view: 'Lihat',
    btn_delete: 'Hapus',
    btn_revoke: 'Cabut',
    ak_title: 'API Key Developer',
    ak_subtitle: 'Kelola API key terprogram untuk mengintegrasikan Tester Lab ke pipeline CI/CD, CLI, atau alur otomasi.',
    btn_gen_key: '+ Buat Key Baru',
    ak_new_banner_title: 'API Key Baru Berhasil Dibuat',
    ak_new_banner_desc: 'Harap salin key ini sekarang. Demi keamanan, Anda tidak akan dapat melihatnya lagi.',
    th_key_name: 'Nama Key',
    th_key_token: 'Token API Key',
    th_usage_monthly: 'Pemakaian (Bulanan)',
    th_created: 'Dibuat',
    th_last_used: 'Terakhir Dipakai',
    loading_api_keys: 'Memuat API key...',
    empty_api_keys: 'Belum ada API key yang dibuat. Klik "+ Buat Key Baru" di atas.',
    failed_api_keys: 'Gagal memuat API key: {err}',
    ak_never: 'Belum pernah',
    ak_total: 'total',
    ak_active: 'AKTIF',
    ak_revoked: 'DICABUT',
    ak_gen: 'buat',
    ak_pass: 'lulus',
    ak_fail: 'gagal',
    guide_title: 'Panduan Integrasi Cepat',
    guide_subtitle: 'Kirim API key Anda di header <code>X-API-Key</code> atau <code>Authorization: Bearer &lt;key&gt;</code>.',
    guide_snip_gen: 'Generate Skrip Test Playwright (POST /api/v1/generate-script)',
    guide_snip_run: 'Jalankan Skrip Test di Server (POST /api/v1/run-test)',
    modal_fb_title: 'Kirim Masukan',
    modal_fb_type: 'Jenis Masukan',
    fb_opt_functional: 'Fungsional (Bug / Kesalahan Logika)',
    fb_opt_defect: 'Defect (Crash / Halaman Error)',
    fb_opt_cosmetic: 'Kosmetik (Masalah UI / Desain)',
    modal_fb_details: 'Detail Informasi',
    ph_fb_details: 'Jelaskan kendala atau saran Anda...',
    modal_fb_attach: 'Lampirkan File (Opsional)',
    modal_fb_formats: 'Format diterima: .png, .jpg, .jpeg, .bmp. Maksimal: 5MB',
    btn_cancel: 'Batal',
    btn_submit: 'Kirim',
    modal_rec_title: 'Perekam Langkah Interaktif',
    modal_rec_active: 'Perekaman Aktif',
    rec_count_one: '1 langkah terekam',
    rec_count_many: '{n} langkah terekam',
    btn_apply_steps: 'Terapkan Langkah',
    rec_ready: 'Siap. Lakukan interaksi pada halaman di bawah untuk merekam langkah uji secara otomatis.',
    rec_cleared: 'Dibersihkan. Lakukan interaksi pada halaman di bawah untuk merekam langkah uji secara otomatis.',
    btn_clear: 'Bersihkan',
    modal_proj_title: 'Proyek Baru',
    lbl_proj_name: 'Nama Proyek',
    ph_proj_name: 'cth. Sistem Core Banking',
    lbl_desc_opt: 'Deskripsi (opsional)',
    ph_proj_desc: 'Deskripsi singkat proyek ini',
    btn_create_proj: 'Buat Proyek',
    modal_suite_title: 'Test Suite Baru',
    lbl_suite_name: 'Nama Suite',
    ph_suite_name: 'cth. Autentikasi & Keamanan Pengguna',
    ph_suite_desc: 'Deskripsi singkat suite ini',
    btn_create_suite: 'Buat Suite',
    modal_hist_title: 'Detail Riwayat Flow',
    modal_hist_video: 'Rekaman Eksekusi',
    hist_lbl_suite: 'Test Suite:',
    hist_lbl_url: 'URL Target:',
    hist_lbl_date: 'Tanggal:',
    hist_lbl_status: 'Status:',
    btn_load_builder: 'Muat ke Builder',
    hist_gen_code: 'Kode Dihasilkan',
    btn_edit: 'Edit',
    btn_save: 'Simpan',
    hist_edit_hint: 'Mengedit skrip. Menyimpan akan menimpa skenario ini dan mengatur ulang statusnya menjadi GENERATED agar Run Suite memakai versi baru.',
    hist_steps_lbl: 'Langkah Terpecahkan & Skor Pencocokan',
    hist_no_code: 'Tidak ada kode yang dihasilkan',
    hist_no_steps: 'Tidak ada langkah terekam',
    lbl_tc_id_opt: 'Test Case ID (opsional)',
    ph_tc_id: 'cth. TC-001',
    lbl_story_opt: 'User Story (opsional)',
    btn_new_story: '+ Story Baru',
    btn_new_ac: '+ AC Baru',
    opt_select_suite_first: 'Pilih suite dulu...',
    opt_all_stories: 'Semua User Story (Opsional)',
    opt_no_story_in_suite: 'Belum ada (Tambah via + Story Baru)',
    lbl_ac_opt: 'Acceptance Criteria (opsional)',
    opt_no_ac: 'Tanpa Acceptance Criteria (Opsional)',
    opt_no_ac_in_suite: 'Belum ada (Tambah User Story / AC lewat tombol +)',
    opt_no_ac_in_story: 'Belum ada AC di User Story ini',
    warn_select_story_first: 'Pilih atau buat User Story terlebih dahulu.',
    ac_claimed_by: 'Dipakai: {name}',
    snack_ac_prefilled: 'Project, Suite, dan Acceptance Criteria sudah dipilih otomatis.',
    snack_suite_prefilled: 'Project dan Test Suite sudah dipilih otomatis.',
    hist_hierarchy_guide: 'Alur Hierarki: Project > Test Suite > User Story (opsional) > Acceptance Criteria (opsional) > Scenario',
    hist_mode_explorer: 'Explorer Hierarki',
    hist_mode_table: 'Riwayat Eksekusi',
    hist_status_all: 'Semua Status',
    hist_clear_scope: 'Hapus filter',
    hist_back_list: 'Kembali ke Daftar',
    hist_node_all: 'SEMUA',
    hist_node_project: 'PROJECT',
    hist_node_suite: 'SUITE',
    hist_search_results: 'Hasil Pencarian',
    hist_search_count: '{n} riwayat scenario ditemukan',
    hist_clear_search: 'Reset cari',
    hist_empty_projects: 'Belum ada Project. Buat Project untuk mengelompokkan Suite, User Story opsional, dan Acceptance Criteria.',
    hist_suites_count: '{n} suite',
    hist_open_detail: 'Buka',
    hist_unique_scenarios: '{u} skenario unik ({total} total riwayat)',
    hist_suite_legacy_note: 'Suite ini belum memakai User Story. Semua skenario di bawah dijalankan berurutan saat Run Suite. Klik + User Story kapan saja bila butuh traceability.',
    hist_add_scenario_btn: '+ Buat Scenario',
    hist_unlinked_note: 'Skenario yang belum terhubung ke Acceptance Criteria. Tetap ikut dijalankan saat Run Suite dan dapat ditautkan lewat Edit TC / AC.',
    hist_overview_title: 'Ringkasan Project & Traceability',
    hist_overview_desc: 'Pilih Project atau Suite di panel kiri untuk mengelola User Story, Acceptance Criteria, dan Scenario, atau buka langsung dari kartu di bawah.',
    tree_btn_add_story: '+ User Story',
    tree_btn_add_ac: '+ AC',
    tree_btn_add_scenario: '+ Skenario',
    tree_no_criteria: 'Belum ada Acceptance Criteria pada User Story ini.',
    tree_no_scenario_ac: 'Belum ada scenario',
    tree_unlinked_group: 'Tanpa AC ({n})',
    modal_story_title: 'User Story Baru',
    modal_story_edit_title: 'Edit User Story',
    lbl_story_code_opt: 'Kode Story (opsional)',
    ph_story_code: 'cth. US-01',
    lbl_story_title: 'Judul User Story',
    ph_story_title: 'cth. Autentikasi Pengguna',
    lbl_story_narrative_opt: 'Narasi / Catatan (opsional)',
    ph_story_narrative: 'Sebagai ..., saya ingin ..., agar ...',
    snack_story_saved: 'User Story tersimpan.',
    confirm_delete_story_title: 'Hapus User Story?',
    confirm_delete_story_text: 'Semua Acceptance Criteria di dalamnya ikut dihapus. Skenario terkait tetap ada di Suite tanpa AC.',
    snack_story_deleted: 'User Story dihapus.',
    modal_ac_title: 'Acceptance Criteria Baru',
    modal_ac_edit_title: 'Edit Acceptance Criteria',
    lbl_user_story: 'User Story',
    lbl_ac_code_opt: 'Kode AC (opsional)',
    ph_ac_code: 'cth. AC-01.01',
    lbl_ac_desc: 'Deskripsi Acceptance Criteria',
    ph_ac_desc: 'Given ..., When ..., Then ...',
    snack_ac_saved: 'Acceptance Criteria tersimpan.',
    confirm_delete_ac_title: 'Hapus Acceptance Criteria?',
    confirm_delete_ac_text: 'Skenario yang terhubung akan tetap ada di Suite tanpa AC.',
    snack_ac_deleted: 'Acceptance Criteria dihapus.',
    hist_lbl_trace: 'Traceability:',
    hist_trace_none: 'Belum ada Test Case ID atau AC terhubung',
    btn_edit_trace: 'Edit TC / AC',
    modal_trace_title: 'Edit Traceability Skenario',
    hint_trace_no_stories: 'Suite ini belum memiliki User Story / AC. Tambahkan lewat baris Suite pada Riwayat.',
    hint_trace_need_suite: 'Masukkan skenario ini ke sebuah Suite dulu untuk menautkan Acceptance Criteria.',
    snack_trace_saved: 'Traceability skenario diperbarui.',
    run_status_waiting: 'menunggu',
    run_status_running: 'berjalan...',
    run_preparing: 'Menyiapkan {n} scenario...',
    run_executing: 'Menjalankan {i} dari {total}: {name}',
    run_suite_ran_count: '{n} scenario dijalankan berurutan',
    run_no_scenarios: 'Tidak ada scenario untuk dijalankan.',
    run_view_failure: 'Lihat detail kegagalan',
    run_shot_fail: 'Snapshot saat gagal',
    run_shot_pass: 'Snapshot hasil (elemen yang cocok disorot)',
    run_view_steps: 'Lihat detail langkah ({ok}/{total})',
    run_view_report: 'Lihat Report',
    run_unlinked_title: 'Tanpa AC',
    btn_close: 'Tutup',
    foot_built_by: 'Dibangun oleh'
  }
};

function t(key, vars) {
  const lang = (typeof currentAppLang !== 'undefined' && APP_I18N[currentAppLang]) ? currentAppLang : 'en';
  let text = (APP_I18N[lang] && APP_I18N[lang][key] !== undefined)
    ? APP_I18N[lang][key]
    : (APP_I18N.en && APP_I18N.en[key] !== undefined ? APP_I18N.en[key] : key);
  if (vars && typeof text === 'string') {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll('{' + k + '}', String(v));
    }
  }
  return text;
}

let currentAppLang = 'en';
try {
  const savedLang = localStorage.getItem('tester_lab_lang');
  if (savedLang === 'id' || savedLang === 'en') currentAppLang = savedLang;
} catch {}

window.setAppLang = function (lang) {
  currentAppLang = (lang === 'id') ? 'id' : 'en';
  try { localStorage.setItem('tester_lab_lang', currentAppLang); } catch {}
  document.documentElement.lang = currentAppLang;
  const dict = APP_I18N[currentAppLang];
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) {
      const span = el.querySelector('span:not(.loader)');
      if (span) span.textContent = dict[key];
      else el.textContent = dict[key];
    }
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    if (dict[key]) el.innerHTML = dict[key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (dict[key]) el.setAttribute('placeholder', dict[key]);
  });
  ['appLangId', 'authLangId'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) {
      b.classList.toggle('active', currentAppLang === 'id');
      b.setAttribute('aria-pressed', String(currentAppLang === 'id'));
    }
  });
  ['appLangEn', 'authLangEn'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) {
      b.classList.toggle('active', currentAppLang === 'en');
      b.setAttribute('aria-pressed', String(currentAppLang === 'en'));
    }
  });

  if (typeof renderLoggedInBar === 'function') renderLoggedInBar();
  if (typeof renderSteps === 'function') renderSteps(true);
  if (typeof updateOutputLabels === 'function') updateOutputLabels();
  if (typeof refreshProjectAndSuitePlaceholders === 'function') refreshProjectAndSuitePlaceholders();

  const fwSel = document.getElementById('framework');
  const badge = document.querySelector('.badge-tag');
  if (fwSel && badge) {
    badge.textContent = t('badge_engine', { fw: frameworkDisplayName(fwSel.value) });
  }

  const tblContainer = document.getElementById('summaryTableContainer');
  const tblBtn = document.getElementById('btnToggleTable');
  if (tblContainer && tblBtn) {
    tblBtn.innerText = tblContainer.style.display === 'none' ? t('btn_expand') : t('btn_collapse');
  }
  const codeContainer = document.getElementById('generatedCodeContainer');
  const codeBtn = document.getElementById('btnToggleCode');
  if (codeContainer && codeBtn) {
    codeBtn.innerText = codeContainer.style.display === 'none' ? t('btn_expand') : t('btn_collapse');
  }

  const termOut = document.getElementById('terminalOutput');
  if (termOut && typeof isGeneratingScript !== 'undefined' && !isGeneratingScript && !latestGeneratedCode && !termOut.dataset.hasOutput) {
    if (typeof resetTerminalOutput === 'function') resetTerminalOutput();
  }

  document.querySelectorAll('[data-step-num]').forEach((el) => {
    el.textContent = t('step_word') + ' ' + el.getAttribute('data-step-num');
  });

  if (typeof updateRecorderStatsUI === 'function') updateRecorderStatsUI();
  if (typeof updateHistoryFilterChip === 'function') updateHistoryFilterChip();
  if (typeof renderFolderTree === 'function' && Array.isArray(userFolders) && document.getElementById('folderTree')) {
    if (allHistoryData.length > 0 || userFolders.length > 0 || authToken) renderFolderTree();
  }
  if (typeof renderHistoryTable === 'function' && Array.isArray(allHistoryData) && document.getElementById('historyTableBody')) {
    if (allHistoryData.length > 0 || document.querySelector('#historyTableBody [data-i18n="no_flow_history"]')) {
      renderHistoryTable();
    }
  }
  if (typeof updateHistoryBulkBar === 'function') {
    updateHistoryBulkBar();
  }
  if (typeof renderUserApiKeys === 'function' && typeof apiKeysLoaded !== 'undefined' && apiKeysLoaded) {
    renderUserApiKeys();
  }
};

// Initialize on page load
initTheme();
window.setAppLang(currentAppLang);
renderSteps();
updateOutputLabels();
checkAuthSession();

// Support ?action=register link from landing page CTA ("Ajukan Akses")
try {
  const params = new URLSearchParams(window.location.search);
  if (!authToken && params.get('action') === 'register') {
    showRegisterSection();
  }
} catch {}

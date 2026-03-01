/**
 * EHS PRIVATE EXTENSIONS – app.js
 * Vanilla JS, Manifest V3, chrome.storage.local
 */

'use strict';

/* ── Constants ───────────────────────────────────────────────────────── */
const STORAGE_KEY      = 'ehs_data';
const SAVE_DEBOUNCE_MS = 80;
const TOAST_DISPLAY_MS = 2500;

/* ── Default data structure ──────────────────────────────────────────── */
function defaultData() {
  return {
    folders: [],      // [{ id, name, tasks:[], createdAt }]
    dailyTasks: {},   // { 'YYYY-MM-DD': [task, …] }
    weeklyTasks: {},  // { 'YYYY-WNN': [task, …] }
    monthlyTasks: {}, // { 'YYYY-MM': [task, …] }
    autoDownload: false,
  };
}

/* ── Unique ID helper ────────────────────────────────────────────────── */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* ── Date helpers ────────────────────────────────────────────────────── */
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function weekKey(date = new Date()) {
  const d = new Date(date);
  d.setHours(0,0,0,0);
  d.setDate(d.getDate() + 4 - (d.getDay() || 7));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2,'0')}`;
}

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}`;
}

function formatDate(isoDate) {
  return new Date(isoDate).toLocaleDateString(undefined, { weekday:'short', year:'numeric', month:'short', day:'numeric' });
}

function weekRange(wKey) {
  // e.g. "2024-W12" – compute Mon..Sun
  const [year, wn] = wKey.split('-W');
  const simple = new Date(Number(year), 0, 1 + (Number(wn) - 1) * 7);
  const dow = simple.getDay();
  const ISOweekStart = new Date(simple);
  ISOweekStart.setDate(simple.getDate() - dow + (dow === 0 ? -6 : 1));
  const ISOweekEnd = new Date(ISOweekStart);
  ISOweekEnd.setDate(ISOweekStart.getDate() + 6);
  const fmt = d => d.toLocaleDateString(undefined, { month:'short', day:'numeric' });
  return `${fmt(ISOweekStart)} – ${fmt(ISOweekEnd)}, ${year}`;
}

function monthRange(mKey) {
  const [year, month] = mKey.split('-');
  return new Date(Number(year), Number(month) - 1, 1)
    .toLocaleDateString(undefined, { year:'numeric', month:'long' });
}

/* ── State ───────────────────────────────────────────────────────────── */
let appData = defaultData();
let currentView = 'home';
let latestBackupBlob = null;   // always up-to-date
let latestBackupTs = null;

// Debounce timer for auto-save / auto-export generation
let saveTimer = null;

/* ── Chrome storage helpers ──────────────────────────────────────────── */
function loadData() {
  return new Promise(resolve => {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.get(STORAGE_KEY, result => {
        if (result[STORAGE_KEY]) {
          appData = Object.assign(defaultData(), result[STORAGE_KEY]);
        }
        resolve();
      });
    } else {
      // Fallback for testing outside extension context
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) appData = Object.assign(defaultData(), JSON.parse(raw));
      } catch (_) { /* ignore */ }
      resolve();
    }
  });
}

function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({ [STORAGE_KEY]: appData });
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    }
    generateBackupBlob();
  }, SAVE_DEBOUNCE_MS);
}

/* ── Backup / Export / Import ────────────────────────────────────────── */
function generateBackupBlob() {
  const json = JSON.stringify(appData, null, 2);
  latestBackupBlob = new Blob([json], { type: 'application/json' });
  latestBackupTs = new Date();
  updateAutoExportTs();
  if (appData.autoDownload) {
    triggerDownload(latestBackupBlob, 'ehs-backup.json');
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

function exportData() {
  if (!latestBackupBlob) generateBackupBlob();
  triggerDownload(latestBackupBlob, `ehs-backup-${todayKey()}.json`);
  showToast('Data exported ✓', 'success');
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const parsed = JSON.parse(e.target.result);
      appData = Object.assign(defaultData(), parsed);
      saveData();
      renderAll();
      showToast('Data imported successfully ✓', 'success');
    } catch (_) {
      showToast('Invalid JSON file', 'danger');
    }
  };
  reader.readAsText(file);
}

function updateAutoExportTs() {
  const el = document.getElementById('autoExportTs');
  if (el && latestBackupTs) {
    el.textContent = `Last backup: ${latestBackupTs.toLocaleTimeString()}`;
  }
}

/* ── Toast ───────────────────────────────────────────────────────────── */
let toastTimer = null;
function showToast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast${type ? ' toast--' + type : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.add('hidden'); }, TOAST_DISPLAY_MS);
}

/* ── Modal helpers ───────────────────────────────────────────────────── */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

/* ── Navigation ──────────────────────────────────────────────────────── */
function switchView(view) {
  currentView = view;

  // Toggle views
  document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
  const target = document.getElementById(`view-${view}`);
  if (target) target.classList.remove('hidden');

  // Update nav buttons
  document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  renderCurrentView();
}

/* ── Render helpers ──────────────────────────────────────────────────── */
function renderAll() {
  renderFolderGrid();
  renderCurrentView();
}

function renderCurrentView() {
  switch (currentView) {
    case 'home':    renderFolderGrid(); break;
    case 'daily':   renderDailyView();  break;
    case 'weekly':  renderWeeklyView(); break;
    case 'monthly': renderMonthlyView(); break;
  }
}

/* ── HOME VIEW ───────────────────────────────────────────────────────── */
function renderFolderGrid() {
  const grid = document.getElementById('folderGrid');
  const empty = document.getElementById('homeEmpty');
  const folders = appData.folders;

  grid.innerHTML = '';
  if (folders.length === 0) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  folders.forEach(folder => {
    const completed = folder.tasks.filter(t => t.status === 'Completed').length;
    const card = document.createElement('div');
    card.className = 'folder-card';
    card.innerHTML = `
      <div class="folder-card-icon">📁</div>
      <div class="folder-card-name">${escHtml(folder.name)}</div>
      <div class="folder-card-meta">${folder.tasks.length} task${folder.tasks.length !== 1 ? 's' : ''} · ${completed} completed</div>
      <div class="folder-card-actions">
        <button class="folder-card-btn folder-card-btn--edit" data-id="${folder.id}">✏ Edit</button>
        <button class="folder-card-btn folder-card-btn--delete" data-id="${folder.id}">🗑 Delete</button>
      </div>`;

    // Open folder detail on click (but not on action buttons)
    card.addEventListener('click', e => {
      if (!e.target.classList.contains('folder-card-btn')) {
        openFolderDetail(folder.id);
      }
    });

    card.querySelector('.folder-card-btn--edit').addEventListener('click', e => {
      e.stopPropagation();
      openFolderModal('edit', folder.id);
    });

    card.querySelector('.folder-card-btn--delete').addEventListener('click', e => {
      e.stopPropagation();
      deleteFolder(folder.id);
    });

    grid.appendChild(card);
  });
}

/* ── FOLDER CRUD ─────────────────────────────────────────────────────── */
let pendingFolderCb = null; // callback after folder save

function openFolderModal(mode = 'add', folderId = null, onSave = null) {
  const title = document.getElementById('folderModalTitle');
  const input = document.getElementById('folderNameInput');

  pendingFolderCb = onSave;

  if (mode === 'edit' && folderId) {
    const folder = appData.folders.find(f => f.id === folderId);
    title.textContent = 'Edit Folder';
    input.value = folder ? folder.name : '';
    document.getElementById('folderModalSave').dataset.mode = 'edit';
    document.getElementById('folderModalSave').dataset.id = folderId;
  } else {
    title.textContent = 'New Folder';
    input.value = '';
    document.getElementById('folderModalSave').dataset.mode = 'add';
    delete document.getElementById('folderModalSave').dataset.id;
  }
  openModal('folderModal');
  setTimeout(() => input.focus(), 50);
}

function saveFolderModal() {
  const input = document.getElementById('folderNameInput');
  const name = input.value.trim();
  if (!name) { input.focus(); return; }

  const btn = document.getElementById('folderModalSave');
  if (btn.dataset.mode === 'edit') {
    const folder = appData.folders.find(f => f.id === btn.dataset.id);
    if (folder) folder.name = name;
  } else {
    const folder = { id: uid(), name, tasks: [], createdAt: new Date().toISOString() };
    appData.folders.push(folder);
    if (pendingFolderCb) pendingFolderCb(folder);
  }
  closeModal('folderModal');
  saveData();
  renderFolderGrid();
  showToast(`Folder "${name}" saved ✓`, 'success');
  pendingFolderCb = null;
}

function deleteFolder(id) {
  const folder = appData.folders.find(f => f.id === id);
  if (!folder) return;
  if (!confirm(`Delete folder "${folder.name}" and all its tasks?`)) return;
  appData.folders = appData.folders.filter(f => f.id !== id);
  saveData();
  renderFolderGrid();
  showToast('Folder deleted', 'danger');
}

/* ── FOLDER DETAIL MODAL ─────────────────────────────────────────────── */
let currentFolderDetailId = null;

function openFolderDetail(folderId) {
  const folder = appData.folders.find(f => f.id === folderId);
  if (!folder) return;
  currentFolderDetailId = folderId;
  document.getElementById('folderDetailTitle').textContent = `📁 ${folder.name}`;
  renderFolderTaskList();
  openModal('folderDetailModal');
}

function renderFolderTaskList() {
  const folder = appData.folders.find(f => f.id === currentFolderDetailId);
  if (!folder) return;
  const list = document.getElementById('folderTaskList');
  const empty = document.getElementById('folderTaskEmpty');
  list.innerHTML = '';
  if (folder.tasks.length === 0) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  folder.tasks.forEach(task => {
    list.appendChild(buildTaskCard(task, {
      onToggle: () => { task.status = task.status === 'Completed' ? 'Pending' : 'Completed'; saveData(); renderFolderTaskList(); renderFolderGrid(); },
      onEdit:   () => openTaskModal('edit', task, (updated) => { Object.assign(task, updated); saveData(); renderFolderTaskList(); renderFolderGrid(); }),
      onDelete: () => { folder.tasks = folder.tasks.filter(t => t.id !== task.id); saveData(); renderFolderTaskList(); renderFolderGrid(); showToast('Task deleted', 'danger'); },
    }));
  });
}

/* ── TASK MODAL ──────────────────────────────────────────────────────── */
let pendingTaskCb = null;

function openTaskModal(mode = 'add', existingTask = null, onSave = null) {
  const title = document.getElementById('taskModalTitle');
  const titleInput = document.getElementById('taskTitleInput');
  const notesInput = document.getElementById('taskNotesInput');
  const statusInput = document.getElementById('taskStatusInput');

  pendingTaskCb = onSave;

  if (mode === 'edit' && existingTask) {
    title.textContent = 'Edit Task';
    titleInput.value = existingTask.title || '';
    notesInput.value = existingTask.notes || '';
    statusInput.value = existingTask.status || 'Pending';
    document.getElementById('taskModalSave').dataset.mode = 'edit';
  } else {
    title.textContent = 'New Task';
    titleInput.value = '';
    notesInput.value = '';
    statusInput.value = 'Pending';
    document.getElementById('taskModalSave').dataset.mode = 'add';
  }
  openModal('taskModal');
  setTimeout(() => titleInput.focus(), 50);
}

function saveTaskModal() {
  const titleInput = document.getElementById('taskTitleInput');
  const title = titleInput.value.trim();
  if (!title) { titleInput.focus(); return; }

  const task = {
    id: uid(),
    title,
    notes: document.getElementById('taskNotesInput').value.trim(),
    status: document.getElementById('taskStatusInput').value,
    createdAt: new Date().toISOString(),
  };

  closeModal('taskModal');
  if (pendingTaskCb) pendingTaskCb(task);
  pendingTaskCb = null;
}

/* ── TASK CARD BUILDER ───────────────────────────────────────────────── */
function buildTaskCard(task, { onToggle, onEdit, onDelete }) {
  const card = document.createElement('div');
  const done = task.status === 'Completed';
  card.className = `task-card${done ? ' task-card--completed' : ''}`;
  card.innerHTML = `
    <button class="task-status-toggle${done ? ' done' : ''}" title="Toggle status"></button>
    <div class="task-body">
      <div class="task-card-title">${escHtml(task.title)}</div>
      ${task.notes ? `<div class="task-card-notes">${escHtml(task.notes)}</div>` : ''}
      <div class="task-card-meta">
        <span class="task-status-badge task-status-badge--${done ? 'completed' : 'pending'}">${task.status}</span>
        &nbsp;·&nbsp; ${task.createdAt ? new Date(task.createdAt).toLocaleDateString() : ''}
      </div>
    </div>
    <div class="task-card-actions">
      <button class="task-card-btn task-card-btn--edit">✏ Edit</button>
      <button class="task-card-btn task-card-btn--delete">🗑 Delete</button>
    </div>`;

  card.querySelector('.task-status-toggle').addEventListener('click', onToggle);
  card.querySelector('.task-card-btn--edit').addEventListener('click', onEdit);
  card.querySelector('.task-card-btn--delete').addEventListener('click', onDelete);
  return card;
}

/* ── DAILY VIEW ──────────────────────────────────────────────────────── */
function renderDailyView() {
  const key = todayKey();
  document.getElementById('dailyDate').textContent = formatDate(key);
  const tasks = appData.dailyTasks[key] || [];
  const list = document.getElementById('dailyTaskList');
  const empty = document.getElementById('dailyEmpty');
  list.innerHTML = '';

  if (tasks.length === 0) { empty.classList.remove('hidden'); return; }
  empty.classList.add('hidden');

  tasks.forEach(task => {
    list.appendChild(buildTaskCard(task, {
      onToggle: () => { task.status = task.status === 'Completed' ? 'Pending' : 'Completed'; saveData(); renderDailyView(); },
      onEdit:   () => openTaskModal('edit', task, updated => { Object.assign(task, updated); saveData(); renderDailyView(); }),
      onDelete: () => { appData.dailyTasks[key] = tasks.filter(t => t.id !== task.id); saveData(); renderDailyView(); showToast('Task deleted', 'danger'); },
    }));
  });
}

function addDailyTask() {
  const key = todayKey();
  openTaskModal('add', null, task => {
    if (!appData.dailyTasks[key]) appData.dailyTasks[key] = [];
    appData.dailyTasks[key].push(task);
    saveData();
    renderDailyView();
    showToast('Task added ✓', 'success');
  });
}

/* ── WEEKLY VIEW ─────────────────────────────────────────────────────── */
function renderWeeklyView() {
  const key = weekKey();
  document.getElementById('weeklyRange').textContent = weekRange(key);
  const tasks = appData.weeklyTasks[key] || [];
  const list = document.getElementById('weeklyTaskList');
  const empty = document.getElementById('weeklyEmpty');
  list.innerHTML = '';

  if (tasks.length === 0) { empty.classList.remove('hidden'); return; }
  empty.classList.add('hidden');

  tasks.forEach(task => {
    list.appendChild(buildTaskCard(task, {
      onToggle: () => { task.status = task.status === 'Completed' ? 'Pending' : 'Completed'; saveData(); renderWeeklyView(); },
      onEdit:   () => openTaskModal('edit', task, updated => { Object.assign(task, updated); saveData(); renderWeeklyView(); }),
      onDelete: () => { appData.weeklyTasks[key] = tasks.filter(t => t.id !== task.id); saveData(); renderWeeklyView(); showToast('Task deleted', 'danger'); },
    }));
  });
}

function addWeeklyTask() {
  const key = weekKey();
  openTaskModal('add', null, task => {
    if (!appData.weeklyTasks[key]) appData.weeklyTasks[key] = [];
    appData.weeklyTasks[key].push(task);
    saveData();
    renderWeeklyView();
    showToast('Task added ✓', 'success');
  });
}

/* ── MONTHLY VIEW ────────────────────────────────────────────────────── */
function renderMonthlyView() {
  const key = monthKey();
  document.getElementById('monthlyRange').textContent = monthRange(key);
  const tasks = appData.monthlyTasks[key] || [];
  const list = document.getElementById('monthlyTaskList');
  const empty = document.getElementById('monthlyEmpty');
  list.innerHTML = '';

  if (tasks.length === 0) { empty.classList.remove('hidden'); return; }
  empty.classList.add('hidden');

  tasks.forEach(task => {
    list.appendChild(buildTaskCard(task, {
      onToggle: () => { task.status = task.status === 'Completed' ? 'Pending' : 'Completed'; saveData(); renderMonthlyView(); },
      onEdit:   () => openTaskModal('edit', task, updated => { Object.assign(task, updated); saveData(); renderMonthlyView(); }),
      onDelete: () => { appData.monthlyTasks[key] = tasks.filter(t => t.id !== task.id); saveData(); renderMonthlyView(); showToast('Task deleted', 'danger'); },
    }));
  });
}

function addMonthlyTask() {
  const key = monthKey();
  openTaskModal('add', null, task => {
    if (!appData.monthlyTasks[key]) appData.monthlyTasks[key] = [];
    appData.monthlyTasks[key].push(task);
    saveData();
    renderMonthlyView();
    showToast('Task added ✓', 'success');
  });
}

/* ── Security helper ─────────────────────────────────────────────────── */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ── Wire up event listeners ─────────────────────────────────────────── */
function wireEvents() {
  // Nav
  document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Header "Add New Folder" + home page button
  document.getElementById('addFolderBtn').addEventListener('click', () => openFolderModal('add'));
  document.getElementById('homeAddFolderBtn').addEventListener('click', () => openFolderModal('add'));

  // Per-view "New Folder" buttons
  document.getElementById('dailyAddFolderBtn').addEventListener('click', () => openFolderModal('add'));
  document.getElementById('weeklyAddFolderBtn').addEventListener('click', () => openFolderModal('add'));
  document.getElementById('monthlyAddFolderBtn').addEventListener('click', () => openFolderModal('add'));

  // Per-view "Add Task" buttons
  document.getElementById('dailyAddTaskBtn').addEventListener('click', addDailyTask);
  document.getElementById('weeklyAddTaskBtn').addEventListener('click', addWeeklyTask);
  document.getElementById('monthlyAddTaskBtn').addEventListener('click', addMonthlyTask);

  // Folder modal
  document.getElementById('folderModalSave').addEventListener('click', saveFolderModal);
  document.getElementById('folderModalCancel').addEventListener('click', () => { closeModal('folderModal'); pendingFolderCb = null; });
  document.getElementById('folderNameInput').addEventListener('keydown', e => { if (e.key === 'Enter') saveFolderModal(); });

  // Task modal
  document.getElementById('taskModalSave').addEventListener('click', saveTaskModal);
  document.getElementById('taskModalCancel').addEventListener('click', () => { closeModal('taskModal'); pendingTaskCb = null; });
  document.getElementById('taskTitleInput').addEventListener('keydown', e => { if (e.key === 'Enter') saveTaskModal(); });

  // Folder detail modal
  document.getElementById('folderDetailClose').addEventListener('click', () => { closeModal('folderDetailModal'); currentFolderDetailId = null; });
  document.getElementById('folderAddTaskBtn').addEventListener('click', () => {
    const folder = appData.folders.find(f => f.id === currentFolderDetailId);
    if (!folder) return;
    openTaskModal('add', null, task => {
      folder.tasks.push(task);
      saveData();
      renderFolderTaskList();
      renderFolderGrid();
      showToast('Task added ✓', 'success');
    });
  });

  // Close modals on overlay click
  ['folderModal', 'taskModal', 'folderDetailModal'].forEach(id => {
    document.getElementById(id).addEventListener('click', e => {
      if (e.target === e.currentTarget) {
        closeModal(id);
        pendingFolderCb = null;
        pendingTaskCb = null;
      }
    });
  });

  // Export / Import
  document.getElementById('exportBtn').addEventListener('click', exportData);
  document.getElementById('importFile').addEventListener('change', e => {
    if (e.target.files[0]) {
      importData(e.target.files[0]);
      e.target.value = '';
    }
  });

  // Auto-export bar
  document.getElementById('autoDownloadToggle').addEventListener('change', e => {
    appData.autoDownload = e.target.checked;
    const hint = document.getElementById('autoExportHint');
    hint.textContent = appData.autoDownload ? 'Auto-download ON' : 'Auto-download OFF';
    saveData();
  });

  document.getElementById('downloadLatestBtn').addEventListener('click', () => {
    if (!latestBackupBlob) generateBackupBlob();
    triggerDownload(latestBackupBlob, `ehs-backup-${todayKey()}.json`);
    showToast('Latest backup downloaded ✓', 'success');
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['folderDetailModal', 'taskModal', 'folderModal'].forEach(id => {
        if (!document.getElementById(id).classList.contains('hidden')) {
          closeModal(id);
          pendingFolderCb = null;
          pendingTaskCb = null;
        }
      });
    }
  });
}

/* ── Init ────────────────────────────────────────────────────────────── */
async function init() {
  await loadData();
  wireEvents();

  // Restore auto-download toggle state
  document.getElementById('autoDownloadToggle').checked = !!appData.autoDownload;
  document.getElementById('autoExportHint').textContent = appData.autoDownload ? 'Auto-download ON' : 'Auto-download OFF';

  // Initial render
  switchView('home');
  generateBackupBlob();
}

document.addEventListener('DOMContentLoaded', init);

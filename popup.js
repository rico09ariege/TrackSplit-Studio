import { listRecordings, deleteRecording, getRecording, patchRecording } from './lib/db.js';
import { decodeWavBlob } from './lib/wav.js';

const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'];
const STEM_LABELS = { drums: 'Batterie', bass: 'Basse', other: 'Autre', vocals: 'Voix' };

const $ = (selector) => document.querySelector(selector);
const elements = {
  recordBtn: $('#recordBtn'),
  recordStatus: $('#recordStatus'),
  timer: $('#timer'),
  modelStatus: $('#modelStatus'),
  downloadBtn: $('#downloadBtn'),
  downloadBar: $('#downloadBar'),
  recordingList: $('#recordingList'),
  editor: $('#editor'),
  recordName: $('#recordName'),
  closeEditor: $('#closeEditor'),
  waveform: $('#waveform'),
  trimStart: $('#trimStart'),
  trimEnd: $('#trimEnd'),
  applyTrim: $('#applyTrim'),
  player: $('#player'),
  splitBtn: $('#splitBtn'),
  stemProgress: $('#stemProgress'),
  stemBar: $('#stemBar'),
  stemList: $('#stemList'),
  toast: $('#toast'),
};

let recordings = [];
let selected = null;
let playerUrl = null;
let timerHandle = null;
const waveformCache = new Map();
let waveformMeta = null;
let dragHandle = null;
let recordingState = { recording: false, startedAt: null };
let stemSettings = freshStemSettings();

function freshStemSettings() {
  return Object.fromEntries(STEM_NAMES.map((name) => [name, { enabled: true, gain: 1, solo: false, mute: false }]));
}

function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

function getMediaStreamId(tabId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Capture a expiré')), 8000);
    try {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
        clearTimeout(timer);
        const error = chrome.runtime.lastError;
        if (error || !streamId) {
          reject(new Error(error?.message || 'Impossible de capturer cet onglet'));
          return;
        }
        resolve(streamId);
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

function toast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.remove('hidden');
  clearTimeout(toast.handle);
  toast.handle = setTimeout(() => elements.toast.classList.add('hidden'), 3500);
}

function formatTime(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(value / 60).toString().padStart(2, '0');
  const s = (value % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function updateTimer() {
  if (!recordingState.recording || !recordingState.startedAt) {
    elements.timer.textContent = '00:00';
    return;
  }
  elements.timer.textContent = formatTime((Date.now() - recordingState.startedAt) / 1000);
}

function applyRecordingState(state) {
  recordingState = { ...recordingState, ...state };
  elements.recordBtn.textContent = recordingState.recording ? '■ Arrêter l’enregistrement' : '● Enregistrer cet onglet';
  elements.recordBtn.classList.toggle('primary', !recordingState.recording);
  elements.recordStatus.textContent = recordingState.recording
    ? `Capture en cours — ${recordingState.tabName || 'onglet actif'}`
    : 'Prêt à capturer l’audio de l’onglet actif.';
  clearInterval(timerHandle);
  if (recordingState.recording) timerHandle = setInterval(updateTimer, 250);
  updateTimer();
}

function renderModel(status) {
  const state = status?.status || status || 'unknown';
  const labels = {
    unknown: 'Vérification…',
    'not-downloaded': 'Modèle non téléchargé (~172 Mo)',
    cached: 'Modèle prêt',
    downloading: 'Téléchargement du modèle…',
    'loading-model': 'Chargement du modèle…',
    'creating-session': 'Initialisation ONNX…',
    ready: 'Modèle prêt',
    separating: 'Séparation en cours…',
  };
  elements.modelStatus.textContent = (labels[state] || state) + (status?.backend ? ` (${status.backend})` : '');
  if (typeof status?.received === 'number' && status.total) {
    const pct = Math.round((status.received / status.total) * 100);
    elements.downloadBar.style.width = `${pct}%`;
    elements.modelStatus.textContent = `Téléchargement du modèle… ${pct} %`;
  } else if (state === 'cached' || state === 'ready') {
    elements.downloadBar.style.width = '100%';
  }
  elements.downloadBtn.disabled = state === 'downloading' || state === 'loading-model' || state === 'cached' || state === 'ready';
}

async function refreshList() {
  recordings = (await listRecordings()).sort((a, b) => b.createdAt - a.createdAt);
  if (!recordings.length) {
    elements.recordingList.innerHTML = '<p class="hint">Aucun enregistrement pour l’instant.</p>';
    return;
  }
  elements.recordingList.innerHTML = '';
  for (const recording of recordings) {
    const item = document.createElement('div');
    item.className = 'item';
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = recording.name || 'Enregistrement';
    const meta = document.createElement('small');
    const stemCount = Object.keys(recording.stems || {}).length;
    meta.textContent = `${formatTime(recording.durationSeconds)} · ${stemCount ? `${stemCount} tiges` : 'sans tiges'}`;
    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    const edit = document.createElement('button');
    edit.className = 'btn small';
    edit.textContent = 'Éditer';
    edit.onclick = () => openEditor(recording.id);
    const remove = document.createElement('button');
    remove.className = 'btn small danger';
    remove.textContent = '✕';
    remove.title = 'Supprimer';
    remove.onclick = async () => {
      await deleteRecording(recording.id);
      if (selected?.id === recording.id) closeEditor();
      await refreshList();
    };
    actions.append(edit, remove);
    item.append(info, actions);
    elements.recordingList.append(item);
  }
  if (selected) {
    const updated = recordings.find((item) => item.id === selected.id);
    if (updated) selected = updated;
  }
}

async function getWaveform(recording) {
  if (waveformCache.has(recording.id)) return waveformCache.get(recording.id);
  const decoded = await decodeWavBlob(recording.wav);
  const data = {
    int16: decoded.int16,
    channels: decoded.channels,
    sampleRate: decoded.sampleRate,
    frames: Math.floor(decoded.int16.length / decoded.channels),
  };
  waveformCache.set(recording.id, data);
  return data;
}

async function drawWaveform(recording) {
  const canvas = elements.waveform;
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  let decoded;
  try {
    decoded = await getWaveform(recording);
  } catch (error) {
    console.warn('Forme d’onde indisponible:', error);
    return;
  }
  const { int16, channels, sampleRate, frames } = decoded;
  const from = Math.max(0, Math.round(Number(elements.trimStart.value) * sampleRate));
  const to = Math.max(from, Math.round(Number(elements.trimEnd.value) * sampleRate));

  const ctxFrom = Math.round((from / frames) * width);
  const ctxTo = Math.round((to / frames) * width);
  ctx.fillStyle = 'rgba(255, 107, 61, .12)';
  ctx.fillRect(ctxFrom, 0, ctxTo - ctxFrom, height);

  const perPixel = Math.max(1, Math.floor(frames / width));
  ctx.fillStyle = '#ff8a5c';
  for (let x = 0; x < width; x++) {
    let min = 1;
    let max = -1;
    const start = x * perPixel;
    const end = Math.min(frames, start + perPixel);
    for (let i = start; i < end; i += Math.max(1, Math.floor(perPixel / 32))) {
      const sample = int16[i * channels] / 32768;
      if (sample < min) min = sample;
      if (sample > max) max = sample;
    }
    const y1 = (1 - max) * (height / 2);
    const y2 = (1 - min) * (height / 2);
    ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
  }

  ctx.fillStyle = '#ff6b3d';
  ctx.fillRect(Math.max(0, ctxFrom - 1), 0, 3, height);
  ctx.fillRect(Math.max(0, ctxTo - 1), 0, 3, height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(Math.max(0, ctxFrom - 3), height / 2 - 6, 7, 12);
  ctx.fillRect(Math.max(0, ctxTo - 3), height / 2 - 6, 7, 12);
  waveformMeta = {
    frames,
    sampleRate,
    width,
    duration: frames / sampleRate,
    fromX: ctxFrom,
    toX: ctxTo,
  };
}

async function openEditor(id) {
  selected = (await getRecording(id)) || recordings.find((item) => item.id === id);
  if (!selected) return toast('Enregistrement introuvable');
  stemSettings = freshStemSettings();
  elements.editor.classList.remove('hidden');
  elements.recordName.value = selected.name || 'Enregistrement';
  elements.trimStart.value = '0';
  elements.trimEnd.value = String(selected.durationSeconds.toFixed(2));
  elements.stemBar.style.width = '0%';
  elements.stemProgress.classList.remove('hidden');

  if (playerUrl) URL.revokeObjectURL(playerUrl);
  playerUrl = URL.createObjectURL(selected.wav);
  elements.player.src = playerUrl;
  await drawWaveform(selected);
  renderStems();
}

function closeEditor() {
  selected = null;
  elements.editor.classList.add('hidden');
  if (playerUrl) {
    URL.revokeObjectURL(playerUrl);
    playerUrl = null;
  }
  elements.player.removeAttribute('src');
}

function effectiveGains() {
  const anySolo = STEM_NAMES.some((name) => stemSettings[name].solo && stemSettings[name].enabled);
  return STEM_NAMES.map((name) => {
    const setting = stemSettings[name];
    const audible = setting.enabled && !setting.mute && (!anySolo || setting.solo);
    return { id: name, gain: audible ? setting.gain : 0, enabled: audible };
  }).filter((stem) => stem.enabled);
}

function renderStems() {
  elements.stemList.innerHTML = '';
  for (const name of STEM_NAMES) {
    const setting = stemSettings[name];
    const available = Boolean(selected?.stems?.[name]);
    const row = document.createElement('div');
    row.className = `stem${available && setting.gain === 0 ? ' muted' : ''}`;

    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = setting.enabled && available;
    checkbox.disabled = !available;
    checkbox.onchange = () => {
      setting.enabled = checkbox.checked;
      renderStems();
    };
    label.append(checkbox, document.createTextNode(STEM_LABELS[name]));

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '2';
    slider.step = '0.05';
    slider.value = String(setting.gain);
    slider.disabled = !available;
    slider.oninput = () => {
      setting.gain = Number(slider.value);
      row.classList.toggle('muted', setting.gain === 0);
    };

    const mute = document.createElement('button');
    mute.className = `btn small${setting.mute ? ' primary' : ''}`;
    mute.textContent = 'M';
    mute.title = 'Muet';
    mute.disabled = !available;
    mute.onclick = () => {
      setting.mute = !setting.mute;
      renderStems();
    };

    const solo = document.createElement('button');
    solo.className = `btn small${setting.solo ? ' primary' : ''}`;
    solo.textContent = 'S';
    solo.title = 'Solo';
    solo.disabled = !available;
    solo.onclick = () => {
      setting.solo = !setting.solo;
      renderStems();
    };

    row.append(label, slider, mute, solo);
    elements.stemList.append(row);
  }
  elements.splitBtn.textContent = selected?.stems && Object.keys(selected.stems).length
    ? 'Relancer la séparation'
    : 'Séparer en 4 tiges';
}

elements.recordBtn.onclick = async () => {
  try {
    elements.recordBtn.disabled = true;
    if (recordingState.recording) {
      elements.recordStatus.textContent = 'Arrêt de la capture…';
      await send('stop-recording');
      elements.recordStatus.textContent = 'Traitement de l’enregistrement…';
    } else {
      elements.recordStatus.textContent = 'Démarrage de la capture…';
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (typeof tab?.id !== 'number') throw new Error('Aucun onglet actif');
      const streamId = await getMediaStreamId(tab.id);
      const result = await send('start-recording', {
        tabId: tab.id,
        tabName: tab.title || '',
        streamId,
      });
      if (!result?.ok) throw new Error(result?.error || 'Impossible de démarrer la capture');
    }
  } catch (error) {
    toast(error.message);
    elements.recordStatus.textContent = error.message;
  } finally {
    elements.recordBtn.disabled = false;
  }
};

elements.downloadBtn.onclick = async () => {
  try {
    await send('model-download');
  } catch (error) {
    toast(error.message);
  }
};

elements.closeEditor.onclick = closeEditor;

elements.recordName.addEventListener('change', async () => {
  if (!selected) return;
  const name = elements.recordName.value.trim() || 'Enregistrement';
  await patchRecording(selected.id, { name });
  selected.name = name;
  await refreshList();
  toast('Nom mis à jour');
});

[elements.trimStart, elements.trimEnd].forEach((input) => {
  input.addEventListener('input', () => {
    if (selected) void drawWaveform(selected);
  });
});

function canvasX(event) {
  const rect = elements.waveform.getBoundingClientRect();
  return (event.clientX - rect.left) * (elements.waveform.width / rect.width);
}

elements.waveform.addEventListener('pointerdown', (event) => {
  if (!selected || !waveformMeta) return;
  const x = canvasX(event);
  const tolerance = 12;
  if (Math.abs(x - waveformMeta.fromX) <= tolerance) dragHandle = 'start';
  else if (Math.abs(x - waveformMeta.toX) <= tolerance) dragHandle = 'end';
  else return;
  elements.waveform.setPointerCapture(event.pointerId);
  event.preventDefault();
});

elements.waveform.addEventListener('pointermove', (event) => {
  if (!waveformMeta) return;
  const x = Math.max(0, Math.min(waveformMeta.width, canvasX(event)));
  if (!dragHandle) {
    const near = Math.abs(x - waveformMeta.fromX) <= 12 || Math.abs(x - waveformMeta.toX) <= 12;
    elements.waveform.style.cursor = near ? 'ew-resize' : 'crosshair';
    return;
  }
  const seconds = (x / waveformMeta.width) * waveformMeta.duration;
  const max = waveformMeta.duration;
  if (dragHandle === 'start') {
    const end = Math.min(max, Number(elements.trimEnd.value) || max);
    elements.trimStart.value = Math.max(0, Math.min(seconds, end - 0.01)).toFixed(2);
  } else {
    const start = Math.max(0, Number(elements.trimStart.value) || 0);
    elements.trimEnd.value = Math.min(max, Math.max(seconds, start + 0.01)).toFixed(2);
  }
  void drawWaveform(selected);
});

const endDrag = () => {
  dragHandle = null;
};
elements.waveform.addEventListener('pointerup', endDrag);
elements.waveform.addEventListener('pointercancel', endDrag);

elements.applyTrim.onclick = async () => {
  if (!selected) return;
  const start = Math.max(0, Number(elements.trimStart.value) || 0);
  const end = Math.max(start + 0.01, Number(elements.trimEnd.value) || start + 0.01);
  if (end > selected.durationSeconds + 0.01) return toast('La fin dépasse la durée');
  const result = await send('apply-trim', { recordingId: selected.id, start, end });
  if (!result?.ok) return toast(result?.error || 'Coupe impossible');
  toast('Coupe appliquée');
  waveformCache.delete(selected.id);
  await refreshList();
  await openEditor(selected.id);
};

elements.splitBtn.onclick = async () => {
  if (!selected) return;
  const jobId = crypto.randomUUID();
  elements.stemBar.style.width = '3%';
  elements.splitBtn.disabled = true;
  try {
    const result = await send('stems-split', { jobId, recordingId: selected.id });
    if (result && result.ok === false) throw new Error(result.error);
  } catch (error) {
    toast(error.message);
    elements.splitBtn.disabled = false;
  }
};

document.querySelectorAll('[data-export]').forEach((button) => {
  button.onclick = async () => {
    if (!selected) return;
    const kind = button.dataset.export;
    const start = Math.max(0, Number(elements.trimStart.value) || 0);
    const end = Math.max(start, Number(elements.trimEnd.value) || selected.durationSeconds);
    const result = await send('export-audio', {
      recordingId: selected.id,
      kind,
      start,
      end,
      stems: effectiveGains(),
      fileName: `${(selected.name || 'sample').replace(/[^\w\- ]/g, '_')}-${kind}.wav`,
    });
    if (!result?.ok) toast(result?.error || 'Export impossible');
  };
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || typeof message.type !== 'string') return false;
  if (sender?.id !== chrome.runtime.id || sender.tab) return false;
  switch (message.type) {
    case 'recording-state':
      applyRecordingState(message);
      break;
    case 'recording-silent':
      toast('Audio silencieux : rien n’a été enregistré');
      break;
    case 'recording-saved':
    case 'recording-updated':
      if (message.recordingId) waveformCache.delete(message.recordingId);
      refreshList().then(() => {
        if (selected?.id === message.recordingId && !elements.editor.classList.contains('hidden')) {
          openEditor(message.recordingId);
        }
      });
      break;
    case 'model-status':
      renderModel(message.status);
      break;
    case 'stems-job': {
      const job = message.job || {};
      if (job.kind === 'progress') {
        elements.stemBar.style.width = `${Math.round((job.progress || 0) * 100)}%`;
      } else if (job.kind === 'done') {
        elements.stemBar.style.width = '100%';
        elements.splitBtn.disabled = false;
        toast('Séparation terminée');
        refreshList().then(() => openEditor(job.recordingId || selected?.id));
      } else if (job.kind === 'error') {
        elements.splitBtn.disabled = false;
        toast(job.message || 'Erreur de séparation');
      }
      break;
    }
    case 'export-done':
      toast('Export téléchargé');
      break;
    default:
      break;
  }
  return false;
});

window.addEventListener('error', (event) => {
  toast(`Erreur popup : ${event.message}`);
});
window.addEventListener('unhandledrejection', (event) => {
  toast(`Erreur : ${event.reason?.message || event.reason}`);
});

window.addEventListener('beforeunload', () => {
  if (playerUrl) URL.revokeObjectURL(playerUrl);
});

(async () => {
  applyRecordingState({ recording: false });
  await refreshList();
  try {
    const state = await send('get-state');
    if (state?.ok) {
      applyRecordingState(state);
      renderModel(state.modelStatus);
    }
  } catch {
    renderModel({ status: 'unknown' });
  }
})();

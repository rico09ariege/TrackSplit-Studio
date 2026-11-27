// Widget iframe: small remote control backed by the injected content script.
(() => {
  const NONCE = new URLSearchParams(location.hash.slice(1)).get('nonce') || '';
  const $ = (selector) => document.querySelector(selector);
  const ui = {
    record: $('#record'),
    timer: $('#timer'),
    status: $('#status'),
    bar: $('#bar'),
    stems: $('#stems'),
    split: $('#split'),
    export: $('#export'),
    close: $('#close'),
  };

  let state = { recording: false, modelStatus: { status: 'unknown' } };
  let lastRecordingId = null;
  let timerHandle = null;
  let commandId = 0;
  const pending = new Map();

  function command(name, payload = {}) {
    const id = `cmd-${++commandId}`;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      window.parent.postMessage(
        { source: 'sample-clone-island', nonce: NONCE, type: 'command', command: name, id, payload },
        '*'
      );
    });
  }

  function formatTime(seconds) {
    const value = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
  }

  function updateTimer() {
    ui.timer.textContent = state.recording && state.startedAt
      ? formatTime((Date.now() - state.startedAt) / 1000)
      : '00:00';
  }

  function render() {
    ui.record.textContent = state.recording ? '■ Arrêter' : '● Enregistrer';
    clearInterval(timerHandle);
    if (state.recording) timerHandle = setInterval(updateTimer, 250);
    updateTimer();

    const model = state.modelStatus?.status || 'unknown';
    const labels = {
      unknown: 'Prêt.',
      'not-downloaded': 'Téléchargez le modèle depuis le popup.',
      cached: 'Modèle prêt.',
      downloading: 'Téléchargement du modèle…',
      'loading-model': 'Chargement du modèle…',
      'creating-session': 'Initialisation ONNX…',
      ready: 'Modèle prêt.',
      separating: 'Séparation en cours…',
    };
    ui.status.textContent = state.recording
      ? 'Capture audio en cours…'
      : labels[model] || model;

    const progress = state.stemsProgress;
    ui.bar.style.width = progress ? `${Math.round(progress * 100)}%` : '0%';

    if (state.lastRecordingId && !lastRecordingId) lastRecordingId = state.lastRecordingId;
    const stems = state.stems || [];
    ui.stems.innerHTML = '';
    for (const name of stems) {
      const row = document.createElement('div');
      row.className = 'stem';
      const label = document.createElement('span');
      label.textContent = name;
      const value = document.createElement('span');
      value.textContent = 'prêt';
      row.append(label, value);
      ui.stems.append(row);
    }
    ui.split.disabled = !lastRecordingId || state.recording;
    ui.export.disabled = !lastRecordingId || state.recording;
  }

  function applyEvent(message) {
    if (message.type === 'recording-state') {
      state = { ...state, ...message };
    } else if (message.type === 'recording-saved') {
      lastRecordingId = message.recordingId;
      state = { ...state, stems: [] };
    } else if (message.type === 'recording-silent') {
      ui.status.textContent = 'Audio silencieux : rien enregistré.';
    } else if (message.type === 'recording-updated') {
      lastRecordingId = message.recordingId;
    } else if (message.type === 'model-status') {
      state = { ...state, modelStatus: message.status };
    } else if (message.type === 'stems-job') {
      const job = message.job || {};
      if (job.kind === 'progress') state = { ...state, stemsProgress: job.progress };
      if (job.kind === 'done') {
        state = { ...state, stemsProgress: 1, stems: job.stems || [] };
      }
      if (job.kind === 'error') ui.status.textContent = job.message || 'Erreur';
    } else if (message.type === 'export-done') {
      ui.status.textContent = 'Export téléchargé.';
    }
    render();
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (data?.source !== 'sample-clone' || data?.nonce !== NONCE || event.source !== window.parent) return;
    if (data.type === 'state') {
      state = { ...state, ...(data.state || {}) };
      render();
    } else if (data.type === 'state-event') {
      applyEvent(data.event || {});
    } else if (data.type === 'command-result') {
      const resolve = pending.get(data.id);
      if (resolve) {
        pending.delete(data.id);
        resolve(data.result);
      }
    }
  });

  ui.record.onclick = async () => {
    ui.record.disabled = true;
    const result = await command(state.recording ? 'stop-recording' : 'start-recording');
    if (result && result.ok === false) ui.status.textContent = result.error || 'Erreur';
    ui.record.disabled = false;
  };

  ui.split.onclick = async () => {
    if (!lastRecordingId) return;
    ui.status.textContent = 'Séparation en cours…';
    await command('split', { job: { jobId: `island-${Date.now()}`, recordingId: lastRecordingId } });
  };

  ui.export.onclick = async () => {
    if (!lastRecordingId) return;
    const result = await command('export', {
      recordingId: lastRecordingId,
      kind: 'original',
      start: 0,
      end: state.durationSeconds || 0,
      stems: [],
      fileName: 'sample-clone-export.wav',
    });
    if (result && result.ok === false) ui.status.textContent = result.error || 'Export impossible';
  };

  ui.close.onclick = () => {
    window.parent.postMessage({ source: 'sample-clone-island', nonce: NONCE, type: 'close' }, '*');
  };

  window.parent.postMessage({ source: 'sample-clone-island', nonce: NONCE, type: 'ready' }, '*');
  command('get-state');
  render();
})();

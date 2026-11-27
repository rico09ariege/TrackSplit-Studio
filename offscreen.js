// Offscreen document: owns the AudioWorklet recorder, IndexedDB writes,
// stem-separation worker and WAV exports.

import { encodeWav, decodeWavBlob, splitChannels, floatToInterleaved, reverseWav, sliceWav, mixStems } from './lib/wav.js';
import { saveRecording, getRecording, newId } from './lib/db.js';

const SAMPLE_RATE = 44100;
const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'];

let recorder = null;
let lastRecordingId = null;
let modelStatus = { status: 'unknown' };

const IDLE_CLOSE_MS = 60_000;
let idleTimer = null;
let busyCount = 0;
let activeStemJob = false;
let activeDownload = false;

const worker = new Worker(chrome.runtime.getURL('stems-worker.js'), { type: 'module' });

worker.onmessage = async ({ data }) => {
  const message = data || {};
  touch();
  if (message.type === 'status' || message.type === 'download-progress' || message.type === 'downloaded') {
    if (message.type === 'downloaded') activeDownload = false;
    modelStatus = message.type === 'download-progress'
      ? { status: 'downloading', received: message.received, total: message.total }
      : {
          ...message,
          status: message.type === 'downloaded' ? 'cached' : message.status,
        };
    broadcast({ type: 'model-status', status: modelStatus });
    return;
  }
  if (message.type === 'progress') {
    broadcast({
      type: 'stems-job',
      job: {
        jobId: message.jobId,
        recordingId: message.recordingId,
        kind: 'progress',
        progress: message.progress,
      },
    });
    return;
  }
  if (message.type === 'stems') {
    activeStemJob = false;
    try {
      const recording = await getRecording(message.recordingId);
      if (!recording) throw new Error('Enregistrement introuvable');
      const stems = {};
      for (const name of STEM_NAMES) {
        const data = message.stems[name];
        if (!data) continue;
        stems[name] = encodeWav(floatToInterleaved([data.left, data.right]), 2, SAMPLE_RATE);
      }
      await saveRecording({ ...recording, stems, updatedAt: Date.now() });
      broadcast({
        type: 'stems-job',
        job: {
          jobId: message.jobId,
          recordingId: message.recordingId,
          kind: 'done',
          stems: Object.keys(stems),
        },
      });
    } catch (error) {
      broadcast({
        type: 'stems-job',
        job: {
          jobId: message.jobId,
          recordingId: message.recordingId,
          kind: 'error',
          message: error.message,
        },
      });
    }
    return;
  }
  if (message.type === 'error') {
    activeDownload = false;
    activeStemJob = false;
    broadcast({
      type: 'stems-job',
      job: {
        jobId: message.jobId,
        recordingId: message.recordingId,
        kind: 'error',
        message: message.message,
      },
    });
  }
};

worker.onerror = (event) => {
  activeDownload = false;
  activeStemJob = false;
  broadcast({
    type: 'stems-job',
    job: { kind: 'error', message: event.message || 'Erreur du worker de séparation' },
  });
};

function broadcast(message) {
  chrome.runtime.sendMessage(message).catch(() => {});
}

function isBusy() {
  return busyCount > 0 || Boolean(recorder) || activeStemJob || activeDownload;
}

function touch() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(maybeCloseWhenIdle, IDLE_CLOSE_MS);
}

function maybeCloseWhenIdle() {
  if (isBusy()) {
    touch();
    return;
  }
  idleTimer = null;
  chrome.runtime.sendMessage({ type: 'idle-close' }).catch(() => {});
}

function concatInt16(chunks) {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  const out = new Int16Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function startRecording({ streamId, tabName }) {
  if (recorder) throw new Error('Un enregistrement est déjà en cours');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
        sampleRate: SAMPLE_RATE,
        channelCount: 2,
      },
    },
  });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
  try {
    await context.audioWorklet.addModule(chrome.runtime.getURL('pcm-worklet.js'));
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    await context.close();
    throw error;
  }

  const source = context.createMediaStreamSource(stream);
  // The original recorder keeps the graph active via destination while the
  // zero-output worklet acts as a sink. Without this, the processor may never run.
  source.connect(context.destination);
  const node = new AudioWorkletNode(context, 'pcm-capture', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 2,
  });
  const chunks = [];
  const peakRef = { value: 0 };
  node.port.onmessage = ({ data }) => {
    if (data?.pcm) chunks.push(data.pcm);
    if (typeof data?.peak === 'number') peakRef.value = Math.max(peakRef.value, data.peak);
  };
  source.connect(node);
  await context.resume();

  recorder = {
    id: newId(),
    tabName: tabName || 'Onglet',
    startedAt: Date.now(),
    context,
    stream,
    source,
    node,
    chunks,
    peakRef,
    channels: 2,
  };
  broadcast({
    type: 'recording-state',
    recording: true,
    startedAt: recorder.startedAt,
    tabName: recorder.tabName,
  });
}

async function stopRecording() {
  const current = recorder;
  if (!current) return null;
  recorder = null;

  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 1000);
    current.node.port.onmessage = ({ data }) => {
      if (data?.pcm) current.chunks.push(data.pcm);
      if (typeof data?.peak === 'number') current.peakRef.value = Math.max(current.peakRef.value, data.peak);
      if (data?.flushed) {
        clearTimeout(timeout);
        resolve();
      }
    };
    current.node.port.postMessage({ type: 'stop' });
  });

  current.source.disconnect();
  current.node.disconnect();
  current.stream.getTracks().forEach((track) => track.stop());
  await current.context.close().catch(() => {});

  const interleaved = concatInt16(current.chunks);
  if (!interleaved.length) throw new Error('Aucun audio capturé');
  if (current.peakRef.value < 0.001) {
    broadcast({ type: 'recording-state', recording: false });
    broadcast({ type: 'recording-silent' });
    return null;
  }
  const wav = encodeWav(interleaved, current.channels, SAMPLE_RATE);
  const durationSeconds = interleaved.length / current.channels / SAMPLE_RATE;
  const recording = {
    id: current.id,
    name: `${current.tabName} — ${new Date(current.startedAt).toLocaleTimeString('fr-FR')}`,
    createdAt: current.startedAt,
    updatedAt: Date.now(),
    durationSeconds,
    sampleRate: SAMPLE_RATE,
    channels: current.channels,
    wav,
    reversed: reverseWav(await wav.arrayBuffer()),
    stems: {},
  };
  await saveRecording(recording);
  lastRecordingId = recording.id;
  broadcast({ type: 'recording-state', recording: false });
  broadcast({ type: 'recording-saved', recordingId: recording.id });
  return recording;
}

async function runStems(job) {
  if (!job?.recordingId) throw new Error('Enregistrement manquant');
  const recording = await getRecording(job.recordingId);
  if (!recording) throw new Error('Enregistrement introuvable');
  const decoded = await decodeWavBlob(recording.wav);
  const [left, right] = splitChannels(decoded.int16, decoded.channels);
  worker.postMessage(
    {
      type: 'separate',
      jobId: job.jobId || newId(),
      recordingId: recording.id,
      left,
      right,
    },
    [left.buffer, right.buffer]
  );
}

async function mixStemBlobs(blobs, gains, startSec, endSec) {
  if (!blobs.length) throw new Error('Aucune tige sélectionnée');
  const decoded = await Promise.all(blobs.map((blob) => decodeWavBlob(blob)));
  const sampleRate = decoded[0].sampleRate;
  const frames = Math.floor(decoded[0].int16.length / decoded[0].channels);
  const from = Math.max(0, Math.min(frames, Math.round(startSec * sampleRate)));
  const to = Math.max(from, Math.min(frames, Math.round(endSec * sampleRate)));
  const length = to - from;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  decoded.forEach((item, index) => {
    const channels = splitChannels(item.int16, item.channels);
    const gain = gains[index] ?? 1;
    for (let i = 0; i < length; i++) {
      left[i] += (channels[0][from + i] || 0) * gain;
      right[i] += (channels[channels.length - 1][from + i] || 0) * gain;
    }
  });
  return encodeWav(floatToInterleaved([left, right]), 2, sampleRate);
}

async function applyTrim({ recordingId, start, end }) {
  const recording = await getRecording(recordingId);
  if (!recording) throw new Error('Enregistrement introuvable');
  const wav = sliceWav(await recording.wav.arrayBuffer(), start, end);
  const stems = {};
  for (const name of STEM_NAMES) {
    const blob = recording.stems?.[name];
    if (blob) stems[name] = sliceWav(await blob.arrayBuffer(), start, end);
  }
  const next = {
    ...recording,
    wav,
    reversed: reverseWav(await wav.arrayBuffer()),
    stems,
    durationSeconds: end - start,
    trimmed: [start, end],
    updatedAt: Date.now(),
  };
  await saveRecording(next);
  broadcast({ type: 'recording-updated', recordingId });
  return { ok: true, durationSeconds: next.durationSeconds };
}

async function exportAudio({ recordingId, kind, start = 0, end = 0, stems = [], fileName }) {
  const recording = await getRecording(recordingId);
  if (!recording) throw new Error('Enregistrement introuvable');
  const to = end > start ? end : recording.durationSeconds;
  let blob;
  if (kind === 'original') {
    blob = sliceWav(await recording.wav.arrayBuffer(), start, to);
  } else if (kind === 'stems') {
    const blobs = stems.map((stem) => recording.stems?.[stem.id || stem]).filter(Boolean);
    blob = await mixStemBlobs(blobs, stems.map((stem) => stem.gain ?? 1), start, to);
  } else if (kind === 'mix') {
    const blobs = stems.map((stem) => recording.stems?.[stem.id || stem]).filter(Boolean);
    const mixed = await mixStemBlobs(blobs, stems.map((stem) => stem.gain ?? 1), start, to);
    const base = sliceWav(await recording.wav.arrayBuffer(), start, to);
    blob = mixStems(
      await base.arrayBuffer(),
      [await mixed.arrayBuffer()],
      [1],
      0,
      to - start
    );
  } else {
    throw new Error(`Export inconnu: ${kind}`);
  }

  const safeName = (fileName || `${recording.name.replace(/[^\w\- ]/g, '_')}.wav`)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const url = URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(url), 60000);

  let downloadId = null;
  let viaApi = false;
  if (typeof chrome.downloads?.download === 'function') {
    try {
      downloadId = await chrome.downloads.download({
        url,
        filename: safeName,
        conflictAction: 'uniquify',
        saveAs: false,
      });
      viaApi = true;
    } catch {
      // Brave can hide the downloads API in offscreen contexts: fall back below.
    }
  }
  if (!viaApi) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  broadcast({ type: 'export-done', downloadId, fileName: safeName });
  return { ok: true, downloadId, viaApi };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || message.target !== 'offscreen') return false;
  // Content scripts must go through the service worker, never directly here.
  if (sender?.id !== chrome.runtime.id || sender.tab) return false;
  touch();
  (async () => {
    busyCount++;
    try {
      let result = { ok: true };
      switch (message.type) {
        case 'get-state':
          result = {
            ok: true,
            recording: Boolean(recorder),
            startedAt: recorder?.startedAt ?? null,
            tabName: recorder?.tabName ?? '',
            lastRecordingId,
            modelStatus,
          };
          break;
        case 'start-recording':
          await startRecording(message);
          break;
        case 'stop-recording': {
          const recording = await stopRecording();
          result = { ok: true, recordingId: recording?.id ?? null };
          break;
        }
        case 'model-status':
          worker.postMessage({ type: 'status' });
          break;
        case 'model-download':
          activeDownload = true;
          worker.postMessage({ type: 'download' });
          break;
        case 'stems-run':
          activeStemJob = true;
          await runStems(message.job);
          break;
        case 'apply-trim':
          result = await applyTrim(message);
          break;
        case 'export-audio':
          result = await exportAudio(message);
          break;
        default:
          throw new Error(`Message offscreen inconnu: ${message.type}`);
      }
      respond?.(result);
    } catch (error) {
      if (message.type === 'model-download') activeDownload = false;
      if (message.type === 'stems-run') activeStemJob = false;
      respond?.({ ok: false, error: error.message });
      if (message.type === 'stems-run') {
        broadcast({
          type: 'stems-job',
          job: {
            jobId: message.job?.jobId,
            recordingId: message.job?.recordingId,
            kind: 'error',
            message: error.message,
          },
        });
      }
    } finally {
      busyCount--;
      touch();
    }
  })();
  return true;
});

worker.postMessage({ type: 'status' });
broadcast({ type: 'offscreen-ready' });
touch();

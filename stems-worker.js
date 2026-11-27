// Stem separation worker: ONNX Runtime Web 1.31.1 + Demucs STFT/ISTFT pipeline.
// Ported from the observed Sample+ worker (analysis only, no target code executed).
import { InferenceSession, Tensor, env } from './vendor/ort.all.min.mjs';

const MODEL_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';
const EXPECTED_SHA256 = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077';
const MODEL_CACHE = 'sample-stems';

const SAMPLE_RATE = 44100;
const FFT_SIZE = 4096;
const HOP_SIZE = 1024;
const TRAINING_SAMPLES = 343980;
const SPEC_BINS = 2048;
const SPEC_FRAMES = 336;
const SEGMENT_OVERLAP = 0.25;
const TRACKS = ['drums', 'bass', 'other', 'vocals'];

// ORT dynamically imports the .mjs from inside vendor/ort.all.min.mjs, so a
// relative path would resolve one directory too deep. Use absolute URLs.
const workerBase = self.location?.href || 'chrome-extension://local/stems-worker.js';
env.wasm.wasmPaths = {
  wasm: new URL('./vendor/ort-wasm-simd-threaded.asyncify.wasm', workerBase).href,
  mjs: new URL('./vendor/ort-wasm-simd-threaded.asyncify.mjs', workerBase).href,
};
env.wasm.numThreads = self.crossOriginIsolated ? 4 : 1;
env.wasm.simd = true;

const forwardTwiddles = new Map();
const inverseTwiddles = new Map();
const windows = new Map();

function post(type, data = {}, transfer = []) {
  self.postMessage({ type, ...data }, transfer);
}

function twiddles(size, inverse) {
  const cache = inverse ? inverseTwiddles : forwardTwiddles;
  if (cache.has(size)) return cache.get(size);
  const real = new Float32Array(size / 2);
  const imag = new Float32Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    const angle = (inverse ? 2 : -2) * Math.PI * i / size;
    real[i] = Math.cos(angle);
    imag[i] = Math.sin(angle);
  }
  const value = { real, imag };
  cache.set(size, value);
  return value;
}

function hann(size) {
  if (windows.has(size)) return windows.get(size);
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) out[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / size));
  windows.set(size, out);
  return out;
}

function reverseBits(value, bits) {
  let out = 0;
  let v = value;
  for (let i = 0; i < bits; i++) {
    out = (out << 1) | (v & 1);
    v >>= 1;
  }
  return out;
}

function fft(real, imag, size, inverse = false) {
  const bits = Math.log2(size) | 0;
  const table = twiddles(size, inverse);
  for (let i = 0; i < size; i++) {
    const j = reverseBits(i, bits);
    if (j > i) {
      let tmp = real[i]; real[i] = real[j]; real[j] = tmp;
      tmp = imag[i]; imag[i] = imag[j]; imag[j] = tmp;
    }
  }
  for (let len = 2; len <= size; len *= 2) {
    const half = len / 2;
    const step = size / len;
    for (let base = 0; base < size; base += len) {
      for (let k = 0; k < half; k++) {
        const tw = k * step;
        const wr = table.real[tw];
        const wi = table.imag[tw];
        const a = base + k;
        const b = a + half;
        const tr = real[b] * wr - imag[b] * wi;
        const ti = real[b] * wi + imag[b] * wr;
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;
        real[a] += tr;
        imag[a] += ti;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < size; i++) {
      real[i] /= size;
      imag[i] /= size;
    }
  }
}

function stft(signal, size, hop) {
  const numFrames = Math.floor((signal.length - size) / hop) + 1;
  const numBins = size / 2 + 1;
  const real = new Float32Array(numFrames * numBins);
  const imag = new Float32Array(numFrames * numBins);
  const window = hann(size);
  const scale = 1 / Math.sqrt(size);
  const frame = new Float32Array(size);
  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;
    for (let i = 0; i < size; i++) frame[i] = signal[offset + i] * window[i];
    const fre = new Float32Array(size);
    const fim = new Float32Array(size);
    fre.set(frame);
    fft(fre, fim, size, false);
    const out = f * numBins;
    for (let k = 0; k < numBins; k++) {
      real[out + k] = fre[k] * scale;
      imag[out + k] = fim[k] * scale;
    }
  }
  return { real, imag, numFrames, numBins };
}

function istft(specReal, specImag, numFrames, numBins, size, hop, outputLength) {
  const outLength = outputLength || (numFrames - 1) * hop + size;
  const out = new Float32Array(outLength);
  const weight = new Float32Array(outLength);
  const window = hann(size);
  const scale = Math.sqrt(size);
  const timeRe = new Float32Array(size);
  const timeIm = new Float32Array(size);
  for (let f = 0; f < numFrames; f++) {
    timeRe.fill(0);
    timeIm.fill(0);
    for (let k = 0; k < numBins && k < size; k++) {
      timeRe[k] = specReal[f * numBins + k];
      timeIm[k] = specImag[f * numBins + k];
    }
    for (let k = 1; k < numBins && k < size - 1; k++) {
      timeRe[size - k] = timeRe[k];
      timeIm[size - k] = -timeIm[k];
    }
    fft(timeRe, timeIm, size, true);
    const start = f * hop;
    for (let i = 0; i < size && start + i < outLength; i++) {
      out[start + i] += timeRe[i] * window[i] * scale;
      weight[start + i] += window[i] * window[i];
    }
  }
  for (let i = 0; i < outLength; i++) {
    if (weight[i] > 1e-8) out[i] /= weight[i];
  }
  return out;
}

function mirrorPad(signal, left, right) {
  const length = signal.length;
  const out = new Float32Array(left + length + right);
  for (let i = 0; i < left; i++) {
    const idx = Math.min(left - i, length - 1);
    out[i] = signal[Math.max(0, idx)];
  }
  out.set(signal, left);
  for (let i = 0; i < right; i++) {
    const idx = Math.max(0, length - 2 - i);
    out[left + length + i] = signal[idx];
  }
  return out;
}

function prepareSegment(leftSegment, rightSegment) {
  const left = new Float32Array(TRAINING_SAMPLES);
  const right = new Float32Array(TRAINING_SAMPLES);
  const available = Math.min(TRAINING_SAMPLES, leftSegment.length);
  left.set(leftSegment.subarray(0, available));
  right.set(rightSegment.subarray(0, available));

  const padLeft = Math.floor(HOP_SIZE / 2) * 3;
  const padRight = Math.ceil(TRAINING_SAMPLES / HOP_SIZE) * HOP_SIZE + padLeft - TRAINING_SAMPLES;
  const paddedLeft = mirrorPad(left, padLeft, padRight);
  const paddedRight = mirrorPad(right, padLeft, padRight);
  const edge = FFT_SIZE / 2;
  const stftLeft = stft(mirrorPad(paddedLeft, edge, edge), FFT_SIZE, HOP_SIZE);
  const stftRight = stft(mirrorPad(paddedRight, edge, edge), FFT_SIZE, HOP_SIZE);

  const magSpec = new Float32Array(4 * SPEC_BINS * SPEC_FRAMES);
  for (let f = 0; f < SPEC_FRAMES; f++) {
    const t = f + 2;
    for (let k = 0; k < SPEC_BINS; k++) {
      const idx = t * stftLeft.numBins + k;
      const dst = k * SPEC_FRAMES + f;
      magSpec[0 * SPEC_BINS * SPEC_FRAMES + dst] = stftLeft.real[idx];
      magSpec[1 * SPEC_BINS * SPEC_FRAMES + dst] = stftLeft.imag[idx];
      magSpec[2 * SPEC_BINS * SPEC_FRAMES + dst] = stftRight.real[idx];
      magSpec[3 * SPEC_BINS * SPEC_FRAMES + dst] = stftRight.imag[idx];
    }
  }

  const waveform = new Float32Array(2 * TRAINING_SAMPLES);
  waveform.set(left, 0);
  waveform.set(right, TRAINING_SAMPLES);
  return { waveform, magSpec, originalLength: available };
}

function parseMask(data) {
  const plane = SPEC_BINS * SPEC_FRAMES;
  const tracks = [];
  for (let i = 0; i < TRACKS.length; i++) {
    const base = i * 4 * plane;
    tracks.push({
      leftReal: data.subarray(base, base + plane),
      leftImag: data.subarray(base + plane, base + 2 * plane),
      rightReal: data.subarray(base + 2 * plane, base + 3 * plane),
      rightImag: data.subarray(base + 3 * plane, base + 4 * plane),
    });
  }
  return tracks;
}

function istftMask(mask, targetLength) {
  const bins = SPEC_BINS;
  const frames = SPEC_FRAMES;
  const cols = bins + 1;
  const rows = frames + 4;
  const leftReal = new Float32Array(rows * cols);
  const leftImag = new Float32Array(rows * cols);
  const rightReal = new Float32Array(rows * cols);
  const rightImag = new Float32Array(rows * cols);
  for (let f = 0; f < frames; f++) {
    const row = (f + 2) * cols;
    for (let k = 0; k < bins; k++) {
      const src = k * frames + f;
      leftReal[row + k] = mask.leftReal[src];
      leftImag[row + k] = mask.leftImag[src];
      rightReal[row + k] = mask.rightReal[src];
      rightImag[row + k] = mask.rightImag[src];
    }
  }
  const outputLength = (rows - 1) * HOP_SIZE + FFT_SIZE;
  const trim = FFT_SIZE / 2 + Math.floor(HOP_SIZE / 2) * 3;
  const l = istft(leftReal, leftImag, rows, cols, FFT_SIZE, HOP_SIZE, outputLength).subarray(trim, trim + targetLength);
  const r = istft(rightReal, rightImag, rows, cols, FFT_SIZE, HOP_SIZE, outputLength).subarray(trim, trim + targetLength);
  return { left: new Float32Array(l), right: new Float32Array(r) };
}

async function sha256(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function cachedModel() {
  try {
    return await (await caches.open(MODEL_CACHE)).match(MODEL_URL);
  } catch {
    return undefined;
  }
}

async function downloadModel() {
  const cache = await caches.open(MODEL_CACHE);
  const existing = await cache.match(MODEL_URL);
  if (existing) return await existing.arrayBuffer();

  const response = await fetch(MODEL_URL, { mode: 'cors' });
  if (!response.ok || !response.body) throw new Error(`Model download failed (${response.status})`);
  const total = Number(response.headers.get('content-length')) || 0;
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  let lastPct = -1;
  let lastPost = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const now = performance.now();
    const pct = total ? Math.floor((received / total) * 100) : -1;
    if (pct !== lastPct && (now - lastPost > 150 || pct === 100)) {
      lastPct = pct;
      lastPost = now;
      post('download-progress', { received, total });
    }
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const hash = await sha256(bytes.buffer);
  if (hash !== EXPECTED_SHA256) throw new Error(`Model checksum mismatch (${hash})`);
  await cache.put(MODEL_URL, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  post('download-progress', { received, total: received });
  return bytes.buffer;
}

let sessionPromise = null;
async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      post('status', { status: 'loading-model' });
      const buffer = await downloadModel();
      post('status', { status: 'creating-session' });
      const providers = [];
      if (typeof navigator !== 'undefined' && navigator.gpu) providers.push('webgpu');
      providers.push('wasm');
      let lastError = null;
      for (const backend of providers) {
        try {
          const created = await InferenceSession.create(buffer, {
            executionProviders: [backend],
            graphOptimizationLevel: 'basic',
          });
          post('status', { status: 'ready', backend });
          return created;
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError || new Error('Aucun backend ONNX disponible');
    })().catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

function findOutputs(session, results) {
  let time = null;
  let mask = null;
  for (const name of session.outputNames) {
    const tensor = results[name];
    const dims = tensor?.dims || [];
    if (dims.length === 4 && dims[2] === 2) time = tensor;
    if (dims.length === 5 && dims[2] === 4) mask = tensor;
  }
  if (!time) throw new Error('Could not find time-domain output tensor');
  return { time, mask };
}

async function separate({ left, right, jobId, recordingId }) {
  if (!left || !right || !left.length) throw new Error('No audio received');
  const session = await getSession();
  post('status', { status: 'separating' });

  const length = left.length;
  const stride = Math.floor(TRAINING_SAMPLES * (1 - SEGMENT_OVERLAP));
  const numSegments = Math.ceil((length - TRAINING_SAMPLES) / stride) + 1;
  const stems = TRACKS.map(() => ({ left: new Float32Array(length), right: new Float32Array(length) }));
  const normalization = new Float32Array(length);

  for (let offset = 0; offset < length; offset += stride) {
    const segmentLength = Math.min(offset + TRAINING_SAMPLES, length) - offset;
    const leftSegment = left.subarray(offset, offset + segmentLength);
    const rightSegment = right.subarray(offset, offset + segmentLength);
    const prepared = prepareSegment(leftSegment, rightSegment);
    const feeds = {};
    feeds[session.inputNames[0]] = new Tensor('float32', prepared.waveform, [1, 2, TRAINING_SAMPLES]);
    if (session.inputNames.length > 1) {
      feeds[session.inputNames[1]] = new Tensor('float32', prepared.magSpec, [1, 4, SPEC_BINS, SPEC_FRAMES]);
    }
    const results = await session.run(feeds);
    const { time, mask } = findOutputs(session, results);
    const timeData = time.data;
    const [, , channels, samples] = time.dims;

    let reconstructed = null;
    if (mask) reconstructed = parseMask(mask.data).map((m) => istftMask(m, samples));

    const envelope = new Float32Array(segmentLength);
    for (let i = 0; i < segmentLength; i++) {
      envelope[i] = Math.min(i / (stride * 0.5), 1, (segmentLength - i) / (stride * 0.5), 1);
    }

    for (let trackIndex = 0; trackIndex < TRACKS.length; trackIndex++) {
      const track = stems[trackIndex];
      const base = trackIndex * channels * samples;
      for (let i = 0; i < segmentLength && offset + i < length; i++) {
        const l = timeData[base + 0 * samples + i] + (reconstructed ? reconstructed[trackIndex].left[i] : 0);
        const r = timeData[base + 1 * samples + i] + (reconstructed ? reconstructed[trackIndex].right[i] : 0);
        track.left[offset + i] += l * envelope[i];
        track.right[offset + i] += r * envelope[i];
      }
    }
    for (let i = 0; i < segmentLength && offset + i < length; i++) normalization[offset + i] += envelope[i];
    post('progress', { jobId, recordingId, progress: Math.min(0.99, (offset + segmentLength) / length) });
  }

  for (const track of stems) {
    for (let i = 0; i < length; i++) {
      if (normalization[i] > 0) {
        track.left[i] /= normalization[i];
        track.right[i] /= normalization[i];
      }
    }
  }
  const result = {};
  const transfer = [];
  for (let i = 0; i < TRACKS.length; i++) {
    result[TRACKS[i]] = { left: stems[i].left, right: stems[i].right };
    transfer.push(stems[i].left.buffer, stems[i].right.buffer);
  }
  post('stems', { jobId, recordingId, stems: result }, transfer);
}

self.onmessage = async ({ data }) => {
  const message = data || {};
  try {
    if (message.type === 'status') {
      post('status', { status: (await cachedModel()) ? 'cached' : 'not-downloaded' });
    } else if (message.type === 'download') {
      await downloadModel();
      post('downloaded');
    } else if (message.type === 'separate') {
      await separate(message);
    } else {
      throw new Error(`Unknown message type: ${message.type}`);
    }
  } catch (error) {
    post('error', {
      jobId: message.jobId,
      recordingId: message.recordingId,
      message: String(error?.message || error),
    });
  }
};

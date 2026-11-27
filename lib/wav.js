// Minimal 16-bit PCM WAV helpers (no dependencies).

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export function wavHeader(channels, sampleRate, dataBytes) {
  const buffer = new ArrayBuffer(HEADER_BYTES);
  const view = new DataView(buffer);
  const blockAlign = channels * BYTES_PER_SAMPLE;
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buffer);
}

function clamp16(value) {
  const v = Math.max(-1, Math.min(1, value));
  return v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
}

export function encodeWav(interleaved, channels, sampleRate) {
  const header = wavHeader(channels, sampleRate, interleaved.byteLength);
  const out = new Uint8Array(HEADER_BYTES + interleaved.byteLength);
  out.set(header, 0);
  out.set(new Uint8Array(interleaved.buffer, interleaved.byteOffset, interleaved.byteLength), HEADER_BYTES);
  return new Blob([out], { type: 'audio/wav' });
}

export function decodeWav(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (arrayBuffer.byteLength < HEADER_BYTES) throw new Error('WAV trop court');
  const ascii = (offset) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  if (ascii(0) !== 'RIFF' || ascii(8) !== 'WAVE') throw new Error('Pas un WAV');

  let channels = 0;
  let sampleRate = 0;
  let dataOffset = 0;
  let dataBytes = 0;
  let offset = 12;
  while (offset + 8 <= arrayBuffer.byteLength) {
    const id = ascii(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (id === 'fmt ' && start + 16 <= arrayBuffer.byteLength) {
      channels = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
      const bits = view.getUint16(start + 14, true);
      if (bits !== 16) throw new Error('Seul le WAV 16 bits est supporté');
    } else if (id === 'data') {
      dataOffset = start;
      dataBytes = size;
    }
    offset = start + size + (size % 2);
  }
  if (!channels || !sampleRate || !dataBytes) throw new Error('WAV invalide');
  const bytes = new Uint8Array(arrayBuffer, dataOffset, dataBytes);
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(dataBytes / 2));
  return { channels, sampleRate, int16 };
}

// IndexedDB returns Blobs; decodeWav needs a synchronous ArrayBuffer.
export async function decodeWavBlob(blob) {
  return decodeWav(await blob.arrayBuffer());
}

export function interleave(channelsData) {
  const frames = channelsData[0].length;
  const out = new Int16Array(frames * channelsData.length);
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < channelsData.length; ch++) {
      out[i * channelsData.length + ch] = channelsData[ch][i];
    }
  }
  return out;
}

export function splitChannels(int16, channels) {
  const frames = Math.floor(int16.length / channels);
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < channels; ch++) {
      out[ch][i] = int16[i * channels + ch] / (int16[i * channels + ch] < 0 ? 0x8000 : 0x7fff);
    }
  }
  return out;
}

export function floatToInterleaved(channelsData) {
  return interleave(
    channelsData.map((channel) => {
      const out = new Int16Array(channel.length);
      for (let i = 0; i < channel.length; i++) out[i] = clamp16(channel[i]);
      return out;
    })
  );
}

export function reverseWav(arrayBuffer) {
  const { channels, sampleRate, int16 } = decodeWav(arrayBuffer);
  const frames = Math.floor(int16.length / channels);
  const reversed = new Int16Array(int16.length);
  for (let i = 0; i < frames; i++) {
    const src = (frames - 1 - i) * channels;
    const dst = i * channels;
    for (let ch = 0; ch < channels; ch++) reversed[dst + ch] = int16[src + ch];
  }
  return encodeWav(reversed, channels, sampleRate);
}

export function sliceWav(arrayBuffer, startSec, endSec) {
  const { channels, sampleRate, int16 } = decodeWav(arrayBuffer);
  const frames = Math.floor(int16.length / channels);
  const from = Math.max(0, Math.min(frames, Math.round(startSec * sampleRate)));
  const to = Math.max(from, Math.min(frames, Math.round(endSec * sampleRate)));
  const out = int16.slice(from * channels, to * channels);
  return encodeWav(out, channels, sampleRate);
}

// Overwrite [start,end] with the (gain-weighted) sum of stems.
export function mixStems(arrayBuffer, stemBuffers, gains, startSec, endSec) {
  const main = decodeWav(arrayBuffer);
  const { channels, sampleRate, int16 } = main;
  const frames = Math.floor(int16.length / channels);
  const from = Math.max(0, Math.min(frames, Math.round(startSec * sampleRate)));
  const to = Math.max(from, Math.min(frames, Math.round(endSec * sampleRate)));
  const stems = stemBuffers.map((buffer) => decodeWav(buffer));
  const out = new Int16Array(int16);

  for (let frame = from; frame < to; frame++) {
    for (let ch = 0; ch < channels; ch++) {
      let sum = 0;
      for (let s = 0; s < stems.length; s++) {
        const stem = stems[s];
        const stemFrames = Math.floor(stem.int16.length / stem.channels);
        const index = frame - from;
        if (index >= stemFrames) continue;
        const raw = stem.int16[index * stem.channels + Math.min(ch, stem.channels - 1)];
        const normalized = raw < 0 ? raw / 0x8000 : raw / 0x7fff;
        sum += normalized * (gains[s] ?? 1);
      }
      out[frame * channels + ch] = clamp16(sum);
    }
  }
  return encodeWav(out, channels, sampleRate);
}

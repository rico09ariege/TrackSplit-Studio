// AudioWorklet processor: Float32 -> interleaved Int16 batches.
// Mirrors the observed behaviour of the shipped Sample recorder.

class PCMCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._active = true;
    this._buffer = null;
    this._offset = 0;
    this._batchSize = 8192;
    this._channels = 0;
    this._peak = 0;

    this.port.onmessage = (event) => {
      if (event.data?.type === 'stop') {
        if (this._buffer && this._offset > 0) this._flush();
        this._active = false;
        this.port.postMessage({ flushed: true });
      }
    };
  }

  process(inputs) {
    if (!this._active) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channels = input.length;
    const block = input[0].length;

    if (!this._buffer) {
      this._channels = channels;
      this._buffer = new Int16Array(this._batchSize * channels);
    }

    for (let i = 0; i < block; i++) {
      for (let ch = 0; ch < channels; ch++) {
        const s = input[ch][i];
        const magnitude = s < 0 ? -s : s;
        if (magnitude > this._peak) this._peak = magnitude;
        const clamped = s > 1 ? 1 : s < -1 ? -1 : s;
        this._buffer[this._offset * channels + ch] =
          clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      }
      this._offset++;
    }

    if (this._offset >= this._batchSize) this._flush();
    return true;
  }

  _flush() {
    const data = this._buffer.slice(0, this._offset * this._channels);
    this.port.postMessage({ pcm: data, peak: this._peak }, [data.buffer]);
    this._buffer = new Int16Array(this._batchSize * this._channels);
    this._offset = 0;
  }
}

registerProcessor('pcm-capture', PCMCaptureProcessor);

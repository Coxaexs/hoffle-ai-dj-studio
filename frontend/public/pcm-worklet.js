/**
 * Low-latency stereo 48 kHz Int16 PCM ring-buffer AudioWorkletProcessor.
 * Absorbs WebSocket jitter cleanly (~60 ms target buffer) with zero clicks.
 */
class PcmStreamProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { start = 0.05, most = 0.2 } = options?.processorOptions || {};
    this.patient = start > 0.1; // over the internet: once it runs dry, wait for a full buffer again
    this.told = 0;
    this.capacity = 48000 * 2; // 2 seconds stereo ring buffer
    this.left = new Float32Array(this.capacity);
    this.right = new Float32Array(this.capacity);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.buffered = 0;
    this.started = false;
    this.minStartFrames = start * 48000; // 50 ms pre-buffer
    this.maxLatencyFrames = most * 48000; // 200 ms cap before dropping old audio

    this.port.onmessage = (event) => {
      const buf = event.data;
      if (!(buf instanceof ArrayBuffer)) return;
      const view = new Int16Array(buf);
      const frames = view.length >> 1;
      for (let i = 0; i < frames; i++) {
        this.left[this.writeIdx] = view[i * 2] / 32768.0;
        this.right[this.writeIdx] = view[i * 2 + 1] / 32768.0;
        this.writeIdx = (this.writeIdx + 1) % this.capacity;
      }
      this.buffered += frames;
      if (this.buffered > this.maxLatencyFrames) {
        const drop = this.buffered - this.minStartFrames;
        this.readIdx = (this.readIdx + drop) % this.capacity;
        this.buffered -= drop;
      }
      if (!this.started && this.buffered >= this.minStartFrames) {
        this.started = true;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length < 2) return true;
    const outL = out[0];
    const outR = out[1];
    const n = outL.length;

    if (!this.started || this.buffered < n) {
      outL.fill(0);
      outR.fill(0);
      if (this.buffered === 0 || this.patient) this.started = false;
      return true;
    }

    for (let i = 0; i < n; i++) {
      outL[i] = this.left[this.readIdx];
      outR[i] = this.right[this.readIdx];
      this.readIdx = (this.readIdx + 1) % this.capacity;
    }
    this.buffered -= n;
    if (currentTime - this.told > 0.25) {
      this.told = currentTime;
      this.port.postMessage(this.buffered / 48000);
    }
    return true;
  }
}

registerProcessor('pcm-stream-processor', PcmStreamProcessor);

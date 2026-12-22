/**
 * GoldSea AI Live Voice AudioWorklet Processor
 * Resamples browser microphone input (e.g. 48kHz / 44.1kHz) to 16kHz signed 16-bit PCM
 * and posts low-latency chunks (~64ms = 1024 samples) with RMS energy level for orb + barge-in.
 */
class GoldSeaMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    this.chunkSize = 1024; // ~64ms at 16kHz
    this.buffer = new Int16Array(this.chunkSize);
    this.bufferOffset = 0;
    this.resampleRemainder = 0;
    this.muted = false;

    this.port.onmessage = (event) => {
      if (event.data && event.data.type === 'mute') {
        this.muted = Boolean(event.data.muted);
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const channelData = input[0];

    // Compute RMS energy for visualizer & barge-in even when evaluating silence
    let sumSq = 0;
    for (let i = 0; i < channelData.length; i++) {
      const s = channelData[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / channelData.length);

    if (this.muted) {
      this.port.postMessage({ type: 'level', rms: 0 });
      return true;
    }

    const ratio = sampleRate / this.targetSampleRate;
    let pos = this.resampleRemainder;

    while (pos < channelData.length) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = channelData[idx];
      const s1 = idx + 1 < channelData.length ? channelData[idx + 1] : s0;
      const sample = s0 + (s1 - s0) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.buffer[this.bufferOffset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      if (this.bufferOffset >= this.chunkSize) {
        const out = this.buffer.slice(0);
        this.port.postMessage(
          { type: 'audio', pcm: out.buffer, rms },
          [out.buffer]
        );
        this.bufferOffset = 0;
      }

      pos += ratio;
    }
    this.resampleRemainder = pos - channelData.length;

    return true;
  }
}

registerProcessor('goldsea-mic-processor', GoldSeaMicProcessor);

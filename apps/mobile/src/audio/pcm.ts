const targetRate = 16_000;
const samplesPerChunk = 1_600;

const clamp16 = (value: number) => Math.max(-1, Math.min(1, value));

const concatFloat32 = (left: Float32Array, right: Float32Array) => {
  if (!left.length) return right;
  const merged = new Float32Array(left.length + right.length);
  merged.set(left);
  merged.set(right, left.length);
  return merged;
};

const downmixInt16 = (data: ArrayBuffer, channels: number) => {
  const view = new DataView(data);
  const frames = Math.floor(data.byteLength / 2 / channels);
  const mono = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      sum += view.getInt16((frame * channels + channel) * 2, true) / 32768;
    }
    mono[frame] = sum / channels;
  }
  return mono;
};

export class Pcm16Chunker {
  private carry = new Float32Array(0);
  private readIndex = 0;
  private pendingSamples: number[] = [];

  constructor(private sourceRate: number = targetRate) {}

  reset(sourceRate = targetRate) {
    this.sourceRate = sourceRate;
    this.carry = new Float32Array(0);
    this.readIndex = 0;
    this.pendingSamples = [];
  }

  processFloat32(input: Float32Array, sourceRate = this.sourceRate) {
    this.sourceRate = sourceRate;
    const source = concatFloat32(this.carry, input);
    const ratio = sourceRate / targetRate;
    while (this.readIndex + 1 < source.length) {
      const index = Math.floor(this.readIndex);
      const fraction = this.readIndex - index;
      const sample = source[index] + (source[index + 1] - source[index]) * fraction;
      this.pendingSamples.push(Math.round(clamp16(sample) * (sample < 0 ? 32768 : 32767)));
      this.readIndex += ratio;
    }

    const keepFrom = Math.max(0, Math.floor(this.readIndex));
    this.carry = source.slice(keepFrom);
    this.readIndex -= keepFrom;
    return this.flushChunks();
  }

  processInt16(data: ArrayBuffer, sourceRate: number, channels = 1) {
    return this.processFloat32(downmixInt16(data, channels), sourceRate);
  }

  private flushChunks() {
    const chunks: ArrayBuffer[] = [];
    while (this.pendingSamples.length >= samplesPerChunk) {
      const view = new DataView(new ArrayBuffer(samplesPerChunk * 2));
      this.pendingSamples.splice(0, samplesPerChunk).forEach((sample, index) => {
        view.setInt16(index * 2, sample, true);
      });
      chunks.push(view.buffer);
    }
    return chunks;
  }
}

export const downmixWebAudio = (buffer: AudioBuffer) => {
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < buffer.length; index += 1) mono[index] += data[index] / buffer.numberOfChannels;
  }
  return mono;
};

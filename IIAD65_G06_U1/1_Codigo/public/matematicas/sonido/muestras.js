const windowSeconds = 0.025;

function frameSize(rate) {
  return Math.round(rate * windowSeconds);
}

function measure(samples, start, end) {
  let squares = 0;
  let low = 0;
  let high = 0;
  for (let i = start; i < end; i++) {
    const sample = samples[i];
    squares += sample * sample;
    low = Math.min(low, sample);
    high = Math.max(high, sample);
  }
  return { rms: Math.sqrt(squares / (end - start)), low, high, start, end };
}

function analyze(samples, rate) {
  const size = frameSize(rate);
  const frames = [];
  for (let start = 0; start < samples.length; start += size) {
    frames.push(measure(samples, start, Math.min(start + size, samples.length)));
  }
  return frames;
}

function limit(sample) {
  return Math.max(-1, Math.min(1, sample));
}

function editedRms(samples, frame, gain) {
  if (Math.max(frame.high, -frame.low) * gain <= 1) return undefined;
  let squares = 0;
  for (let i = frame.start; i < frame.end; i++) {
    const sample = limit(samples[i] * gain);
    squares += sample * sample;
  }
  return Math.sqrt(squares / (frame.end - frame.start));
}

function renderedSamples(samples, frames, gains, start, end, stats) {
  const output = samples.slice(start, end);
  if (!gains) return output;
  for (let f = 0; f < frames.length; f++) {
    const first = Math.max(frames[f].start, start);
    const last = Math.min(frames[f].end, end);
    const gain = gains[f];
    if (gain === 1) continue;
    for (let i = first; i < last; i++) {
      const scaled = samples[i] * gain;
      const clamped = limit(scaled);
      if (stats && scaled !== clamped) stats.clipped++;
      output[i - start] = clamped;
    }
  }
  return output;
}

function peakAmplitude(measurement) {
  return Math.max(-measurement.low, measurement.high);
}

function rmsToDbfs(rms) {
  return 20 * Math.log10(rms);
}

export { peakAmplitude, rmsToDbfs, frameSize, measure, analyze, limit, editedRms, renderedSamples };

const rate = 24000;
function generate(kind, frequency = 220) {
  if (!["crescendo", "heartbeat", "tone", "silence"].includes(kind)) throw new Error("Ejemplo desconocido.");
  const seconds = kind === "heartbeat" ? 6 : 4;
  const samples = new Float32Array(seconds * rate);
  if (kind === "tone" && ![110, 220, 440, 880].includes(frequency)) throw new Error("Elige una frecuencia disponible.");
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const fade = Math.min(1, t / .02, (seconds - t) / .02);
    if (kind === "crescendo") samples[i] = .75 * (t / seconds) * Math.sin(2 * Math.PI * 180 * t) * fade;
    if (kind === "tone") samples[i] = .35 * Math.sin(2 * Math.PI * frequency * t) * fade;
    if (kind === "heartbeat") {
      const phase = t % 1;
      const pulse = (x, strength) => x >= 0 && x < .22 ? strength * Math.sin(2 * Math.PI * 65 * x) * Math.sin(Math.PI * x / .22) ** 2 : 0;
      samples[i] = (pulse(phase, .75) + pulse(phase - .26, .45)) * fade;
    }
  }
  const names = { crescendo: "Crescendo", heartbeat: "Pulso sintético", tone: "Tono de " + frequency + " Hz", silence: "Silencio" };
  return { samples, rate, name: names[kind] };
}

function demoAudio() {
  const rate = 24000;
  const samples = new Float32Array(3 * rate);
  let seed = 19873;
  for (const [at, strength] of [[0.45, 0.83], [1.27, 1], [2.13, 0.72]]) {
    for (let i = 0; i < rate * 0.29; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const t = i / rate;
      const attack = Math.min(1, t / 0.006);
      const envelope = attack * (0.64 * Math.exp(-16 * t) + 0.36 * Math.exp(-5 * t));
      const tone = Math.sin(2 * Math.PI * 380 * t) * Math.exp(-15 * t);
      samples[Math.round(at * rate) + i] = strength * envelope * (noise * 0.82 + tone * 0.18);
    }
  }
  return { samples, rate };
}

export { generate, demoAudio };

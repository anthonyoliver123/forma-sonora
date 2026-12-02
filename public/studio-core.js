(function (root) {
  "use strict";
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
  function toBase64(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  function serialize(clip, gains, selection) {
    const bytes = new Uint8Array(clip.samples.length * 4);
    const view = new DataView(bytes.buffer);
    clip.samples.forEach((value, i) => view.setFloat32(i * 4, value, true));
    return JSON.stringify({ format: "forma-sonora", version: 1, name: clip.name, rate: clip.rate,
      encoding: "float32-le", samples: toBase64(bytes), gains, selection });
  }
  function parse(text) {
    if (text.length > 9 * 1024 * 1024) throw new Error("La sesión es demasiado grande (máximo 9 MB).");
    const data = JSON.parse(text);
    if (data?.format !== "forma-sonora" || data.version !== 1 || data.encoding !== "float32-le") throw new Error("El archivo no es una sesión de Forma Sonora compatible.");
    if (!Number.isInteger(data.rate) || data.rate < 8000 || data.rate > 96000 || typeof data.samples !== "string") throw new Error("La sesión contiene un audio inválido.");
    if (data.samples.length > 15 * data.rate * 4 * 4 / 3 + 8) throw new Error("La sesión supera los 15 segundos.");
    const binary = atob(data.samples);
    if (!binary.length || binary.length % 4 || binary.length / 4 > 15 * data.rate) throw new Error("La sesión contiene muestras incompletas o supera los 15 segundos.");
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const samples = new Float32Array(bytes.length / 4);
    for (let i = 0; i < samples.length; i++) {
      const value = view.getFloat32(i * 4, true);
      if (!Number.isFinite(value) || Math.abs(value) > 1) throw new Error("La sesión contiene muestras fuera de escala.");
      samples[i] = value;
    }
    const count = Math.ceil(samples.length / Math.round(data.rate * .025));
    if (!Array.isArray(data.gains) || data.gains.length !== count || !data.gains.every(x => Number.isFinite(x) && x >= 0 && x <= 2)) throw new Error("Las ganancias de la sesión no son válidas.");
    const s = data.selection;
    if (!Array.isArray(s) || s.length !== 2 || !s.every(Number.isInteger) || s[0] < 0 || s[1] <= s[0] || s[1] > count) throw new Error("La selección de la sesión no es válida.");
    return { samples, rate: data.rate, name: typeof data.name === "string" ? data.name.slice(0, 100) : "Sesión recuperada", gains: data.gains, selection: s };
  }
  root.FormaCore = Object.freeze({ generate, serialize, parse });
})(typeof window === "undefined" ? globalThis : window);

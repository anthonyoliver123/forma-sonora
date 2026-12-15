import { radiusFromRms, axisAt } from "../../matematicas/geometria/anillos.js";
import { refreshMath } from "../../matematicas/panel/indicadores.js";
import { maxSeconds, readAudio, writeWav } from "../../audio/archivos/formatos.js";
import { frameSize, measure, analyze, editedRms as audioEditedRms, renderedSamples } from "../../matematicas/sonido/muestras.js";
import { demoAudio } from "../../audio/ejemplos/generadores.js";
import { createViewer } from "../../graficos/render/visor.js";
import { rangeAtTimes, makeMesh, makeWaveMesh } from "../../graficos/geometria/malla.js";

// Controles, línea de tiempo y reproducción.
const $ = id => document.getElementById(id);
const captureUrl = new URL("../../audio/captura/procesador.js", import.meta.url);
const wave = $("wave");
const pen = wave.getContext("2d");
const timeFormat = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mathFormat = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 4 });
let viewer;
let context;
let clip;
let recorder;
let starting;
let loading = false;
let selection = [0, 0];
let gains = [];
let playback;
let preview = "edited";
let inspected = -1;
let isolateRing = false;
let isolateSelection = false;
let sectionView = "full";
let drag;
let sceneQueued = false;
let history = [];
let historyIndex = -1;
let loopEnabled = false;
let playbackSpeed = 1;
const micSilencePeak = 0.0001;
const waveColors = {
  dark: { selection: "#244640", grid: "#304457", axis: "#516276", signal: "#80b8fd", selected: "#79e8c9",
    edge: "#68e4c2", probe: "#ffd477", cursor: "#f4f6f8" },
  light: { selection: "#d7eee8", grid: "#d2dfeb", axis: "#8a9fb3", signal: "#306eb1", selected: "#087763",
    edge: "#076d5b", probe: "#8f5900", cursor: "#172638" }
};
let theme = "dark";
const palettes = {
  ocean: { dark: ["#529ef2", "#52fabc"], light: ["#2e75c7", "#0f9175"] },
  sunset: { dark: ["#f48b63", "#be9eff"], light: ["#ca4b26", "#774ab9"] },
  forest: { dark: ["#42c77e", "#93d7f5"], light: ["#18844f", "#2b7eaf"] },
  lavender: { dark: ["#b69aff", "#f790bc"], light: ["#7752c4", "#b43b73"] },
  graphite: { dark: ["#abb8cc", "#68e4c2"], light: ["#56667d", "#107e75"] }
};
let palette = "ocean";
let customColor = "#529ef2";

async function listMicrophones() {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const select = $("mic-input");
    const selected = select.value;
    const options = [new Option("Predeterminado", "")];
    for (const device of devices) {
      if (device.kind !== "audioinput" || !device.deviceId || device.deviceId === "default" || device.deviceId === "communications") continue;
      options.push(new Option(device.label || "Micrófono " + options.length, device.deviceId));
    }
    select.replaceChildren(...options);
    select.value = options.some(option => option.value === selected) ? selected : "";
  } catch {
    // El navegador puede ocultar las entradas hasta conceder el permiso.
  }
}

function graphicsError() {
  $("graphics-error").hidden = false;
  for (const id of ["surface", "wire", "zoom-in", "zoom-out", "camera-reset"]) $(id).disabled = true;
}

try { viewer = createViewer($("viewer"), graphicsError); }
catch (error) { console.error(error); graphicsError(); }

function rgb(hex) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
}

function applyPalette() {
  const custom = palette === "custom";
  let [surface, selected] = palettes[custom ? "ocean" : palette][theme];
  if (custom) {
    surface = customColor;
    const main = rgb(surface);
    if (rgb(selected).reduce((sum, channel, i) => sum + (channel - main[i]) ** 2, 0) < 0.18) {
      selected = palettes.lavender[theme][1];
    }
  }
  viewer?.setColors(rgb(surface), rgb(selected));
  $("viewer-legend").style.backgroundColor = selected;
  $("palette-custom").setAttribute("data-active", String(custom));
  for (const [name, colors] of Object.entries(palettes)) {
    const button = $("palette-" + name);
    button.setAttribute("aria-pressed", String(name === palette));
    button.style.setProperty("--swatch-main", colors[theme][0]);
    button.style.setProperty("--swatch-selection", colors[theme][1]);
  }
}

function savePalette() {
  try { localStorage.setItem("eco-3d-palette", JSON.stringify({ palette, customColor })); } catch {}
}

function initPalette() {
  try {
    const saved = JSON.parse(localStorage.getItem("eco-3d-palette"));
    if (saved?.palette === "custom" || Object.hasOwn(palettes, saved?.palette)) palette = saved.palette;
    if (/^#[0-9a-f]{6}$/i.test(saved?.customColor)) customColor = saved.customColor;
  } catch {}
  for (const name of Object.keys(palettes)) {
    $("palette-" + name).addEventListener("click", () => {
      palette = name;
      applyPalette();
      savePalette();
    });
  }
  const picker = $("palette-custom");
  picker.value = customColor;
  picker.addEventListener("input", () => {
    customColor = picker.value;
    palette = "custom";
    applyPalette();
  });
  picker.addEventListener("change", savePalette);
}

function setTheme(next) {
  theme = next;
  const light = theme === "light";
  document.documentElement.setAttribute("data-theme", theme);
  $("theme-color").setAttribute("content", light ? "#f0f4f8" : "#0f151e");
  $("theme-icon").textContent = light ? "☾" : "☀";
  $("theme-label").textContent = light ? "Modo oscuro" : "Modo claro";
  viewer?.setLightTheme(light);
  applyPalette();
  if (clip) drawWave();
}

function initTheme() {
  let saved;
  try { saved = localStorage.getItem("eco-3d-theme"); } catch {}
  const system = window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
  setTheme(saved === "light" || saved === "dark" ? saved : system);
  $("theme-toggle").addEventListener("click", () => {
    setTheme(theme === "light" ? "dark" : "light");
    try { localStorage.setItem("eco-3d-theme", theme); } catch {}
  });
}

function notice(message = "", error = false) {
  $("status").textContent = message;
  $("status").hidden = !message;
  $("status").classList.toggle("error", error);
}

function setClip(samples, rate, frames, name, range, source) {
  playRequest++;
  stopPlayback();
  preview = "edited";
  $("preview-mode").textContent = "Editado";
  $("selection-audio").value = "edited";
  inspected = -1;
  isolateRing = false;
  isolateSelection = false;
  $('range-error').hidden = true;
  viewer?.isolate(false);
  viewer?.focusRange(false);
  clip = { samples, rate, frames, name, source };
  gains = frames.map(() => 1);
  selection = [0, Math.min(1, frames.length)];
  if (range && frames.length) selectTimes(...range);
  refresh();
  queueScene();
  history = [{ gains: gains.slice(), selection: selection.slice() }];
  historyIndex = 0;
  announceStudio();
}

function loadDemo() {
  notice();
  const { samples, rate } = demoAudio();
  setClip(samples, rate, analyze(samples, rate), "Tres palmadas", [1.2, 1.55], "Ejemplo");
}

function duration() {
  return (clip.frames.at(-1)?.end ?? 0) / clip.rate;
}

function bounds() {
  return [clip.frames[selection[0]]?.start ?? 0, clip.frames[selection[1] - 1]?.end ?? 0];
}

function refresh() {
  const unavailable = Boolean(recorder || loading);
  const canEdit = !unavailable && clip.frames.length > 0;
  $("record").hidden = Boolean(recorder || starting);
  $("record").disabled = Boolean(starting || loading);
  $("cancel-mic").hidden = !starting || Boolean(recorder);
  $("mic-input").disabled = Boolean(starting || recorder);
  $("stop").hidden = !recorder;
  $("stop").disabled = Boolean(recorder?.stopping);
  $("open").disabled = unavailable;
  $("demo").disabled = unavailable;
  for (const id of ["gain", "play-selection", "play-selection-viewer", "selection-audio", "original", "edited", "export-wav"]) $(id).disabled = !canEdit;
  $("section-view").disabled = !canEdit || !viewer;
  wave.setAttribute("aria-disabled", String(!canEdit));
  $("filename").textContent = clip.name;
  $("metadata").textContent = (clip.source ? clip.source + " · " : "") + timeFormat.format(duration()) + " s";
  refreshSelection();
}

function refreshSelection() {
  $("selection-audio").value = preview;
  const [first, last] = bounds();
  if (playback?.selectedOnly && (playback.start !== first || playback.end !== last)) {
    playRequest++; stopPlayback();
  }
  const selected = selection[1] > selection[0];
  for (const id of ["play-selection", "play-selection-viewer"]) $(id).disabled = !selected || $("gain").disabled;
  const label = selected ? timeFormat.format(first / clip.rate) + " – " + timeFormat.format(last / clip.rate) + " s" : "—";
  $("selection-time").textContent = label;
  wave.setAttribute("aria-valuemax", duration().toFixed(3));
  wave.setAttribute("aria-valuenow", (first / clip.rate).toFixed(3));
  wave.setAttribute("aria-valuetext", label);
  const levels = gains.slice(...selection);
  const gain = levels[0] ?? 1;
  const uniform = levels.every(level => level === gain);
  $("gain").value = Math.round(gain * 100);
  $("gain-value").textContent = !selected ? "—" : uniform ? Math.round(gain * 100) + " %" : "Mixto";
  $("reset").disabled = $("gain").disabled || levels.every(level => level === 1);
  $("edit-hint").textContent = recorder ? "Detén la grabación para editar el audio." :
    "Arrastra sobre la línea de tiempo para seleccionar otro tramo.";
  const count = clip.frames.at(-1)?.end || 1;
  viewer?.select(selected ? first / count : -1, selected ? last / count : -1);
  if (!selected) inspected = -1;
  else if (inspected < 0 || inspected >= clip.frames.length) {
    inspected = Math.floor((selection[0] + selection[1] - 1) / 2);
  }
  $('range-start').value = (first/clip.rate).toFixed(3);
  $('range-end').value = (last/clip.rate).toFixed(3);
  for (const id of ['range-start','range-end']) {$(id).max = duration();$(id).disabled = $('gain').disabled;}
  $('range-apply').disabled = $('gain').disabled;
  const selectedCount = selection[1]-selection[0];
  $('range-info').textContent = selected ? label + ' · ' + selectedCount + (selectedCount === 1 ? ' anillo' : ' anillos') : 'Selecciona un tramo en la onda.';
  for (const id of ['selection-isolate','selection-isolate-editor']) {
    $(id).disabled = !selected || $('gain').disabled || !viewer;
    $(id).setAttribute('aria-pressed',String(isolateSelection));
    $(id).textContent = isolateSelection ? 'Ver escultura completa' : 'Ver solo este tramo';
  }
  $('range-view-note').hidden = !isolateSelection;
  $('range-view-note').textContent = 'Vista del tramo: anillos ' + (selection[0]+1) + '–' + selection[1] + '. Se centra y amplía automáticamente; los radios y la duración del audio no cambian. Cambia la selección para explorar otro intervalo.';
  $('scene-scope').hidden = !isolateSelection;
  $('scene-scope').textContent = 'Tramo ' + label;
  if (isolateSelection) queueScene();
  refreshMath({ clip, gains, selection, isolateSelection, sectionView, first, last, gain, uniform, label });
  refreshInspection();
  drawWave();
  announceStudio();
}

function refreshInspection() {
  const control = $("inspect-ring");
  const lower = isolateSelection ? selection[0] : 0;
  const upper = isolateSelection ? selection[1]-1 : clip.frames.length-1;
  $('inspect-label').textContent = isolateSelection ? 'Instante del anillo · tramo visible' : 'Instante del anillo · todo el audio';
  $('ring-instructions').textContent = isolateSelection ? 'Explora los anillos de este tramo. Vuelve a la escultura completa para inspeccionar el resto del audio.' : 'Elige cualquier anillo con el deslizador o por su número en el visor. Es independiente del tramo que editas.';
  if (isolateSelection) inspected = Math.max(lower, Math.min(upper,inspected));
  const frame = clip.frames[inspected];
  control.disabled = !frame || $("gain").disabled || Boolean(starting);
  control.min = lower;
  control.max = Math.max(lower, upper);
  control.value = Math.max(0, inspected);
  const number = $("ring-number");
  number.min = lower+1;
  number.max = Math.max(lower+1,upper+1);
  number.value = frame ? inspected + 1 : "";
  number.disabled = control.disabled;
  $("ring-total").textContent = "/ " + clip.frames.length;
  $("ring-prev").disabled = control.disabled || inspected <= lower;
  $("ring-next").disabled = control.disabled || inspected >= upper;
  $("ring-isolate").disabled = control.disabled || !viewer;
  $("ring-isolate").setAttribute("aria-pressed", String(isolateRing));
  $("ring-isolate").textContent = isolateRing ? "Volver a la escultura" : "Ver solo este anillo";
  $("ring-view-note").hidden = !isolateRing;
  if (!frame) {
    viewer?.inspect(-1);
    $("ring-info").textContent = "Carga un audio para explorar sus anillos.";
    control.setAttribute("aria-valuetext", "Sin anillo seleccionado");
    $("math-radius").textContent = $("math-vertex").textContent = $("math-ring-rms").textContent = "—";
    return;
  }
  const midpoint = (frame.start + frame.end) / 2;
  const t = midpoint / clip.rate;
  const time = timeFormat.format(t) + " s";
  control.setAttribute("aria-valuetext", time);
  const editedRms = frame.editedRms ?? frame.rms * gains[inspected];
  const before = radiusFromRms(frame.rms);
  const after = radiusFromRms(editedRms);
  const visibleRadius = preview === "original" ? before : after;
  const z = axisAt(midpoint / clip.samples.length);
  viewer?.inspect(inspected, z, visibleRadius);
  document.dispatchEvent(new CustomEvent("forma:inspection"));
  $("ring-info").textContent = "Anillo " + (inspected + 1) + " · " + time + " · r = " + mathFormat.format(visibleRadius) + " u";
  $("math-radius").textContent = "A " + time + ": " +
    mathFormat.format(before) + " → " + mathFormat.format(after) + " u";
  $("math-ring-rms").textContent = mathFormat.format(preview === "original" ? frame.rms : editedRms);
  $("math-vertex").textContent = "Vértice j = 0 (" + mathFormat.format(visibleRadius) + "; 0; " +
    mathFormat.format(z) + ") u";
}

function refreshPreview() {
  $("preview-mode").textContent = preview === "original" ? "Original" : "Editado";
  $("selection-audio").value = preview;
  refreshInspection();
  drawWave();
  queueScene();
  announceStudio();
}

function queueScene() {
  if (!viewer || sceneQueued) return;
  sceneQueued = true;
  requestAnimationFrame(() => {
    sceneQueued = false;
    viewer.setMesh(makeMesh(clip.frames, preview === "original" ? null : gains, recorder ? 4 * clip.rate : 0, isolateSelection ? selection : [0,clip.frames.length], sectionView));
  });
}

function drawWave() {
  const colors = waveColors[theme];
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = wave.clientWidth;
  const h = wave.clientHeight;
  if (!w || !h) return;
  wave.width = Math.round(w * dpr);
  wave.height = Math.round(h * dpr);
  pen.scale(dpr, dpr);
  const total = clip.frames.at(-1)?.end || 1;
  const [first, last] = bounds();
  if (last > first) {
    pen.fillStyle = colors.selection;
    pen.fillRect(w * first / total, 0, w * (last - first) / total, h);
  }
  for (let i = 0; i <= 6; i++) {
    pen.fillStyle = colors.grid;
    pen.fillRect(i * w / 6, 0, 1, h);
  }
  pen.fillStyle = colors.axis;
  pen.fillRect(0, h / 2, w, 1);
  clip.frames.forEach((frame, i) => {
    const inside = i >= selection[0] && i < selection[1];
    pen.fillStyle = inside ? colors.selected : colors.signal;
    const x = w * frame.start / total;
    const width = w * (frame.end - frame.start) / total;
    const gain = preview === "original" ? 1 : gains[i];
    const top = h / 2 - Math.min(1, frame.high * gain) * h * 0.45;
    const bottom = h / 2 - Math.max(-1, frame.low * gain) * h * 0.45;
    pen.fillRect(x, top, Math.max(0.7, width - 0.8), Math.max(1, bottom - top));
  });
  if (last > first) {
    pen.fillStyle = colors.edge;
    pen.fillRect(w * first / total, 0, 1, h);
    pen.fillRect(w * last / total - 1, 0, 1, h);
  }
  const frame = clip.frames[inspected];
  if (frame) {
    pen.fillStyle = colors.probe;
    pen.fillRect(w * (frame.start + frame.end) / (2 * total), 0, 2, h);
  }
  if (playback) {
    const elapsed = (context.currentTime - playback.at) * clip.rate * playback.speed;
    const current = playback.start + (playback.loop ? elapsed % (playback.end - playback.start) : Math.min(playback.end - playback.start, elapsed));
    pen.fillStyle = colors.cursor;
    pen.fillRect(w * current / total, 0, 2, h);
  }
  const signature = String(duration());
  if ($("ticks").dataset.labels !== signature) {
    const labels = Array.from({ length: 7 }, (_, i) => {
      const span = document.createElement("span");
      span.textContent = (duration() * i / 6).toLocaleString("es-PE", { maximumFractionDigits: 2 }) + " s";
      return span;
    });
    $("ticks").replaceChildren(...labels);
    $("ticks").dataset.labels = signature;
  }
}

function frameAt(seconds) {
  return Math.max(0, Math.min(clip.frames.length - 1, Math.floor(seconds * clip.rate / frameSize(clip.rate) + 1e-9)));
}

function selectTimes(start, end) {
  selection = [frameAt(start), frameAt(Math.max(start, end - 0.000001)) + 1];
  refreshSelection();
}

function timeAt(pointerEvent) {
  const { left, width } = wave.getBoundingClientRect();
  return duration() * Math.max(0, Math.min(1, (pointerEvent.clientX - left) / width));
}

wave.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || $("gain").disabled) return;
  drag = { at: timeAt(event), x: event.clientX };
  wave.setPointerCapture(event.pointerId);
});
wave.addEventListener("pointermove", event => {
  if (!event.isPrimary || !drag || Math.abs(event.clientX - drag.x) < 3) return;
  const end = timeAt(event);
  selectTimes(Math.min(drag.at, end), Math.max(drag.at, end));
});
wave.addEventListener("pointerup", event => {
  if (!event.isPrimary || !drag) return;
  const at = timeAt(event);
  if (Math.abs(event.clientX - drag.x) < 3) {
    selectTimes(Math.max(0, at - 0.15), Math.min(duration(), at + 0.15));
  } else {
    selectTimes(Math.min(drag.at, at), Math.max(drag.at, at));
  }
});
wave.addEventListener("lostpointercapture", () => { drag = null; });
wave.addEventListener("keydown", event => {
  if ($("gain").disabled || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  const direction = ["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 1;
  const size = selection[1] - selection[0];
  if (event.shiftKey) {
    selection[1] = Math.max(selection[0] + 1, Math.min(clip.frames.length, selection[1] + direction));
  } else {
    const first = Math.max(0, Math.min(clip.frames.length - size, selection[0] + direction));
    selection = [first, first + size];
  }
  refreshSelection();
});

function applyGain(gain, commit = true) {
  if (!clip || recorder || loading || starting || !Number.isFinite(gain) || gain < 0 || gain > 2) return;
  playRequest++;
  stopPlayback();
  preview = "edited";
  gains.fill(gain, ...selection);
  for (let i = selection[0]; i < selection[1]; i++) {
    const frame = clip.frames[i];
    frame.editedRms = audioEditedRms(clip.samples, frame, gain);
  }
  refreshSelection();
  $("preview-mode").textContent = "Editado";
  queueScene();
  if (commit) commitEdit();
}

function exportWav() {
  const samples = renderedSamples(clip.samples, clip.frames, gains, 0, clip.samples.length);
  const blob = new Blob([writeWav(samples, clip.rate)], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = clip.name.replace(/\.wav$/i, "") + " - editado.wav";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function audioContext() {
  context ??= new (window.AudioContext || window.webkitAudioContext)();
  if (context.state !== "running") await context.resume();
  return context;
}

function stopPlayback() {
  if (!playback) return;
  const { node, button, label } = playback;
  playback = null;
  node.onended = null;
  try { node.stop(); } catch {}
  node.disconnect();
  button.textContent = label;
  button.setAttribute("aria-pressed", "false");
  drawWave();
}

let playRequest = 0;
async function play(button, kind) {
  const request = ++playRequest;
  const wasPlaying = playback?.button === button;
  stopPlayback();
  if (wasPlaying) return;
  try {
    await audioContext();
    if (request !== playRequest || button.disabled) return;
    const selectedOnly = kind === "selection";
    const original = selectedOnly ? $("selection-audio").value === "original" : kind === "original";
    const [start, end] = selectedOnly ? bounds() : [0, clip.samples.length];
    const samples = renderedSamples(clip.samples, clip.frames, original ? null : gains, start, end);
    if (!samples.length) return;
    preview = original ? "original" : "edited";
    refreshPreview();
    const buffer = context.createBuffer(1, samples.length, clip.rate);
    buffer.copyToChannel(samples, 0);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = loopEnabled;
    node.playbackRate.value = playbackSpeed;
    node.connect(context.destination);
    const current = { node, button, label: button.textContent, at: context.currentTime, start, end, selectedOnly, speed: playbackSpeed, loop: loopEnabled };
    playback = current;
    button.textContent = "■ Detener";
    button.setAttribute("aria-pressed", "true");
    node.onended = () => { if (playback === current) stopPlayback(); };
    node.start();
    function animate() {
      if (playback !== current) return;
      drawWave();
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
  } catch (error) {
    notice("No se pudo reproducir el audio. " + error.message, true);
  }
}

function disconnectCapture(current) {
  current.node?.disconnect();
  current.source?.disconnect();
  current.silent?.disconnect();
  current.node?.port?.close?.();
  current.node = current.source = current.silent = null;
}

function releaseRecording(current) {
  clearTimeout(current.timer);
  clearTimeout(current.deadline);
  clearTimeout(current.watchdog);
  clearInterval(current.monitor);
  disconnectCapture(current);
  current.stream?.getTracks().forEach(track => track.stop());
  $("mic-monitor").hidden = true;
}

function showMicLevel(rms, seconds) {
  $("mic-level").value = Math.min(1, rms * 8);
  $("mic-time").textContent = timeFormat.format(seconds) + " s";
}

function receiveBlock(current, block) {
  if (recorder !== current || current.native || !block.length) return;
  const level = measure(block, 0, block.length);
  if (Math.max(-level.low, level.high) >= micSilencePeak) clearTimeout(current.watchdog);
  const count = Math.min(block.length, current.samples.length - current.count);
  current.samples.set(block.subarray(0, count), current.count);
  current.count += count;
  while (current.measured + current.frameSize <= current.count) {
    const end = current.measured + current.frameSize;
    clip.frames.push(measure(current.samples, current.measured, end));
    gains.push(1);
    current.measured = end;
  }
  showMicLevel(level.rms, current.count / current.rate);
  refresh();
  queueScene();
  if (current.count === current.samples.length) stopRecording(true);
}

function finishRecording(current, errorMessage = "") {
  if (recorder !== current) return;
  recorder = null;
  releaseRecording(current);
  const recording = current.samples?.subarray(0, current.count);
  const frames = !errorMessage && current.count ? analyze(recording, current.rate) : [];
  if (!frames.some(frame => Math.max(-frame.low, frame.high) >= micSilencePeak)) {
    clip = current.previous;
    gains = current.previousGains;
    selection = current.previousSelection;
    refresh();
    queueScene();
    notice(errorMessage || "No se detectó señal de audio. Elige otra entrada en Micrófono o comprueba el nivel de entrada del sistema.", true);
    return;
  }
  setClip(recording.slice(), current.rate, frames,
    "Grabación del micrófono", [0, Math.min(0.3, current.count / current.rate)], "Mono");
  notice(current.limited ? "Se alcanzó el límite de 15 segundos." : "Grabación lista. Selecciona un tramo para escucharlo o editarlo.");
}

function stopRecording(limited = false) {
  const current = recorder;
  if (!current || current.stopping) return;
  current.stopping = true;
  current.limited = limited;
  clearTimeout(current.deadline);
  clearTimeout(current.watchdog);
  clearInterval(current.monitor);
  refresh();
  if (current.native) {
    current.timer = setTimeout(() => finishRecording(current, "El navegador tardó demasiado en entregar la grabación."), 8000);
    if (current.native.state !== "inactive") current.native.stop();
  } else if (current.node?.port) {
    current.timer = setTimeout(() => finishRecording(current), 600);
    current.node.port.postMessage("stop");
  } else {
    finishRecording(current);
  }
}

function startNativeCapture(current, ctx) {
  if (typeof MediaRecorder !== "function") {
    throw new Error("El navegador no ofrece un método alternativo de grabación.");
  }
  const native = new MediaRecorder(current.stream);
  const chunks = [];
  native.ondataavailable = event => {
    if (event.data.size) chunks.push(event.data);
  };
  native.onerror = () => finishRecording(current, "El navegador interrumpió la grabación.");
  native.onstop = async () => {
    try {
      if (recorder !== current) return;
      if (!chunks.length) { finishRecording(current); return; }
      const blob = new Blob(chunks, { type: native.mimeType || chunks[0].type });
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      if (recorder !== current) return;
      current.rate = decoded.sampleRate;
      current.count = Math.min(decoded.length, maxSeconds * current.rate);
      current.samples = new Float32Array(current.count);
      for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
        const data = decoded.getChannelData(channel);
        for (let i = 0; i < current.count; i++) current.samples[i] += data[i] / decoded.numberOfChannels;
      }
      finishRecording(current);
    } catch {
      finishRecording(current, "El navegador grabó audio, pero no pudo leerlo. Intenta abrir Forma Sonora en Chrome o Edge.");
    }
  };
  native.start();
  current.native = native;
  if (typeof ctx.createAnalyser === "function") {
    try {
      current.source = ctx.createMediaStreamSource(current.stream);
      current.node = ctx.createAnalyser();
      current.source.connect(current.node);
    } catch {
      disconnectCapture(current);
    }
  }
  const block = new Float32Array(current.node?.fftSize ?? 0);
  const startedAt = performance.now();
  current.monitor = setInterval(() => {
    const seconds = Math.min(maxSeconds, (performance.now() - startedAt) / 1000);
    if (block.length) current.node.getFloatTimeDomainData(block);
    showMicLevel(block.length ? measure(block, 0, block.length).rms : 0, seconds);
  }, 100);
  current.deadline = setTimeout(() => stopRecording(true), maxSeconds * 1000);
  notice("Grabando. La onda y la escultura aparecerán al pulsar Detener.");
}

async function startRecording() {
  if (starting || recorder || loading) return;
  const current = { count: 0, measured: 0 };
  starting = current;
  refresh();
  notice("Esperando acceso al micrófono.");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Abre la aplicación en HTTPS o localhost para activar el micrófono.");
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Abre Forma Sonora en un navegador compatible con Web Audio.");
    const ctx = context ??= new AudioContextClass();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    const input = $("mic-input").value;
    current.stream = await navigator.mediaDevices.getUserMedia({
      audio: input ? { deviceId: { exact: input } } : true
    });
    if (starting !== current) {
      current.stream.getTracks().forEach(track => track.stop());
      return;
    }
    void listMicrophones();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    current.rate = ctx.sampleRate;
    current.samples = new Float32Array(maxSeconds * current.rate);
    current.frameSize = frameSize(current.rate);
    if (ctx.state === "running" && ctx.audioWorklet && location.protocol !== "file:") {
      try {
        await ctx.audioWorklet.addModule(captureUrl.href);
        if (starting !== current) return;
        current.source = ctx.createMediaStreamSource(current.stream);
        current.silent = ctx.createGain();
        current.silent.gain.value = 0;
        current.node = new AudioWorkletNode(ctx, "eco-capture", { channelCount: 1, channelCountMode: "explicit" });
        current.node.port.onmessage = event => {
          if (event.data === "stopped") finishRecording(current);
          else receiveBlock(current, event.data);
        };
        current.source.connect(current.node);
        current.node.connect(current.silent);
        current.silent.connect(ctx.destination);
      } catch {
        disconnectCapture(current);
      }
    }
    if (starting !== current) return;
    if (loading) throw new Error("Espera a que cargue el archivo de audio y vuelve a pulsar Grabar.");
    current.previous = clip;
    current.previousGains = gains;
    current.previousSelection = selection;
    for (const track of current.stream.getAudioTracks()) {
      track.addEventListener("ended", () => { if (recorder === current) stopRecording(); });
    }
    recorder = current;
    setClip(current.samples, current.rate, [], "Grabación en curso", null, "Mono");
    $("mic-monitor").hidden = false;
    $("mic-active").textContent = current.stream.getAudioTracks()[0]?.label || "Entrada seleccionada";
    showMicLevel(0, 0);
    if (current.node) {
      notice("Grabando. Habla o haz tres palmadas. Máximo 15 segundos.");
      current.deadline = setTimeout(() => stopRecording(true), maxSeconds * 1000);
      current.watchdog = setTimeout(() => {
        if (typeof MediaRecorder !== "function") return;
        disconnectCapture(current);
        clearTimeout(current.deadline);
        current.count = current.measured = 0;
        clip.frames.length = gains.length = 0;
        refresh();
        queueScene();
        try { startNativeCapture(current, ctx); }
        catch (error) { finishRecording(current, error.message); }
      }, 1300);
    } else {
      startNativeCapture(current, ctx);
    }
  } catch (error) {
    if (starting !== current) return;
    const explanation = error.name === "NotAllowedError" ? "Permite usar el micrófono en el navegador." :
      error.name === "OverconstrainedError" ? "La entrada elegida ya no está disponible. Selecciona Predeterminado u otro micrófono." :
      error.name === "NotFoundError" ? "El navegador no encontró un micrófono." :
      error.name === "NotReadableError" ? "El micrófono no está disponible. Revisa el acceso en el sistema." : error.message;
    const message = "No se pudo iniciar la grabación. " + explanation;
    if (recorder === current) finishRecording(current, message);
    else { releaseRecording(current); notice(message, true); }
  } finally {
    if (starting === current) {
      starting = null;
      refresh();
    }
  }
}

function cancelMicrophone() {
  const current = starting;
  if (!current || recorder) return;
  starting = null;
  current.stream?.getTracks().forEach(track => track.stop());
  notice("Solicitud de micrófono cancelada.");
  refresh();
}

$("record").addEventListener("click", startRecording);
navigator.mediaDevices?.addEventListener?.("devicechange", listMicrophones);
void listMicrophones();
$("cancel-mic").addEventListener("click", cancelMicrophone);
$("stop").addEventListener("click", () => stopRecording());
$("demo").addEventListener("click", loadDemo);
$("open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  const [file] = $("file").files;
  $("file").value = "";
  if (!file || recorder || starting || loading) return;
  playRequest++;
  loading = true;
  stopPlayback();
  refresh();
  notice("Cargando audio…");
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error("El archivo supera los 8 MB. Usa un audio de hasta 15 segundos y 8 MB.");
    const result = await readAudio(await file.arrayBuffer(),async buffer=>{
      const Offline=window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const Online=window.AudioContext || window.webkitAudioContext;
      const decoder=Offline ? new Offline(1,1,48000) : Online ? new Online({sampleRate:48000}) : null;
      if(!decoder)throw new Error("Web Audio no disponible");
      try{return await decoder.decodeAudioData(buffer);}
      finally{if(!Offline && decoder.close)await decoder.close().catch(()=>{});}
    });
    const {samples,rate,channels,importClipped,nativeDecoded}=result;
    const extension=file.name.match(/\.(wav|wave|mp3|m4a|ogg|oga|webm)$/i)?.[1]?.toUpperCase() || "Audio";
    setClip(samples, rate, analyze(samples, rate), file.name, [0, Math.min(0.3,samples.length/rate)], nativeDecoded ? extension+" · "+(channels>1?channels+" canales → mono":"mono") : "PCM mono");
    notice("Audio cargado."+(channels>1?" Se combinaron "+channels+" canales en mono.":"")+(importClipped?" Se limitaron "+importClipped+" muestras al rango digital ±1.":""));
  } catch (error) {
    notice(error.message || "No se pudo leer el archivo de audio.", true);
  } finally {
    loading = false;
    refresh();
  }
});
$("gain").addEventListener("input", event => applyGain(Number(event.target.value) / 100, false));
$("gain").addEventListener("change", commitEdit);
function inspectAt(index) {
  if (!Number.isInteger(index) || $("inspect-ring").disabled) { refreshInspection(); return; }
  inspected = Math.max(0, Math.min(clip.frames.length - 1, index));
  refreshInspection();
  drawWave();
}
$("inspect-ring").addEventListener("input", event => inspectAt(Number(event.target.value)));
$("ring-number").addEventListener("input", event => {
  const number = event.target.valueAsNumber;
  if (Number.isInteger(number) && number >= 1 && number <= clip.frames.length) inspectAt(number - 1);
});
$("ring-number").addEventListener("change", event => inspectAt(event.target.valueAsNumber - 1));
$("ring-prev").addEventListener("click", () => inspectAt(inspected - 1));
$("ring-next").addEventListener("click", () => inspectAt(inspected + 1));
$("ring-isolate").addEventListener("click", () => {
  if ($("ring-isolate").disabled) return;
  if (isolateSelection) {isolateSelection = false;viewer?.focusRange(false);queueScene();}
  isolateRing = !isolateRing;
  viewer?.isolate(isolateRing);
  if (isolateRing) document.dispatchEvent(new CustomEvent("forma:pause-rotation"));
  refreshSelection();
});
function toggleSelectionView() {
  if ($('selection-isolate').disabled) return;
  isolateSelection = !isolateSelection;
  if (isolateRing) {isolateRing = false;viewer?.isolate(false);}
  viewer?.focusRange(isolateSelection);
  if (isolateSelection) document.dispatchEvent(new CustomEvent('forma:pause-rotation'));
  queueScene();refreshSelection();
  $('viewer').scrollIntoView({behavior:'smooth',block:'center'});
}
for (const id of ['selection-isolate','selection-isolate-editor']) $(id).addEventListener('click',toggleSelectionView);
function applyRange() {
  if ($('range-apply').disabled) return false;
  const start = $('range-start').valueAsNumber, end = $('range-end').valueAsNumber;
  const range = rangeAtTimes(clip.frames,clip.rate,start,end);
  if (!range) {
    $('range-error').hidden = false;
    $('range-error').textContent = 'Usa 0 ≤ inicio < fin ≤ ' + timeFormat.format(duration()) + ' s.';return false;
  }
  $('range-error').hidden = true;
  selection = range;refreshSelection();notice('Tramo seleccionado. Los límites se ajustan a las ventanas de 25 ms.');
  return true;
}
$('range-apply').addEventListener('click',applyRange);
for (const id of ['range-start','range-end']) $(id).addEventListener('keydown',event=>{if(event.key === 'Enter') applyRange();});
$("reset").addEventListener("click", () => applyGain(1));
$("export-wav").addEventListener("click", exportWav);
$("original").addEventListener("click", event => play(event.currentTarget, "original"));
$("edited").addEventListener("click", event => play(event.currentTarget, "edited"));
$("play-selection").addEventListener("click", event => play(event.currentTarget, "selection"));
$("play-selection-viewer").addEventListener("click", event => {
  // Aplicar los tiempos escritos evita escuchar una selección anterior.
  if (playback?.button === event.currentTarget || applyRange()) void play(event.currentTarget, "selection");
});
$("selection-audio").addEventListener("change", event => {
  playRequest++; stopPlayback(); preview = event.target.value; refreshPreview();
});
$("section-view").addEventListener("change", event => {
  sectionView = event.target.value;
  $("section-note").textContent = sectionView === "full" ? "Figura completa: 360°. El corte solo cambia la vista; el audio se conserva." :
    sectionView === "open" ? "Se retira ¼ (90°) y quedan ¾ (270°). Las caras del corte permiten ver el interior. Arrastra para girar." :
    "Solo se muestra ¼ de la figura (90°), con sus dos caras de corte. Puedes combinarlo con un anillo o un tramo.";
  queueScene(); refreshSelection();
});
for (const id of ["surface", "wire"]) {
  $(id).addEventListener("click", () => {
    const wire = id === "wire";
    $("surface").setAttribute("aria-pressed", String(!wire));
    $("wire").setAttribute("aria-pressed", String(wire));
    viewer?.wireframe(wire);
  });
}
$("zoom-in").addEventListener("click", () => viewer?.zoom(1.17));
$("zoom-out").addEventListener("click", () => viewer?.zoom(1 / 1.17));
$("camera-reset").addEventListener("click", () => viewer?.reset());
addEventListener("pagehide", () => { if (recorder) finishRecording(recorder); else cancelMicrophone(); });
function studioState() {
  const busy = Boolean(starting || recorder || loading);
  const total = clip?.frames.at(-1)?.end || 0;
  let energy = 0, peak = 0;
  clip?.frames.forEach((f, i) => {
    const rms = preview === "original" ? f.rms : f.editedRms ?? f.rms * gains[i];
    energy += rms * rms * (f.end - f.start);
    peak = Math.max(peak, Math.min(1, Math.max(-f.low, f.high) * (preview === "original" ? 1 : gains[i])));
  });
  return { name: clip?.name || "", source: clip?.source, duration: total / (clip?.rate || 1), rate: clip?.rate,
    frames: clip?.frames.length || 0, selection: selection.slice(), gains: gains.slice(),
    rms: total ? Math.sqrt(energy / total) : 0, peak, busy,
    canUndo: !busy && historyIndex > 0, canRedo: !busy && historyIndex < history.length - 1,
    loop: loopEnabled, speed: playbackSpeed };
}

function announceStudio() {
  document.dispatchEvent(new CustomEvent("forma:change"));
}

function commitEdit() {
  if (!clip || recorder || starting || loading) return;
  const previous = history[historyIndex];
  if (previous && previous.gains.length === gains.length && previous.gains.every((g, i) => g === gains[i])) return;
  history.splice(historyIndex + 1);
  history.push({ gains: gains.slice(), selection: selection.slice() });
  if (history.length > 31) history.shift();
  historyIndex = history.length - 1;
  announceStudio();
}

function restoreGains(values) {
  playRequest++;
  stopPlayback();
  gains = values.slice();
  clip.frames.forEach((f, i) => { f.editedRms = audioEditedRms(clip.samples, f, gains[i]); });
  preview = "edited";
  $("preview-mode").textContent = "Editado";
  refreshSelection();
  queueScene();
}

function travelHistory(direction) {
  if (!clip || recorder || starting || loading) return;
  const next = historyIndex + direction;
  if (next < 0 || next >= history.length) return;
  historyIndex = next;
  selection = history[next].selection.slice();
  restoreGains(history[next].gains);
}

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

window.FormaStudio = Object.freeze({
  state: studioState,
  pause() { playRequest++; stopPlayback(); },
  createLearningViewer(canvas,onError) {
    const lessonViewer = createViewer(canvas,onError);
    let lastTopic;
    return {
      show(topic) {
        if (!clip?.frames.length) {lessonViewer.setMesh(null);return;}
        const index = Math.max(0,Math.min(clip.frames.length-1,inspected));
        const f=clip.frames[index],z=axisAt((f.start+f.end)/(2*clip.samples.length));
        const radius=radiusFromRms(preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[index]);
        const changed = lastTopic !== topic;
        if (changed) {lessonViewer.isolate(false);lessonViewer.focusRange(false);lessonViewer.view('free');}
        const local = topic === 'rings' || topic === 'mesh';
        const range = local ? [Math.max(0,index-3),Math.min(clip.frames.length,index+4)] : [0,clip.frames.length];
        lessonViewer.focusRange(local);
        lessonViewer.setMesh(topic === 'wave' ? makeWaveMesh(clip.frames,preview === 'original' ? null : gains) : makeMesh(clip.frames,preview === 'original' ? null : gains,0,range));
        lessonViewer.setLightTheme(theme === 'light');
        lessonViewer.setColors(rgb(theme === 'light'?'#3264b5':'#6e9dff'),rgb(theme === 'light'?'#08775f':'#54e4c2'));
        const count=clip.frames.at(-1).end;
        const selected=topic === 'selection' && clip.frames[selection[0]] && clip.frames[selection[1]-1];
        lessonViewer.select(selected ? clip.frames[selection[0]].start/count : -1,selected ? clip.frames[selection[1]-1].end/count : -1);
        lessonViewer.inspect(['probe','thickness','rings','mesh'].includes(topic) ? index : -1,z,radius);
        lessonViewer.isolate(topic === 'thickness');
        lessonViewer.wireframe(topic === 'mesh');
        let lines=[];
        if (topic === 'wave') lines=[[0,0,-3],[0,0,3],[0,-1.4,-3],[0,1.4,-3]];
        if (topic === 'time') lines=[[0,-1.2,-3],[0,-1.2,3],[0,-1.2,-3],[0,-.95,-3],[0,-1.2,3],[0,-.95,3]];
        if (topic === 'thickness') lines=[[0,0,z],[radius,0,z]];
        lessonViewer.teaching({rings:topic === 'rings',lines});
        lastTopic=topic;
      },
      zoom:lessonViewer.zoom,view:lessonViewer.view,rotate:lessonViewer.autoRotate
    };
  },
  configureScene(values) { viewer?.configure(values); },
  sceneView(name) { viewer?.view(name); document.dispatchEvent(new CustomEvent('forma:pause-rotation')); },
  scenePoint() {
    if (!clip || inspected < 0) return null;
    const f = clip.frames[inspected];
    if (!f) return null;
    return { index: inspected+1, isolated: isolateRing, rangeOnly: isolateSelection, preview, time: (f.start+f.end)/(2*clip.rate), rms: preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[inspected], point: [radiusFromRms(preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[inspected]),0,axisAt((f.start+f.end)/(2*clip.samples.length))] };
  },
  gain: applyGain,
  undo: () => travelHistory(-1), redo: () => travelHistory(1),
  selectAll() { if (!studioState().busy && clip.frames.length) selectTimes(0, duration()); },
  demo() { if (!studioState().busy) loadDemo(); },
  preset(kind, frequency) {
    if (studioState().busy) return;
    const result = window.FormaCore.generate(kind, frequency);
    setClip(result.samples, result.rate, analyze(result.samples, result.rate), result.name, [0, result.samples.length / result.rate], "Sintetizador");
    notice("Ejemplo cargado. Selecciona un tramo o pulsa Original para escucharlo.");
  },
  normalize() {
    if (studioState().busy) return;
    const [first, last] = bounds();
    if (last <= first) return;
    const m = measure(clip.samples, first, last);
    const peak = Math.max(-m.low, m.high);
    if (peak < 1e-6) { notice("El tramo está en silencio; no hay señal que amplificar."); return; }
    const gain = Math.min(2, .8 / peak);
    applyGain(gain);
    notice(gain === 2 ? "Se aplicó el máximo de 200 %. El pico no alcanza 0,8 porque la señal original es baja." : "Pico del tramo ajustado a 0,8 de la escala digital.");
  },
  loop(enabled) { playRequest++; stopPlayback(); loopEnabled = Boolean(enabled); announceStudio(); },
  speed(value) { if (![.5, .75, 1, 1.5].includes(value)) return; playRequest++; stopPlayback(); playbackSpeed = value; announceStudio(); },
  rotate(enabled) { viewer?.autoRotate(Boolean(enabled)); },
  saveProject() {
    if (studioState().busy || !clip.frames.length) return;
    downloadFile(new Blob([window.FormaCore.serialize(clip, gains, selection)], { type: "application/json" }), "Forma Sonora - sesión.forma.json");
    notice("Sesión guardada con el audio, la selección y las ediciones.");
  },
  async openProject(file) {
    if (studioState().busy) return;
    try {
      if (file.size > 9 * 1024 * 1024) throw new Error("La sesión supera los 9 MB.");
      const current = clip;
      const data = window.FormaCore.parse(await file.text());
      if (studioState().busy || current !== clip) { notice("La sesión actual cambió. Vuelve a abrir el archivo.", true); return; }
      setClip(data.samples, data.rate, analyze(data.samples, data.rate), data.name, null, "Sesión recuperada");
      selection = data.selection;
      restoreGains(data.gains);
      history = [{ gains: gains.slice(), selection: selection.slice() }]; historyIndex = 0;
      announceStudio();
      notice("Sesión recuperada. Puedes continuar editando.");
    } catch (error) { notice(error.message || "No se pudo leer la sesión.", true); }
  },
  exportImage() {
    if (!viewer || studioState().busy) return;
    const original = viewer.capture();
    const canvas = document.createElement("canvas");
    canvas.width = original.width; canvas.height = original.height + 94;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = theme === "dark" ? "#080d22" : "#f2f5ff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(original, 0, 0);
    ctx.fillStyle = theme === "dark" ? "#eff6ff" : "#13213e"; ctx.font = "bold 22px sans-serif";
    ctx.fillText("Forma Sonora · " + (isolateRing ? "Anillo " + (inspected + 1) + " · " : isolateSelection ? "Tramo " + $("selection-time").textContent + " · " : "") + clip.name.slice(0, 45), 20, original.height + 34);
    ctx.font = "16px sans-serif"; ctx.fillText("Amplitud RMS en 3D · " + (sectionView === 'open' ? 'Corte de ¼ · ' : sectionView === 'quarter' ? 'Solo ¼ · ' : '') + "forma-sonora.web.app", 20, original.height + 65);
    canvas.toBlob(blob => { if (blob) downloadFile(blob, "Forma Sonora - escultura.png"); }, "image/png");
  }
});

initPalette();
initTheme();
loadDemo();
new ResizeObserver(drawWave).observe(wave);

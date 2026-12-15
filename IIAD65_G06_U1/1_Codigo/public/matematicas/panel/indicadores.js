import { measure, renderedSamples, peakAmplitude, rmsToDbfs } from "../sonido/muestras.js";
import { triangleCount } from "../geometria/anillos.js";

const $ = id => document.getElementById(id);
const mathFormat = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 4 });

export function refreshMath({ clip, gains, selection, isolateSelection, sectionView, first, last, gain, uniform, label }) {
  const rings = clip.frames.length ? (isolateSelection ? selection[1]-selection[0] : clip.frames.length) + 2 : 0;
  const triangles = triangleCount(rings, sectionView);
  $("math-mesh").textContent = rings ? rings + " anillos · " +
    mathFormat.format(triangles) + " triángulos" + (isolateSelection ? " · tramo visible" : " · escultura completa") + (sectionView === 'full' ? '' : sectionView === 'open' ? ' · corte de ¼' : ' · solo ¼') : "—";
  $("math-interval").textContent = last > first ? "Tramo de " + label : "Selecciona un tramo para calcular sus valores.";
  const clipping = $("math-clipping");
  clipping.hidden = true;
  if (last <= first) {
    for (const id of ["sampling", "rms", "rms-edit", "peak", "peak-edit", "db", "db-edit", "gain"]) {
      $("math-" + id).textContent = "—";
    }
    return;
  }
  const original = measure(clip.samples, first, last);
  const stats = { clipped: 0 };
  const editedSamples = renderedSamples(clip.samples, clip.frames, gains, first, last, stats);
  if (stats.clipped) {
    clipping.textContent = mathFormat.format(stats.clipped) + " de " + mathFormat.format(last - first) +
      " muestras del tramo se recortaron al límite ±1 (" + mathFormat.format(100 * stats.clipped / (last - first)) + " %).";
    clipping.hidden = false;
  }
  const edited = measure(editedSamples, 0, editedSamples.length);
  for (const [suffix, measurement] of [["", original], ["-edit", edited]]) {
    $("math-rms" + suffix).textContent = mathFormat.format(measurement.rms);
    $("math-peak" + suffix).textContent = mathFormat.format(peakAmplitude(measurement));
    $("math-db" + suffix).textContent = measurement.rms ? mathFormat.format(rmsToDbfs(measurement.rms)) : "−∞";
  }
  $("math-sampling").textContent = mathFormat.format(clip.rate) + " Hz · " +
    mathFormat.format(last - first) + " muestras · " + mathFormat.format((last - first) / clip.rate) + " s";
  $("math-gain").textContent = uniform ? "×" + mathFormat.format(gain) : "Variable por ventana";
}


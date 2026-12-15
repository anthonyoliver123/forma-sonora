const api = window.FormaStudio;
const $ = id => document.getElementById(id);
let activeMission = -1;
let completed = [];
try {
  const saved = JSON.parse(localStorage.getItem("forma-sonora-missions") || "[]");
  if (Array.isArray(saved)) completed = [...new Set(saved.filter(x => Number.isInteger(x) && x >= 0 && x < 3))];
} catch {}

function sync() {
  $("challenge-progress").textContent = completed.length + " / 3";
  $("challenge-meter").value = completed.length;
  for (let i = 0; i < 3; i++) {
    $("mission-state-" + i).textContent = completed.includes(i) ? "✓ Completado" : "";
    document.querySelector('[data-challenge="' + i + '"]').classList.toggle("completed", completed.includes(i));
  }
}

const missions = [
  { title: "La mitad del sonido", task: "La segunda palmada ya está seleccionada. Baja su volumen al 50 %, compara Original y Editado y comprueba tu resultado." },
  { title: "Descubre el límite", task: "La segunda palmada está seleccionada. Súbela al 200 % y observa el aviso de recorte en Matemáticas del sonido. Después comprueba el resultado." },
  { title: "Interpreta la forma", task: "En este laboratorio, ¿qué representa el grosor de la figura? Puedes mirar las fórmulas antes de responder." }
];
function finish(message) {
  if (!completed.includes(activeMission)) {
    completed.push(activeMission);
    try { localStorage.setItem("forma-sonora-missions", JSON.stringify(completed)); } catch {}
  }
  $("mission-feedback").textContent = message;
  $("mission-feedback").className = "mission-success";
  sync();
}
document.querySelectorAll("[data-mission]").forEach(button => button.addEventListener("click", () => {
  if (api.state().busy) return;
  activeMission = Number(button.dataset.mission);
  if (activeMission < 2) api.demo();
  $("mission-title").textContent = missions[activeMission].title;
  $("mission-task").textContent = missions[activeMission].task;
  $("mission-quiz").hidden = activeMission !== 2;
  $("mission-check").hidden = activeMission === 2;
  $("mission-feedback").textContent = "";
  $("mission-feedback").className = "";
  $("mission-panel").hidden = false;
  window.FormaPages?.mission(activeMission < 2);
  if (activeMission < 2) {
    $("editor-title").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
    $("gain").focus({ preventScroll: true });
  } else $("mission-quiz").querySelector("button").focus();
}));
$("mission-check").addEventListener("click", () => {
  const s = api.state();
  if (s.busy || activeMission < 0 || activeMission > 1) return;
  const target = activeMission === 0 ? .5 : 2;
  const correctClip = s.name === "Tres palmadas" && s.source === "Ejemplo" && s.frames === 120;
  const correctSelection = s.selection[0] === 48 && s.selection[1] === 62;
  const correctGains = s.gains.every((g, i) => Math.abs(g - (i >= 48 && i < 62 ? target : 1)) < 1e-6);
  if (correctClip && correctSelection && correctGains) {
    finish(activeMission === 0 ? "¡Lo lograste! El RMS baja a la mitad y solo la segunda palmada se adelgaza. El radio mantiene un grosor mínimo." : "¡Límite encontrado! Se recortan 168 de 8 400 muestras del tramo. Amplificar demasiado puede distorsionar el sonido.");
  } else {
    $("mission-feedback").className = "";
    $("mission-feedback").textContent = "Aún falta un ajuste. Usa el ejemplo del reto, selecciona de 1,20 a 1,55 s y aplica " + (target * 100) + " % solo a la segunda palmada. Puedes volver a pulsar Empezar reto.";
  }
});
document.querySelectorAll("[data-answer]").forEach(button => button.addEventListener("click", () => {
  if (activeMission !== 2) return;
  if (button.dataset.answer === "amplitude") finish("¡Exacto! El radio depende de la amplitud RMS. Una voz más aguda no tiene por qué producir una figura más gruesa.");
  else { $("mission-feedback").className = ""; $("mission-feedback").textContent = "Prueba otra vez: busca la fórmula r = 0,045 + 1,85 × RMS. Aquí no se analiza la frecuencia de la voz."; }
}));
$("mission-close").addEventListener("click", () => { activeMission = -1; $("mission-panel").hidden = true; window.FormaPages?.show("retos"); });

sync();

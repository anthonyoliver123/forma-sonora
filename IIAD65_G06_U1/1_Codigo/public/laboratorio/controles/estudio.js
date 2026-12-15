(() => {
  "use strict";
  const api = window.FormaStudio;
  const $ = id => document.getElementById(id);
  const format = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 4 });
  let spinning = false;
  let theater = false;
  function sync() {
    const state = api.state();
    $("undo").disabled = !state.canUndo;
    $("redo").disabled = !state.canRedo;
    const disabled = state.busy || !state.frames;
    for (const id of ["project-save", "project-open", "generate-tone", "normalize", "select-all", "capture-image", "mission-check"]) $(id).disabled = disabled;
    document.querySelectorAll("[data-preset],[data-gain],.mission-start").forEach(button => { button.disabled = disabled; });
    $("scene-duration").textContent = state.duration.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " s";
    $("scene-rms").textContent = "RMS total " + format.format(state.rms);
    $("loop").setAttribute("aria-pressed", String(state.loop));
    $("loop").textContent = state.loop ? "Bucle activado" : "Bucle desactivado";
    $("playback-speed").value = state.speed;
  }
  $("undo").addEventListener("click", api.undo);
  $("redo").addEventListener("click", api.redo);
  $("select-all").addEventListener("click", api.selectAll);
  $("normalize").addEventListener("click", api.normalize);
  $("project-save").addEventListener("click", api.saveProject);
  $("project-open").addEventListener("click", () => $("project-file").click());
  $("project-file").addEventListener("change", () => {
    const [file] = $("project-file").files;
    $("project-file").value = "";
    if (file) void api.openProject(file);
  });
  document.querySelectorAll("[data-preset]").forEach(button => button.addEventListener("click", () => api.preset(button.dataset.preset)));
  document.querySelectorAll("[data-gain]").forEach(button => button.addEventListener("click", () => api.gain(Number(button.dataset.gain))));
  $("generate-tone").addEventListener("click", () => api.preset("tone", Number($("tone-frequency").value)));
  $("loop").addEventListener("click", () => api.loop(!api.state().loop));
  $("playback-speed").addEventListener("change", event => api.speed(Number(event.target.value)));
  $("auto-rotate").addEventListener("click", () => {
    spinning = !spinning;
    api.rotate(spinning);
    $("auto-rotate").setAttribute("aria-pressed", String(spinning));
    $("auto-rotate").textContent = spinning ? "Detener giro" : "Giro automático";
  });
  $("capture-image").addEventListener("click", api.exportImage);
  document.addEventListener("forma:pause-rotation", () => {
    spinning = false;
    $("auto-rotate").setAttribute("aria-pressed", "false");
    $("auto-rotate").textContent = "Giro automático";
  });
  $("fullscreen").addEventListener("click", async () => {
    const panel = document.querySelector(".viewer-panel");
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (theater) { theater = false; panel.classList.remove("theater"); $("fullscreen").textContent = "Ampliar visor"; return; }
    try { if (!panel.requestFullscreen) throw Error(); await panel.requestFullscreen(); }
    catch { theater = true; panel.classList.add("theater"); $("fullscreen").textContent = "Salir del visor ampliado"; }
  });
  document.addEventListener("fullscreenchange", () => { $("fullscreen").textContent = document.fullscreenElement ? "Salir de pantalla completa" : "Ampliar visor"; });
  $("guide-open").addEventListener("click", () => $("guide").showModal());
  $("guide").addEventListener("click", event => { if (event.target === $("guide")) { const rect = $("guide").getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $("guide").close(); } });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && theater) { theater = false; document.querySelector(".viewer-panel").classList.remove("theater"); $("fullscreen").textContent = "Ampliar visor"; }
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z" || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable) return;
    event.preventDefault(); if (event.shiftKey) api.redo(); else api.undo();
  });
  document.addEventListener('forma:before-page',()=>{
    if (theater) {theater=false;document.querySelector('.viewer-panel').classList.remove('theater');$('fullscreen').textContent='Ampliar visor';}
    if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  });
  document.addEventListener("forma:change", sync);
  sync();
})();

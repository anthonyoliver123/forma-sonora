(() => {
  'use strict';
  const core=window.FormaCourse, studio=window.FormaStudio;
  if(!core || !studio)return;
  const $=id=>document.getElementById(id);
  const controls=[...document.querySelectorAll('[data-scene]')];
  const study=$('cg-study'), viewer=document.querySelector('.viewer-panel'), panel=$('curso-3d');
  let placeholders;
  function closeStudy() {
    if(!placeholders)return;
    placeholders[0].replaceWith(viewer);placeholders[1].replaceWith(panel);placeholders=null;
    $('cg-study-open').textContent='Ampliar estudio';
    $('cg-study-open').focus();
  }
  $('cg-study-open').addEventListener('click',()=>{
    if(study.open){study.close();return;}
    placeholders=[document.createComment('visor'),document.createComment('controles')];
    viewer.replaceWith(placeholders[0]);panel.replaceWith(placeholders[1]);
    $('cg-study-viewer').append(viewer);$('cg-study-controls').append(panel);
    $('cg-study-open').textContent='Salir de vista de estudio';study.showModal();
    $('cg-study-viewer').scrollTop=0;$('cg-study-controls').scrollTop=0;
  });
  $('cg-study-close').addEventListener('click',()=>study.close());
  study.addEventListener('close',closeStudy);
  document.addEventListener('forma:before-page',()=>{if(study.open)study.close();closeStudy();});
  let scene=core.config();
  const fmt=new Intl.NumberFormat('es-PE',{maximumFractionDigits:3});
  function readout() {
    const m=core.model(scene), cells=[];
    for(let r=0;r<4;r++)for(let c=0;c<4;c++){
      const cell=document.createElement('span');
      cell.textContent=fmt.format(Math.abs(m[c*4+r])<.0005?0:m[c*4+r]);cells.push(cell);
    }
    $('cg-matrix').replaceChildren(...cells);
    $('cg-matrix').setAttribute('aria-label','Matriz M, filas: '+[0,1,2,3].map(r=>[0,1,2,3].map(c=>fmt.format(m[c*4+r])).join(', ')).join('; '));
    const p=studio.scenePoint();
    $('cg-point').textContent=p?'Anillo '+p.index+', vértice j = 0: ('+p.point.map(x=>fmt.format(x)).join('; ')+') → ('+core.point(m,p.point).map(x=>fmt.format(x)).join('; ')+') u en el modelo.':'Carga un sonido para inspeccionar un vértice.';
    $('cg-view-note').textContent=p?.isolated?'Anillo aislado: se muestra sin las transformaciones. Pulsa «Volver a la escultura» para ver el resultado de los controles.':p?.rangeOnly?'Tramo aislado: las transformaciones, la luz y las texturas se aplican a esta parte. El encuadre sigue el centro del tramo.':'Trabaja sobre la escultura completa. Puedes descargar una imagen de tu experimento.';
  }
  function apply() {
    for(const input of controls){const out=$(input.id+'-value');if(out)out.textContent=fmt.format(scene[input.dataset.scene])+(input.dataset.unit||'');}
    $('cg-projection-help').textContent=scene.projection?'Ortográfica: el tamaño aparente no depende de la profundidad. Es útil para comparar dimensiones sin el efecto de distancia.':'Perspectiva: las partes cercanas a la cámara se ven más grandes. Arrastra la escultura para comparar profundidad.';
    $('cg-light-help').textContent=scene.shading===0?'Color plano: los controles de luz no afectan esta vista. Elige Lambert o Phong para activarlos.':scene.shading===1?'Lambert: responde a ambiente y luz difusa. El brillo especular y su exponente se usan en Phong.':'Phong: combina luz ambiente, difusa y reflejo especular. El reflejo cambia al girar la cámara.';
    for(const key of ['azimuth','elevation','ambient','diffuse','specular','shininess'])$('cg-'+key).disabled=scene.shading===0 || (scene.shading===1 && ['specular','shininess'].includes(key));
    studio.configureScene(scene);readout();
  }
  controls.forEach(input=>{
    input.value=scene[input.dataset.scene];
    input.addEventListener('input',()=>{scene=core.config({...scene,[input.dataset.scene]:Number(input.value)});apply();});
  });
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>studio.sceneView(button.dataset.view)));
  $('cg-reset').addEventListener('click',()=>{scene=core.config();for(const input of controls)input.value=scene[input.dataset.scene];studio.sceneView('free');apply();});
  document.addEventListener('forma:change',readout);
  document.addEventListener('forma:inspection',readout);
  apply();
})();

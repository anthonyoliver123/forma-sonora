(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const routes={
    laboratorio:{title:'Laboratorio',description:'Graba, selecciona y edita tu sonido.'},
    'aprende-grafico':{title:'Aprende',description:'Descubre qué significa cada parte del gráfico con modelos 3D.'},
    'curso-3d':{title:'Gráficos 3D',description:'Experimenta con proyecciones, transformaciones, luz y texturas.'},
    retos:{title:'Retos',description:'Pon a prueba lo aprendido y comprueba tus resultados.'}
  };
  const pages=[...document.querySelectorAll('[data-page]')];
  const links=[...document.querySelectorAll('.top nav [data-route]')];
  const viewer=document.querySelector('.viewer-panel');
  let active;
  function resolve(route){const key=String(route||'').replace(/^#/,'');return Object.hasOwn(routes,key)?key:'laboratorio';}
  function sync(){const state=window.FormaStudio.state();$('page-audio-name').textContent=state.name||'Sin audio';$('page-busy').hidden=!state.busy||active==='laboratorio';}
  function show(route,{focus=true,updateHistory=true}={}){
    const next=resolve(route),changed=active!==next;
    if(changed){
      document.dispatchEvent(new CustomEvent('forma:before-page'));
      window.FormaStudio.pause();window.FormaStudio.rotate(false);
      document.dispatchEvent(new CustomEvent('forma:pause-rotation'));
      const host=next==='curso-3d'?$('course-viewer-host'):$('lab-viewer-host');
      if(viewer.parentElement!==host)host.append(viewer);
      pages.forEach(page=>page.hidden=page.dataset.page!==next);
      active=next;
      $('page-heading').hidden=next==='laboratorio';
      $('page-title').textContent=routes[next].title;
      $('page-description').textContent=routes[next].description;
      links.forEach(link=>{const selected=link.dataset.route===next;link.classList.toggle('nav-active',selected);if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
      document.title=routes[next].title+' · Forma Sonora';
      document.dispatchEvent(new CustomEvent('forma:page',{detail:{page:next}}));
    }
    if(updateHistory && location.hash!=='#'+next)history.pushState(null,'','#'+next);
    sync();
    if(focus){window.scrollTo({top:0,left:0,behavior:'instant'});(next==='laboratorio'?$('lab-title'):$('page-title')).focus({preventScroll:true});}
  }
  window.FormaPages=Object.freeze({
    show,
    mission(editing){(editing?$('lab-mission-host'):$('retos-mission-host')).append($('mission-panel'));show(editing?'laboratorio':'retos',{focus:false});}
  });
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[data-route]');
    if(!link || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
    event.preventDefault();show(link.dataset.route);
  });
  $('lab-start').addEventListener('click',()=>{
    const title=$('viewer-title');
    title.focus({preventScroll:true});
    title.scrollIntoView({block:'start'});
  });
  const restore=()=>show(location.hash,{updateHistory:false});
  window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);
  document.addEventListener('forma:change',sync);
  show(location.hash,{focus:false,updateHistory:false});
})();

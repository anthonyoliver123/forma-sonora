import { triangleCount } from "../../matematicas/geometria/anillos.js";
(() => {
  'use strict';
  const api=window.FormaStudio;
  if(!api)return;
  const $=id=>document.getElementById(id);
  const format=(value,digits=3)=>Number(value).toLocaleString('es-PE',{maximumFractionDigits:digits});
  const lessons=[
    {key:'wave',title:'La onda: el sonido a través del tiempo',body:'La línea de la onda muestra cómo cambia la amplitud de las muestras del audio. Hacia la derecha avanza el tiempo; hacia arriba o abajo cambia la señal. La línea central es el valor cero. Los valores negativos son parte de la oscilación: no significan volumen negativo.',example:s=>'Tu audio dura '+format(s.duration)+' s y tiene '+format(s.rate,0)+' muestras por segundo. Las unidades verticales son digitales; no son decibeles del ambiente.',try:'Arrastra sobre la onda para marcar un tramo. Después compara sus valores en el panel de matemáticas.',formula:'Horizontal: tiempo (s) · Vertical: amplitud digital (de −1 a 1).'},
    {key:'time',title:'El largo: un recorrido por el tiempo',body:'La escultura se construye desde el inicio hasta el final del audio siguiendo su eje Z. X e Y forman la sección circular. La vista puede girar, por eso el inicio no siempre queda a la izquierda de tu pantalla.',example:s=>'Ahora recorres '+format(s.duration)+' s. La escultura completa ocupa 6 unidades de modelo en Z, aunque cambie la duración: el tiempo se distribuye a lo largo de ese eje.',try:'Selecciona un tramo corto y pulsa «Ver solo este tramo». Verás esa parte ampliada, con sus tiempos originales.',formula:'z = 6 × (t / T − 0,5). T es la duración completa.'},
    {key:'thickness',title:'El grosor: cuánta amplitud tiene ese instante',body:'El radio es la distancia del centro al borde del anillo. Un radio mayor representa un RMS mayor: una medida de la amplitud del sonido en una ventana breve. Por ejemplo, una palmada puede producir una zona gruesa. El tamaño mínimo evita que la figura desaparezca durante el silencio.',example:(s,p)=>p?'En el anillo '+p.index+', el RMS '+(p.preview==='original'?'original':'editado')+' es '+format(p.rms,4)+' y el radio es '+format(p.point[0],4)+' unidades de modelo.':'Carga un sonido para consultar el RMS y el radio de un anillo.',try:'Reduce el volumen de un tramo al 50 %. Su RMS baja y la figura se adelgaza. Si aíslas el tramo, el zoom se adapta: compara también el radio numérico.',formula:'radio = 0,045 + 1,85 × RMS. No es una medida de frecuencia ni de tono.'},
    {key:'rings',title:'Los anillos: pequeñas ventanas del audio',body:'Cada anillo numerado resume una ventana de aproximadamente 25 milisegundos (0,025 s). La computadora calcula su RMS y lo convierte en un círculo. Al unir muchos anillos aparece la escultura.',example:(s,p)=>'Este audio tiene '+s.frames+' ventanas. '+(p?'Estás inspeccionando el anillo '+p.index+', centrado en '+format(p.time,3)+' s.':'Elige uno para ver su instante.'),try:'Cambia el número del anillo. Con «Ver solo este anillo» puedes mirar de frente sus 32 vértices.',formula:'Aproximadamente 40 ventanas por segundo. La última puede ser más corta.'},
    {key:'selection',title:'El tramo de color: la parte que elegiste',body:'El intervalo resaltado en la onda y en la escultura es el tramo seleccionado para editar o escuchar. El color de selección depende de la paleta. El resto de la escultura conserva su color base; los colores no clasifican el tipo de sonido.',example:s=>{const step=Math.round(s.rate*.025)/s.rate;return 'Tu selección va de '+format(s.selection[0]*step)+' a '+format(Math.min(s.duration,s.selection[1]*step))+' s y abarca '+(s.selection[1]-s.selection[0])+' ventanas.';},try:'Selecciona otra zona en la onda o escribe Inicio y Fin. «Ver solo este tramo» muestra únicamente esa parte en 3D.',formula:'Seleccionar marca un intervalo. Cambiar el volumen aplica la edición a ese intervalo.'},
    {key:'probe',title:'El anillo amarillo: dónde estás mirando',body:'El anillo amarillo señala una sola ventana para inspeccionarla. Su línea amarilla en la onda marca el mismo instante. Es una lupa de lectura: elegirlo no aplica una edición ni marca por sí solo el tramo de audio.',example:(s,p)=>p?'La marca de inspección está en el anillo '+p.index+', a '+format(p.time,3)+' s. Su radio se consulta junto al visor.':'Elige un anillo para conocer su instante.',try:'Mueve el deslizador del anillo y mira cómo se desplaza la marca. Si ves solo un tramo, recorrerás únicamente sus anillos.',formula:'Amarillo: inspección. Tramo resaltado: selección. La línea blanca durante la reproducción indica el avance del audio.'},
    {key:'mesh',title:'La malla: cómo se construye la superficie',body:'La figura está hecha de puntos llamados vértices y de triángulos que los conectan. Cada anillo tiene 32 vértices. El modo «Malla» deja ver esa estructura; «Superficie» muestra la figura rellena.',example:s=>{const n=s.selection[1]-s.selection[0];return 'La escultura completa de este audio usa '+format(triangleCount(s.frames+2,"full"),0)+' triángulos. Un tramo de '+n+' ventanas usa '+format(triangleCount(n+2,"full"),0)+' triángulos, incluidos los cierres de ambos extremos.';},try:'Alterna entre «Malla» y «Superficie». Después cambia una textura: cambia la apariencia, pero no la cantidad de triángulos.',formula:'Los dos anillos de borde y las tapas cierran los extremos; no añaden sonido.'},
    {key:'camera',title:'La cámara, la luz y los colores: cómo lo ves',body:'Arrastrar gira la cámara y los botones + y − cambian el acercamiento. La iluminación resalta el relieve; las paletas y texturas cambian su apariencia. Estos controles visuales conservan las muestras del audio.',example:(s,p)=>p?.rangeOnly?'En el laboratorio estás viendo solo un tramo: el encuadre se centra y amplía para mostrarlo. Un mayor tamaño en pantalla puede deberse al zoom.':p?.isolated?'En el laboratorio estás viendo un anillo ampliado automáticamente. Usa su radio numérico para comparar tamaños.':'En el laboratorio estás viendo la escultura completa. El tamaño en pantalla también depende de la cámara y de la escala visual.',try:'Abre «Gráficos 3D» y prueba una luz o proyección. Observa qué cambia en la imagen mientras el audio se mantiene.',formula:'Radio del modelo ≠ tamaño en pantalla. Las unidades de la figura no son centímetros.'}
  ];
  let current=0;
  const buttons=[...document.querySelectorAll('[data-learn-topic]')];
  const views={
    wave:['La onda en tres dimensiones','La lámina 3D resume los valores mínimos y máximos de cada ventana del audio. Su altura representa amplitud positiva o negativa; el recorrido largo representa tiempo. Las líneas doradas son referencias de cero y amplitud.'],
    time:['El tiempo a lo largo de la escultura','Escultura completa. La línea dorada recorre el eje del tiempo, desde z = −3 (0 s) hasta z = 3 (el final). Al girar la cámara cambia su orientación en pantalla.'],
    thickness:['Del centro al borde: el radio','Vista frontal del anillo inspeccionado. El segmento dorado une el centro con el borde: esa distancia es el radio. Puedes girarlo para ver que es un anillo en el espacio.'],
    rings:['Los anillos, sin la superficie','Se muestran los anillos cercanos al inspeccionado sin rellenar el espacio entre ellos. Gira la vista para distinguir su profundidad. Cada aro mantiene su posición y su radio reales.'],
    selection:['El tramo seleccionado, dentro del conjunto','Se muestra la escultura completa. En esta guía, azul representa el resto y verde el tramo seleccionado. Son colores didácticos; la paleta del laboratorio se conserva.'],
    probe:['La ventana que estás inspeccionando','El aro amarillo señala tu anillo inspeccionado dentro de la escultura completa. Puedes girar la vista para localizarlo; la marca sigue visible aunque otra parte quede delante.'],
    mesh:['Los triángulos de cerca','Se muestra un pequeño tramo cercano al anillo inspeccionado. Las líneas revelan los triángulos y sus vértices; el aro amarillo sirve de referencia. Acércate para distinguir cómo se unen.'],
    camera:['La escultura desde distintos ángulos','Este visor tiene su propia cámara y muestra la escultura completa. Arrastra, usa Frente o Lateral y prueba el zoom: la grabación y la cámara del laboratorio se conservan.']
  };
  let learningViewer,visible=false,failed=false,spinning=false;
  const sceneButtons=[...document.querySelectorAll('.learn-scene-controls button')];
  function stopRotation(){spinning=false;learningViewer?.rotate(false);$('learn-rotate').setAttribute('aria-pressed','false');$('learn-rotate').textContent='Girar modelo';}
  function renderError(){failed=true;stopRotation();$('learn-render-error').hidden=false;sceneButtons.forEach(button=>button.disabled=true);}
  function drawLearning(){
    if(!visible || failed)return;
    try{learningViewer??=api.createLearningViewer($('learn-canvas'),renderError);learningViewer.show(lessons[current].key);}
    catch{renderError();}
  }
  function choose(index){if(index<0 || index>=lessons.length)return;stopRotation();current=index;refresh();}
  function refresh(){
    const lesson=lessons[current],state=api.state(),point=api.scenePoint();
    $('learn-title').textContent=(current+1)+'. '+lesson.title;
    $('learn-body').textContent=lesson.body;
    $('learn-example').textContent=state.frames?lesson.example(state,point):'Carga o graba un sonido para consultar un ejemplo con tus valores.';
    $('learn-try').textContent=lesson.try;
    $('learn-formula').textContent=lesson.formula;
    $('learn-position').textContent=(current+1)+' / '+lessons.length;
    $('learn-prev').disabled=current===0;$('learn-next').disabled=current===lessons.length-1;
    buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.learnTopic===lesson.key)));
    $('learn-scene-label').textContent=views[lesson.key][0];
    $('learn-scene-caption').textContent=views[lesson.key][1];
    drawLearning();
  }
  buttons.forEach(button=>button.addEventListener('click',()=>choose(lessons.findIndex(x=>x.key===button.dataset.learnTopic))));
  $('learn-prev').addEventListener('click',()=>choose(current-1));
  $('learn-next').addEventListener('click',()=>choose(current+1));
  $('learn-zoom-in').addEventListener('click',()=>learningViewer?.zoom(1.17));
  $('learn-zoom-out').addEventListener('click',()=>learningViewer?.zoom(1/1.17));
  document.querySelectorAll('[data-learn-view]').forEach(button=>button.addEventListener('click',()=>{stopRotation();learningViewer?.view(button.dataset.learnView);}));
  $('learn-rotate').addEventListener('click',()=>{spinning=!spinning;learningViewer?.rotate(spinning);$('learn-rotate').setAttribute('aria-pressed',String(spinning));$('learn-rotate').textContent=spinning?'Detener giro':'Girar modelo';});
  if(typeof IntersectionObserver!=='undefined')new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)drawLearning();else stopRotation();},{rootMargin:'100px'}).observe($('aprende-grafico'));
  else visible=true;
  if(typeof MutationObserver!=='undefined')new MutationObserver(drawLearning).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  $('learn-open').addEventListener('click',()=>{
    const study=$('cg-study');if(study.open)study.close();
    window.FormaPages?.show('aprende-grafico',{focus:false});
    requestAnimationFrame(()=>{$('aprende-grafico').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});$('learn-title').focus({preventScroll:true});});
  });
  document.querySelectorAll('[data-learn-answer]').forEach(button=>button.addEventListener('click',()=>{
    const correct=button.dataset.learnAnswer==='rms';
    $('learn-feedback').textContent=correct?'¡Exacto! Un radio mayor corresponde a un RMS mayor. El zoom también puede agrandar la figura en pantalla.':'Inténtalo otra vez: aquí el grosor depende del RMS. La frecuencia indica qué tan agudo o grave es un sonido; el largo del audio se lee en segundos.';
    $('learn-feedback').setAttribute('data-correct',String(correct));
  }));
  document.addEventListener('forma:page',event=>{visible=event.detail.page==='aprende-grafico';if(visible)drawLearning();else stopRotation();});
  document.addEventListener('forma:change',refresh);document.addEventListener('forma:inspection',refresh);
  refresh();
})();

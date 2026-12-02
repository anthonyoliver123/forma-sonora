# Forma Sonora

## Laboratorio interactivo renovado

El sitio público continúa en https://forma-sonora.web.app/ . Incluye temas claro y oscuro, visor 3D ampliable, giro automático opcional y descarga de la escultura en PNG.

La biblioteca incluye tres palmadas, un crescendo, un pulso sintético y silencio. El sintetizador genera tonos conocidos de 110, 220, 440 u 880 Hz: no es un detector de frecuencia de voz. El grosor de la figura sigue representando amplitud RMS.

El editor incorpora deshacer y rehacer (hasta 30 ediciones), selección completa, ganancias rápidas, ajuste del pico a 0,8 (máximo 200 %), bucle y velocidades de reproducción. Cambiar la velocidad también cambia el tono de reproducción y no modifica las muestras exportadas.

## Explorar un anillo concreto

Debajo del visor, escribe el número de un anillo o recórrelos con los botones + y −. También puedes usar **Instante del anillo · todo el audio** en el panel matemático. La inspección es independiente del tramo de edición.

**Ver solo este anillo** lo presenta de frente, centrado y ampliado, con sus 32 vértices. El zoom se adapta automáticamente; compara el radio numérico para conocer su tamaño real en unidades del modelo. **Volver a la escultura** restaura la vista anterior. El número identifica ventanas del audio; los dos anillos extra que cierran los extremos de la malla no se incluyen en este selector. La descarga PNG también permite guardar la vista aislada.

**Guardar sesión** descarga un archivo `.forma.json` con el audio original, las ganancias y la selección. **Abrir sesión** permite continuar después. No se sube ese audio a una cuenta o base de datos. El archivo contiene la grabación, por lo que debe guardarse con el mismo cuidado que un WAV.

Los tres retos ofrecen retroalimentación sobre amplitud, recorte digital y lectura de la figura. Su progreso se conserva solo en el navegador y no constituye una evaluación académica.

Los archivos `studio-core.js` y `studio.js` añaden generación de ejemplos, sesiones, herramientas y retos sobre el núcleo de `app.js`. No requiere instalar dependencias para usar la web. Para desarrollo local se mantiene `node servidor.cjs`.

Graba o carga un WAV mono y explóralo como una escultura 3D. El ejemplo inicial tiene tres palmadas y la segunda ya seleccionada. Baja su volumen al 50 % y compara **Original** y **Editado**.

## Archivos de la aplicación

- `public/index.html` define la interfaz.
- `public/style.css` contiene los estilos.
- `public/app.js` contiene el visor WebGL, la línea de tiempo y el procesamiento de audio.

El audio se procesa en el navegador.

## Probar el micrófono en tu laptop

Extrae el ZIP. Abre una terminal en la carpeta extraída y ejecuta `node servidor.cjs` con Node.js instalado. Abre http://127.0.0.1:4173 en Chrome o Edge. Pulsa **Grabar**, permite el micrófono, habla y comprueba que el medidor se mueva. Pulsa **Detener** y luego **Original** para escuchar el resultado.

En **Matemáticas del sonido**, compara amplitud RMS, pico y dBFS del tramo antes y después de cambiar la ganancia. Mueve **Instante del anillo** para ver el RMS de cada ventana, su radio y las coordenadas de un vértice del anillo amarillo. Prueba el 200 % para ver cuántas muestras se recortan y usa **Descargar WAV editado** para guardar el audio completo.

## Probar en el emulador de Firebase Hosting

Desde la carpeta que contiene `firebase.json`, con la CLI de Firebase instalada, ejecuta:

```powershell
firebase emulators:start --only hosting --project demo-eco-3d
```

Abre http://127.0.0.1:5000, pulsa **Grabar** y concede permiso al micrófono.

## Publicar en Firebase Hosting

El alias `nuevo` en `.firebaserc` apunta a `forma-sonora.web.app`. Desde esta carpeta, con sesión iniciada en la cuenta que tiene acceso al proyecto, ejecuta:

```powershell
firebase.cmd deploy --only hosting:nuevo --project eco-3d-a8a5a
```

La CLI muestra la URL pública cuando termina la publicación.

## Temas interactivos del sílabo (semanas 9–12)

El panel Gráficos 3D incorpora proyección perspectiva y ortográfica y vistas canónicas (semana 9), composición de transformaciones 3D con una matriz 4×4 y vértice transformado (semana 10; retoma matrices de semana 2), iluminación direccional Lambert/Phong por fragmento (semana 11) y texturas procedurales de bandas/cuadrícula (semana 12).

La composición usa vectores columna: M = T·Rz·Ry·Rx·S. La escala es uniforme, por lo que basta normalizar la normal transformada por la parte lineal de M. La luz es direccional; no hay sombras proyectadas ni trazado de rayos. Las texturas se calculan a partir de tiempo/ángulo de la malla, sin imágenes externas. La proyección ortográfica y perspectiva comparten escala en el plano objetivo; la perspectiva varía con la profundidad.

Los controles visuales no alteran las muestras de audio, las ganancias o los cálculos RMS. La vista aislada del anillo omite las transformaciones para permitir inspeccionar su geometría. Restablecer escena recupera los controles y cámara iniciales, no la edición de audio ni la paleta. Las sesiones .forma.json conservan audio/ganancias/selección, no estos ajustes visuales.

Implementación: course-core.js contiene la matemática pura; course.js conecta los controles al visor WebGL. Referencia de temas: SILABO COMPUTACION GRAFICA - 2026 - II, páginas 3 y 5.
El botón Ver junto al visor abre una vista de estudio: escultura a la izquierda y controles a la derecha en escritorio, o visor arriba y controles debajo en teléfono. Cerrar vista o Escape devuelve los paneles al laboratorio.

## Ver solo un tramo en 3D

Selecciona un intervalo arrastrando sobre la onda o escribe Inicio y Fin en Tramo en 3D y pulsa Aplicar tramo. Pulsa Ver solo este tramo, disponible debajo del visor y junto a Escuchar tramo. El visor genera únicamente los anillos del intervalo y cierra sus dos extremos; mantiene los radios, las coordenadas y los tiempos originales. El encuadre centra y amplía la parte visible. Ver escultura completa restaura la vista anterior.

La selección se ajusta a ventanas de 25 ms, con un mínimo de una ventana. Mientras esta vista está activa, cambiar la selección actualiza la malla y el selector de anillos recorre solo los anillos incluidos, conservando su numeración global. Ver solo este anillo cambia a la inspección individual; cargar un audio o sesión vuelve a la escultura completa. La vista de estudio, las proyecciones, la malla, los colores y la iluminación funcionan sobre el tramo. La imagen PNG incluye la parte visible y su intervalo.

Esta función modifica la visualización. El WAV y la sesión siguen conteniendo el audio completo con las ganancias aplicadas. La cámara se ajusta al tramo: usa el radio numérico para comparar tamaños, porque el zoom automático puede hacer que un tramo pequeño se vea grande.

## Guía para estudiantes: interpretar el gráfico en 3D

Entender el gráfico, debajo del visor, y Aprende, en el menú de escritorio, llevan a Aprende a leer tu gráfico. Cada uno de los ocho temas cambia un modelo WebGL real, con su propia cámara: onda como lámina con mínimos/máximos por ventana, escultura con eje temporal, anillo con radio marcado, anillos sin superficie, intervalo resaltado, marca de inspección, triángulos de cerca y vista completa.

Los modelos se construyen a partir del audio actual y sus ganancias. El volumen de la onda muestra los extremos de cada ventana; no dibuja cada muestra individual. Los anillos y la malla enfocan un pequeño vecindario del anillo inspeccionado. Los colores didácticos (azul/verde/amarillo) se distinguen de la paleta del laboratorio. La guía conserva el audio, la selección y la cámara principal. Cada modelo puede girarse con arrastre o flechas y ampliarse con +/−; el giro automático es opcional y se detiene al salir de la sección.

El visor se inicia al acercarse a la guía. Si WebGL no está disponible, las explicaciones y ejemplos numéricos siguen accesibles. Incluye una pregunta con retroalimentación, sin puntuación ni datos personales. Se distinguen amplitud y frecuencia, unidades digitales y medidas físicas, tamaño del modelo y tamaño por zoom, selección e inspección. learn.js conecta el visor a los ocho temas.

## Navegación por pantallas

La aplicación muestra una pantalla a la vez: Laboratorio, Aprende, Gráficos 3D o Retos. El menú conserva la navegación en computadora y teléfono e indica la pantalla activa. Cada enlace usa un fragmento de URL, por ejemplo #aprende-grafico; se admiten enlaces directos y los botones Atrás/Adelante del navegador.

El audio, las ganancias, la selección, las cámaras y las explicaciones elegidas se conservan en memoria al navegar. La reproducción y el giro automático se pausan al cambiar de pantalla. El mismo visor principal se mueve entre Laboratorio y Gráficos 3D, donde aparece junto a sus controles; no se duplica. La vista de estudio y el modo ampliado se cierran antes de cambiar de pantalla.

Los retos de edición abren Laboratorio y llevan su panel de instrucciones y comprobación junto al editor; el cuestionario se responde en Retos. Si se navega mientras una operación de audio está activa, aparece un acceso para volver al micrófono. pages.js gestiona las pantallas y el historial sin recargar la grabación. Recargar la página sigue requiriendo abrir una sesión .forma.json para recuperar un audio guardado.

## Acabado visual

design.css define el acabado visual sobre style.css: paleta azul oscuro/turquesa y tema claro, navegación con iconos, tarjetas y botones consistentes, visor principal ampliado, mejor jerarquía de las matemáticas y guía con modelo y explicación en columnas en pantallas amplias. En teléfono se reorganizan los bloques y se mantienen las cuatro opciones de navegación. Las transiciones respetan prefers-reduced-motion.

Esta revisión conserva los siete módulos JavaScript y todos los identificadores de controles de la versión anterior. El cambio se limita a estilos, distribución de la guía e iconos decorativos. El servidor local incluye design.css.

## Importar WAV, MP3, M4A, OGG y WebM

Cargar audio permite elegir WAV, MP3, M4A, OGG/OGA y WebM, hasta 15 segundos y 8 MB. La compatibilidad de cada códec depende del navegador y del sistema. Los archivos no se envían a un servicio de conversión.

WAV PCM mono compatible usa el lector existente y conserva su frecuencia de muestreo. Otros archivos, incluidos WAV estéreo, se decodifican mediante Web Audio, preferentemente con OfflineAudioContext a 48 kHz. Los canales se promedian para obtener mono; se rechazan archivos vacíos, canales inválidos, muestras no finitas y duraciones superiores a 15 s. Las muestras que exceden ±1 se limitan y se informa de su cantidad. Una carga fallida conserva el audio anterior.

La escultura, la edición, las matemáticas, la reproducción y las sesiones trabajan sobre ese audio mono. La descarga del audio editado continúa siendo WAV PCM mono de 16 bits. No se incorpora codificación MP3 para exportación.

Referencia técnica: https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData y https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext . Las pruebas automatizadas usan un decodificador simulado para comprobar la ruta de importación y los errores; la disponibilidad de códecs reales corresponde al navegador.

## Escuchar un tramo y explorar cortes de un cuarto

En **Tramo en 3D**, escribe Inicio y Fin y pulsa **Escuchar tramo**. El botón aplica esos tiempos antes de reproducir; los límites se ajustan a ventanas de 25 ms. El selector **Audio del tramo** permite escuchar Original o Editado. El botón del editor usa la misma selección y versión de audio. Vuelve a pulsar para detener. El bucle y la velocidad se aplican a ese intervalo; cambiar la selección detiene su reproducción anterior. Un intervalo inválido muestra un aviso y no reproduce una selección antigua.

**Corte de la figura**, debajo del visor, tiene tres vistas: figura completa (360°), **Quitar ¼** (se conservan 270° y se muestran las dos caras del corte) y **Mostrar solo ¼** (90°). Se puede combinar con Ver solo este tramo, Ver solo este anillo, Superficie, Malla, colores y proyecciones. Arrastra para observar el corte desde distintos ángulos. Las caras radiales cierran el sólido; el contorno amarillo del anillo se adapta al arco y sus dos radios.

El corte representa una fracción angular de la geometría: no elimina una cuarta parte del tiempo ni modifica el audio. La cuenta de triángulos incluye las nuevas caras y Descargar imagen conserva la vista elegida. Las sesiones guardan audio, edición y selección; el corte es un ajuste visual temporal.

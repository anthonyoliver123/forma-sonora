# Forma Sonora Futurista

Proyecto de Computación Gráfica (IIAD65), Universidad Nacional José María Arguedas. El laboratorio permite observar cómo cambia una escultura tridimensional al editar la amplitud de un tramo de audio. Se puede comenzar con un ejemplo de tres palmadas, importar un archivo o usar el micrófono.

## Ejecución en el laboratorio

1. Descomprimir el proyecto. Abrir una terminal en la carpeta que contiene `servidor.cjs`.
2. Con Node.js instalado, ejecutar `node servidor.cjs`. Se ha utilizado Node.js 24.16.0. El servidor solo utiliza módulos incorporados.
3. Abrir http://127.0.0.1:4173 en un navegador con WebGL y Web Audio. Mantener la terminal abierta durante la sesión.
4. Para finalizar el servidor, pulsar Ctrl + C en la terminal.

## Prueba funcional para la demostración

Abrir Laboratorio y escuchar las tres palmadas. Seleccionar la segunda en la onda, aplicar el 50 % y comparar Original y Editado. Comprobar que el tramo editado presenta menor RMS y que sus anillos tienen menor radio. Girar la figura y alternar entre superficie y malla para observar cómo se conectan los anillos. El permiso de micrófono solo se necesita para grabar.

## Organización del código

El punto de entrada es [public/index.html](public/index.html). Este carga los estilos y [laboratorio/inicio.js](public/laboratorio/inicio.js), que inicia las pantallas después de preparar el laboratorio.

| Carpeta dentro de public | Archivos y responsabilidad |
|---|---|
| laboratorio/control | app.js mantiene la selección, la reproducción y el estado compartido entre las pantallas. |
| laboratorio/controles | estudio.js conecta los botones del editor, la cámara y los controles de sesión. |
| audio/captura | procesador.js recibe las muestras del micrófono en el hilo de audio. |
| matematicas/sonido | muestras.js calcula las ventanas, RMS, máximos y mínimos y aplica la ganancia a las muestras. |
| audio/archivos | formatos.js importa audio y escribe las descargas WAV. |
| audio/ejemplos | generadores.js sintetiza las tres palmadas, tonos, silencio, crescendo y pulso. |
| audio/sesiones | formato.js guarda y recupera la sesión. api-estudio.js expone la interfaz de ejemplos y sesiones que utiliza el estudio. |
| graficos/geometria | malla.js convierte amplitudes y tiempos en anillos, triángulos y cortes. |
| matematicas/geometria | anillos.js convierte RMS en radio, ubica cada anillo y cuenta triángulos. vectores.js calcula normales y productos vectoriales. |
| matematicas/panel | indicadores.js presenta las medidas del tramo original y editado. |
| graficos/render | visor.js gestiona WebGL, la cámara y el dibujo. sombreadores.js contiene los programas de vértices y fragmentos. |
| matematicas/algebra | matrices.js calcula matrices, puntos transformados y dirección de luz. |
| graficos/controles | course.js aplica los ajustes de escena elegidos en pantalla. |
| pantallas/aprende | learn.js conecta los ocho temas con sus explicaciones y modelos. |
| pantallas/retos | misiones.js presenta los retos, comprueba las respuestas y guarda el progreso. |
| pantallas/navegacion | pages.js cambia de pantalla y sincroniza la navegación con la URL. |
| estilos/base | style.css define la distribución y los estilos de los componentes. |
| estilos/tema | design.css define el acabado visual y las variantes de la interfaz. |

**Ejemplo para la sustentación.** Para explicar por qué la segunda palmada se hace más estrecha al reducir su volumen, sigue el recorrido desde `matematicas/sonido/muestras.js` (RMS) hasta `matematicas/geometria/anillos.js` (radio), `graficos/geometria/malla.js` (vértices) y `graficos/render/visor.js` (dibujo en pantalla).

En la raíz, `servidor.cjs` inicia el servidor local. Firebase usa `firebase.json` y `.firebaserc` para publicar la carpeta `public`. Los manuales y formularios están en `docs`.

La geometría asigna el tiempo al eje longitudinal y el RMS al radio de cada anillo. La aplicación calcula la malla y las transformaciones. WebGL ejecuta los shaders y rasteriza los triángulos. Para conocer los controles, formatos de audio y decisiones de implementación, consultar [LEEME.md](LEEME.md).

Sitio del proyecto: https://forma-sonora.web.app/

Repositorio del código fuente: https://github.com/anthonyoliver123/forma-sonora

## Entregables disponibles

| Documento | Archivos |
|---|---|
| Código fuente de la aplicación | [Copia comprimida](docs/01_Codigo_Fuente.zip) |
| Manual de usuario | [PDF](docs/03_Manual_de_usuario.pdf) · [Word](docs/03_Manual_de_usuario.docx) |
| Manual técnico | [PDF](docs/04_Manual_tecnico.pdf) · [Word](docs/04_Manual_tecnico.docx) |
| Formato para la actividad RSU en el colegio | [Ficha, asistencia y constancia en blanco](docs/07_Formato_RSU.pdf) |
| Declaración de uso de inteligencia artificial | [PDF para completar](docs/09_Declaracion_de_IA.pdf) · [Word](docs/09_Declaracion_de_IA.docx) |

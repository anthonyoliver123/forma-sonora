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

| Ruta | Función |
|---|---|
| `public/app.js` | Entrada y procesamiento del audio, ventanas de 25 ms, análisis RMS, construcción de la malla y dibujo con WebGL. |
| `public/course-core.js`, `public/course.js` | Matrices 4 × 4, transformaciones del modelo y controles de proyección, iluminación y texturas. |
| `public/studio-core.js`, `public/studio.js` | Síntesis de ejemplos, sesiones de edición, herramientas y retos. |
| `public/learn.js`, `public/pages.js` | Guía visual y navegación entre pantallas. |
| `public/index.html`, `public/style.css`, `public/design.css` | Interfaz, estructura y presentación del laboratorio. |
| `servidor.cjs` | Servidor HTTP de desarrollo. |
| `firebase.json`, `.firebaserc` | Configuración del alojamiento web. |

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

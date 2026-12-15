const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const files = new Map([
  ["/matematicas/panel/indicadores.js", ["matematicas/panel/indicadores.js", "text/javascript"]],
  ["/matematicas/geometria/anillos.js", ["matematicas/geometria/anillos.js", "text/javascript"]],
  ["/", ["index.html", "text/html"]],
  ["/matematicas/sonido/muestras.js", ["matematicas/sonido/muestras.js", "text/javascript"]],
  ["/audio/archivos/formatos.js", ["audio/archivos/formatos.js", "text/javascript"]],
  ["/audio/captura/procesador.js", ["audio/captura/procesador.js", "text/javascript"]],
  ["/audio/ejemplos/generadores.js", ["audio/ejemplos/generadores.js", "text/javascript"]],
  ["/audio/sesiones/api-estudio.js", ["audio/sesiones/api-estudio.js", "text/javascript"]],
  ["/audio/sesiones/formato.js", ["audio/sesiones/formato.js", "text/javascript"]],
  ["/estilos/base/style.css", ["estilos/base/style.css", "text/css"]],
  ["/estilos/tema/design.css", ["estilos/tema/design.css", "text/css"]],
  ["/graficos/controles/course.js", ["graficos/controles/course.js", "text/javascript"]],
  ["/graficos/geometria/malla.js", ["graficos/geometria/malla.js", "text/javascript"]],
  ["/matematicas/geometria/vectores.js", ["matematicas/geometria/vectores.js", "text/javascript"]],
  ["/graficos/render/sombreadores.js", ["graficos/render/sombreadores.js", "text/javascript"]],
  ["/graficos/render/visor.js", ["graficos/render/visor.js", "text/javascript"]],
  ["/matematicas/algebra/matrices.js", ["matematicas/algebra/matrices.js", "text/javascript"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/laboratorio/control/app.js", ["laboratorio/control/app.js", "text/javascript"]],
  ["/laboratorio/controles/estudio.js", ["laboratorio/controles/estudio.js", "text/javascript"]],
  ["/laboratorio/inicio.js", ["laboratorio/inicio.js", "text/javascript"]],
  ["/pantallas/aprende/learn.js", ["pantallas/aprende/learn.js", "text/javascript"]],
  ["/pantallas/navegacion/pages.js", ["pantallas/navegacion/pages.js", "text/javascript"]],
  ["/pantallas/retos/misiones.js", ["pantallas/retos/misiones.js", "text/javascript"]]
]);

http.createServer(async (request, response) => {
  const file = files.get(request.url.split("?")[0]);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await fs.readFile(path.join(__dirname, "public", file[0]));
    response.writeHead(200, { "Content-Type": file[1] + "; charset=utf-8" }).end(body);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
}).listen(4173, "127.0.0.1", () => {
  console.log("Eco 3D está disponible en http://127.0.0.1:4173");
});

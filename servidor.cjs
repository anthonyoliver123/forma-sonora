const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/design.css", ["design.css", "text/css"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/studio-core.js", ["studio-core.js", "text/javascript"]],
  ["/course-core.js", ["course-core.js", "text/javascript"]],
  ["/course.js", ["course.js", "text/javascript"]],
  ["/pages.js", ["pages.js", "text/javascript"]],
  ["/learn.js", ["learn.js", "text/javascript"]],
  ["/studio.js", ["studio.js", "text/javascript"]]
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

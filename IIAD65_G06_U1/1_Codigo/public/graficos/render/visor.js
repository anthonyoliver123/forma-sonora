import { normalize, cross } from "../../matematicas/geometria/vectores.js";
import { sides } from "../../matematicas/geometria/anillos.js";
import { vertexShader, fragmentShader } from "./sombreadores.js";

function createViewer(canvas, onError) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw new Error("WebGL no disponible");
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const vertices = gl.createBuffer();
  const triangles = gl.createBuffer();
  const lines = gl.createBuffer();
  const probes = gl.createBuffer();
  let probeSize = 0;
  let sectioned = false;
  const attributes = [["position",3,0],["normal",3,12],["time",1,24]].map(([name,size,offset])=>[gl.getAttribLocation(program,name),size,offset]);
  function bindVertices(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for (const [index,size,offset] of attributes) {gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,size,gl.FLOAT,false,28,offset);}
  }
  bindVertices(vertices);
  const teachingLines = gl.createBuffer();
  let teachingCount = 0, ringsOnly = false;
  const uniforms = Object.fromEntries([
    "right", "up", "back", "cameraDistance", "aspect", "selection", "wire", "linePass", "probePass", "lightTheme",
    "surfaceColor", "selectionColor", "target", "model", "projection", "lightDirection", "eye", "shading", "textureMode", "ambient", "diffuseStrength", "specular", "shininess"
  ]
    .map(name => [name, gl.getUniformLocation(program, name)]));
  gl.enable(gl.DEPTH_TEST);
  let meshOffset = 0, meshFrames = 0;
  let triangleCount = 0;
  let lineCount = 0;
  let wire = false;
  let lightTheme = false;
  let surfaceColor = [.32, .62, .95];
  let selectionColor = [.32, .98, .74];
  let selection = [-1, -1];
  let inspected = -1;
  let ringOnly = false;
  let ringZ = 0;
  let ringRadius = .045;
  let savedCamera;
  let rangeOnly = false, rangeCenter = 0, rangeLength = 6, rangeRadius = 1, savedRangeCamera;
  let yaw;
  let pitch;
  let zoom;
  let pointer;
  let queued = false;
  let orbitFrame;
  let scene = window.FormaCourse.config();
  let model = window.FormaCourse.model(scene);
  function autoRotate(enabled) {
    cancelAnimationFrame(orbitFrame);
    let previous;
    function orbit(now) {
      if (previous) yaw += Math.min(now - previous, 60) * .00022;
      previous = now; invalidate(); orbitFrame = requestAnimationFrame(orbit);
    }
    if (enabled) orbitFrame = requestAnimationFrame(orbit);
  }
  const reset = () => { yaw = ringOnly ? Math.PI / 2 : -0.32; pitch = ringOnly ? 0 : .27; zoom = 1; invalidate(); };

  function invalidate() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  function drawRing(index, points = false) {
    if (sectioned) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, probes);
      gl.drawElements(points ? gl.POINTS : gl.LINES, probeSize, gl.UNSIGNED_SHORT, index*probeSize*2);
    } else gl.drawArrays(points ? gl.POINTS : gl.LINE_LOOP, (index+1)*sides, sides);
  }

  function draw() {
    queued = false;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!triangleCount) return;
    const aspect = w / h;
    const back = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
    const right = normalize(cross([0, 1, 0], back).map(x => -x));
    const up = cross(right, back);
    gl.uniform3fv(uniforms.back, back);
    gl.uniform3fv(uniforms.right, right);
    gl.uniform3fv(uniforms.up, up);
    const target = ringOnly ? [0,0,ringZ] : rangeOnly ? window.FormaCourse.point(model,[0,0,rangeCenter]) : [0,0,0];
    gl.uniform3fv(uniforms.target, target);
    const distance = ringOnly ? Math.max(.13, ringRadius * 3.5 / Math.min(1, aspect) / zoom) : rangeOnly ? Math.max(.13, Math.hypot(rangeLength/2,rangeRadius)*scene.scale*Math.sqrt(2.55**2+1)*1.12/Math.min(1,aspect)/zoom) : (2.65 + 8.0 / Math.max(.6, aspect)) / zoom;
    gl.uniform1f(uniforms.cameraDistance, distance);
    gl.uniform1f(uniforms.aspect, aspect);
    gl.uniformMatrix4fv(uniforms.model, false, ringOnly ? window.FormaCourse.identity() : model);
    gl.uniform1f(uniforms.projection, scene.projection);
    gl.uniform3fv(uniforms.lightDirection, window.FormaCourse.light(scene));
    gl.uniform3fv(uniforms.eye, target.map((v,i)=>v+back[i]*distance));
    gl.uniform1f(uniforms.shading, scene.shading);
    gl.uniform1f(uniforms.textureMode, scene.texture);
    gl.uniform1f(uniforms.ambient, scene.ambient);
    gl.uniform1f(uniforms.diffuseStrength, scene.diffuse);
    gl.uniform1f(uniforms.specular, scene.specular);
    gl.uniform1f(uniforms.shininess, scene.shininess);
    gl.uniform2fv(uniforms.selection, selection);
    gl.uniform1f(uniforms.wire, Number(wire));
    gl.uniform1f(uniforms.lightTheme, Number(lightTheme));
    gl.uniform3fv(uniforms.surfaceColor, surfaceColor);
    gl.uniform3fv(uniforms.selectionColor, selectionColor);
    gl.uniform1f(uniforms.linePass, 0);
    gl.uniform1f(uniforms.probePass, 0);
    if (wire && !ringOnly && !ringsOnly) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    if (!ringOnly && !ringsOnly) gl.drawElements(gl.TRIANGLES, triangleCount, gl.UNSIGNED_SHORT, 0);
    if (ringsOnly) {
      gl.uniform1f(uniforms.linePass,1);
      for(let i=0;i<meshFrames;i++) drawRing(i);
    }
    if (wire && !ringOnly && !ringsOnly) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.uniform1f(uniforms.linePass, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines);
      gl.drawElements(gl.LINES, lineCount, gl.UNSIGNED_SHORT, 0);
    }
    const probe = inspected - meshOffset;
    if (probe >= 0 && probe < meshFrames) {
      gl.uniform1f(uniforms.probePass, 1);
      gl.disable(gl.DEPTH_TEST);
      drawRing(probe);
      if (ringOnly) drawRing(probe, true);
      gl.enable(gl.DEPTH_TEST);
    }
    if (teachingCount) {
      bindVertices(teachingLines);gl.uniform1f(uniforms.probePass,1);gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.LINES,0,teachingCount);gl.drawArrays(gl.POINTS,0,teachingCount);
      gl.enable(gl.DEPTH_TEST);bindVertices(vertices);
    }
  }

  function setZoom(delta) {
    zoom = Math.max(0.45, Math.min(2.45, zoom * delta));
    invalidate();
  }

  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = [event.clientX, event.clientY];
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!event.isPrimary || !pointer) return;
    yaw += (event.clientX - pointer[0]) * 0.009;
    pitch = Math.max(-1.48, Math.min(1.48, pitch + (event.clientY - pointer[1]) * 0.009));
    pointer = [event.clientX, event.clientY];
    invalidate();
  });
  canvas.addEventListener("lostpointercapture", () => { pointer = null; });
  canvas.addEventListener("wheel", event => { event.preventDefault(); setZoom(Math.exp(-event.deltaY * 0.001)); }, { passive: false });
  canvas.addEventListener("keydown", event => {
    switch (event.key) {
      case "ArrowLeft": yaw -= 0.14; break;
      case "ArrowRight": yaw += 0.14; break;
      case "ArrowUp": pitch = Math.max(-1.48, pitch - 0.14); break;
      case "ArrowDown": pitch = Math.min(1.48, pitch + 0.14); break;
      case "+": case "=": setZoom(1.13); break;
      case "-": setZoom(1 / 1.13); break;
      default: return;
    }
    event.preventDefault();
    invalidate();
  });
  canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); onError(); });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  new ResizeObserver(invalidate).observe(canvas);
  reset();

  return {
    setMesh(mesh) {
      meshOffset = mesh?.firstFrame ?? 0;
      meshFrames = mesh?.frameCount ?? 0;
      probeSize = mesh?.probeSize ?? 0;
      sectioned = (mesh?.sideCount ?? sides) < sides;
      if (mesh && rangeOnly) {rangeCenter = (mesh.startZ+mesh.endZ)/2;rangeLength = mesh.endZ-mesh.startZ;rangeRadius = mesh.maxRadius;}
      triangleCount = mesh?.triangles.length ?? 0;
      lineCount = mesh?.lines.length ?? 0;
      if (mesh) {
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.triangles, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.lines, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, probes);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.probes ?? new Uint16Array(0), gl.DYNAMIC_DRAW);
      }
      invalidate();
    },
    select(start, end) { selection = [start, end]; invalidate(); },
    inspect(index, z = 0, radius = .045) { inspected = index; ringZ = z; ringRadius = radius; invalidate(); },
    isolate(enabled) {
      if (enabled === ringOnly) return;
      if (enabled) {
        savedCamera = { yaw, pitch, zoom };
        autoRotate(false);
        ringOnly = true;
        reset();
      } else {
        ringOnly = false;
        if (savedCamera) ({ yaw, pitch, zoom } = savedCamera);
        invalidate();
      }
    },
    focusRange(enabled) {
      if (enabled === rangeOnly) return;
      if (enabled) { savedRangeCamera = {yaw,pitch,zoom};autoRotate(false);rangeOnly = true;zoom = 1; }
      else { rangeOnly = false;if (savedRangeCamera) ({yaw,pitch,zoom} = savedRangeCamera); }
      invalidate();
    },
    teaching({rings=false,lines=[]} = {}) {
      ringsOnly = rings;
      const data = lines.flatMap(p=>[...p,1,0,0,0]);
      teachingCount = lines.length;
      gl.bindBuffer(gl.ARRAY_BUFFER,teachingLines);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertices);invalidate();
    },
    wireframe(enabled) { wire = enabled; invalidate(); },
    setLightTheme(enabled) { lightTheme = enabled; invalidate(); },
    setColors(surface, selected) {
      surfaceColor = surface;
      selectionColor = selected;
      invalidate();
    },
    configure(values) { scene = window.FormaCourse.config(values); model = window.FormaCourse.model(scene); invalidate(); },
    view(name) {
      autoRotate(false);
      if (name === 'free') reset();
      else { yaw = name === 'side' ? 0 : Math.PI/2; pitch = name === 'top' ? Math.PI/2-.001 : 0; zoom = 1; invalidate(); }
    },
    zoom: setZoom,
    autoRotate,
    capture() { draw(); return canvas; },
    reset
  };
}

export { createViewer };

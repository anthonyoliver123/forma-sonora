(() => {
  "use strict";

  // El navegador también carga este archivo dentro de AudioWorklet.
  if (typeof AudioWorkletProcessor !== "undefined" && typeof registerProcessor === "function") {
    class EcoCapture extends AudioWorkletProcessor {
      constructor() {
        super();
        this.buffer = new Float32Array(2048);
        this.used = 0;
        this.running = true;
        this.port.onmessage = event => {
          if (event.data === "stop") {
            this.running = false;
            this.flush();
            this.port.postMessage("stopped");
          }
        };
      }

      flush() {
        if (!this.used) return;
        const block = this.buffer.slice(0, this.used);
        this.port.postMessage(block, [block.buffer]);
        this.used = 0;
      }

      process(inputs) {
        const channel = inputs[0]?.[0];
        if (this.running && channel) {
          for (const sample of channel) {
            this.buffer[this.used++] = sample;
            if (this.used === this.buffer.length) this.flush();
          }
        }
        return true;
      }
    }

    registerProcessor("eco-capture", EcoCapture);
    return;
  }

  // Lectura de WAV, análisis de amplitud y edición de muestras.
  const audio = (() => {
    const maxSeconds = 15;
    const windowSeconds = 0.025;

    function readWav(buffer) {
      const view = new DataView(buffer);
      const tag = offset => String.fromCharCode(...new Uint8Array(buffer, offset, 4));
      if (view.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
        throw new Error("El archivo no es un WAV RIFF válido.");
      }
      const end = view.getUint32(4, true) + 8;
      if (end > view.byteLength || end < 12) throw new Error("El archivo WAV está incompleto.");
      let format;
      let data;
      for (let offset = 12; offset + 8 <= end;) {
        const type = tag(offset);
        const size = view.getUint32(offset + 4, true);
        const start = offset + 8;
        if (start + size > end) throw new Error("El archivo WAV está incompleto.");
        if (type === "fmt " && size >= 16 && !format) {
          const code = view.getUint16(start, true);
          const extensiblePcm = code === 65534 && size >= 40 && view.getUint16(start + 16, true) >= 22 &&
            Array.from(new Uint8Array(buffer, start + 24, 16)).join() === "1,0,0,0,0,0,16,0,128,0,0,170,0,56,155,113";
          format = {
            pcm: code === 1 || extensiblePcm,
            channels: view.getUint16(start + 2, true),
            rate: view.getUint32(start + 4, true),
            align: view.getUint16(start + 12, true),
            bits: view.getUint16(start + 14, true)
          };
        }
        if (type === "data" && !data) data = { start, size };
        offset = start + size + (size % 2);
      }
      if (!format || !data) throw new Error("El archivo WAV no contiene un formato o audio válido.");
      const { pcm, channels, rate, align, bits } = format;
      if (!pcm || channels !== 1 || ![8, 16, 24, 32].includes(bits) || align !== bits / 8) {
        const error = new Error("Usa un WAV PCM mono de 8, 16, 24 o 32 bits.");
        error.nativeDecode = true;
        throw error;
      }
      if (rate < 8000 || rate > 96000) {
        const error = new Error("Usa una frecuencia de muestreo de 8 a 96 kHz.");
        error.nativeDecode = true;
        throw error;
      }
      if (data.size % align) throw new Error("El archivo WAV contiene una muestra incompleta.");
      const count = data.size / align;
      if (!count) throw new Error("El archivo WAV no tiene muestras.");
      if (count / rate > maxSeconds) throw new Error("El WAV puede durar como máximo 15 segundos.");
      const samples = new Float32Array(count);
      for (let i = 0, p = data.start; i < count; i++, p += align) {
        switch (bits) {
          case 8: samples[i] = (view.getUint8(p) - 128) / 128; break;
          case 16: samples[i] = view.getInt16(p, true) / 32768; break;
          case 24: samples[i] = ((view.getInt8(p + 2) << 16) | (view.getUint8(p + 1) << 8) | view.getUint8(p)) / 8388608; break;
          case 32: samples[i] = view.getInt32(p, true) / 2147483648; break;
        }
      }
      return { samples, rate };
    }

    function fromDecoded(decoded) {
      if(!decoded || typeof decoded.getChannelData!=="function")throw new Error("El archivo no contiene audio válido.");
      const rate=decoded.sampleRate,count=decoded.length,channels=decoded.numberOfChannels;
      if (!Number.isFinite(rate) || rate < 8000 || rate > 96000 || !Number.isInteger(count) || count < 1 || !Number.isInteger(channels) || channels < 1 || channels > 32) throw new Error("El archivo no contiene audio válido.");
      if (count/rate > maxSeconds) throw new Error("El audio puede durar como máximo 15 segundos. Selecciona un archivo más corto.");
      const data=Array.from({length:channels},(_,i)=>decoded.getChannelData(i));
      if(data.some(channel=>channel.length!==count))throw new Error("Los canales del archivo están incompletos.");
      const samples=new Float32Array(count);
      let importClipped=0;
      for(let i=0;i<count;i++){
        let sum=0;
        for(const channel of data){if(!Number.isFinite(channel[i]))throw new Error("El archivo contiene muestras inválidas.");sum+=channel[i];}
        const value=sum/channels;
        samples[i]=Math.max(-1,Math.min(1,value));
        if(value < -1 || value > 1)importClipped++;
      }
      return {samples,rate,channels,importClipped,nativeDecoded:true};
    }

    async function readAudio(buffer,decode) {
      if(!buffer.byteLength)throw new Error("El archivo está vacío.");
      const bytes=new Uint8Array(buffer);
      const wave=bytes.length>=12 && bytes[0]===82 && bytes[1]===73 && bytes[2]===70 && bytes[3]===70 && bytes[8]===87 && bytes[9]===65 && bytes[10]===86 && bytes[11]===69;
      if(wave){
        try{return {...readWav(buffer),channels:1,importClipped:0,nativeDecoded:false};}
        catch(error){if(!error.nativeDecode)throw error;}
      }
      let decoded;
      try{decoded=await decode(buffer.slice(0));}
      catch{throw new Error("El navegador no pudo leer este audio. El formato o códec puede no ser compatible, o el archivo estar dañado. Prueba con WAV PCM o MP3.");}
      return fromDecoded(decoded);
    }

    function frameSize(rate) {
      return Math.round(rate * windowSeconds);
    }

    function measure(samples, start, end) {
      let squares = 0;
      let low = 0;
      let high = 0;
      for (let i = start; i < end; i++) {
        const sample = samples[i];
        squares += sample * sample;
        low = Math.min(low, sample);
        high = Math.max(high, sample);
      }
      return { rms: Math.sqrt(squares / (end - start)), low, high, start, end };
    }

    function analyze(samples, rate) {
      const size = frameSize(rate);
      const frames = [];
      for (let start = 0; start < samples.length; start += size) {
        frames.push(measure(samples, start, Math.min(start + size, samples.length)));
      }
      return frames;
    }

    function limit(sample) {
      return Math.max(-1, Math.min(1, sample));
    }

    function editedRms(samples, frame, gain) {
      if (Math.max(frame.high, -frame.low) * gain <= 1) return undefined;
      let squares = 0;
      for (let i = frame.start; i < frame.end; i++) {
        const sample = limit(samples[i] * gain);
        squares += sample * sample;
      }
      return Math.sqrt(squares / (frame.end - frame.start));
    }

    function demoAudio() {
      const rate = 24000;
      const samples = new Float32Array(3 * rate);
      let seed = 19873;
      for (const [at, strength] of [[0.45, 0.83], [1.27, 1], [2.13, 0.72]]) {
        for (let i = 0; i < rate * 0.29; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const noise = seed / 2147483648 - 1;
          const t = i / rate;
          const attack = Math.min(1, t / 0.006);
          const envelope = attack * (0.64 * Math.exp(-16 * t) + 0.36 * Math.exp(-5 * t));
          const tone = Math.sin(2 * Math.PI * 380 * t) * Math.exp(-15 * t);
          samples[Math.round(at * rate) + i] = strength * envelope * (noise * 0.82 + tone * 0.18);
        }
      }
      return { samples, rate };
    }

    function renderedSamples(samples, frames, gains, start, end, stats) {
      const output = samples.slice(start, end);
      if (!gains) return output;
      for (let f = 0; f < frames.length; f++) {
        const first = Math.max(frames[f].start, start);
        const last = Math.min(frames[f].end, end);
        const gain = gains[f];
        if (gain === 1) continue;
        for (let i = first; i < last; i++) {
          const scaled = samples[i] * gain;
          const clamped = limit(scaled);
          if (stats && scaled !== clamped) stats.clipped++;
          output[i - start] = clamped;
        }
      }
      return output;
    }

    function writeWav(samples, rate) {
      const dataBytes = samples.length * 2;
      const buffer = new ArrayBuffer(44 + dataBytes);
      const view = new DataView(buffer);
      for (const [offset, value] of [[0, "RIFF"], [8, "WAVE"], [12, "fmt "], [36, "data"]]) {
        for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
      }
      view.setUint32(4, buffer.byteLength - 8, true);
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, rate, true);
      view.setUint32(28, rate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      view.setUint32(40, dataBytes, true);
      for (let i = 0; i < samples.length; i++) {
        view.setInt16(44 + i * 2, Math.min(32767, Math.round(limit(samples[i]) * 32768)), true);
      }
      return buffer;
    }

    return { readWav, readAudio, fromDecoded, writeWav, frameSize, measure, analyze, editedRms, demoAudio, renderedSamples, maxSeconds };
  })();

  // Construcción de la malla y renderizado con WebGL.
  const graphics = (() => {
    const sides = 32;
    const length = 6;
    const radiusFromRms = rms => 0.045 + 1.85 * rms;
    const axisAt = timeFraction => (timeFraction - 0.5) * length;
    const vertexShader = `
      attribute vec3 position, normal;
      attribute float time;
      uniform mat4 model;
      uniform vec3 right, up, target;
      uniform mediump vec3 back;
      uniform float cameraDistance, aspect;
      uniform mediump float probePass, projection;
      varying mediump vec3 vNormal, vWorld, vObject;
      varying mediump float vTime;
      void main() {
        vec3 world = (model * vec4(position, 1.0)).xyz;
        vec3 centered = world - target;
        float depth = cameraDistance - dot(centered, back);
        vec2 xy = vec2(dot(centered,right)*2.55/aspect, dot(centered,up)*2.55);
        if (projection > .5) gl_Position = vec4(xy/cameraDistance, (2.0*depth-100.1)/99.9, 1.0);
        else gl_Position = vec4(xy, depth*100.1/99.9-.2*100.0/99.9, depth);
        gl_PointSize = 5.0;
        gl_Position.z -= probePass * .00015 * gl_Position.w;
        vNormal = mat3(model) * normal;
        vWorld = world; vObject = position; vTime = time;
      }
    `;
    const fragmentShader = `
      precision mediump float;
      uniform vec2 selection;
      uniform vec3 surfaceColor, selectionColor, lightDirection, eye, back;
      uniform float wire, linePass, lightTheme, shading, textureMode;
      uniform float ambient, diffuseStrength, specular, shininess;
      uniform mediump float probePass, projection;
      varying mediump vec3 vNormal, vWorld, vObject;
      varying mediump float vTime;
      void main() {
        bool selected = vTime >= selection.x && vTime <= selection.y;
        vec3 base = selected ? selectionColor : surfaceColor;
        float pattern = 0.0;
        if (textureMode > .5) pattern = mod(floor(vTime*24.0),2.0);
        if (textureMode > 1.5) pattern = mod(floor(vTime*24.0)+floor((atan(vObject.y,vObject.x)+3.141593)*8.0/3.141593),2.0);
        base *= mix(1.0,.48,pattern);
        vec3 n = normalize(vNormal), l = normalize(lightDirection);
        float d = max(0.0,dot(n,l));
        vec3 color = base;
        if (shading > .5) color = base*(ambient+diffuseStrength*d);
        if (shading > 1.5 && d > 0.0) {
          vec3 v = projection > .5 ? back : normalize(eye-vWorld);
          color += vec3(specular*pow(max(dot(reflect(-l,n),v),0.0),shininess));
        }
        if (wire > .5) color = linePass > .5 ? base*.9 : mix(color*.16,mix(color,vec3(.90,.94,.98),.89),lightTheme);
        if (probePass > .5) color = mix(vec3(1.0,.83,.47),vec3(.61,.36,.02),lightTheme);
        gl_FragColor = vec4(color,1.0);
      }
    `;

    function normalize([x, y, z]) {
      const size = Math.hypot(x, y, z) || 1;
      return [x / size, y / size, z / size];
    }

    function cross([x, y, z], [a, b, c]) {
      return [y * c - z * b, z * a - x * c, x * b - y * a];
    }

    function rangeAtTimes(frames, rate, start, end) {
      if (!frames.length || !Number.isFinite(start+end) || start < 0 || end <= start) return null;
      const total = frames.at(-1).end / rate;
      if (end > total + .000501) return null;
      const first = Math.min(frames.length-1, Math.round(start*rate/audio.frameSize(rate)));
      const last = end >= total-.000501 ? frames.length : Math.round(end*rate/audio.frameSize(rate));
      return [first,Math.min(frames.length,Math.max(first+1,last))];
    }

    // Volumen delgado que representa mínimos/máximos por ventana de audio.
    function makeWaveMesh(frames, gains) {
      if (!frames.length) return null;
      const total = frames.at(-1).end;
      const nodes = [{...frames[0],t:0,g:gains?.[0]??1},...frames.map((f,i)=>({...f,t:(f.start+f.end)/(2*total),g:gains?.[i]??1})),{...frames.at(-1),t:1,g:gains?.at(-1)??1}];
      const vertices=[],triangles=[],lines=[];
      function quad(points,times) {
        const n=normalize(cross(points[1].map((x,i)=>x-points[0][i]),points[2].map((x,i)=>x-points[0][i])));
        const offset=vertices.length/7;
        points.forEach((p,i)=>vertices.push(...p,...n,times[i]));
        triangles.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
        lines.push(offset,offset+1,offset+1,offset+2,offset+2,offset+3,offset+3,offset);
      }
      const edges=nodes.map(f=>{const z=axisAt(f.t),lo=1.4*Math.max(-1,f.low*f.g),hi=1.4*Math.min(1,f.high*f.g);return [[-.045,lo,z],[.045,lo,z],[.045,hi,z],[-.045,hi,z]];});
      for(let i=0;i<edges.length-1;i++)for(let side=0;side<4;side++){
        const next=(side+1)%4;
        quad([edges[i][side],edges[i][next],edges[i+1][next],edges[i+1][side]],[nodes[i].t,nodes[i].t,nodes[i+1].t,nodes[i+1].t]);
      }
      quad(edges[0].slice().reverse(),[0,0,0,0]);quad(edges.at(-1),[1,1,1,1]);
      return {vertices:new Float32Array(vertices),triangles:new Uint16Array(triangles),lines:new Uint16Array(lines),firstFrame:0,frameCount:0,startZ:-3,endZ:3,maxRadius:1.4};
    }

    function makeMesh(frames, gains, visibleSamples = 0, range = [0, frames.length], section = "full") {
      if (!frames.length) return null;
      const sampleCount = Math.max(frames.at(-1).end, visibleSamples);
      const firstFrame = Math.max(0, Math.min(frames.length, Math.trunc(range[0])));
      const lastFrame = Math.max(firstFrame, Math.min(frames.length, Math.trunc(range[1])));
      if (!Number.isFinite(firstFrame + lastFrame) || firstFrame === lastFrame) return null;
      frames = frames.slice(firstFrame, lastFrame);
      gains = gains?.slice(firstFrame, lastFrame);
      const vertices = [];
      const triangles = [];
      const lines = [];
      // Se conserva el orden de los 32 vértices para inspeccionar cada anillo.
      const firstSide = section === "open" ? sides / 4 : 0;
      const sideCount = section === "open" ? sides * 3 / 4 : section === "quarter" ? sides / 4 : sides;
      const cut = sideCount < sides;
      const visibleSide = j => j >= firstSide && j < firstSide + sideCount;
      const last = frames.length - 1;
      const lastSample = frames[last].end;
      const times = [frames[0].start / sampleCount];
      const radius = (frame, index) => radiusFromRms(gains ? frame.editedRms ?? frame.rms * gains[index] : frame.rms);
      const radii = [radius(frames[0], 0)];
      frames.forEach((frame, i) => {
        times.push((frame.start + frame.end) / (2 * sampleCount));
        radii.push(radius(frame, i));
      });
      times.push(lastSample / sampleCount);
      radii.push(radii[radii.length - 1]);

      for (let ring = 0; ring < times.length; ring++) {
        const previous = Math.max(0, ring - 1);
        const next = Math.min(times.length - 1, ring + 1);
        const slope = (radii[next] - radii[previous]) / ((times[next] - times[previous]) * length);
        for (let j = 0; j < sides; j++) {
          const theta = j * 2 * Math.PI / sides;
          const x = Math.cos(theta);
          const y = Math.sin(theta);
          vertices.push(radii[ring] * x, radii[ring] * y, axisAt(times[ring]),
            ...normalize([x, y, -slope]), times[ring]);
          const a = ring * sides + j;
          const b = ring * sides + (j + 1) % sides;
          if (!visibleSide(j)) continue;
          lines.push(a, b);
          if (ring < times.length - 1) {
            const c = a + sides;
            const d = b + sides;
            triangles.push(a, b, c, b, d, c);
            lines.push(a, c, b, c);
          }
        }
      }
      for (const ring of [0, times.length - 1]) {
        const first = ring === 0;
        const direction = first ? -1 : 1;
        const z = axisAt(times[ring]);
        const center = vertices.length / 7;
        vertices.push(0, 0, z, 0, 0, direction, times[ring]);
        for (let j = 0; j < sides; j++) {
          const theta = j * 2 * Math.PI / sides;
          vertices.push(radii[ring] * Math.cos(theta), radii[ring] * Math.sin(theta), z, 0, 0, direction, times[ring]);
          const a = center + 1 + j;
          const b = center + 1 + (j + 1) % sides;
          if (!visibleSide(j)) continue;
          triangles.push(center, first ? b : a, first ? a : b);
          lines.push(center, a);
        }
      }
      if (cut) {
        // Dos caras radiales cierran el corte longitudinal, con normales propias.
        for (const [boundary, isEnd] of [[firstSide, false], [firstSide + sideCount, true]]) {
          const theta = boundary * 2 * Math.PI / sides, x = Math.cos(theta), y = Math.sin(theta);
          const normal = isEnd ? [-y, x, 0] : [y, -x, 0];
          for (let i = 0; i < times.length - 1; i++) {
            const base = vertices.length / 7;
            const points = [[0,0,axisAt(times[i])], [radii[i]*x,radii[i]*y,axisAt(times[i])],
              [radii[i+1]*x,radii[i+1]*y,axisAt(times[i+1])], [0,0,axisAt(times[i+1])]];
            points.forEach((p,j) => vertices.push(...p,...normal,times[i + (j >= 2 ? 1 : 0)]));
            const order = isEnd ? [0,2,1,0,3,2] : [0,1,2,0,2,3];
            triangles.push(...order.map(j => base+j));
            lines.push(base,base+1,base+1,base+2,base+2,base+3,base+3,base);
          }
        }
      }
      // Contorno de cada anillo: arco y radios en las vistas de corte.
      const probes = [];
      for (let i = 0; i < frames.length; i++) {
        const ring = i + 1, base = ring * sides;
        for (let j = firstSide; j < firstSide + sideCount; j++) probes.push(base+j,base+(j+1)%sides);
        if (cut) {
          const center = vertices.length / 7;
          vertices.push(0,0,axisAt(times[ring]),1,0,0,times[ring]);
          probes.push(center,base+firstSide,center,base+(firstSide+sideCount)%sides);
        }
      }
      return { vertices: new Float32Array(vertices), triangles: new Uint16Array(triangles), lines: new Uint16Array(lines),
        probes: new Uint16Array(probes), probeSize: sideCount*2+(cut ? 4 : 0), sideCount, section,
        firstFrame, frameCount: frames.length, startZ: axisAt(times[0]), endZ: axisAt(times.at(-1)), maxRadius: Math.max(...radii) };
    }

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
    return { createViewer, makeMesh, makeWaveMesh, rangeAtTimes, radiusFromRms, axisAt, sides };
  })();

  // Controles, línea de tiempo y reproducción.
  const $ = id => document.getElementById(id);
  const scriptUrl = document.currentScript.src;
  const wave = $("wave");
  const pen = wave.getContext("2d");
  const timeFormat = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mathFormat = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 4 });
  let viewer;
  let context;
  let clip;
  let recorder;
  let starting;
  let loading = false;
  let selection = [0, 0];
  let gains = [];
  let playback;
  let preview = "edited";
  let inspected = -1;
  let isolateRing = false;
  let isolateSelection = false;
  let sectionView = "full";
  let drag;
  let sceneQueued = false;
  let history = [];
  let historyIndex = -1;
  let loopEnabled = false;
  let playbackSpeed = 1;
  const micSilencePeak = 0.0001;
  const waveColors = {
    dark: { selection: "#244640", grid: "#304457", axis: "#516276", signal: "#80b8fd", selected: "#79e8c9",
      edge: "#68e4c2", probe: "#ffd477", cursor: "#f4f6f8" },
    light: { selection: "#d7eee8", grid: "#d2dfeb", axis: "#8a9fb3", signal: "#306eb1", selected: "#087763",
      edge: "#076d5b", probe: "#8f5900", cursor: "#172638" }
  };
  let theme = "dark";
  const palettes = {
    ocean: { dark: ["#529ef2", "#52fabc"], light: ["#2e75c7", "#0f9175"] },
    sunset: { dark: ["#f48b63", "#be9eff"], light: ["#ca4b26", "#774ab9"] },
    forest: { dark: ["#42c77e", "#93d7f5"], light: ["#18844f", "#2b7eaf"] },
    lavender: { dark: ["#b69aff", "#f790bc"], light: ["#7752c4", "#b43b73"] },
    graphite: { dark: ["#abb8cc", "#68e4c2"], light: ["#56667d", "#107e75"] }
  };
  let palette = "ocean";
  let customColor = "#529ef2";

  async function listMicrophones() {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const select = $("mic-input");
      const selected = select.value;
      const options = [new Option("Predeterminado", "")];
      for (const device of devices) {
        if (device.kind !== "audioinput" || !device.deviceId || device.deviceId === "default" || device.deviceId === "communications") continue;
        options.push(new Option(device.label || "Micrófono " + options.length, device.deviceId));
      }
      select.replaceChildren(...options);
      select.value = options.some(option => option.value === selected) ? selected : "";
    } catch {
      // El navegador puede ocultar las entradas hasta conceder el permiso.
    }
  }

  function graphicsError() {
    $("graphics-error").hidden = false;
    for (const id of ["surface", "wire", "zoom-in", "zoom-out", "camera-reset"]) $(id).disabled = true;
  }

  try { viewer = graphics.createViewer($("viewer"), graphicsError); }
  catch (error) { console.error(error); graphicsError(); }

  function rgb(hex) {
    return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  }

  function applyPalette() {
    const custom = palette === "custom";
    let [surface, selected] = palettes[custom ? "ocean" : palette][theme];
    if (custom) {
      surface = customColor;
      const main = rgb(surface);
      if (rgb(selected).reduce((sum, channel, i) => sum + (channel - main[i]) ** 2, 0) < 0.18) {
        selected = palettes.lavender[theme][1];
      }
    }
    viewer?.setColors(rgb(surface), rgb(selected));
    $("viewer-legend").style.backgroundColor = selected;
    $("palette-custom").setAttribute("data-active", String(custom));
    for (const [name, colors] of Object.entries(palettes)) {
      const button = $("palette-" + name);
      button.setAttribute("aria-pressed", String(name === palette));
      button.style.setProperty("--swatch-main", colors[theme][0]);
      button.style.setProperty("--swatch-selection", colors[theme][1]);
    }
  }

  function savePalette() {
    try { localStorage.setItem("eco-3d-palette", JSON.stringify({ palette, customColor })); } catch {}
  }

  function initPalette() {
    try {
      const saved = JSON.parse(localStorage.getItem("eco-3d-palette"));
      if (saved?.palette === "custom" || Object.hasOwn(palettes, saved?.palette)) palette = saved.palette;
      if (/^#[0-9a-f]{6}$/i.test(saved?.customColor)) customColor = saved.customColor;
    } catch {}
    for (const name of Object.keys(palettes)) {
      $("palette-" + name).addEventListener("click", () => {
        palette = name;
        applyPalette();
        savePalette();
      });
    }
    const picker = $("palette-custom");
    picker.value = customColor;
    picker.addEventListener("input", () => {
      customColor = picker.value;
      palette = "custom";
      applyPalette();
    });
    picker.addEventListener("change", savePalette);
  }

  function setTheme(next) {
    theme = next;
    const light = theme === "light";
    document.documentElement.setAttribute("data-theme", theme);
    $("theme-color").setAttribute("content", light ? "#f0f4f8" : "#0f151e");
    $("theme-icon").textContent = light ? "☾" : "☀";
    $("theme-label").textContent = light ? "Modo oscuro" : "Modo claro";
    viewer?.setLightTheme(light);
    applyPalette();
    if (clip) drawWave();
  }

  function initTheme() {
    let saved;
    try { saved = localStorage.getItem("eco-3d-theme"); } catch {}
    const system = window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
    setTheme(saved === "light" || saved === "dark" ? saved : system);
    $("theme-toggle").addEventListener("click", () => {
      setTheme(theme === "light" ? "dark" : "light");
      try { localStorage.setItem("eco-3d-theme", theme); } catch {}
    });
  }

  function notice(message = "", error = false) {
    $("status").textContent = message;
    $("status").hidden = !message;
    $("status").classList.toggle("error", error);
  }

  function setClip(samples, rate, frames, name, range, source) {
    playRequest++;
    stopPlayback();
    preview = "edited";
    $("preview-mode").textContent = "Editado";
    $("selection-audio").value = "edited";
    inspected = -1;
    isolateRing = false;
    isolateSelection = false;
    $('range-error').hidden = true;
    viewer?.isolate(false);
    viewer?.focusRange(false);
    clip = { samples, rate, frames, name, source };
    gains = frames.map(() => 1);
    selection = [0, Math.min(1, frames.length)];
    if (range && frames.length) selectTimes(...range);
    refresh();
    queueScene();
    history = [{ gains: gains.slice(), selection: selection.slice() }];
    historyIndex = 0;
    announceStudio();
  }

  function loadDemo() {
    notice();
    const { samples, rate } = audio.demoAudio();
    setClip(samples, rate, audio.analyze(samples, rate), "Tres palmadas", [1.2, 1.55], "Ejemplo");
  }

  function duration() {
    return (clip.frames.at(-1)?.end ?? 0) / clip.rate;
  }

  function bounds() {
    return [clip.frames[selection[0]]?.start ?? 0, clip.frames[selection[1] - 1]?.end ?? 0];
  }

  function refresh() {
    const unavailable = Boolean(recorder || loading);
    const canEdit = !unavailable && clip.frames.length > 0;
    $("record").hidden = Boolean(recorder || starting);
    $("record").disabled = Boolean(starting || loading);
    $("cancel-mic").hidden = !starting || Boolean(recorder);
    $("mic-input").disabled = Boolean(starting || recorder);
    $("stop").hidden = !recorder;
    $("stop").disabled = Boolean(recorder?.stopping);
    $("open").disabled = unavailable;
    $("demo").disabled = unavailable;
    for (const id of ["gain", "play-selection", "play-selection-viewer", "selection-audio", "original", "edited", "export-wav"]) $(id).disabled = !canEdit;
    $("section-view").disabled = !canEdit || !viewer;
    wave.setAttribute("aria-disabled", String(!canEdit));
    $("filename").textContent = clip.name;
    $("metadata").textContent = (clip.source ? clip.source + " · " : "") + timeFormat.format(duration()) + " s";
    refreshSelection();
  }

  function refreshSelection() {
    $("selection-audio").value = preview;
    const [first, last] = bounds();
    if (playback?.selectedOnly && (playback.start !== first || playback.end !== last)) {
      playRequest++; stopPlayback();
    }
    const selected = selection[1] > selection[0];
    for (const id of ["play-selection", "play-selection-viewer"]) $(id).disabled = !selected || $("gain").disabled;
    const label = selected ? timeFormat.format(first / clip.rate) + " – " + timeFormat.format(last / clip.rate) + " s" : "—";
    $("selection-time").textContent = label;
    wave.setAttribute("aria-valuemax", duration().toFixed(3));
    wave.setAttribute("aria-valuenow", (first / clip.rate).toFixed(3));
    wave.setAttribute("aria-valuetext", label);
    const levels = gains.slice(...selection);
    const gain = levels[0] ?? 1;
    const uniform = levels.every(level => level === gain);
    $("gain").value = Math.round(gain * 100);
    $("gain-value").textContent = !selected ? "—" : uniform ? Math.round(gain * 100) + " %" : "Mixto";
    $("reset").disabled = $("gain").disabled || levels.every(level => level === 1);
    $("edit-hint").textContent = recorder ? "Detén la grabación para editar el audio." :
      "Arrastra sobre la línea de tiempo para seleccionar otro tramo.";
    const count = clip.frames.at(-1)?.end || 1;
    viewer?.select(selected ? first / count : -1, selected ? last / count : -1);
    if (!selected) inspected = -1;
    else if (inspected < 0 || inspected >= clip.frames.length) {
      inspected = Math.floor((selection[0] + selection[1] - 1) / 2);
    }
    $('range-start').value = (first/clip.rate).toFixed(3);
    $('range-end').value = (last/clip.rate).toFixed(3);
    for (const id of ['range-start','range-end']) {$(id).max = duration();$(id).disabled = $('gain').disabled;}
    $('range-apply').disabled = $('gain').disabled;
    const selectedCount = selection[1]-selection[0];
    $('range-info').textContent = selected ? label + ' · ' + selectedCount + (selectedCount === 1 ? ' anillo' : ' anillos') : 'Selecciona un tramo en la onda.';
    for (const id of ['selection-isolate','selection-isolate-editor']) {
      $(id).disabled = !selected || $('gain').disabled || !viewer;
      $(id).setAttribute('aria-pressed',String(isolateSelection));
      $(id).textContent = isolateSelection ? 'Ver escultura completa' : 'Ver solo este tramo';
    }
    $('range-view-note').hidden = !isolateSelection;
    $('range-view-note').textContent = 'Vista del tramo: anillos ' + (selection[0]+1) + '–' + selection[1] + '. Se centra y amplía automáticamente; los radios y la duración del audio no cambian. Cambia la selección para explorar otro intervalo.';
    $('scene-scope').hidden = !isolateSelection;
    $('scene-scope').textContent = 'Tramo ' + label;
    if (isolateSelection) queueScene();
    refreshMath(first, last, gain, uniform, label);
    refreshInspection();
    drawWave();
    announceStudio();
  }

  function refreshMath(first, last, gain, uniform, label) {
    const rings = clip.frames.length ? (isolateSelection ? selection[1]-selection[0] : clip.frames.length) + 2 : 0;
    const sides = sectionView === 'open' ? graphics.sides*3/4 : sectionView === 'quarter' ? graphics.sides/4 : graphics.sides;
    const triangleCount = (rings-1)*2*sides+2*sides+(sectionView === 'full' ? 0 : (rings-1)*4);
    $("math-mesh").textContent = rings ? rings + " anillos · " +
      mathFormat.format(triangleCount) + " triángulos" + (isolateSelection ? " · tramo visible" : " · escultura completa") + (sectionView === 'full' ? '' : sectionView === 'open' ? ' · corte de ¼' : ' · solo ¼') : "—";
    $("math-interval").textContent = last > first ? "Tramo de " + label : "Selecciona un tramo para calcular sus valores.";
    const clipping = $("math-clipping");
    clipping.hidden = true;
    if (last <= first) {
      for (const id of ["sampling", "rms", "rms-edit", "peak", "peak-edit", "db", "db-edit", "gain"]) {
        $("math-" + id).textContent = "—";
      }
      return;
    }
    const original = audio.measure(clip.samples, first, last);
    const stats = { clipped: 0 };
    const editedSamples = audio.renderedSamples(clip.samples, clip.frames, gains, first, last, stats);
    if (stats.clipped) {
      clipping.textContent = mathFormat.format(stats.clipped) + " de " + mathFormat.format(last - first) +
        " muestras del tramo se recortaron al límite ±1 (" + mathFormat.format(100 * stats.clipped / (last - first)) + " %).";
      clipping.hidden = false;
    }
    const edited = audio.measure(editedSamples, 0, editedSamples.length);
    for (const [suffix, measurement] of [["", original], ["-edit", edited]]) {
      $("math-rms" + suffix).textContent = mathFormat.format(measurement.rms);
      $("math-peak" + suffix).textContent = mathFormat.format(Math.max(-measurement.low, measurement.high));
      $("math-db" + suffix).textContent = measurement.rms ? mathFormat.format(20 * Math.log10(measurement.rms)) : "−∞";
    }
    $("math-sampling").textContent = mathFormat.format(clip.rate) + " Hz · " +
      mathFormat.format(last - first) + " muestras · " + mathFormat.format((last - first) / clip.rate) + " s";
    $("math-gain").textContent = uniform ? "×" + mathFormat.format(gain) : "Variable por ventana";
  }

  function refreshInspection() {
    const control = $("inspect-ring");
    const lower = isolateSelection ? selection[0] : 0;
    const upper = isolateSelection ? selection[1]-1 : clip.frames.length-1;
    $('inspect-label').textContent = isolateSelection ? 'Instante del anillo · tramo visible' : 'Instante del anillo · todo el audio';
    $('ring-instructions').textContent = isolateSelection ? 'Explora los anillos de este tramo. Vuelve a la escultura completa para inspeccionar el resto del audio.' : 'Elige cualquier anillo con el deslizador o por su número en el visor. Es independiente del tramo que editas.';
    if (isolateSelection) inspected = Math.max(lower, Math.min(upper,inspected));
    const frame = clip.frames[inspected];
    control.disabled = !frame || $("gain").disabled || Boolean(starting);
    control.min = lower;
    control.max = Math.max(lower, upper);
    control.value = Math.max(0, inspected);
    const number = $("ring-number");
    number.min = lower+1;
    number.max = Math.max(lower+1,upper+1);
    number.value = frame ? inspected + 1 : "";
    number.disabled = control.disabled;
    $("ring-total").textContent = "/ " + clip.frames.length;
    $("ring-prev").disabled = control.disabled || inspected <= lower;
    $("ring-next").disabled = control.disabled || inspected >= upper;
    $("ring-isolate").disabled = control.disabled || !viewer;
    $("ring-isolate").setAttribute("aria-pressed", String(isolateRing));
    $("ring-isolate").textContent = isolateRing ? "Volver a la escultura" : "Ver solo este anillo";
    $("ring-view-note").hidden = !isolateRing;
    if (!frame) {
      viewer?.inspect(-1);
      $("ring-info").textContent = "Carga un audio para explorar sus anillos.";
      control.setAttribute("aria-valuetext", "Sin anillo seleccionado");
      $("math-radius").textContent = $("math-vertex").textContent = $("math-ring-rms").textContent = "—";
      return;
    }
    const midpoint = (frame.start + frame.end) / 2;
    const t = midpoint / clip.rate;
    const time = timeFormat.format(t) + " s";
    control.setAttribute("aria-valuetext", time);
    const editedRms = frame.editedRms ?? frame.rms * gains[inspected];
    const before = graphics.radiusFromRms(frame.rms);
    const after = graphics.radiusFromRms(editedRms);
    const visibleRadius = preview === "original" ? before : after;
    const z = graphics.axisAt(midpoint / clip.samples.length);
    viewer?.inspect(inspected, z, visibleRadius);
    document.dispatchEvent(new CustomEvent("forma:inspection"));
    $("ring-info").textContent = "Anillo " + (inspected + 1) + " · " + time + " · r = " + mathFormat.format(visibleRadius) + " u";
    $("math-radius").textContent = "A " + time + ": " +
      mathFormat.format(before) + " → " + mathFormat.format(after) + " u";
    $("math-ring-rms").textContent = mathFormat.format(preview === "original" ? frame.rms : editedRms);
    $("math-vertex").textContent = "Vértice j = 0 (" + mathFormat.format(visibleRadius) + "; 0; " +
      mathFormat.format(z) + ") u";
  }

  function refreshPreview() {
    $("preview-mode").textContent = preview === "original" ? "Original" : "Editado";
    $("selection-audio").value = preview;
    refreshInspection();
    drawWave();
    queueScene();
    announceStudio();
  }

  function queueScene() {
    if (!viewer || sceneQueued) return;
    sceneQueued = true;
    requestAnimationFrame(() => {
      sceneQueued = false;
      viewer.setMesh(graphics.makeMesh(clip.frames, preview === "original" ? null : gains, recorder ? 4 * clip.rate : 0, isolateSelection ? selection : [0,clip.frames.length], sectionView));
    });
  }

  function drawWave() {
    const colors = waveColors[theme];
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = wave.clientWidth;
    const h = wave.clientHeight;
    if (!w || !h) return;
    wave.width = Math.round(w * dpr);
    wave.height = Math.round(h * dpr);
    pen.scale(dpr, dpr);
    const total = clip.frames.at(-1)?.end || 1;
    const [first, last] = bounds();
    if (last > first) {
      pen.fillStyle = colors.selection;
      pen.fillRect(w * first / total, 0, w * (last - first) / total, h);
    }
    for (let i = 0; i <= 6; i++) {
      pen.fillStyle = colors.grid;
      pen.fillRect(i * w / 6, 0, 1, h);
    }
    pen.fillStyle = colors.axis;
    pen.fillRect(0, h / 2, w, 1);
    clip.frames.forEach((frame, i) => {
      const inside = i >= selection[0] && i < selection[1];
      pen.fillStyle = inside ? colors.selected : colors.signal;
      const x = w * frame.start / total;
      const width = w * (frame.end - frame.start) / total;
      const gain = preview === "original" ? 1 : gains[i];
      const top = h / 2 - Math.min(1, frame.high * gain) * h * 0.45;
      const bottom = h / 2 - Math.max(-1, frame.low * gain) * h * 0.45;
      pen.fillRect(x, top, Math.max(0.7, width - 0.8), Math.max(1, bottom - top));
    });
    if (last > first) {
      pen.fillStyle = colors.edge;
      pen.fillRect(w * first / total, 0, 1, h);
      pen.fillRect(w * last / total - 1, 0, 1, h);
    }
    const frame = clip.frames[inspected];
    if (frame) {
      pen.fillStyle = colors.probe;
      pen.fillRect(w * (frame.start + frame.end) / (2 * total), 0, 2, h);
    }
    if (playback) {
      const elapsed = (context.currentTime - playback.at) * clip.rate * playback.speed;
      const current = playback.start + (playback.loop ? elapsed % (playback.end - playback.start) : Math.min(playback.end - playback.start, elapsed));
      pen.fillStyle = colors.cursor;
      pen.fillRect(w * current / total, 0, 2, h);
    }
    const signature = String(duration());
    if ($("ticks").dataset.labels !== signature) {
      const labels = Array.from({ length: 7 }, (_, i) => {
        const span = document.createElement("span");
        span.textContent = (duration() * i / 6).toLocaleString("es-PE", { maximumFractionDigits: 2 }) + " s";
        return span;
      });
      $("ticks").replaceChildren(...labels);
      $("ticks").dataset.labels = signature;
    }
  }

  function frameAt(seconds) {
    return Math.max(0, Math.min(clip.frames.length - 1, Math.floor(seconds * clip.rate / audio.frameSize(clip.rate) + 1e-9)));
  }

  function selectTimes(start, end) {
    selection = [frameAt(start), frameAt(Math.max(start, end - 0.000001)) + 1];
    refreshSelection();
  }

  function timeAt(pointerEvent) {
    const { left, width } = wave.getBoundingClientRect();
    return duration() * Math.max(0, Math.min(1, (pointerEvent.clientX - left) / width));
  }

  wave.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || $("gain").disabled) return;
    drag = { at: timeAt(event), x: event.clientX };
    wave.setPointerCapture(event.pointerId);
  });
  wave.addEventListener("pointermove", event => {
    if (!event.isPrimary || !drag || Math.abs(event.clientX - drag.x) < 3) return;
    const end = timeAt(event);
    selectTimes(Math.min(drag.at, end), Math.max(drag.at, end));
  });
  wave.addEventListener("pointerup", event => {
    if (!event.isPrimary || !drag) return;
    const at = timeAt(event);
    if (Math.abs(event.clientX - drag.x) < 3) {
      selectTimes(Math.max(0, at - 0.15), Math.min(duration(), at + 0.15));
    } else {
      selectTimes(Math.min(drag.at, at), Math.max(drag.at, at));
    }
  });
  wave.addEventListener("lostpointercapture", () => { drag = null; });
  wave.addEventListener("keydown", event => {
    if ($("gain").disabled || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const direction = ["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 1;
    const size = selection[1] - selection[0];
    if (event.shiftKey) {
      selection[1] = Math.max(selection[0] + 1, Math.min(clip.frames.length, selection[1] + direction));
    } else {
      const first = Math.max(0, Math.min(clip.frames.length - size, selection[0] + direction));
      selection = [first, first + size];
    }
    refreshSelection();
  });

  function applyGain(gain, commit = true) {
    if (!clip || recorder || loading || starting || !Number.isFinite(gain) || gain < 0 || gain > 2) return;
    playRequest++;
    stopPlayback();
    preview = "edited";
    gains.fill(gain, ...selection);
    for (let i = selection[0]; i < selection[1]; i++) {
      const frame = clip.frames[i];
      frame.editedRms = audio.editedRms(clip.samples, frame, gain);
    }
    refreshSelection();
    $("preview-mode").textContent = "Editado";
    queueScene();
    if (commit) commitEdit();
  }

  function exportWav() {
    const samples = audio.renderedSamples(clip.samples, clip.frames, gains, 0, clip.samples.length);
    const blob = new Blob([audio.writeWav(samples, clip.rate)], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = clip.name.replace(/\.wav$/i, "") + " - editado.wav";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function audioContext() {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    if (context.state !== "running") await context.resume();
    return context;
  }

  function stopPlayback() {
    if (!playback) return;
    const { node, button, label } = playback;
    playback = null;
    node.onended = null;
    try { node.stop(); } catch {}
    node.disconnect();
    button.textContent = label;
    button.setAttribute("aria-pressed", "false");
    drawWave();
  }

  let playRequest = 0;
  async function play(button, kind) {
    const request = ++playRequest;
    const wasPlaying = playback?.button === button;
    stopPlayback();
    if (wasPlaying) return;
    try {
      await audioContext();
      if (request !== playRequest || button.disabled) return;
      const selectedOnly = kind === "selection";
      const original = selectedOnly ? $("selection-audio").value === "original" : kind === "original";
      const [start, end] = selectedOnly ? bounds() : [0, clip.samples.length];
      const samples = audio.renderedSamples(clip.samples, clip.frames, original ? null : gains, start, end);
      if (!samples.length) return;
      preview = original ? "original" : "edited";
      refreshPreview();
      const buffer = context.createBuffer(1, samples.length, clip.rate);
      buffer.copyToChannel(samples, 0);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.loop = loopEnabled;
      node.playbackRate.value = playbackSpeed;
      node.connect(context.destination);
      const current = { node, button, label: button.textContent, at: context.currentTime, start, end, selectedOnly, speed: playbackSpeed, loop: loopEnabled };
      playback = current;
      button.textContent = "■ Detener";
      button.setAttribute("aria-pressed", "true");
      node.onended = () => { if (playback === current) stopPlayback(); };
      node.start();
      function animate() {
        if (playback !== current) return;
        drawWave();
        requestAnimationFrame(animate);
      }
      requestAnimationFrame(animate);
    } catch (error) {
      notice("No se pudo reproducir el audio. " + error.message, true);
    }
  }

  function disconnectCapture(current) {
    current.node?.disconnect();
    current.source?.disconnect();
    current.silent?.disconnect();
    current.node?.port?.close?.();
    current.node = current.source = current.silent = null;
  }

  function releaseRecording(current) {
    clearTimeout(current.timer);
    clearTimeout(current.deadline);
    clearTimeout(current.watchdog);
    clearInterval(current.monitor);
    disconnectCapture(current);
    current.stream?.getTracks().forEach(track => track.stop());
    $("mic-monitor").hidden = true;
  }

  function showMicLevel(rms, seconds) {
    $("mic-level").value = Math.min(1, rms * 8);
    $("mic-time").textContent = timeFormat.format(seconds) + " s";
  }

  function receiveBlock(current, block) {
    if (recorder !== current || current.native || !block.length) return;
    const level = audio.measure(block, 0, block.length);
    if (Math.max(-level.low, level.high) >= micSilencePeak) clearTimeout(current.watchdog);
    const count = Math.min(block.length, current.samples.length - current.count);
    current.samples.set(block.subarray(0, count), current.count);
    current.count += count;
    while (current.measured + current.frameSize <= current.count) {
      const end = current.measured + current.frameSize;
      clip.frames.push(audio.measure(current.samples, current.measured, end));
      gains.push(1);
      current.measured = end;
    }
    showMicLevel(level.rms, current.count / current.rate);
    refresh();
    queueScene();
    if (current.count === current.samples.length) stopRecording(true);
  }

  function finishRecording(current, errorMessage = "") {
    if (recorder !== current) return;
    recorder = null;
    releaseRecording(current);
    const recording = current.samples?.subarray(0, current.count);
    const frames = !errorMessage && current.count ? audio.analyze(recording, current.rate) : [];
    if (!frames.some(frame => Math.max(-frame.low, frame.high) >= micSilencePeak)) {
      clip = current.previous;
      gains = current.previousGains;
      selection = current.previousSelection;
      refresh();
      queueScene();
      notice(errorMessage || "No se detectó señal de audio. Elige otra entrada en Micrófono o comprueba el nivel de entrada del sistema.", true);
      return;
    }
    setClip(recording.slice(), current.rate, frames,
      "Grabación del micrófono", [0, Math.min(0.3, current.count / current.rate)], "Mono");
    notice(current.limited ? "Se alcanzó el límite de 15 segundos." : "Grabación lista. Selecciona un tramo para escucharlo o editarlo.");
  }

  function stopRecording(limited = false) {
    const current = recorder;
    if (!current || current.stopping) return;
    current.stopping = true;
    current.limited = limited;
    clearTimeout(current.deadline);
    clearTimeout(current.watchdog);
    clearInterval(current.monitor);
    refresh();
    if (current.native) {
      current.timer = setTimeout(() => finishRecording(current, "El navegador tardó demasiado en entregar la grabación."), 8000);
      if (current.native.state !== "inactive") current.native.stop();
    } else if (current.node?.port) {
      current.timer = setTimeout(() => finishRecording(current), 600);
      current.node.port.postMessage("stop");
    } else {
      finishRecording(current);
    }
  }

  function startNativeCapture(current, ctx) {
    if (typeof MediaRecorder !== "function") {
      throw new Error("El navegador no ofrece un método alternativo de grabación.");
    }
    const native = new MediaRecorder(current.stream);
    const chunks = [];
    native.ondataavailable = event => {
      if (event.data.size) chunks.push(event.data);
    };
    native.onerror = () => finishRecording(current, "El navegador interrumpió la grabación.");
    native.onstop = async () => {
      try {
        if (recorder !== current) return;
        if (!chunks.length) { finishRecording(current); return; }
        const blob = new Blob(chunks, { type: native.mimeType || chunks[0].type });
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        if (recorder !== current) return;
        current.rate = decoded.sampleRate;
        current.count = Math.min(decoded.length, audio.maxSeconds * current.rate);
        current.samples = new Float32Array(current.count);
        for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
          const data = decoded.getChannelData(channel);
          for (let i = 0; i < current.count; i++) current.samples[i] += data[i] / decoded.numberOfChannels;
        }
        finishRecording(current);
      } catch {
        finishRecording(current, "El navegador grabó audio, pero no pudo leerlo. Intenta abrir Forma Sonora en Chrome o Edge.");
      }
    };
    native.start();
    current.native = native;
    if (typeof ctx.createAnalyser === "function") {
      try {
        current.source = ctx.createMediaStreamSource(current.stream);
        current.node = ctx.createAnalyser();
        current.source.connect(current.node);
      } catch {
        disconnectCapture(current);
      }
    }
    const block = new Float32Array(current.node?.fftSize ?? 0);
    const startedAt = performance.now();
    current.monitor = setInterval(() => {
      const seconds = Math.min(audio.maxSeconds, (performance.now() - startedAt) / 1000);
      if (block.length) current.node.getFloatTimeDomainData(block);
      showMicLevel(block.length ? audio.measure(block, 0, block.length).rms : 0, seconds);
    }, 100);
    current.deadline = setTimeout(() => stopRecording(true), audio.maxSeconds * 1000);
    notice("Grabando. La onda y la escultura aparecerán al pulsar Detener.");
  }

  async function startRecording() {
    if (starting || recorder || loading) return;
    const current = { count: 0, measured: 0 };
    starting = current;
    refresh();
    notice("Esperando acceso al micrófono.");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Abre la aplicación en HTTPS o localhost para activar el micrófono.");
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Abre Forma Sonora en un navegador compatible con Web Audio.");
      const ctx = context ??= new AudioContextClass();
      if (ctx.state !== "running") ctx.resume().catch(() => {});
      const input = $("mic-input").value;
      current.stream = await navigator.mediaDevices.getUserMedia({
        audio: input ? { deviceId: { exact: input } } : true
      });
      if (starting !== current) {
        current.stream.getTracks().forEach(track => track.stop());
        return;
      }
      void listMicrophones();
      if (ctx.state !== "running") ctx.resume().catch(() => {});
      current.rate = ctx.sampleRate;
      current.samples = new Float32Array(audio.maxSeconds * current.rate);
      current.frameSize = audio.frameSize(current.rate);
      if (ctx.state === "running" && ctx.audioWorklet && location.protocol !== "file:") {
        try {
          await ctx.audioWorklet.addModule(scriptUrl);
          if (starting !== current) return;
          current.source = ctx.createMediaStreamSource(current.stream);
          current.silent = ctx.createGain();
          current.silent.gain.value = 0;
          current.node = new AudioWorkletNode(ctx, "eco-capture", { channelCount: 1, channelCountMode: "explicit" });
          current.node.port.onmessage = event => {
            if (event.data === "stopped") finishRecording(current);
            else receiveBlock(current, event.data);
          };
          current.source.connect(current.node);
          current.node.connect(current.silent);
          current.silent.connect(ctx.destination);
        } catch {
          disconnectCapture(current);
        }
      }
      if (starting !== current) return;
      if (loading) throw new Error("Espera a que cargue el archivo de audio y vuelve a pulsar Grabar.");
      current.previous = clip;
      current.previousGains = gains;
      current.previousSelection = selection;
      for (const track of current.stream.getAudioTracks()) {
        track.addEventListener("ended", () => { if (recorder === current) stopRecording(); });
      }
      recorder = current;
      setClip(current.samples, current.rate, [], "Grabación en curso", null, "Mono");
      $("mic-monitor").hidden = false;
      $("mic-active").textContent = current.stream.getAudioTracks()[0]?.label || "Entrada seleccionada";
      showMicLevel(0, 0);
      if (current.node) {
        notice("Grabando. Habla o haz tres palmadas. Máximo 15 segundos.");
        current.deadline = setTimeout(() => stopRecording(true), audio.maxSeconds * 1000);
        current.watchdog = setTimeout(() => {
          if (typeof MediaRecorder !== "function") return;
          disconnectCapture(current);
          clearTimeout(current.deadline);
          current.count = current.measured = 0;
          clip.frames.length = gains.length = 0;
          refresh();
          queueScene();
          try { startNativeCapture(current, ctx); }
          catch (error) { finishRecording(current, error.message); }
        }, 1300);
      } else {
        startNativeCapture(current, ctx);
      }
    } catch (error) {
      if (starting !== current) return;
      const explanation = error.name === "NotAllowedError" ? "Permite usar el micrófono en el navegador." :
        error.name === "OverconstrainedError" ? "La entrada elegida ya no está disponible. Selecciona Predeterminado u otro micrófono." :
        error.name === "NotFoundError" ? "El navegador no encontró un micrófono." :
        error.name === "NotReadableError" ? "El micrófono no está disponible. Revisa el acceso en el sistema." : error.message;
      const message = "No se pudo iniciar la grabación. " + explanation;
      if (recorder === current) finishRecording(current, message);
      else { releaseRecording(current); notice(message, true); }
    } finally {
      if (starting === current) {
        starting = null;
        refresh();
      }
    }
  }

  function cancelMicrophone() {
    const current = starting;
    if (!current || recorder) return;
    starting = null;
    current.stream?.getTracks().forEach(track => track.stop());
    notice("Solicitud de micrófono cancelada.");
    refresh();
  }

  $("record").addEventListener("click", startRecording);
  navigator.mediaDevices?.addEventListener?.("devicechange", listMicrophones);
  void listMicrophones();
  $("cancel-mic").addEventListener("click", cancelMicrophone);
  $("stop").addEventListener("click", () => stopRecording());
  $("demo").addEventListener("click", loadDemo);
  $("open").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", async () => {
    const [file] = $("file").files;
    $("file").value = "";
    if (!file || recorder || starting || loading) return;
    playRequest++;
    loading = true;
    stopPlayback();
    refresh();
    notice("Cargando audio…");
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("El archivo supera los 8 MB. Usa un audio de hasta 15 segundos y 8 MB.");
      const result = await audio.readAudio(await file.arrayBuffer(),async buffer=>{
        const Offline=window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const Online=window.AudioContext || window.webkitAudioContext;
        const decoder=Offline ? new Offline(1,1,48000) : Online ? new Online({sampleRate:48000}) : null;
        if(!decoder)throw new Error("Web Audio no disponible");
        try{return await decoder.decodeAudioData(buffer);}
        finally{if(!Offline && decoder.close)await decoder.close().catch(()=>{});}
      });
      const {samples,rate,channels,importClipped,nativeDecoded}=result;
      const extension=file.name.match(/\.(wav|wave|mp3|m4a|ogg|oga|webm)$/i)?.[1]?.toUpperCase() || "Audio";
      setClip(samples, rate, audio.analyze(samples, rate), file.name, [0, Math.min(0.3,samples.length/rate)], nativeDecoded ? extension+" · "+(channels>1?channels+" canales → mono":"mono") : "PCM mono");
      notice("Audio cargado."+(channels>1?" Se combinaron "+channels+" canales en mono.":"")+(importClipped?" Se limitaron "+importClipped+" muestras al rango digital ±1.":""));
    } catch (error) {
      notice(error.message || "No se pudo leer el archivo de audio.", true);
    } finally {
      loading = false;
      refresh();
    }
  });
  $("gain").addEventListener("input", event => applyGain(Number(event.target.value) / 100, false));
  $("gain").addEventListener("change", commitEdit);
  function inspectAt(index) {
    if (!Number.isInteger(index) || $("inspect-ring").disabled) { refreshInspection(); return; }
    inspected = Math.max(0, Math.min(clip.frames.length - 1, index));
    refreshInspection();
    drawWave();
  }
  $("inspect-ring").addEventListener("input", event => inspectAt(Number(event.target.value)));
  $("ring-number").addEventListener("input", event => {
    const number = event.target.valueAsNumber;
    if (Number.isInteger(number) && number >= 1 && number <= clip.frames.length) inspectAt(number - 1);
  });
  $("ring-number").addEventListener("change", event => inspectAt(event.target.valueAsNumber - 1));
  $("ring-prev").addEventListener("click", () => inspectAt(inspected - 1));
  $("ring-next").addEventListener("click", () => inspectAt(inspected + 1));
  $("ring-isolate").addEventListener("click", () => {
    if ($("ring-isolate").disabled) return;
    if (isolateSelection) {isolateSelection = false;viewer?.focusRange(false);queueScene();}
    isolateRing = !isolateRing;
    viewer?.isolate(isolateRing);
    if (isolateRing) document.dispatchEvent(new CustomEvent("forma:pause-rotation"));
    refreshSelection();
  });
  function toggleSelectionView() {
    if ($('selection-isolate').disabled) return;
    isolateSelection = !isolateSelection;
    if (isolateRing) {isolateRing = false;viewer?.isolate(false);}
    viewer?.focusRange(isolateSelection);
    if (isolateSelection) document.dispatchEvent(new CustomEvent('forma:pause-rotation'));
    queueScene();refreshSelection();
    $('viewer').scrollIntoView({behavior:'smooth',block:'center'});
  }
  for (const id of ['selection-isolate','selection-isolate-editor']) $(id).addEventListener('click',toggleSelectionView);
  function applyRange() {
    if ($('range-apply').disabled) return false;
    const start = $('range-start').valueAsNumber, end = $('range-end').valueAsNumber;
    const range = graphics.rangeAtTimes(clip.frames,clip.rate,start,end);
    if (!range) {
      $('range-error').hidden = false;
      $('range-error').textContent = 'Usa 0 ≤ inicio < fin ≤ ' + timeFormat.format(duration()) + ' s.';return false;
    }
    $('range-error').hidden = true;
    selection = range;refreshSelection();notice('Tramo seleccionado. Los límites se ajustan a las ventanas de 25 ms.');
    return true;
  }
  $('range-apply').addEventListener('click',applyRange);
  for (const id of ['range-start','range-end']) $(id).addEventListener('keydown',event=>{if(event.key === 'Enter') applyRange();});
  $("reset").addEventListener("click", () => applyGain(1));
  $("export-wav").addEventListener("click", exportWav);
  $("original").addEventListener("click", event => play(event.currentTarget, "original"));
  $("edited").addEventListener("click", event => play(event.currentTarget, "edited"));
  $("play-selection").addEventListener("click", event => play(event.currentTarget, "selection"));
  $("play-selection-viewer").addEventListener("click", event => {
    // Aplicar los tiempos escritos evita escuchar una selección anterior.
    if (playback?.button === event.currentTarget || applyRange()) void play(event.currentTarget, "selection");
  });
  $("selection-audio").addEventListener("change", event => {
    playRequest++; stopPlayback(); preview = event.target.value; refreshPreview();
  });
  $("section-view").addEventListener("change", event => {
    sectionView = event.target.value;
    $("section-note").textContent = sectionView === "full" ? "Figura completa: 360°. El corte solo cambia la vista; el audio se conserva." :
      sectionView === "open" ? "Se retira ¼ (90°) y quedan ¾ (270°). Las caras del corte permiten ver el interior. Arrastra para girar." :
      "Solo se muestra ¼ de la figura (90°), con sus dos caras de corte. Puedes combinarlo con un anillo o un tramo.";
    queueScene(); refreshSelection();
  });
  for (const id of ["surface", "wire"]) {
    $(id).addEventListener("click", () => {
      const wire = id === "wire";
      $("surface").setAttribute("aria-pressed", String(!wire));
      $("wire").setAttribute("aria-pressed", String(wire));
      viewer?.wireframe(wire);
    });
  }
  $("zoom-in").addEventListener("click", () => viewer?.zoom(1.17));
  $("zoom-out").addEventListener("click", () => viewer?.zoom(1 / 1.17));
  $("camera-reset").addEventListener("click", () => viewer?.reset());
  addEventListener("pagehide", () => { if (recorder) finishRecording(recorder); else cancelMicrophone(); });
  function studioState() {
    const busy = Boolean(starting || recorder || loading);
    const total = clip?.frames.at(-1)?.end || 0;
    let energy = 0, peak = 0;
    clip?.frames.forEach((f, i) => {
      const rms = preview === "original" ? f.rms : f.editedRms ?? f.rms * gains[i];
      energy += rms * rms * (f.end - f.start);
      peak = Math.max(peak, Math.min(1, Math.max(-f.low, f.high) * (preview === "original" ? 1 : gains[i])));
    });
    return { name: clip?.name || "", source: clip?.source, duration: total / (clip?.rate || 1), rate: clip?.rate,
      frames: clip?.frames.length || 0, selection: selection.slice(), gains: gains.slice(),
      rms: total ? Math.sqrt(energy / total) : 0, peak, busy,
      canUndo: !busy && historyIndex > 0, canRedo: !busy && historyIndex < history.length - 1,
      loop: loopEnabled, speed: playbackSpeed };
  }

  function announceStudio() {
    document.dispatchEvent(new CustomEvent("forma:change"));
  }

  function commitEdit() {
    if (!clip || recorder || starting || loading) return;
    const previous = history[historyIndex];
    if (previous && previous.gains.length === gains.length && previous.gains.every((g, i) => g === gains[i])) return;
    history.splice(historyIndex + 1);
    history.push({ gains: gains.slice(), selection: selection.slice() });
    if (history.length > 31) history.shift();
    historyIndex = history.length - 1;
    announceStudio();
  }

  function restoreGains(values) {
    playRequest++;
    stopPlayback();
    gains = values.slice();
    clip.frames.forEach((f, i) => { f.editedRms = audio.editedRms(clip.samples, f, gains[i]); });
    preview = "edited";
    $("preview-mode").textContent = "Editado";
    refreshSelection();
    queueScene();
  }

  function travelHistory(direction) {
    if (!clip || recorder || starting || loading) return;
    const next = historyIndex + direction;
    if (next < 0 || next >= history.length) return;
    historyIndex = next;
    selection = history[next].selection.slice();
    restoreGains(history[next].gains);
  }

  function downloadFile(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.FormaStudio = Object.freeze({
    state: studioState,
    pause() { playRequest++; stopPlayback(); },
    createLearningViewer(canvas,onError) {
      const lessonViewer = graphics.createViewer(canvas,onError);
      let lastTopic;
      return {
        show(topic) {
          if (!clip?.frames.length) {lessonViewer.setMesh(null);return;}
          const index = Math.max(0,Math.min(clip.frames.length-1,inspected));
          const f=clip.frames[index],z=graphics.axisAt((f.start+f.end)/(2*clip.samples.length));
          const radius=graphics.radiusFromRms(preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[index]);
          const changed = lastTopic !== topic;
          if (changed) {lessonViewer.isolate(false);lessonViewer.focusRange(false);lessonViewer.view('free');}
          const local = topic === 'rings' || topic === 'mesh';
          const range = local ? [Math.max(0,index-3),Math.min(clip.frames.length,index+4)] : [0,clip.frames.length];
          lessonViewer.focusRange(local);
          lessonViewer.setMesh(topic === 'wave' ? graphics.makeWaveMesh(clip.frames,preview === 'original' ? null : gains) : graphics.makeMesh(clip.frames,preview === 'original' ? null : gains,0,range));
          lessonViewer.setLightTheme(theme === 'light');
          lessonViewer.setColors(rgb(theme === 'light'?'#3264b5':'#6e9dff'),rgb(theme === 'light'?'#08775f':'#54e4c2'));
          const count=clip.frames.at(-1).end;
          const selected=topic === 'selection' && clip.frames[selection[0]] && clip.frames[selection[1]-1];
          lessonViewer.select(selected ? clip.frames[selection[0]].start/count : -1,selected ? clip.frames[selection[1]-1].end/count : -1);
          lessonViewer.inspect(['probe','thickness','rings','mesh'].includes(topic) ? index : -1,z,radius);
          lessonViewer.isolate(topic === 'thickness');
          lessonViewer.wireframe(topic === 'mesh');
          let lines=[];
          if (topic === 'wave') lines=[[0,0,-3],[0,0,3],[0,-1.4,-3],[0,1.4,-3]];
          if (topic === 'time') lines=[[0,-1.2,-3],[0,-1.2,3],[0,-1.2,-3],[0,-.95,-3],[0,-1.2,3],[0,-.95,3]];
          if (topic === 'thickness') lines=[[0,0,z],[radius,0,z]];
          lessonViewer.teaching({rings:topic === 'rings',lines});
          lastTopic=topic;
        },
        zoom:lessonViewer.zoom,view:lessonViewer.view,rotate:lessonViewer.autoRotate
      };
    },
    configureScene(values) { viewer?.configure(values); },
    sceneView(name) { viewer?.view(name); document.dispatchEvent(new CustomEvent('forma:pause-rotation')); },
    scenePoint() {
      if (!clip || inspected < 0) return null;
      const f = clip.frames[inspected];
      if (!f) return null;
      return { index: inspected+1, isolated: isolateRing, rangeOnly: isolateSelection, preview, time: (f.start+f.end)/(2*clip.rate), rms: preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[inspected], point: [graphics.radiusFromRms(preview === 'original' ? f.rms : f.editedRms ?? f.rms*gains[inspected]),0,graphics.axisAt((f.start+f.end)/(2*clip.samples.length))] };
    },
    gain: applyGain,
    undo: () => travelHistory(-1), redo: () => travelHistory(1),
    selectAll() { if (!studioState().busy && clip.frames.length) selectTimes(0, duration()); },
    demo() { if (!studioState().busy) loadDemo(); },
    preset(kind, frequency) {
      if (studioState().busy) return;
      const result = window.FormaCore.generate(kind, frequency);
      setClip(result.samples, result.rate, audio.analyze(result.samples, result.rate), result.name, [0, result.samples.length / result.rate], "Sintetizador");
      notice("Ejemplo cargado. Selecciona un tramo o pulsa Original para escucharlo.");
    },
    normalize() {
      if (studioState().busy) return;
      const [first, last] = bounds();
      if (last <= first) return;
      const m = audio.measure(clip.samples, first, last);
      const peak = Math.max(-m.low, m.high);
      if (peak < 1e-6) { notice("El tramo está en silencio; no hay señal que amplificar."); return; }
      const gain = Math.min(2, .8 / peak);
      applyGain(gain);
      notice(gain === 2 ? "Se aplicó el máximo de 200 %. El pico no alcanza 0,8 porque la señal original es baja." : "Pico del tramo ajustado a 0,8 de la escala digital.");
    },
    loop(enabled) { playRequest++; stopPlayback(); loopEnabled = Boolean(enabled); announceStudio(); },
    speed(value) { if (![.5, .75, 1, 1.5].includes(value)) return; playRequest++; stopPlayback(); playbackSpeed = value; announceStudio(); },
    rotate(enabled) { viewer?.autoRotate(Boolean(enabled)); },
    saveProject() {
      if (studioState().busy || !clip.frames.length) return;
      downloadFile(new Blob([window.FormaCore.serialize(clip, gains, selection)], { type: "application/json" }), "Forma Sonora - sesión.forma.json");
      notice("Sesión guardada con el audio, la selección y las ediciones.");
    },
    async openProject(file) {
      if (studioState().busy) return;
      try {
        if (file.size > 9 * 1024 * 1024) throw new Error("La sesión supera los 9 MB.");
        const current = clip;
        const data = window.FormaCore.parse(await file.text());
        if (studioState().busy || current !== clip) { notice("La sesión actual cambió. Vuelve a abrir el archivo.", true); return; }
        setClip(data.samples, data.rate, audio.analyze(data.samples, data.rate), data.name, null, "Sesión recuperada");
        selection = data.selection;
        restoreGains(data.gains);
        history = [{ gains: gains.slice(), selection: selection.slice() }]; historyIndex = 0;
        announceStudio();
        notice("Sesión recuperada. Puedes continuar editando.");
      } catch (error) { notice(error.message || "No se pudo leer la sesión.", true); }
    },
    exportImage() {
      if (!viewer || studioState().busy) return;
      const original = viewer.capture();
      const canvas = document.createElement("canvas");
      canvas.width = original.width; canvas.height = original.height + 94;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = theme === "dark" ? "#080d22" : "#f2f5ff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(original, 0, 0);
      ctx.fillStyle = theme === "dark" ? "#eff6ff" : "#13213e"; ctx.font = "bold 22px sans-serif";
      ctx.fillText("Forma Sonora · " + (isolateRing ? "Anillo " + (inspected + 1) + " · " : isolateSelection ? "Tramo " + $("selection-time").textContent + " · " : "") + clip.name.slice(0, 45), 20, original.height + 34);
      ctx.font = "16px sans-serif"; ctx.fillText("Amplitud RMS en 3D · " + (sectionView === 'open' ? 'Corte de ¼ · ' : sectionView === 'quarter' ? 'Solo ¼ · ' : '') + "forma-sonora.web.app", 20, original.height + 65);
      canvas.toBlob(blob => { if (blob) downloadFile(blob, "Forma Sonora - escultura.png"); }, "image/png");
    }
  });

  initPalette();
  initTheme();
  loadDemo();
  new ResizeObserver(drawWave).observe(wave);
})();

import { sides, axisLength, radiusFromRms, axisAt, sectorCount, angleAt } from "../../matematicas/geometria/anillos.js";
import { normalize, cross } from "../../matematicas/geometria/vectores.js";
import { frameSize } from "../../matematicas/sonido/muestras.js";

function rangeAtTimes(frames, rate, start, end) {
  if (!frames.length || !Number.isFinite(start+end) || start < 0 || end <= start) return null;
  const total = frames.at(-1).end / rate;
  if (end > total + .000501) return null;
  const first = Math.min(frames.length-1, Math.round(start*rate/frameSize(rate)));
  const last = end >= total-.000501 ? frames.length : Math.round(end*rate/frameSize(rate));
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
  const sideCount = sectorCount(section);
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
    const slope = (radii[next] - radii[previous]) / ((times[next] - times[previous]) * axisLength);
    for (let j = 0; j < sides; j++) {
      const theta = angleAt(j);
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
      const theta = angleAt(j);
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
      const theta = angleAt(boundary), x = Math.cos(theta), y = Math.sin(theta);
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

export { rangeAtTimes, makeMesh, makeWaveMesh };

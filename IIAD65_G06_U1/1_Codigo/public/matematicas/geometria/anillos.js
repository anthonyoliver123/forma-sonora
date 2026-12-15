const sides = 32;
const axisLength = 6;
const radiusFromRms = rms => 0.045 + 1.85 * rms;
const axisAt = timeFraction => (timeFraction - 0.5) * axisLength;

function sectorCount(section) {
  if (section === "open") return sides * 3 / 4;
  if (section === "quarter") return sides / 4;
  return sides;
}

function angleAt(index) {
  return index * 2 * Math.PI / sides;
}

function triangleCount(rings, section) {
  if (!rings) return 0;
  const sectors = sectorCount(section);
  const surface = (rings - 1) * 2 * sectors;
  const caps = 2 * sectors;
  const radialFaces = section === "full" ? 0 : (rings - 1) * 4;
  return surface + caps + radialFaces;
}

export { sides, axisLength, radiusFromRms, axisAt, sectorCount, angleAt, triangleCount };

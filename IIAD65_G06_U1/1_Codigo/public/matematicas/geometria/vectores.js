function normalize([x, y, z]) {
  const size = Math.hypot(x, y, z) || 1;
  return [x / size, y / size, z / size];
}

function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a];
}

export { normalize, cross };

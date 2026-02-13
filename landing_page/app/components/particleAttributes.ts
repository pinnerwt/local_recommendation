export interface ParticleAttributes {
  positions: Float32Array;
  randoms: Float32Array;
  indices: Float32Array;
}

export function buildParticleAttributes(count: number): ParticleAttributes {
  const positions = new Float32Array(count * 3);
  const randoms = new Float32Array(count);
  const indices = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 2 + Math.random() * 2;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = (Math.random() - 0.5) * 2;

    randoms[i] = Math.random();
    indices[i] = i;
  }

  return { positions, randoms, indices };
}

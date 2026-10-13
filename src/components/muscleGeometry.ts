import * as THREE from "three";

export type TissueTube = {
  y: number;
  z: number;
  radius: number;
  start: number;
  end: number;
  phase?: number;
  angleStart?: number;
  angleLength?: number;
  caps?: boolean;
};

/** All dimensions are schematic. Hexagonal packing keeps neighboring fibers separate. */
export function packedCenters(rings: number, spacing: number) {
  const centers: { y: number; z: number }[] = [];
  for (let row = -rings; row <= rings; row++) {
    for (let column = -rings; column <= rings; column++) {
      if (
        Math.max(Math.abs(row), Math.abs(column), Math.abs(row + column)) >
        rings
      )
        continue;
      centers.push({
        y: (row * spacing * Math.sqrt(3)) / 2,
        z: (column + row / 2) * spacing,
      });
    }
  }
  return centers;
}

export function tubeCenter(
  tube: TissueTube,
  u: number,
  target = new THREE.Vector3(),
) {
  const x = THREE.MathUtils.lerp(tube.start, tube.end, u);
  // Shared curvature preserves the bundle's packing along its length.
  return target.set(
    x,
    tube.y + Math.sin(x * 0.7) * 0.055,
    tube.z + Math.cos(x * 0.6) * 0.035,
  );
}

export function tissueGeometry(tubes: TissueTube[], axial = 48, radial = 24) {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const center = new THREE.Vector3();
  tubes.forEach((tube) => {
    const offset = positions.length / 3;
    const angleStart = tube.angleStart ?? 0;
    const angleLength = tube.angleLength ?? Math.PI * 2;
    for (let i = 0; i <= axial; i++) {
      const u = i / axial;
      tubeCenter(tube, u, center);
      const radius = tube.radius * (1 + Math.sin(u * Math.PI) * 0.025);
      for (let j = 0; j <= radial; j++) {
        const angle = angleStart + (j / radial) * angleLength;
        positions.push(
          center.x,
          center.y + Math.cos(angle) * radius,
          center.z + Math.sin(angle) * radius,
        );
        uvs.push(u, j / radial);
      }
    }
    const stride = radial + 1;
    for (let i = 0; i < axial; i++) {
      for (let j = 0; j < radial; j++) {
        const a = offset + i * stride + j,
          b = a + stride;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    if (tube.caps !== false && angleLength === Math.PI * 2) {
      for (const u of [0, 1]) {
        tubeCenter(tube, u, center);
        const cap = positions.length / 3;
        positions.push(center.x, center.y, center.z);
        uvs.push(0.5, 0.5);
        for (let j = 0; j <= radial; j++) {
          const angle = (j / radial) * Math.PI * 2;
          positions.push(
            center.x,
            center.y + Math.cos(angle) * tube.radius,
            center.z + Math.sin(angle) * tube.radius,
          );
          uvs.push(0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5);
        }
        for (let j = 0; j < radial; j++) {
          if (u === 0) indices.push(cap, cap + j + 2, cap + j + 1);
          else indices.push(cap, cap + j + 1, cap + j + 2);
        }
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function bundleFibers(): TissueTube[] {
  return packedCenters(3, 0.295).map((center, i) => ({
    ...center,
    radius: 0.136 + (i % 3) * 0.002,
    start: -2.36 + (i % 4) * 0.025,
    end: 2.28 + (i % 5) * 0.022,
    phase: i * 1.3,
  }));
}

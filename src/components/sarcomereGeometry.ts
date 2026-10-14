import { interstitialCenters, packedCenters } from "./muscleGeometry";
export type Point = { y: number; z: number };
export type Segment = {
  from: [number, number, number];
  to: [number, number, number];
  radius: number;
};
export const SARCOMERE = {
  spacing: 0.24,
  thickLength: 1.6,
  thinLength: 1,
  extendedLength: 2.8,
  shortenedLength: 2.2,
} as const;
export function sarcomereLattice() {
  const thick = packedCenters(2, SARCOMERE.spacing);
  const distance = SARCOMERE.spacing / Math.sqrt(3);
  const thin = interstitialCenters(
    packedCenters(3, SARCOMERE.spacing),
    SARCOMERE.spacing,
  ).filter((point) =>
    thick.some(
      (center) =>
        Math.abs(
          Math.hypot(point.y - center.y, point.z - center.z) - distance,
        ) < 1e-6,
    ),
  );
  return { thick, thin };
}
/** Illustrative coordinates; spacing and reduced counts are not microscopic measurements. */
export function sarcomereFilaments(shortened: boolean) {
  const { thick, thin } = sarcomereLattice();
  const length = shortened
    ? SARCOMERE.shortenedLength
    : SARCOMERE.extendedLength;
  const myosin: Segment[] = thick.map(({ y, z }) => ({
    from: [-SARCOMERE.thickLength / 2, y, z],
    to: [SARCOMERE.thickLength / 2, y, z],
    radius: 0.033,
  }));
  const actin: Segment[] = thin.flatMap(({ y, z }) => [
    {
      from: [-length / 2, y, z] as [number, number, number],
      to: [-length / 2 + SARCOMERE.thinLength, y, z] as [
        number,
        number,
        number,
      ],
      radius: 0.014,
    },
    {
      from: [length / 2 - SARCOMERE.thinLength, y, z] as [
        number,
        number,
        number,
      ],
      to: [length / 2, y, z] as [number, number, number],
      radius: 0.014,
    },
  ]);
  return { myosin, actin, length };
}
export function sarcomereHeads() {
  const { thick, thin } = sarcomereLattice();
  const distance = SARCOMERE.spacing / Math.sqrt(3);
  const necks: Segment[] = [];
  const heads: [number, number, number][] = [];
  for (const point of thick) {
    const neighbors = thin
      .filter(
        (candidate) =>
          Math.abs(
            Math.hypot(candidate.y - point.y, candidate.z - point.z) - distance,
          ) < 1e-6,
      )
      .sort(
        (a, b) =>
          Math.atan2(a.z - point.z, a.y - point.y) -
          Math.atan2(b.z - point.z, b.y - point.y),
      );
    for (let i = 0; i < 14; i++) {
      const x = -0.73 + (i * 1.46) / 13;
      if (Math.abs(x) < 0.14) continue; // Central bare region has no projecting heads.
      for (let spoke = 0; spoke < 3; spoke++) {
        const neighbor = neighbors[(i + spoke * 2) % neighbors.length];
        const dy = (neighbor.y - point.y) / distance,
          dz = (neighbor.z - point.z) / distance;
        const tip: [number, number, number] = [
          x + Math.sign(x) * 0.02,
          point.y + dy * 0.096,
          point.z + dz * 0.096,
        ];
        necks.push({
          from: [x, point.y + dy * 0.029, point.z + dz * 0.029],
          to: tip,
          radius: 0.006,
        });
        for (const side of [-1, 1])
          heads.push([
            tip[0] + Math.sign(x) * 0.016,
            tip[1] - dz * side * 0.017,
            tip[2] + dy * side * 0.017,
          ]);
      }
    }
  }
  return { necks, heads };
}
export function latticeLinks(points: Point[], spacing: number) {
  const pairs: [Point, Point][] = [];
  points.forEach((a, i) =>
    points.slice(i + 1).forEach((b) => {
      if (Math.abs(Math.hypot(a.y - b.y, a.z - b.z) - spacing) < 1e-6)
        pairs.push([a, b]);
    }),
  );
  return pairs;
}

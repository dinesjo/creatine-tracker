import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  SARCOMERE,
  sarcomereFilaments,
  sarcomereHeads,
  sarcomereLattice,
} from "./sarcomereGeometry";
import { specimenCameraDistance } from "./muscleGeometry";
const segmentLength = (segment: { from: number[]; to: number[] }) =>
  Math.hypot(...segment.to.map((value, index) => value - segment.from[index]));
describe("schematic sarcomere geometry", () => {
  it("surrounds every thick filament with six separate thin filament positions", () => {
    const { thick, thin } = sarcomereLattice();
    expect(thick).toHaveLength(19);
    for (const center of thick) {
      const neighbors = thin.filter(
        (point) =>
          Math.abs(
            Math.hypot(point.y - center.y, point.z - center.z) -
              SARCOMERE.spacing / Math.sqrt(3),
          ) < 1e-6,
      );
      expect(neighbors).toHaveLength(6);
      for (const point of thin)
        expect(
          Math.hypot(point.y - center.y, point.z - center.z),
        ).toBeGreaterThan(0.033 + 0.014);
    }
  });
  it("moves the end discs inward while keeping both types of filament the same length", () => {
    const extended = sarcomereFilaments(false),
      shortened = sarcomereFilaments(true);
    expect(shortened.length).toBeLessThan(extended.length);
    expect(shortened.myosin).toEqual(extended.myosin);
    for (const pose of [extended, shortened]) {
      for (const segment of pose.myosin)
        expect(segmentLength(segment)).toBeCloseTo(SARCOMERE.thickLength);
      for (const segment of pose.actin)
        expect(segmentLength(segment)).toBeCloseTo(SARCOMERE.thinLength);
      for (let i = 0; i < pose.actin.length; i += 2) {
        expect(pose.actin[i].from[0]).toBe(-pose.length / 2);
        expect(pose.actin[i + 1].to[0]).toBe(pose.length / 2);
        expect(pose.actin[i].to[0]).toBeLessThan(pose.actin[i + 1].from[0]);
      }
    }
    const overlap = (pose: typeof extended) =>
      pose.actin[0].to[0] + SARCOMERE.thickLength / 2;
    expect(overlap(shortened)).toBeGreaterThan(overlap(extended));
  });
  it("keeps finite paired heads outside the central bare region", () => {
    const { heads, necks } = sarcomereHeads();
    expect(heads.length).toBe(necks.length * 2);
    expect(heads.length).toBeLessThan(1500);
    for (const point of heads) {
      expect(point.every(Number.isFinite)).toBe(true);
      expect(Math.abs(point[0])).toBeGreaterThan(0.14);
      expect(Math.abs(point[0])).toBeLessThan(SARCOMERE.thickLength / 2);
    }
    for (const segment of necks)
      expect(segmentLength(segment)).toBeGreaterThan(0);
  });
  it("fits both spacing poses at representative rotation angles and mobile aspect ratios", () => {
    for (const shortened of [false, true]) {
      const filaments = sarcomereFilaments(shortened);
      const points = [...filaments.actin, ...filaments.myosin].flatMap(
        (segment) => [segment.from, segment.to],
      );
      for (const aspect of [0.8, 1.2, 2.6])
        for (const y of [-Math.PI, -0.48, Math.PI / 2]) {
          const rotation: [number, number, number] = [0.22, y, -0.2];
          const matrix = new THREE.Matrix4().makeRotationFromEuler(
            new THREE.Euler(...rotation),
          );
          const distance = specimenCameraDistance(
              rotation,
              aspect,
              34,
              0.78,
              1.55,
            ),
            tangent = Math.tan((17 * Math.PI) / 180);
          for (const point of points) {
            const p = new THREE.Vector3(...point).applyMatrix4(matrix);
            expect(
              Math.abs(p.x) / ((distance - p.z) * tangent * aspect),
            ).toBeLessThan(1);
            expect(Math.abs(p.y) / ((distance - p.z) * tangent)).toBeLessThan(
              1,
            );
          }
        }
    }
  });
});

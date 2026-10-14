import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  bundleFibers,
  packedCenters,
  tissueGeometry,
  interstitialCenters,
  singleFiberMyofibrils,
  peripheralNuclei,
  tubeCenter,
  specimenCameraDistance,
  nearestEquivalentAngle,
} from "./muscleGeometry";
describe("procedural muscle geometry", () => {
  it("returns to presets on the nearest equivalent turn", () => {
    const turn = 2 * Math.PI;
    expect(nearestEquivalentAngle(-0.48, turn + 0.2)).toBeCloseTo(turn - 0.48);
    expect(nearestEquivalentAngle(-Math.PI / 2, -3 * turn)).toBeCloseTo(
      -3 * turn - Math.PI / 2,
    );
    expect(nearestEquivalentAngle(0.1, turn - 0.1)).toBeCloseTo(turn + 0.1);
    for (const reference of [-20, -3, 0, 4, 20]) {
      const next = nearestEquivalentAngle(-Math.PI / 2, reference);
      expect(Math.abs(next - reference)).toBeLessThanOrEqual(Math.PI);
      expect(Math.sin(next)).toBeCloseTo(-1);
      expect(Math.cos(next)).toBeCloseTo(0);
    }
  });
  it("packs separate fibers without intersections along their shared curvature", () => {
    const fibers = bundleFibers();
    expect(fibers).toHaveLength(37);
    fibers.forEach((a, i) =>
      fibers.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.y - b.y, a.z - b.z)).toBeGreaterThan(
          (a.radius + b.radius) * 1.025,
        );
      }),
    );
    expect(packedCenters(0, 1)).toHaveLength(1);
  });
  it("produces finite vertices, normals and valid triangles for full and cutaway tissue", () => {
    for (const tubes of [
      bundleFibers(),
      [
        {
          y: 0,
          z: 0,
          radius: 1,
          start: -2,
          end: 2,
          angleStart: 1,
          angleLength: Math.PI,
          caps: false,
        },
      ],
    ]) {
      const geometry = tissueGeometry(tubes);
      for (const name of ["position", "normal", "uv"])
        expect(
          Array.from(geometry.getAttribute(name).array).every(Number.isFinite),
        ).toBe(true);
      expect(
        Array.from(geometry.index!.array).every(
          (index) => index < geometry.getAttribute("position").count,
        ),
      ).toBe(true);
      expect(geometry.boundingSphere!.radius).toBeLessThan(4);
      // The top-facing outer wall has an outward normal, avoiding inverted shading.
      const normal = geometry.getAttribute("normal");
      expect(normal.getY(0)).toBeGreaterThan(0);
      geometry.dispose();
    }
  });
  it("keeps capillary paths in interstitial gaps outside the fiber walls", () => {
    const fibers = bundleFibers();
    const gaps = interstitialCenters(fibers, 0.295);
    expect(gaps).toHaveLength(54);
    expect(
      new Set(gaps.map(({ y, z }) => `${y.toFixed(8)},${z.toFixed(8)}`)).size,
    ).toBe(gaps.length);
    gaps.forEach((gap) =>
      fibers.forEach((fiber) => {
        expect(Math.hypot(gap.y - fiber.y, gap.z - fiber.z)).toBeGreaterThan(
          fiber.radius * 1.025 + 0.014,
        );
      }),
    );
  });
  it("places nuclei beneath the membrane and outside the contractile myofibrils", () => {
    const fibrils = singleFiberMyofibrils();
    peripheralNuclei().forEach(([x, y, z]) => {
      const center = tubeCenter({ start: x, end: x, radius: 0, y: 0, z: 0 }, 0);
      const radialY = y - center.y,
        radialZ = z - center.z;
      const nuclearRadius = 0.047 * 1.3;
      expect(Math.hypot(radialY, radialZ) + nuclearRadius).toBeLessThan(0.76);
      fibrils.forEach((fibril) => {
        expect(
          Math.hypot(radialY - fibril.y, radialZ - fibril.z),
        ).toBeGreaterThan(fibril.radius * 1.025 + nuclearRadius);
      });
    });
  });
  it("keeps the complete specimen in frame across narrow screens and rotation angles", () => {
    for (const aspect of [0.8, 1.2, 2.6]) {
      for (const xRotation of [-0.9, 0.22, 0.9]) {
        for (const yRotation of [-Math.PI, -0.48, Math.PI / 2]) {
          const rotation: [number, number, number] = [
            xRotation,
            yRotation,
            -0.2,
          ];
          const distance = specimenCameraDistance(rotation, aspect);
          const matrix = new THREE.Matrix4().makeRotationFromEuler(
            new THREE.Euler(...rotation),
          );
          const tangent = Math.tan(THREE.MathUtils.degToRad(17));
          for (const x of [-2.6, 2.6])
            for (let i = 0; i < 32; i++) {
              const angle = (i / 32) * Math.PI * 2;
              const p = new THREE.Vector3(
                x,
                Math.cos(angle) * 1.1,
                Math.sin(angle) * 1.1,
              ).applyMatrix4(matrix);
              expect(
                Math.abs(p.x) / ((distance - p.z) * tangent * aspect),
              ).toBeLessThan(1);
              expect(Math.abs(p.y) / ((distance - p.z) * tangent)).toBeLessThan(
                1,
              );
            }
        }
      }
    }
  });
});

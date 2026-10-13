import { describe, expect, it } from "vitest";
import { bundleFibers, packedCenters, tissueGeometry } from "./muscleGeometry";
describe("procedural muscle geometry", () => {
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
});

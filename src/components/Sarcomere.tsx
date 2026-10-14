import { useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  latticeLinks,
  sarcomereFilaments,
  sarcomereHeads,
  sarcomereLattice,
  SARCOMERE,
  type Point,
  type Segment,
} from "./sarcomereGeometry";
function Rods({ segments, color }: { segments: Segment[]; color: string }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new THREE.Object3D(),
      a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      direction = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0);
    segments.forEach((segment, i) => {
      a.set(...segment.from);
      b.set(...segment.to);
      direction.subVectors(b, a);
      object.position.addVectors(a, b).multiplyScalar(0.5);
      object.quaternion.setFromUnitVectors(up, direction.clone().normalize());
      object.scale.set(segment.radius, direction.length(), segment.radius);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    invalidate();
  }, [segments, invalidate]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, segments.length]}>
      <cylinderGeometry args={[1, 1, 1, 8]} />
      <meshStandardMaterial color={color} roughness={0.62} />
    </instancedMesh>
  );
}
function Heads() {
  const data = useMemo(sarcomereHeads, []),
    mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new THREE.Object3D();
    data.heads.forEach((point, index) => {
      object.position.set(...point);
      object.rotation.z = Math.sign(point[0]) * -0.35;
      object.scale.set(0.021, 0.013, 0.013);
      object.updateMatrix();
      mesh.current!.setMatrixAt(index, object.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [data]);
  return (
    <>
      <Rods segments={data.necks} color="#a4737a" />
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, data.heads.length]}
      >
        <sphereGeometry args={[1, 8, 4]} />
        <meshStandardMaterial color="#8d5767" roughness={0.55} />
      </instancedMesh>
    </>
  );
}
function MeshPlane({
  points,
  spacing,
  x,
  color,
}: {
  points: Point[];
  spacing: number;
  x: number;
  color: string;
}) {
  const links = useMemo(() => latticeLinks(points, spacing), [points, spacing]);
  const vertices = useMemo(
    () =>
      new Float32Array(links.flatMap(([a, b]) => [0, a.y, a.z, 0, b.y, b.z])),
    [links],
  );
  return (
    <group position={[x, 0, 0]}>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[vertices, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={color} transparent opacity={0.7} />
      </lineSegments>
    </group>
  );
}
export function Sarcomere({ shortened }: { shortened: boolean }) {
  const filaments = useMemo(() => sarcomereFilaments(shortened), [shortened]);
  const lattice = useMemo(sarcomereLattice, []);
  return (
    <>
      <Rods segments={filaments.myosin} color="#995e69" />
      <Rods segments={filaments.actin} color="#d4a47d" />
      <Heads />
      <MeshPlane
        points={lattice.thick}
        spacing={SARCOMERE.spacing}
        x={0}
        color="#6e6876"
      />
      <MeshPlane
        points={lattice.thin}
        spacing={SARCOMERE.spacing / Math.sqrt(3)}
        x={-filaments.length / 2}
        color="#b0a48e"
      />
      <MeshPlane
        points={lattice.thin}
        spacing={SARCOMERE.spacing / Math.sqrt(3)}
        x={filaments.length / 2}
        color="#b0a48e"
      />
    </>
  );
}
export function SarcomereStatic({ shortened }: { shortened: boolean }) {
  const half =
    (shortened ? SARCOMERE.shortenedLength : SARCOMERE.extendedLength) * 50;
  return (
    <div className="sarcomere-static">
      <svg viewBox="0 0 360 180" aria-hidden="true">
        {[40, 65, 90, 115, 140].map((y) => (
          <g key={y}>
            <path
              d={`M100 ${y}H260`}
              stroke="#995e69"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {[-6, 6].map((offset) => (
              <path
                key={offset}
                d={`M${180 - half} ${y + offset}h100M${180 + half} ${y + offset}h-100`}
                stroke="#d4a47d"
                strokeWidth="3"
                strokeLinecap="round"
              />
            ))}
          </g>
        ))}
        <path
          d={`M${180 - half} 22V158M${180 + half} 22V158M180 25V155`}
          stroke="#9d9486"
          strokeWidth="2"
        />
      </svg>
      <span className="fallback-message">
        Sarcomere illustration · 3D unavailable
      </span>
    </div>
  );
}

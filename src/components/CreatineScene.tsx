import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as THREE from "three";
import {
  bundleFibers,
  packedCenters,
  interstitialCenters,
  singleFiberMyofibrils,
  peripheralNuclei,
  nearestEquivalentAngle,
  specimenCameraDistance,
  tissueGeometry,
  tubeCenter,
  type TissueTube,
} from "./muscleGeometry";
import { Icon } from "./Icon";
import { Sarcomere, SarcomereStatic } from "./Sarcomere";

export type AnatomyView = "bundle" | "fiber" | "unit";
type Props = {
  reducedMotion: boolean;
};
const canvasCamera = {
  position: [0, 0, 8] as [number, number, number],
  fov: 34,
  near: 0.1,
  far: 30,
};
const canvasRenderer: THREE.WebGLRendererParameters = {
  alpha: true,
  antialias: true,
  powerPreference: "low-power",
};
const cutawayRotation: [number, number, number] = [0.22, -0.48, -0.2];
const sectionRotation: [number, number, number] = [0, -Math.PI / 2, 0];

function TissueMaterial({
  color,
  bands = 36,
  sheath = false,
}: {
  color: string;
  bands?: number;
  sheath?: boolean;
}) {
  // A standard physically lit material with antialiased, procedural sarcomere bands.
  // This remains a schematic texture; there is no claim of microscopic scale.
  const material = useMemo(() => {
    const result = new THREE.MeshStandardMaterial({
      color,
      roughness: sheath ? 0.56 : 0.63,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    // Connective tissue and membranes do not contain sarcomere bands.
    if (sheath) return result;
    result.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec2 vTissueUV;\nvarying float vTissueX;\nvarying float vTissueWall;\n" +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvTissueUV = uv;\nvTissueX = position.x;\nvTissueWall = 1.0 - abs(normal.x);",
      );
      shader.fragmentShader =
        "varying vec2 vTissueUV;\nvarying float vTissueX;\nvarying float vTissueWall;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float phase = (vTissueX + 2.55) * ${(bands / 5.1).toFixed(5)};
        float edge = max(fwidth(phase), 0.015);
        float fromZ = abs(fract(phase + 0.5) - 0.5);
        float aBand = smoothstep(0.16 - edge, 0.16 + edge, fromZ);
        float hZone = smoothstep(0.42 - edge, 0.42 + edge, fromZ);
        float zDisc = 1.0 - smoothstep(0.018 - edge, 0.018 + edge, fromZ);
        float mLine = smoothstep(0.488 - edge, 0.488 + edge, fromZ);
        float grain = sin(vTissueUV.y * 300.0) * max(0.0, 1.0 - fwidth(vTissueUV.y * 300.0));
        float tone = (1.0 - 0.12 * aBand + 0.06 * hZone - 0.13 * zDisc - 0.10 * mLine) * (1.0 + 0.018 * grain);
        diffuseColor.rgb *= mix(1.0, tone, clamp(vTissueWall, 0.0, 1.0));
      `,
      );
    };
    result.customProgramCacheKey = () => `tissue-bands-v2-${bands}-${sheath}`;
    return result;
  }, [color, bands, sheath]);
  useEffect(() => () => material.dispose(), [material]);
  return <primitive attach="material" object={material} />;
}

function Tissue({
  tubes,
  color,
  bands,
  sheath,
}: {
  tubes: TissueTube[];
  color: string;
  bands?: number;
  sheath?: boolean;
}) {
  const geometry = useMemo(() => tissueGeometry(tubes), [tubes]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <TissueMaterial color={color} bands={bands} sheath={sheath} />
    </mesh>
  );
}

function Nuclei({
  positions,
  scale = 1,
}: {
  positions: [number, number, number][];
  scale?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const object = new THREE.Object3D();
    positions.forEach((position, i) => {
      object.position.set(...position);
      object.rotation.set(0, 0, 0.08 * Math.sin(i));
      object.scale.set(0.13 * scale, 0.037 * scale, 0.047 * scale);
      object.updateMatrix();
      ref.current!.setMatrixAt(i, object.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [positions, scale]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]}>
      <sphereGeometry args={[1, 16, 10]} />
      <meshStandardMaterial color="#79576b" roughness={0.7} />
    </instancedMesh>
  );
}

function EndSections({ fibers }: { fibers: TissueTube[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const centers = useMemo(() => packedCenters(2, 0.035), []);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const object = new THREE.Object3D();
    let index = 0;
    fibers.forEach((fiber) => {
      const center = tubeCenter(fiber, 1);
      centers.forEach((point) => {
        object.position.set(
          center.x + 0.002,
          center.y + point.y,
          center.z + point.z,
        );
        object.rotation.z = -Math.PI / 2;
        object.scale.set(0.012, 0.004, 0.012);
        object.updateMatrix();
        ref.current!.setMatrixAt(index++, object.matrix);
      });
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [centers, fibers]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, centers.length * fibers.length]}
    >
      <cylinderGeometry args={[1, 1, 1, 8]} />
      <meshStandardMaterial color="#713e3c" roughness={0.9} />
    </instancedMesh>
  );
}

function Vessels({ fibers }: { fibers: TissueTube[] }) {
  const geometries = useMemo(
    () =>
      interstitialCenters(fibers, 0.295)
        .filter((gap) => gap.y > 0.28 && Math.abs(gap.z) < 0.6)
        .map((gap) => {
          const path = { ...gap, radius: 0.014, start: -2.3, end: 2.3 };
          const points = Array.from({ length: 22 }, (_, i) =>
            tubeCenter(path, i / 21),
          );
          return new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(points),
            54,
            0.014,
            6,
            false,
          );
        }),
    [fibers],
  );
  useEffect(
    () => () => geometries.forEach((geometry) => geometry.dispose()),
    [geometries],
  );
  return (
    <>
      {geometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry}>
          <meshStandardMaterial
            color={index === 0 ? "#8e3d3d" : "#666b81"}
            roughness={0.7}
          />
        </mesh>
      ))}
    </>
  );
}

function Bundle() {
  const fibers = useMemo(bundleFibers, []);
  const groups = useMemo(
    () => [0, 1, 2].map((group) => fibers.filter((_, i) => i % 3 === group)),
    [fibers],
  );
  const sheath = useMemo<TissueTube[]>(
    () => [
      {
        y: 0,
        z: 0,
        radius: 1.05,
        start: -2.5,
        end: 2.18,
        angleStart: 1.8,
        angleLength: Math.PI * 1.08,
        caps: false,
      },
    ],
    [],
  );
  return (
    <>
      <Tissue tubes={sheath} color="#d5a28c" bands={56} sheath />
      <Tissue tubes={groups[0]} color="#bb705f" />
      <Tissue tubes={groups[1]} color="#d18a74" />
      <Tissue tubes={groups[2]} color="#c57e69" />
      <EndSections fibers={fibers} />
      <Vessels fibers={fibers} />
    </>
  );
}

function SingleFiber() {
  const sheath = useMemo<TissueTube[]>(
    () => [
      {
        y: 0,
        z: 0,
        radius: 0.76,
        start: -2.55,
        end: 2.48,
        angleStart: 1.8,
        angleLength: Math.PI * 1.08,
        caps: false,
      },
    ],
    [],
  );
  const myofibrils = useMemo(singleFiberMyofibrils, []);
  const groups = useMemo(
    () => [0, 1].map((group) => myofibrils.filter((_, i) => i % 2 === group)),
    [myofibrils],
  );
  const nuclei = useMemo(peripheralNuclei, []);
  return (
    <>
      <Tissue tubes={sheath} color="#d4947e" bands={27} sheath />
      <Tissue tubes={groups[0]} color="#b96759" bands={27} />
      <Tissue tubes={groups[1]} color="#cf8a73" bands={27} />
      <Nuclei positions={nuclei} scale={1.3} />
      <Reticulum myofibrils={myofibrils} />
    </>
  );
}

function Reticulum({ myofibrils }: { myofibrils: TissueTube[] }) {
  const geometry = useMemo(() => {
    const points: number[] = [];
    // A schematic network surrounds each myofibril inside the cell.
    const radial = 12,
      axial = 14;
    myofibrils.forEach((fibril) => {
      const radius = fibril.radius * 1.08;
      for (let i = 0; i < axial; i++) {
        const center = tubeCenter(fibril, (i + 0.3) / axial);
        for (let j = 0; j < radial; j++) {
          const a = (j / radial) * Math.PI * 2,
            b = ((j + 1) / radial) * Math.PI * 2;
          points.push(
            center.x,
            center.y + Math.cos(a) * radius,
            center.z + Math.sin(a) * radius,
            center.x,
            center.y + Math.cos(b) * radius,
            center.z + Math.sin(b) * radius,
          );
        }
        if (i === axial - 1) continue;
        const next = tubeCenter(fibril, (i + 1.3) / axial);
        for (let j = 0; j < 4; j++) {
          const angle = (j / 4) * Math.PI * 2;
          points.push(
            center.x,
            center.y + Math.cos(angle) * radius,
            center.z + Math.sin(angle) * radius,
            next.x,
            next.y + Math.cos(angle) * radius,
            next.z + Math.sin(angle) * radius,
          );
        }
      }
    });
    const result = new THREE.BufferGeometry();
    result.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(points, 3),
    );
    return result;
  }, [myofibrils]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#eac9a7" transparent opacity={0.38} />
    </lineSegments>
  );
}

function Specimen({
  view,
  reducedMotion,
  rotation,
  onRotationChange,
  shortened,
}: {
  view: AnatomyView;
  reducedMotion: boolean;
  rotation: [number, number, number];
  onRotationChange: (rotation: [number, number, number]) => void;
  shortened: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const initialRotation = useRef(rotation);
  const target = useRef(new THREE.Euler(...rotation));
  const { gl, invalidate } = useThree();
  useEffect(() => {
    target.current.set(
      rotation[0],
      nearestEquivalentAngle(
        rotation[1],
        group.current?.rotation.y ?? rotation[1],
      ),
      rotation[2],
    );
    invalidate();
  }, [rotation, invalidate]);
  useEffect(() => {
    const canvas = gl.domElement;
    let active: number | null = null,
      x = 0,
      y = 0;
    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return;
      active = event.pointerId;
      x = event.clientX;
      y = event.clientY;
      try {
        canvas.setPointerCapture(active);
      } catch {
        // Embedded browsers can cancel capture during a native scroll gesture.
      }
      canvas.style.cursor = "grabbing";
    }
    function move(event: PointerEvent) {
      if (active !== event.pointerId) return;
      target.current.y += (event.clientX - x) * 0.008;
      target.current.x = THREE.MathUtils.clamp(
        target.current.x + (event.clientY - y) * 0.006,
        -0.9,
        0.9,
      );
      x = event.clientX;
      y = event.clientY;
      onRotationChange([target.current.x, target.current.y, target.current.z]);
      invalidate();
    }
    function end(event?: PointerEvent) {
      if (event && event.pointerId !== active) return;
      const pointer = active;
      active = null;
      if (pointer !== null && canvas.hasPointerCapture(pointer))
        canvas.releasePointerCapture(pointer);
      canvas.style.cursor = "grab";
      if (pointer !== null)
        onRotationChange([
          target.current.x,
          target.current.y,
          target.current.z,
        ]);
    }
    canvas.style.cursor = "grab";
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("lostpointercapture", end);
    const blur = () => end();
    window.addEventListener("blur", blur);
    return () => {
      end();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", end);
      canvas.removeEventListener("pointercancel", end);
      canvas.removeEventListener("lostpointercapture", end);
      window.removeEventListener("blur", blur);
    };
  }, [gl, invalidate, onRotationChange]);
  useFrame(({ camera, size }, delta) => {
    if (!group.current) return;
    if (reducedMotion) group.current.rotation.copy(target.current);
    else {
      ["x", "y", "z"].forEach((axis) => {
        const key = axis as "x" | "y" | "z";
        group.current!.rotation[key] = THREE.MathUtils.damp(
          group.current!.rotation[key],
          target.current[key],
          14,
          Math.min(delta, 0.1),
        );
      });
      if (
        Math.abs(group.current.rotation.x - target.current.x) +
          Math.abs(group.current.rotation.y - target.current.y) +
          Math.abs(group.current.rotation.z - target.current.z) >
        0.001
      )
        invalidate();
    }
    const current = group.current.rotation;
    const distance = specimenCameraDistance(
      [current.x, current.y, current.z],
      size.width / size.height,
      (camera as THREE.PerspectiveCamera).fov,
      view === "unit" ? 0.78 : view === "fiber" ? 0.85 : 1.15,
      view === "unit" ? 1.55 : 2.65,
    );
    camera.position.set(0, 0, distance);
    camera.lookAt(0, 0, 0);
  });
  return (
    <group ref={group} rotation={initialRotation.current}>
      {view === "bundle" ? (
        <Bundle />
      ) : view === "unit" ? (
        <Sarcomere shortened={shortened} />
      ) : (
        <SingleFiber />
      )}
    </group>
  );
}

function Fallback({ view }: { view: AnatomyView }) {
  return (
    <div className="scene-fallback">
      <div className="fallback-fascicle">
        <div className="fallback-striations" />
        <div className="fallback-cutaway" />
      </div>
      <span className="fallback-message">
        {view === "bundle" ? "Muscle bundle" : "Muscle fiber"} illustration · 3D
        unavailable
      </span>
    </div>
  );
}
class Boundary extends Component<
  { children: ReactNode; fallback: ReactNode; onFailure: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function ContextObserver({ onLoss }: { onLoss: () => void }) {
  const { gl } = useThree();
  useEffect(() => {
    const lost = (event: Event) => {
      event.preventDefault();
      onLoss();
    };
    gl.domElement.addEventListener("webglcontextlost", lost);
    return () => gl.domElement.removeEventListener("webglcontextlost", lost);
  }, [gl, onLoss]);
  return null;
}
export function CreatineScene({ reducedMotion }: Props) {
  const [view, setView] = useState<AnatomyView>("bundle");
  const [shortened, setShortened] = useState(false);
  // Canvas creation is already protected by Boundary. A capability probe would
  // allocate extra contexts, which is costly on memory-constrained mobile GPUs.
  const [available, setAvailable] = useState(true);
  const handleFailure = useCallback(() => setAvailable(false), []);
  const [rotation, setRotation] = useState(cutawayRotation);
  const crossSection =
    Math.abs(rotation[0]) < 0.001 &&
    Math.abs(
      nearestEquivalentAngle(rotation[1], sectionRotation[1]) -
        sectionRotation[1],
    ) < 0.001 &&
    Math.abs(rotation[2]) < 0.001;
  const fallback =
    view === "unit" ? (
      <SarcomereStatic shortened={shortened} />
    ) : (
      <Fallback view={view} />
    );
  return (
    <div className="muscle-explorer">
      <div className="anatomy-toolbar">
        <div className="anatomy-tabs" role="group" aria-label="Anatomy detail">
          <button
            type="button"
            aria-pressed={view === "bundle"}
            onClick={() => setView("bundle")}
          >
            Muscle bundle
          </button>
          <button
            type="button"
            aria-pressed={view !== "bundle"}
            onClick={() => setView("fiber")}
          >
            Single fiber
          </button>
        </div>
        {view !== "bundle" && (
          <div className="anatomy-drilldown-row">
            {view === "unit" && (
              <span className="sarcomere-label">Sarcomere</span>
            )}
            <button
              type="button"
              className="anatomy-drilldown"
              onClick={() => setView(view === "unit" ? "fiber" : "unit")}
            >
              {view === "unit" ? (
                <>
                  <span>Back to fiber</span>
                  <Icon name="undo" size={14} />
                </>
              ) : (
                <>
                  <span>Explore a sarcomere</span>
                  <Icon name="arrow" size={14} />
                </>
              )}
            </button>
          </div>
        )}
      </div>
      <div
        className="tissue-canvas"
        role="img"
        aria-label={
          !available
            ? view === "unit"
              ? "Static illustration of a sarcomere, with actin and myosin filaments."
              : "Static muscle illustration; interactive 3D is unavailable."
            : view === "unit"
              ? `Schematic 3D sarcomere in the ${shortened ? "shortened" : "extended"} view: thinner actin filaments, thicker myosin filaments with projecting heads, Z discs at the ends and an M line in the center.`
              : crossSection
                ? view === "bundle"
                  ? "Schematic 3D cross-section of a muscle fascicle: packed fibers with myofibrils at the cut ends, surrounded by a partial connective sheath."
                  : "Schematic 3D cross-section of one muscle fiber: parallel myofibrils at the cut ends inside a partial cell membrane."
                : view === "bundle"
                  ? "Schematic 3D cutaway of a muscle fascicle: packed fibers, surrounding connective tissue, and capillaries."
                  : "Schematic 3D cutaway of one muscle fiber: parallel striated myofibrils, peripheral nuclei, and a surrounding membrane."
        }
      >
        {available ? (
          <Boundary fallback={fallback} onFailure={handleFailure}>
            <Canvas
              aria-hidden="true"
              dpr={[1, 1.5]}
              frameloop="demand"
              camera={canvasCamera}
              gl={canvasRenderer}
              style={{ touchAction: "pan-y" }}
            >
              <ambientLight intensity={0.8} color="#fff1df" />
              <directionalLight
                position={[-3, 5, 5]}
                intensity={3.4}
                color="#fff4e5"
              />
              <directionalLight
                position={[3, -1, -2]}
                intensity={2.2}
                color="#dfbfb5"
              />
              <directionalLight
                position={[0, -4, 3]}
                intensity={0.5}
                color="#bfc7b0"
              />
              <ContextObserver onLoss={handleFailure} />
              <Specimen
                view={view}
                reducedMotion={reducedMotion}
                rotation={rotation}
                onRotationChange={setRotation}
                shortened={shortened}
              />
            </Canvas>
          </Boundary>
        ) : (
          fallback
        )}
      </div>
      <div className="anatomy-controls">
        <button
          type="button"
          className="section-view"
          aria-pressed={crossSection}
          onClick={() =>
            setRotation(crossSection ? cutawayRotation : sectionRotation)
          }
          disabled={!available}
        >
          Cross-section
        </button>
        <div>
          <button
            type="button"
            className="icon-button rotate-back"
            onClick={() => setRotation(([x, y, z]) => [x, y - 0.3, z])}
            aria-label="Rotate model left"
            disabled={!available}
          >
            <Icon name="arrow" size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => setRotation(cutawayRotation)}
            aria-label="Reset model view"
            disabled={!available}
          >
            <Icon name="rotate" size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => setRotation(([x, y, z]) => [x, y + 0.3, z])}
            aria-label="Rotate model right"
            disabled={!available}
          >
            <Icon name="arrow" size={15} />
          </button>
        </div>
      </div>
      {view === "unit" && (
        <div className="sarcomere-comparison">
          <p>
            <span className="sarc-actin">Thin · actin</span>
            <span className="sarc-myosin">Thick · myosin</span>
          </p>
          <div role="group" aria-label="Compare sarcomere spacing">
            <button
              type="button"
              aria-pressed={!shortened}
              onClick={() => setShortened(false)}
            >
              Extended
            </button>
            <button
              type="button"
              aria-pressed={shortened}
              onClick={() => setShortened(true)}
            >
              Shortened
            </button>
          </div>
          <p className="sarcomere-hint">
            Filaments keep their length as the end discs move closer.
          </p>
        </div>
      )}
      <details className="anatomy-key">
        <summary>What am I looking at?</summary>
        {view === "unit" ? (
          <p>
            A sarcomere is one repeating contractile unit. Thin actin filaments
            extend inward from the Z discs. Thick myosin filaments remain
            centered at the M line. The two views illustrate increased overlap
            during shortening, with reduced counts and exaggerated spacing.{" "}
            <a
              href="https://openstax.org/books/anatomy-and-physiology-2e/pages/10-3-muscle-fiber-contraction-and-relaxation"
              target="_blank"
              rel="noreferrer"
            >
              Read the anatomy explanation ↗
            </a>
          </p>
        ) : view === "bundle" ? (
          <p>
            A fascicle is a bundle of muscle cells, called fibers. The
            peeled-back sheath is connective tissue; the fine vessels run
            between the fibers. Small circles at the cut ends suggest the
            myofibrils inside each cell.
          </p>
        ) : (
          <p>
            Inside one fiber, parallel myofibrils contain repeating contractile
            units called sarcomeres. The fine mesh suggests the sarcoplasmic
            reticulum around them. Purple nuclei sit near the cell membrane.
          </p>
        )}
        <p className="anatomy-disclaimer">
          Illustrative colors and proportions. This model does not show your
          tissue or change with your supplement intake.
        </p>
      </details>
    </div>
  );
}

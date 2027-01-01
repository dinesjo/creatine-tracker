import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CoreMark } from "./Icon";
import { SceneBoundary } from "./SceneBoundary";
const CreatineScene = lazy(() =>
  import("./CreatineScene").then((module) => ({
    default: module.CreatineScene,
  })),
);
function Loading() {
  return (
    <div className="model-loading" role="status">
      <CoreMark />
      <span>Opening the muscle view</span>
    </div>
  );
}
export function AnatomyPreview({ reducedMotion }: { reducedMotion: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!slot.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setActive(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        // The mobile disclosure can close again after the canvas loaded.
        // Leave an off-screen but open scene intact while scrolling.
        if (entries.some((entry) => entry.isIntersecting)) setActive(true);
        else if (!slot.current?.getClientRects().length) setActive(false);
      },
      { rootMargin: "80px 0px" },
    );
    observer.observe(slot.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={slot} className="scene-slot">
      {active ? (
        <SceneBoundary>
          <Suspense fallback={<Loading />}>
            <CreatineScene reducedMotion={reducedMotion} />
          </Suspense>
        </SceneBoundary>
      ) : (
        <div
          className="scene-preview"
          role="img"
          aria-label="Schematic muscle illustration"
        >
          <div className="fallback-fascicle">
            <div className="fallback-striations" />
            <div className="fallback-cutaway" />
          </div>
        </div>
      )}
    </div>
  );
}

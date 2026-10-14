import { Component, type ReactNode } from "react";
/** A failed lazy download must not take down the journal or its forms. */
export class SceneBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        className="scene-fallback"
        role="img"
        aria-label="Static muscle illustration; interactive 3D could not load."
      >
        <div className="fallback-fascicle">
          <div className="fallback-striations" />
          <div className="fallback-cutaway" />
        </div>
        <span className="fallback-message">
          Muscle illustration · 3D could not load
        </span>
      </div>
    );
  }
}

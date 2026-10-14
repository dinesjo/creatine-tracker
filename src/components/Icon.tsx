import mark from "../assets/core-mark.json";
type IconName =
  | "today"
  | "history"
  | "guide"
  | "settings"
  | "plus"
  | "check"
  | "arrow"
  | "close"
  | "undo"
  | "download"
  | "rotate"
  | "edit"
  | "alert"
  | "chevron";
const paths: Record<IconName, string> = {
  chevron: "m6 9 6 6 6-6",
  alert: "M12 8v5m0 3h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  today:
    "M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17m10-10 1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  history: "M4 5h16v15H4ZM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1",
  guide:
    "M12 5v15m0-15C9 3 5 3 3 4v15c3-1 6-1 9 1m0-15c3-2 7-2 9-1v15c-3-1-6-1-9 1",
  settings: "M4 7h7m4 0h5M4 17h3m4 0h9M11 4v6m-4 4v6",
  plus: "M12 5v14M5 12h14",
  check: "m5 12 4 4L19 6",
  arrow: "M4 12h15m-5-5 5 5-5 5",
  close: "m6 6 12 12M6 18 18 6",
  undo: "M9 4 4 9l5 5M4 9h9a6 6 0 0 1 0 12",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  rotate: "M20 8a8 8 0 1 0 0 8M20 3v5h-5",
  edit: "m14 5 5 5M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z",
};
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function CoreMark() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      {mark.paths.map((points, index) => (
        <path
          key={index}
          d={`M${points[0].join(" ")}C${points
            .slice(1)
            .map((point) => point.join(" "))
            .join(" ")}`}
          stroke="currentColor"
          strokeWidth={mark.strokeWidth}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

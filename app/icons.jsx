const base = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };

export const Feather = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <path d="M20 4c-6 0-11 4-12.5 10.5L6 20" />
    <path d="M20 4c0 6-4 10-10.5 11" />
    <path d="M9 11h6" />
  </svg>
);
export const Headphones = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
    <rect x="3.5" y="14" width="4" height="6" rx="1.5" />
    <rect x="16.5" y="14" width="4" height="6" rx="1.5" />
  </svg>
);
export const MoneyBag = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <path d="M9 4h6l-1.5 3h-3z" />
    <path d="M10.5 7C6 9 4 13 4.5 16.5 5 19.5 8 20.5 12 20.5s7-1 7.5-4C20 13 18 9 13.5 7" />
    <path d="M12 11v6M10.5 12.5c0-.8.7-1.2 1.5-1.2s1.5.4 1.5 1.1-.6 1-1.5 1.2-1.5.5-1.5 1.2.7 1.2 1.5 1.2 1.5-.4 1.5-1.2" />
  </svg>
);
export const Question = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" {...base} aria-hidden="true">
    <circle cx="14" cy="14" r="10" />
    <path d="M11.5 11.5a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.6" />
    <circle cx="14" cy="19" r=".4" fill="currentColor" />
  </svg>
);
export const Mic = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} aria-hidden="true">
    <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" />
    <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" />
  </svg>
);
export const ChevronRight = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" {...base} aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
);
export const ChevronLeft = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" {...base} aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" /></svg>
);
export const Play = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor" /></svg>
);
export const External = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} aria-hidden="true"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3 7 9" /></svg>
);
export const Share = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} aria-hidden="true"><path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" /></svg>
);
export const Ribbon = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" {...base} role="img" aria-label="Ribbon badge">
    <title>Ribbon badge</title>
    <circle cx="14" cy="11" r="6" /><path d="M10 16l-2 8 6-3 6 3-2-8" />
  </svg>
);
export const Coins = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" {...base} role="img" aria-label="Coins stack">
    <title>Coins stack</title>
    <ellipse cx="14" cy="8" rx="7" ry="3" /><path d="M7 8v5c0 1.7 3.1 3 7 3s7-1.3 7-3V8M7 13v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
  </svg>
);
export const Close = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
);
export const Social = ({ kind }) => {
  const shapes = {
    a: <rect x="4" y="4" width="16" height="16" rx="5" />,
    b: <><rect x="3" y="6" width="18" height="12" rx="4" /><path d="M10.5 9.5v5l4-2.5z" fill="currentColor" /></>,
    c: <path d="M5 5l14 14M19 5L5 19" />,
    d: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 11v5M8 8v.01M12 16v-5M12 13c0-1.2 1-2 2-2s2 .8 2 2v3" /></>,
    e: <><circle cx="12" cy="12" r="8.5" /><path d="M13 20v-7h2.5M13 13v-2c0-1 .5-2 2-2h1" /></>,
  };
  const s = kind === "c" ? 20 : 24;
  return <svg width={s} height={s} viewBox="0 0 24 24" {...base} aria-hidden="true">{shapes[kind]}</svg>;
};

export const History = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4" /><path d="M12 8v4.5l3 2" />
  </svg>
);
export const ChevronDown = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
);
export const Bulb = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </svg>
);
export const ArrowRight = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6" /></svg>
);
export const ArrowUp = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true"><path d="M12 20V4M6 10l6-6 6 6" /></svg>
);
export const Stop = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>
);
export const Copy = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
  </svg>
);
export const ThumbUp = ({ size = 16, down = false }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true" style={down ? { transform: "scaleY(-1)" } : undefined}>
    <path d="M7 10v10H4V10z" /><path d="M7 10l4-7c1.5 0 2.5 1 2.2 2.6L12.5 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" />
  </svg>
);
export const Notebook = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">
    <rect x="5" y="3" width="13" height="18" rx="1.5" /><path d="M9 3v18M12 8h3M12 11h3" /><path d="M20 5l-6 9" />
  </svg>
);

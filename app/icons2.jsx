const base = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };
const Svg = ({ size = 18, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} aria-hidden="true">{children}</svg>
);

export const Hourglass = ({ size = 40 }) => (
  <Svg size={size}><path d="M6 3h12M6 21h12" /><path d="M7 3c0 5 10 5 10 9s-10 4-10 9" /><path d="M17 3c0 5-10 5-10 9s10 4 10 9" /></Svg>
);
export const Pencil = ({ size = 14 }) => (
  <Svg size={size}><path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 6l3 3" /></Svg>
);
export const Doc = ({ size = 14 }) => (
  <Svg size={size}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></Svg>
);
export const Undo = ({ size = 18 }) => (
  <Svg size={size}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></Svg>
);
export const Redo = ({ size = 18 }) => (
  <Svg size={size}><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></Svg>
);
export const Sliders = ({ size = 18 }) => (
  <Svg size={size}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Svg>
);
export const Clock = ({ size = 18 }) => (
  <Svg size={size}><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4" /><path d="M12 8v4.5l3 2" /></Svg>
);
export const PanelRight = ({ size = 18 }) => (
  <Svg size={size}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /><path d="M10 10l2 2-2 2" /></Svg>
);
export const PanelLeft = ({ size = 18 }) => (
  <Svg size={size}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /><path d="M15 10l-2 2 2 2" /></Svg>
);
export const ChatPlus = ({ size = 18 }) => (
  <Svg size={size}><path d="M4 18V7a3 3 0 0 1 3-3h8" /><path d="M4 18l3-3h10a3 3 0 0 0 3-3V9" /><path d="M19 2v6M16 5h6" /></Svg>
);
export const Kebab = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
);
export const Board = ({ size = 16 }) => (
  <Svg size={size}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11" /></Svg>
);
export const NoteIcon = ({ size = 16 }) => (
  <Svg size={size}><path d="M5 3h14v14l-4 4H5z" /><path d="M15 21v-4h4M9 8h6M9 12h4" /></Svg>
);
export const Feedback = ({ size = 16 }) => (
  <Svg size={size}><path d="M6 3h12v18H6z" /><path d="M9 8h6M9 12h6M9 16h3" /></Svg>
);
export const ChevronsLeft = ({ size = 14 }) => (
  <Svg size={size}><path d="M11 7l-5 5 5 5M18 7l-5 5 5 5" /></Svg>
);

export const Sparkle = ({ size = 14 }) => (
  <Svg size={size}><path d="M12 4l1.8 4.6L18 10.5l-4.2 1.9L12 17l-1.8-4.6L6 10.5l4.2-1.9z" /><path d="M19 3v3M17.5 4.5h3" /></Svg>
);
export const Pin = ({ size = 12 }) => (
  <Svg size={size}><path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></Svg>
);
export const LinkIcon = ({ size = 12 }) => (
  <Svg size={size}><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></Svg>
);
export const ArrowDown = ({ size = 16 }) => (
  <Svg size={size}><path d="M12 5v14M6 13l6 6 6-6" /></Svg>
);
export const Target = ({ size = 18 }) => (
  <Svg size={size}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" fill="currentColor" /></Svg>
);

// The one icon set of the site: 24 viewBox, drawn at 18px with a 1.75 round stroke in the text colour (theme/buttons.css keeps the stroke the same
// inside pills). Icons are always decoration: the control around them carries the name.
import type { ReactNode } from 'react';

const PATHS = {
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  brief: <><path d="M5 4h11v16H7a2 2 0 0 1-2-2z" /><path d="M16 9h3v9a2 2 0 0 1-2 2h-2M8.5 8.5h4M8.5 12h4M8.5 15.5h4" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  email: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.75" /></>,
  eyeOff: <path d="M4 4l16 16M9.9 5.7A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.8 3.5M6.2 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9M10 10.1a2.75 2.75 0 0 0 3.9 3.9" />,
  holdings: <><path d="M12 3.5v8.5l6 6a8.5 8.5 0 1 1-6-14.5z" /><path d="M15.5 4.3a8.5 8.5 0 0 1 5 7.7h-5z" /></>,
  info: <path d="M12 11v7M12 6.5h.01" />,
  linkedin: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 11v5M8 8v.01M12 16v-5M12 13a2.5 2.5 0 0 1 5 0v3" /></>,
  overview: <path d="M4 19V11M9.33 19V5M14.67 19v-6M20 19V8" />,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  plan: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15" />,
  savings: <path d="M4 19c7-1 11-5 13-12M12.5 8.5 17 6.5l2.5 4.5" />,
  tools: <><path d="M4 8h7M17 8h3M4 16h3M13 16h7" /><circle cx="14" cy="8" r="2.5" /><circle cx="10" cy="16" r="2.5" /></>,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  user: <><circle cx="12" cy="8.5" r="3.75" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name, className }: { name: IconName; className?: string }) => (
  <svg className={className ? `ic ${className}` : 'ic'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {PATHS[name]}
  </svg>
);

// What the Updates dialog of "/" lists, newest first, in plain words. Each date is a day with commits in the repository's history.
export type Update = { date: string; title: string; text: string };

export const UPDATES: Update[] = [
  { date: '2026-12-27', title: 'A calmer layout and new tools', text: 'Search and Ask AI share one bar (Ctrl+K). Tap a ticker for its detail view, queue your next buys, track cash and fees, hide your amounts, and import or export your positions. The daily brief was rebuilt and the calendars are more compact.' },
  { date: '2026-11-25', title: 'Risk check and clearer positions', text: 'A daily AI risk check that never sees your amounts, several buys of one stock folded into one line, and earnings dates with company names and countries.' },
  { date: '2026-11-24', title: 'ODYXS is live', text: 'Sign in with Google, keep your portfolio and watchlist, and ask the AI your questions.' },
];

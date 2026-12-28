// What the "What's new" page (/updates) lists, newest first, in plain words. A release is a big update (N.0) with the small ones (N.x) that
// followed it. Each date is a day with commits in the repository's history; the numbers are ours (the repository has no version tags).
export type Patch = { version: string; date: string; text: string };
export type Release = { version: string; date: string; title: string; notes: string[]; patches: Patch[] };

export const RELEASES: Release[] = [
  {
    version: '6.0',
    date: '2026-12-28',
    title: 'Expected growth, sector leaders and this page',
    notes: [
      'Expected growth is estimated from your own tickers: a range, with a table showing each one.',
      'Sector sheets show their largest companies and their P/E (share price compared with yearly profit).',
      "A new What's new page lists every update, and can flag the big ones.",
      'A clearer Legal page and a smaller cookie bar on phones.',
    ],
    patches: [],
  },
  {
    version: '5.0',
    date: '2026-12-28',
    title: 'Markets tab and company financials',
    notes: [
      'A Markets tab in the brief: main indexes, sector funds and the biggest movers of the S&P 500.',
      'Stock pages show company financials, and fund details for funds.',
      'A screenshot with no buy date gets one estimated from past prices, which you can correct.',
    ],
    patches: [{ version: '5.1', date: '2026-12-28', text: 'Deeper views for markets, funds and stocks, and watchlist rows open wherever you tap them.' }],
  },
  {
    version: '4.0',
    date: '2026-12-27',
    title: 'Add positions from a screenshot',
    notes: [
      'Read a position from a screenshot. The image is not kept.',
      'Install ODYXS on your phone or computer, like an app.',
      'Your projection shows dated steps, with the growth rate you choose.',
      'A new layout for the Daily Brief.',
    ],
    patches: [{ version: '4.1', date: '2026-12-28', text: 'Screenshots can work out your buy price, cash is updated in one window, and phones get a new bottom bar.' }],
  },
  {
    version: '3.0',
    date: '2026-12-27',
    title: 'A calmer layout and new tools',
    notes: [
      'A quick search (Ctrl+K), and a detail view behind every ticker.',
      'Queue your next buys, and track your cash and fees.',
      'Hide your amounts, and import or export your positions.',
      'A rebuilt daily brief and a money calendar.',
    ],
    patches: [
      { version: '3.4', date: '2026-12-27', text: "A redesigned Tools dock, a buy queue you can reorder and one card for this month's plan." },
      { version: '3.3', date: '2026-12-27', text: 'Phone fixes: a clearer bottom bar, a smaller cookie card and a search that tries again.' },
      { version: '3.2', date: '2026-12-27', text: 'The savings calculator was removed, and Updates and Cookies became round corner buttons.' },
      { version: '3.1', date: '2026-12-27', text: 'Search and Ask AI now share one bar, tools sit in a floating dock and calendars are more compact.' },
    ],
  },
  {
    version: '2.0',
    date: '2026-11-25',
    title: 'A daily risk check and clearer positions',
    notes: [
      'A daily AI risk check that never sees your amounts.',
      'Several buys of one stock fold into one line.',
      'Earnings dates grouped by day, with company names and countries.',
    ],
    patches: [{ version: '2.1', date: '2026-11-25', text: 'Shorter recommendation cards with details on demand, and a PEA mode in the savings calculator.' }],
  },
  {
    version: '1.0',
    date: '2026-11-24',
    title: 'ODYXS is live',
    notes: [
      'Sign in with Google and keep your portfolio and watchlist.',
      'Live prices, charts and a rule-based risk check.',
      'Market news, earnings dates and questions to the AI.',
    ],
    patches: [
      { version: '1.2', date: '2026-11-25', text: 'News from central banks and business media, sorted into topics, and a more reliable Ask AI.' },
      { version: '1.1', date: '2026-11-25', text: 'Ticker suggestions with company names, and a warning when a buy price is far from the market.' },
    ],
  },
];

export const LATEST_BIG = RELEASES[0].version;

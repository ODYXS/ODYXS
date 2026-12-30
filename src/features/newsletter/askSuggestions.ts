// Pure helpers for Ask AI: the suggested questions and the client-side filter.
// Nothing here touches the DOM or the network. Suggestions are specific questions the server can answer with data (quotes, earnings dates,
// news, fund facts, the brief), with no figure written here; questions about this site itself would get invented answers.
// mine: about the reader's own holdings, so offered only when signed in with some. Those come first: the top three show before any typing.
export type Suggestion = { id: string; title: string; keywords: readonly string[]; mine?: true };

export const SUGGESTIONS: readonly Suggestion[] = [
  { id: 'moved', mine: true, title: 'What moved my holdings today?', keywords: ['holdings', 'portfolio', 'movers', 'news'] },
  { id: 'my-earnings', mine: true, title: 'Which of my holdings report earnings soon?', keywords: ['earnings', 'results', 'calendar', 'dates', 'portfolio'] },
  { id: 'concentrated', mine: true, title: 'Am I too concentrated?', keywords: ['concentration', 'diversification', 'risk', 'weights', 'portfolio'] },
  { id: 'nasdaq', title: 'Why is the Nasdaq moving today?', keywords: ['nasdaq', 'markets', 'tech', 'index', 'news'] },
  { id: 'cac', title: 'Why is the CAC 40 moving today?', keywords: ['cac', 'markets', 'france', 'europe', 'index'] },
  { id: 'msft', title: 'When are Microsoft\u2019s next earnings and what is expected?', keywords: ['msft', 'earnings', 'results', 'eps', 'calendar', 'dates'] },
  { id: 'etfs', title: 'Compare CW8 and an S&P 500 ETF', keywords: ['etf', 'fund', 'fees', 'msci world', 'compare'] },
  { id: 'dollar', title: 'What does today\u2019s EUR/USD rate mean for US stocks held in euros?', keywords: ['dollar', 'euro', 'currency', 'exchange rate', 'fx'] },
];

// Every word typed must appear in the title or a keyword (case-insensitive); an empty query lists everything.
export const filterSuggestions = (list: readonly Suggestion[], query: string): Suggestion[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((s) => {
    const hay = `${s.title} ${s.keywords.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
};

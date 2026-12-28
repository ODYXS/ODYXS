// The Markets tab as shown: missing figures read n/a, a closed market says so, the yield moves in basis points and the VIX gets its label;
// and the brief shows one source chip per site. Run: npx vitest run tests/markets-view.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Brief, MarketFigure, MarketsResponse } from '../src/lib/apiTypes';
import { BriefView } from '../src/features/newsletter/BriefView';
import { vixLabel } from '../src/features/newsletter/marketMath';
import { MarketsView } from '../src/features/newsletter/MarketsView';

const figure = (symbol: string, name: string, value: number | null, extra: Partial<MarketFigure> = {}): MarketFigure => ({
  symbol, name, value, change: null, day: null, month: null, ytd: null, spark: [], asOf: value === null ? null : '2026-12-24T18:00:00Z', open: false, ...extra,
});

describe('markets view', () => {
  const data: MarketsResponse = {
    indices: [figure('^GSPC', 'S&P 500', null)],
    gauges: [figure('^TNX', 'US 10Y yield', 5.028, { change: -0.015 }), figure('^VIX', 'VIX', 22, { day: 1 })],
    sectors: [figure('XLK', 'Technology', 167, { day: -1 }), figure('XLF', 'Financials', 56, { day: 2 })],
    movers: null,
    asOf: '2026-12-24T18:00:00Z',
  };
  const html = renderToStaticMarkup(<MemoryRouter><MarketsView status="ready" data={data} onRetry={() => {}} /></MemoryRouter>);

  it('shows what it has and says what it does not', () => {
    expect(html).toContain('n/a');
    expect(html).toContain('Movers are n/a right now.');
    expect(html).toMatch(/5[.,]03%/);
    expect(html).toMatch(/-1[.,]5 bps/);
    expect(html).toContain('Elevated');
    expect(html).toContain('Closed · as of ');
    expect(html).not.toContain('Open · as of ');
  });

  it('orders the sectors by change and draws gains and losses on opposite sides', () => {
    expect(html.indexOf('Financials')).toBeLessThan(html.indexOf('Technology'));
    expect(html).toContain('class="gain" style="transform:scaleX(1)"');
    expect(html).toContain('class="loss" style="transform:scaleX(0.5)"');
  });

  it('labels the VIX at 20 and 30', () => {
    expect([19.99, 20, 29.99, 30].map(vixLabel)).toEqual(['Calm', 'Elevated', 'Elevated', 'High']);
  });
});

describe('source chips', () => {
  const chips = (brief: Partial<Brief>) => {
    const data: Brief = { generatedAt: '2026-12-25T11:00:00Z', windowHours: 24, mode: 'editorial', takeaways: [], stories: [], raw: [], ...brief };
    const html = renderToStaticMarkup(<MemoryRouter><BriefView status="ready" data={data} onRefresh={() => {}} now={Date.parse('2026-12-25T12:00:00Z')} /></MemoryRouter>);
    return [...html.matchAll(/<a class="bf-chip" href="([^"]+)"/g)].map((m) => m[1]);
  };

  it('keeps the first of each site, www or not, in order', () => {
    const sources = ['https://www.reuters.com/a', 'https://cnbc.com/b', 'https://reuters.com/c'].map((url) => ({ name: 'n', url }));
    expect(chips({ stories: [{ id: '1', group: 'macro', headline: 'H', what: '', why: '', tickers: [], sources }] })).toEqual(['https://www.reuters.com/a', 'https://cnbc.com/b']);
  });

  it('does the same on the cards built from a direct brief', () => {
    const line = 'Markets rose sharply across every major region on the day after the news';
    const direct = [1, 2, 3].map((n) => `- ${line} ${n}. [Reuters](https://www.reuters.com/${n}a) [Reuters](https://reuters.com/${n}b)`).join('\n');
    expect(chips({ mode: 'direct', direct })).toEqual([1, 2, 3].map((n) => `https://www.reuters.com/${n}a`));
  });
});

// Proves the editable identity data is well formed (https LinkedIn, mailto email), the Legal page lists every upstream data source
// (the Ask AI and daily AI check processors included), its storage list matches the keys the app really uses, and every section renders
// under its link id with a number badge and a summary line.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { contactEmail, PROFILE } from '../src/features/discover/profile';
import { CONSENT_KEY, CURRENCY_KEY } from '../src/features/cookies/consentStore';
import { AI_NOTICE, formatDate, LAST_UPDATED, SOURCES, STORAGE_ITEMS } from '../src/features/legal/legalContent';
import { LegalPage } from '../src/features/legal/LegalPage';

describe('profile links', () => {
  it('uses https for web links and mailto for email', () => {
    for (const link of PROFILE.links) {
      if (link.kind === 'email') expect(link.href).toMatch(/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/);
      else expect(new URL(link.href).protocol).toBe('https:');
      expect(link.label).not.toBe('');
    }
    expect(PROFILE.links.map((l) => l.kind)).toEqual(['linkedin', 'email', 'hub']);
    expect(contactEmail()).toBe('zadigcolin76@gmail.com');
  });
});

describe('legal sources', () => {
  it('names every upstream source with a use and a status', () => {
    const names = SOURCES.map((s) => s.name).join('|');
    for (const name of ['Finnhub', 'Stooq', 'Twelve Data', 'Yahoo Finance', 'Frankfurter', 'Grok News Advisor', 'Grok (xAI)', 'IMF', 'OECD', 'Federal Reserve', 'European Central Bank', 'Bank of England', 'Bank for International Settlements', 'Securities and Exchange Commission', 'BBC', 'CNBC', 'Google Gemini', 'Groq']) expect(names).toContain(name);
    for (const s of SOURCES) expect(s.use && s.status).toBeTruthy();
    expect(new Set(SOURCES.map((s) => s.name)).size).toBe(SOURCES.length); // names are the list keys
  });

  it('says what the daily AI risk check sends, that it is stored, and what it never sends', () => {
    const daily = SOURCES.find((s) => /daily AI risk check/.test(s.name));
    expect(daily?.name).toMatch(/Gemini/);
    expect(daily?.name).toMatch(/Groq/);
    for (const part of ['press', 'note', 'percent', 'no amounts', 'account details', 'stored in your account']) expect(daily?.use).toContain(part);
  });

  it('formats the last-updated date without a time zone shift', () => {
    expect(formatDate(LAST_UPDATED)).toMatch(/^\d{1,2} \w+ \d{4}$/);
    expect(formatDate('2026-11-24')).toBe('24 November 2026');
  });
});

describe('notice to AI copiers', () => {
  it('is the same text in the page shell as in the Legal page, so crawlers that skip scripts read it too', () => {
    const shell = readFileSync(resolve(__dirname, '../index.html'), 'utf8').replace(/&quot;/g, '"');
    for (const p of AI_NOTICE) expect(shell).toContain(p);
    expect(AI_NOTICE).toHaveLength(1);
    expect(AI_NOTICE.join(' ')).not.toMatch(/https?:|npm |curl |sudo /); // no link, no command
  });
});

describe('legal storage list', () => {
  it('lists the consent and currency keys the code uses, the currency only as optional', () => {
    const byName = Object.fromEntries(STORAGE_ITEMS.map((i) => [i.name, i.group]));
    expect(byName[CONSENT_KEY]).toBe('necessary');
    expect(byName[CURRENCY_KEY]).toBe('preferences');
    expect(byName['site-mood']).toBe('necessary');
    expect(STORAGE_ITEMS.every((i) => i.why)).toBe(true);
  });
});

describe('legal page', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(LegalPage)));
  const ids = ['informational', 'liability', 'data', 'infrastructure', 'accounts', 'cookies', 'publisher', 'copyright'];

  it('keeps the eight linked sections in order, each numbered once and summed up', () => {
    expect([...html.matchAll(/<section id="([^"]+)" class="lgl-sec"/g)].map((m) => m[1])).toEqual(ids);
    expect([...html.matchAll(/<span class="lgl-num">(\d\d)<\/span>/g)].map((m) => m[1])).toEqual(ids.map((_, i) => `0${i + 1}`));
    expect(html.match(/<p class="lgl-sum">[^<]/g)).toHaveLength(ids.length);
    for (const id of ids) expect(html).toContain(`href="/#${id}"`);
  });

  it('offers the preferences panel, the way back and the hidden notice', () => {
    expect(html).toContain('Manage cookie preferences');
    expect(html).toContain('Back to Discover');
    expect(html).toContain('class="ai-note" aria-hidden="true"');
  });
});

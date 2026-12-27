// Ask AI pure logic: the client-side suggestion filter.
import { describe, expect, it } from 'vitest';
import { filterSuggestions, SUGGESTIONS } from '../src/features/newsletter/askSuggestions';

describe('filterSuggestions', () => {
  it('lists everything for an empty or blank query', () => {
    expect(filterSuggestions(SUGGESTIONS, '')).toHaveLength(SUGGESTIONS.length);
    expect(filterSuggestions(SUGGESTIONS, '   ')).toHaveLength(SUGGESTIONS.length);
  });
  it('matches the title, case-insensitively', () => {
    expect(filterSuggestions(SUGGESTIONS, 'OECD').map((s) => s.id)).toContain('oecd');
  });
  it('matches a keyword that is not in the title', () => {
    expect(filterSuggestions(SUGGESTIONS, 'calendar').map((s) => s.id)).toEqual(['earnings']);
  });
  it('needs every word to match', () => {
    expect(filterSuggestions(SUGGESTIONS, 'earnings dates').map((s) => s.id)).toEqual(['earnings']);
    expect(filterSuggestions(SUGGESTIONS, 'earnings oecd')).toEqual([]);
  });
  it('returns nothing for free text that matches no suggestion', () => {
    expect(filterSuggestions(SUGGESTIONS, 'zzzz')).toEqual([]);
  });
});

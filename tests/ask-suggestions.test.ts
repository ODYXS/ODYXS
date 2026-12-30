// Ask AI pure logic: the client-side suggestion filter.
import { describe, expect, it } from 'vitest';
import { filterSuggestions, SUGGESTIONS } from '../src/features/newsletter/askSuggestions';

describe('filterSuggestions', () => {
  it('lists everything for an empty or blank query', () => {
    expect(filterSuggestions(SUGGESTIONS, '')).toHaveLength(SUGGESTIONS.length);
    expect(filterSuggestions(SUGGESTIONS, '   ')).toHaveLength(SUGGESTIONS.length);
  });
  it('matches the title, case-insensitively', () => {
    expect(filterSuggestions(SUGGESTIONS, 'NASDAQ').map((s) => s.id)).toEqual(['nasdaq']);
  });
  it('matches a keyword that is not in the title', () => {
    expect(filterSuggestions(SUGGESTIONS, 'msci').map((s) => s.id)).toEqual(['etfs']);
  });
  it('needs every word to match', () => {
    expect(filterSuggestions(SUGGESTIONS, 'earnings dates').map((s) => s.id)).toEqual(['my-earnings', 'msft']);
    expect(filterSuggestions(SUGGESTIONS, 'earnings nasdaq')).toEqual([]);
  });
  it('returns nothing for free text that matches no suggestion', () => {
    expect(filterSuggestions(SUGGESTIONS, 'zzzz')).toEqual([]);
  });
});

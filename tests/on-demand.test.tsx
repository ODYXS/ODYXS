// A component fetched on demand (src/lib/onDemand.tsx): nothing until its file is here, then drawn at once; a failed fetch is tried again.
// Run: npx vitest run tests/on-demand.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { onDemand } from '../src/lib/onDemand';

describe('onDemand', () => {
  it('draws the component in the first render once preloaded, after a failed try too', async () => {
    let tries = 0;
    const Lazy = onDemand<{ word: string }>(async () => {
      if (++tries === 1) throw new Error('offline');
      return ({ word }) => <b>{word}</b>;
    }, () => <i>not loaded</i>);

    await expect(Lazy.preload()).rejects.toThrow('offline');
    expect(renderToStaticMarkup(<Lazy word="hi" />)).toBe('');
    await Lazy.preload();
    await Lazy.preload();
    expect(tries).toBe(2);
    expect(renderToStaticMarkup(<Lazy word="hi" />)).toBe('<b>hi</b>');
  });
});

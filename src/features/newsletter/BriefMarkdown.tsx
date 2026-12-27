// A 'direct' brief on screen: the bot's Markdown (markdownMath.ts) as React elements and text nodes. Nothing is ever set as HTML.
import { Fragment, useMemo } from 'react';
import { parseMarkdown } from './markdownMath';
import type { Inline } from './markdownMath';

const inline = (parts: Inline[]) =>
  parts.map((p, n) => {
    if (typeof p === 'string') return <Fragment key={n}>{p}</Fragment>;
    if ('bold' in p) return <strong key={n}>{inline(p.bold)}</strong>;
    return (
      <a key={n} className={p.chip ? 'bf-chip' : undefined} href={p.href} target="_blank" rel="noopener noreferrer">
        {inline(p.label)}{p.chip && <span aria-hidden="true">{'\u00a0\u2197'}</span>}<span className="sr"> (opens in a new tab)</span>
      </a>
    );
  });

export const BriefMarkdown = ({ source }: { source: string }) => {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div className="bf-md">
      {blocks.map((b, n) => {
        if (b.kind === 'heading') {
          const H = b.level <= 2 ? 'h3' : 'h4';
          return <H key={n}>{inline(b.text)}</H>;
        }
        if (b.kind === 'list') {
          const L = b.ordered ? 'ol' : 'ul';
          return <L key={n}>{b.items.map((item, i) => <li key={i}>{inline(item)}</li>)}</L>;
        }
        return <p key={n}>{b.lines.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{inline(line)}</Fragment>)}</p>;
      })}
    </div>
  );
};

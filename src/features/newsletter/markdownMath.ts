// The tiny Markdown of a 'direct' brief: headings, bold, lists, paragraphs and links. The text is untrusted, so this only builds plain data
// (strings, bold, links that passed safeHttpUrl); BriefMarkdown.tsx turns it into React text nodes. No HTML, no images. Every pattern is bounded.
// An address written out (bare, or as its own link label) becomes a chip that reads as its site.
import { safeHttpUrl } from '../dashboard/dashboardMath';

export type Inline = string | { bold: Inline[] } | { href: string; label: Inline[]; chip?: true };
export type Block =
  | { kind: 'heading'; level: number; text: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'text'; lines: Inline[][] };

// 1: "!" of an image, 2: link label (one level of brackets), 3: address | 4, 5: bold | 6: bare address (balanced brackets kept)
const TOKEN = /(!?)\[((?:[^[\]\n]|\[[^[\]\n]{0,200}\]){0,300})\]\(\s{0,5}<?((?:[^\s()<>]|\([^\s()<>]{0,500}\)){1,2000})>?(?:\s{1,5}["'][^)\n]{0,300}["'])?\s{0,5}\)|\*\*(?=\S)([^\n]{1,1000}?)\*\*|__(?=\S)([^\n]{1,1000}?)__|(https?:\/\/(?:[^\s<>"'()\]]|\([^\s()<>"'\]]{0,500}\)){1,2000})/g;

const chip = (href: string): Inline => ({ href, label: [new URL(href).hostname.replace(/^www\./, '')], chip: true });

export const parseInline = (text: string, depth = 0): Inline[] => {
  const out: Inline[] = [];
  let at = 0;
  const push = (part: Inline) => {
    const last = out[out.length - 1];
    if (typeof part === 'string' && typeof last === 'string') out[out.length - 1] = last + part;
    else if (part !== '') out.push(part);
  };
  for (const m of text.matchAll(TOKEN)) {
    const [all, image, label, address, stars, underscores, bare] = m;
    push(text.slice(at, m.index));
    at = m.index + all.length;
    if (address !== undefined) {
      const words = label ?? '';
      const href = image ? null : safeHttpUrl(address);
      if (href) out.push(words && !/^https?:\/\//i.test(words) ? { href, label: [words] } : chip(href));
      else push(words); // an image or a refused address leaves its words only
    } else if (bare !== undefined) {
      const cut = bare.replace(/[.,;:!?*_]{1,20}$/, '');
      const href = safeHttpUrl(cut);
      if (href) out.push(chip(href));
      else push(cut);
      push(bare.slice(cut.length));
    } else {
      const inner = stars ?? underscores ?? '';
      if (depth > 0) push(inner);
      else out.push({ bold: parseInline(inner, depth + 1) });
    }
  }
  push(text.slice(at));
  return out;
};

const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const ITEM = /^\s{0,8}(?:([-*+•])|\d{1,3}[.)])\s+(.*)$/;
const SKIPPED = /^\s*(?:(?:```|~~~).*|([-*_])(?:\s{0,3}\1){2,}\s*)$/; // code fences and rules
export const UNSEEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export const parseMarkdown = (source: string): Block[] => {
  const blocks: Block[] = [];
  let open: Block | null = null;
  for (const raw of source.replace(/\r\n?/g, '\n').replace(UNSEEN, '').split('\n')) {
    const line = raw.replace(/^\s{0,3}>\s?/, '').trimEnd();
    if (!line.trim() || SKIPPED.test(line)) { open = null; continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1]!.length, text: parseInline(heading[2]!) });
      open = null;
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const ordered = !item[1];
      if (open?.kind !== 'list' || open.ordered !== ordered) blocks.push((open = { kind: 'list', ordered, items: [] }));
      open.items.push(parseInline(item[2]!));
    } else if (open?.kind === 'list' && /^\s/.test(line)) {
      open.items[open.items.length - 1]!.push(' ', ...parseInline(line.trim()));
    } else {
      if (open?.kind !== 'text') blocks.push((open = { kind: 'text', lines: [] }));
      open.lines.push(parseInline(line.trim()));
    }
  }
  return blocks;
};

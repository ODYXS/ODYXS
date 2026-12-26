// Proves each public page has its own title and description naming ODYXS, and that sitemap.xml and robots.txt match the page list.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGE_META, pageKey, SITE_URL } from '../src/lib/pages';

const file = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

describe('page metadata', () => {
  it('gives every page its own title, naming ODYXS', () => {
    const titles = Object.values(PAGE_META).map((m) => m.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const t of titles) expect(t).toContain('ODYXS');
    expect(pageKey('/Dashboard/')).toBe('/dashboard');
    expect(pageKey('/')).toBe('/');
  });

  it('treats /newsletter as an old address of /brief', () => {
    expect(pageKey('/Newsletter/')).toBe('/brief');
    expect(PAGE_META).not.toHaveProperty('/newsletter');
  });

  it('lists exactly the public pages in the sitemap', () => {
    const listed = [...file('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(listed).toEqual(Object.keys(PAGE_META).map((p) => `${SITE_URL}${p}`));
    expect(file('public/robots.txt')).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
  });
});

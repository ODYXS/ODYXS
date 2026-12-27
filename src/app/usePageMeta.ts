// Per-route <title>, description, Open Graph / Twitter text and canonical URL after in-app navigation. Readers that run no script get the same
// from the Worker (functions/entry.ts), which rewrites the defaults in index.html.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { NOT_FOUND_META, PAGE_META, pageKey, SITE_URL } from '../lib/pages';

const setContent = (selector: string, value: string) => document.querySelector(selector)?.setAttribute('content', value);

export const usePageMeta = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const key = pageKey(pathname);
    const known = Object.hasOwn(PAGE_META, key);
    const { title, description } = known ? PAGE_META[key] : NOT_FOUND_META;
    document.title = title;
    for (const sel of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) setContent(sel, description);
    for (const sel of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) setContent(sel, title);
    // drop what the Worker or the last page set: an unknown address has no canonical URL and is kept out of search results
    document.querySelector('link[rel="canonical"]')?.remove();
    document.querySelector('meta[name="robots"]')?.remove();
    if (!known) {
      document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }));
      return;
    }
    const url = `${SITE_URL}${key}`;
    setContent('meta[property="og:url"]', url);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'canonical', href: url }));
  }, [pathname]);
};

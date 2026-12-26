// Per-route <title>, description, Open Graph / Twitter text and canonical URL. index.html holds the defaults for readers that run no script.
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
    // an unknown address has no canonical URL
    document.querySelector('link[rel="canonical"]')?.remove();
    if (!known) return;
    const url = `${SITE_URL}${key}`;
    setContent('meta[property="og:url"]', url);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'canonical', href: url }));
  }, [pathname]);
};

// Where the floating toolbar shows, and the phone's bottom bar (the same four items for everyone, signed in or out). Pure.
import type { IconName } from '../../components/icons';
import { pageKey } from '../../lib/pages';
import type { DashTab } from '../../lib/prefs';

const PAGES = ['/dashboard', '/brief'];
const DEV_PAGES = ['/dev/dashboard', '/dev/newsletter'];

export const toolbarOn = (pathname: string, dev: boolean): boolean => PAGES.includes(pageKey(pathname)) || (dev && DEV_PAGES.includes(pageKey(pathname)));

export type DockItem = { id: 'home' | 'dashboard' | 'plan' | 'brief'; label: string; icon: IconName; to: string };

// base: '/dev' on the dev pages, else ''. Dashboard names its tab: a bare /dashboard reopens the remembered one, which can be Plan
export const dockItems = (base: '' | '/dev'): DockItem[] => [
  { id: 'home', label: 'Home', icon: 'home', to: '/' },
  { id: 'dashboard', label: 'Dashboard', icon: 'overview', to: `${base}/dashboard?tab=overview` },
  { id: 'plan', label: 'Plan', icon: 'plan', to: `${base}/dashboard?tab=plan` },
  { id: 'brief', label: 'Brief', icon: 'brief', to: base ? '/dev/newsletter' : '/brief' },
];

// the current item. tab: the dashboard's open tab, read only on the dashboard
export const dockCurrent = (pathname: string, tab: DashTab): DockItem['id'] | '' => {
  const page = pageKey(pathname);
  if (/^(\/dev)?\/dashboard$/.test(page)) return tab === 'plan' ? 'plan' : 'dashboard';
  if (page === '/') return 'home';
  return page === '/brief' || page === '/dev/newsletter' ? 'brief' : '';
};

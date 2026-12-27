// Where the floating toolbar shows and what it offers. A signed-out visitor is only offered what works without an account. Pure.
import type { IconName } from '../../components/icons';
import { pageKey } from '../../lib/pages';

const PAGES = ['/dashboard', '/brief', '/savings'];
const DEV_PAGES = ['/dev/dashboard', '/dev/newsletter'];

export const toolbarOn = (pathname: string, dev: boolean): boolean => PAGES.includes(pageKey(pathname)) || (dev && DEV_PAGES.includes(pageKey(pathname)));

export type DockItem = { id: 'overview' | 'holdings' | 'plan' | 'brief' | 'savings'; label: string; icon: IconName; to: string };

// the phone pill. base: '/dev' on the dev pages, else ''
export const dockItems = (member: boolean, base: '' | '/dev'): DockItem[] => {
  const brief: DockItem = { id: 'brief', label: 'Brief', icon: 'brief', to: base ? '/dev/newsletter' : '/brief' };
  if (!member) return [brief, { id: 'savings', label: 'Savings', icon: 'savings', to: '/savings' }];
  const tab = (id: 'overview' | 'holdings' | 'plan', label: string): DockItem => ({ id, label, icon: id, to: `${base}/dashboard?tab=${id}` });
  return [tab('overview', 'Overview'), tab('holdings', 'Holdings'), tab('plan', 'Plan'), brief];
};

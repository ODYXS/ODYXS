// The two choices behind the dot on the Updates bubble. Held in memory for the visit, and kept by lib/prefs only while the visitor allows
// preference storage (UpdatesPage writes them with useRemember).
import { readPrefs, type Prefs } from '../../lib/prefs';
import { LATEST_BIG } from './updatesData';

type Choices = Pick<Prefs, 'updateAlerts' | 'updatesSeen'>;

let choices: Partial<Choices> | null = null;
export const updateChoices = (): Partial<Choices> => (choices ??= readPrefs());

// a dot only when asked for, and only for a big release newer than the last one seen on /updates
export const hasNewUpdate = ({ updateAlerts, updatesSeen }: Partial<Choices>, latest: string): boolean =>
  updateAlerts === true && Number(latest) > Number(updatesSeen ?? 0);
export const unreadUpdate = (): boolean => hasNewUpdate(updateChoices(), LATEST_BIG);

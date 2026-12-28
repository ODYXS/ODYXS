// The Daily Brief screen shell (/brief): one header row (title, and the slot where the Brief tab puts Refresh) plus the Brief,
// Earnings and Markets tabs. The panels come in as nodes, so the real page and the dev page share this frame and only the selected tab's content (and its
// fetch) is mounted.
import { createContext, useState } from 'react';
import type { ReactNode } from 'react';
import '../../theme/dashboard.css';
import '../../theme/newsletter.css';
import { Tabs } from './Tabs';

type TabId = 'brief' | 'earnings' | 'markets';

// undefined: no header (a view rendered on its own, controls stay inline). null: the header is not there yet.
export const HeaderSlot = createContext<HTMLElement | null | undefined>(undefined);

export const NewsletterView = ({ brief, earnings, markets }: { brief: ReactNode; earnings: ReactNode; markets: ReactNode }) => {
  const [tab, setTab] = useState<TabId>('brief');
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <div className="dash nl">
      <header className="nl-top">
        <h1 className="dash-h">Daily Brief</h1>
        <div ref={setSlot} className="nl-actions" />
      </header>
      <HeaderSlot.Provider value={slot}>
        <Tabs
          label="Daily Brief sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'brief', label: 'Brief', content: brief },
            { id: 'earnings', label: 'Earnings', content: earnings },
            { id: 'markets', label: 'Markets', content: markets },
          ]}
        />
      </HeaderSlot.Provider>
    </div>
  );
};

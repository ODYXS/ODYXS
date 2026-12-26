// The small "i" next to a figure or a chart title: a popover with the exact formula and the live figures behind it.
import type { ReactNode } from 'react';
import { Popover } from '../../components/Popover';

export const Trace = ({ title, children }: { title: string; children: ReactNode }) => (
  <Popover
    title={title}
    trigger={(props) => (
      <button type="button" className="po-help" aria-label={`How ${title.charAt(0).toLowerCase()}${title.slice(1)} is calculated`} {...props}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v7M12 6.5h.01" /></svg>
      </button>
    )}>
    <div className="trace">{children}</div>
  </Popover>
);

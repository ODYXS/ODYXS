// The Updates bubble of "/" (bottom left, Revision Hub's bell) and its dialog. Entries: updatesData.ts. One overlay at a time (dock/overlayStore).
import { useRef } from 'react';
import { Icon } from '../../components/icons';
import '../../theme/dashboard.css';
import { Dialog } from '../dashboard/Dialog';
import { closeOverlay, openOverlay, useOverlay } from '../dock/overlayStore';
import { UPDATES } from './updatesData';

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const Updates = () => {
  const open = useOverlay() === 'updates';
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className="bub at-l" aria-label="Updates" aria-haspopup="dialog" aria-expanded={open} onClick={() => openOverlay('updates')}>
        <Icon name="bell" />
        <span className="bub-tip" aria-hidden="true">Updates</span>
      </button>
      {open && (
        <Dialog titleId="updates-title" title="Updates" opener={button.current} onClose={closeOverlay}>
          <ol className="upd">
            {UPDATES.map((u) => <li key={u.date}><time dateTime={u.date}>{day(u.date)}</time><b>{u.title}</b><p>{u.text}</p></li>)}
          </ol>
        </Dialog>
      )}
    </>
  );
};

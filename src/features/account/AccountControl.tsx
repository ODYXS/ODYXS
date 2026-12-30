// The account button of the top bar. The sheet it opens is its own file (AccountSheet.tsx), fetched when the button is pointed at, focused or
// pressed.
import { useRef, useState } from 'react';
import { Icon } from '../../components/icons';
import { onDemand } from '../../lib/onDemand';
import { useAuth } from '../auth/useAuth';
import { Dialog } from '../dashboard/Dialog';
import { closeOverlay, openOverlay, useOverlay } from '../dock/overlayStore';
import type { AccountSheetProps, FollowUp } from './AccountSheet';

const NotLoaded = ({ open, opener }: AccountSheetProps) => (open ? (
  <Dialog titleId="acct-failed" title="Account" opener={opener} onClose={closeOverlay}>
    <p role="alert">This view could not be loaded. Check your connection, then reload the page.</p>
  </Dialog>
) : null);

const Sheet = onDemand<AccountSheetProps>(() => import('./AccountSheet').then((m) => m.AccountSheet), NotLoaded);
export const preloadAccountSheet = Sheet.preload;
const soon = () => void Sheet.preload().catch(() => {}); // a press tries again

export const AccountControl = () => {
  const { status, user } = useAuth();
  const open = useOverlay() === 'account';
  const [next, setNext] = useState<FollowUp>(null);
  const button = useRef<HTMLButtonElement>(null);
  const member = status === 'signed-in';
  const email = user?.email ?? '';

  return (
    <>
      <button ref={button} type="button" className="pill pill-ghost pill-compact acct-btn" aria-label={member ? 'Account' : undefined} aria-haspopup="dialog" aria-expanded={open} title={member && email ? `Signed in as ${email}` : undefined} onClick={() => openOverlay('account')} onPointerEnter={soon} onFocus={soon}>
        {member ? <span className="acct-av" aria-hidden="true">{(email[0] ?? '?').toUpperCase()}</span> : <Icon name="user" />}
        {!member && <span className="acct-t">Sign in<span className="sr"> and account</span></span>}
      </button>
      {(open || next) && <Sheet open={open} next={next} setNext={setNext} opener={button.current} />}
    </>
  );
};

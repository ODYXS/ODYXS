// The one Add position dialog behind usePositionDialog(), over any page. Signed out it offers the sign-in block instead.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { regionOfTicker } from '../../lib/portfolio';
import type { PositionInput } from '../../lib/portfolio';
import { ConnectedLogin } from '../auth/LoginBlock';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { Dialog } from './Dialog';
import { PositionDialog } from './PositionDialogs';
import { usePositionDialog, usePositionRequest } from './usePositionDialog';

export const PositionDialogHost = () => {
  const request = usePositionRequest();
  const { close } = usePositionDialog();
  const { signedIn, positions, extras } = usePortfolio();
  const { pathname } = useLocation();
  const [note, setNote] = useState(''); // polite announcement for screen readers
  useEffect(() => close, [pathname, close]); // another page: the form belongs to the one before

  const add = async (input: PositionInput) => {
    setNote('');
    const result = await positions.add(input);
    if (result.ok) setNote(`Added ${input.ticker.trim().toUpperCase()}`);
    return result;
  };

  const { ticker, region, kind, amount, opener = null } = request ?? {};
  return (
    <>
      <p className="sr" role="status">{note}</p>
      {request && !signedIn && (
        <Dialog titleId="pos-signin" title="Sign in to add a position" opener={opener} onClose={close}>
          <ConnectedLogin bare autoFocus as="h2" onDone={close} />
        </Dialog>
      )}
      {request && signedIn && (
        <PositionDialog prefill={ticker ? { ticker, region: region ?? regionOfTicker(ticker) ?? 'US', kind, amount } : undefined} opener={opener} extras={extras} onSubmit={add} onClose={close} />
      )}
    </>
  );
};

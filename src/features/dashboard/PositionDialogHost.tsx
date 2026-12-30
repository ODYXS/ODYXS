// The one Add position dialog behind usePositionDialog(), over any page. Signed out it offers the sign-in block instead. What it shows is its own
// file (PositionRequestDialog.tsx), fetched the first time it is opened.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { PositionInput } from '../../lib/portfolio';
import { onDemand } from '../../lib/onDemand';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { Dialog } from './Dialog';
import type { PositionRequestProps } from './PositionRequestDialog';
import { usePositionDialog, usePositionRequest } from './usePositionDialog';

const NotLoaded = ({ request, onClose }: PositionRequestProps) => (
  <Dialog titleId="pos-failed" title="Add position" opener={request.opener} onClose={onClose}>
    <p role="alert">This view could not be loaded. Check your connection, then reload the page.</p>
  </Dialog>
);

const RequestDialog = onDemand<PositionRequestProps>(() => import('./PositionRequestDialog').then((m) => m.PositionRequestDialog), NotLoaded);
export const preloadPositionDialog = RequestDialog.preload;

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

  return (
    <>
      <p className="sr" role="status">{note}</p>
      {request && <RequestDialog request={request} signedIn={signedIn} extras={extras} onSubmit={add} onClose={close} />}
    </>
  );
};

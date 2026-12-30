// What Add position shows (PositionDialogHost.tsx fetches this file): the form, or the sign-in block when signed out.
import type { ComponentProps } from 'react';
import { regionOfTicker } from '../../lib/portfolio';
import { ConnectedLogin } from '../auth/LoginBlock';
import { Dialog } from './Dialog';
import { PositionDialog } from './PositionDialogs';
import type { PositionRequest } from './usePositionDialog';

type FormProps = ComponentProps<typeof PositionDialog>;

export type PositionRequestProps = { request: PositionRequest; signedIn: boolean; extras: FormProps['extras']; onSubmit: FormProps['onSubmit']; onClose: () => void };

export const PositionRequestDialog = ({ request, signedIn, extras, onSubmit, onClose }: PositionRequestProps) => {
  const { ticker, region, kind, amount, opener = null } = request;
  return signedIn ? (
    <PositionDialog prefill={ticker ? { ticker, region: region ?? regionOfTicker(ticker) ?? 'US', kind, amount } : undefined} opener={opener} extras={extras} onSubmit={onSubmit} onClose={onClose} />
  ) : (
    <Dialog titleId="pos-signin" title="Sign in to add a position" opener={opener} onClose={onClose}>
      <ConnectedLogin bare autoFocus as="h2" onDone={onClose} />
    </Dialog>
  );
};

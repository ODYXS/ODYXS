// The owner's two controls, beside the brief: Post (paste, preview, publish through /api/brief) and Delete the latest one, with one result
// line. Visitors never get this. The owner flag comes from the sign-in (UI only: the database policy is the real guard).
import { useState } from 'react';
import type { MouseEvent } from 'react';
import { Pill } from '../../components/Pill';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import { GrokDeleteDialog, GrokPostDialog } from './GrokDialogs';
import type { GrokPayload } from './grokBrief';
import type { GrokBriefRow } from './grokData';
import { absoluteTime } from './newsletterMath';
import type { PublishResult } from './publishBrief';

type OwnerToolsProps = {
  latest?: GrokBriefRow;
  failed?: boolean;
  onPublish: (payload: GrokPayload) => Promise<PublishResult>;
  onDelete: (id: string) => Promise<MutationResult>;
};

type Open = { kind: 'post' | 'delete'; opener: HTMLElement };

export const OwnerTools = ({ latest, failed = false, onPublish, onDelete }: OwnerToolsProps) => {
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState('');
  const launch = (kind: Open['kind']) => (e: MouseEvent<HTMLElement>) => setOpen({ kind, opener: e.currentTarget });
  const close = () => setOpen(null);

  return (
    <div className="bf-owner">
      <Pill size="compact" onClick={launch('post')}>Post brief</Pill>
      {latest && <Pill variant="ghost" size="compact" onClick={launch('delete')}>Delete latest</Pill>}
      <p className="bf-result" role="status">{notice}</p>
      {failed && <p className="dash-err" role="alert">Could not load the posted briefs.</p>}

      {open?.kind === 'post' && <GrokPostDialog opener={open.opener} onPublish={onPublish} onClose={close} onDone={setNotice} />}
      {open?.kind === 'delete' && latest && (
        <GrokDeleteDialog opener={open.opener} posted={absoluteTime(latest.created_at)} onConfirm={() => onDelete(latest.id)} onClose={close}
          onDone={() => setNotice('Brief deleted. The page can take a minute or two to catch up.')} />
      )}
    </div>
  );
};

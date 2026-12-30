// The Updates bubble of "/" from 768px (bottom left, Revision Hub's bell): a link to /updates, with a dot when there is a big release to see.
// On phones the same link and dot are in Tools (features/dock).
import { Link } from 'react-router-dom';
import { Icon } from '../../components/icons';
import '../../theme/updates.css';
import { unreadUpdate } from './updatesStore';

export const Updates = () => {
  const fresh = unreadUpdate();
  return (
    <Link to="/updates" viewTransition className="bub at-l" aria-label={fresh ? 'Updates, new update' : 'Updates'}>
      <Icon name="bell" />
      {fresh && <span className="upd-dot" aria-hidden="true" />}
      <span className="bub-tip" aria-hidden="true">Updates</span>
    </Link>
  );
};

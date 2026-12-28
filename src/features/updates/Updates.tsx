// The Updates bubble of "/" (bottom left, Revision Hub's bell): a link to /updates, with a dot when there is a big release to see.
import { Link } from 'react-router-dom';
import { Icon } from '../../components/icons';
import '../../theme/updates.css';
import { LATEST_BIG } from './updatesData';
import { hasNewUpdate, updateChoices } from './updatesStore';

export const Updates = () => {
  const fresh = hasNewUpdate(updateChoices(), LATEST_BIG);
  return (
    <Link to="/updates" viewTransition className="bub at-l" aria-label={fresh ? 'Updates, new update' : 'Updates'}>
      <Icon name="bell" />
      {fresh && <span className="upd-dot" aria-hidden="true" />}
      <span className="bub-tip" aria-hidden="true">Updates</span>
    </Link>
  );
};

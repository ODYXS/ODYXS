// Overview tab: the one thing to do next, in a slim strip above the evolution chart, linking to the My Plan tab.
import { Link } from 'react-router-dom';
import { Icon } from '../../components/icons';
import '../../theme/plan.css';
import type { PlanModel } from './usePlanModel';

export const NextMoveCard = ({ model: { loading, status, text } }: { model: PlanModel }) => (
  <section className="glass-card lg dash-card pl-next" aria-labelledby="pl-next-title" aria-busy={loading}>
    <h2 id="pl-next-title" className="dash-k">Your next move</h2>
    {loading ? <i className="dash-bone" aria-hidden="true" /> : <p>{status === 'error' ? 'Your saved plan could not be loaded.' : text.next}</p>}
    <Link to="?tab=plan" className="pl-next-go">Open My Plan<Icon name="arrowRight" className="ic-sm" /></Link>
  </section>
);

// Watchlist tab: one line that says the Buy Next queue is not empty, and leads to it in My Plan.
import { Link } from 'react-router-dom';
import { Icon } from '../../components/icons';
import '../../theme/buynext.css';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { queueLine } from './buyNextView';

export const BuyNextLine = () => {
  const { items } = usePortfolio().buyNext;
  if (items.length === 0) return null;
  return (
    <p className="glass-card lg dash-card bn-line">
      <span>{queueLine(items.map((i) => i.ticker))}</span>
      <Link to="?tab=plan" className="pl-next-go">Open<span className="sr"> Buy Next in My Plan</span><Icon name="arrowRight" className="ic-sm" /></Link>
    </p>
  );
};

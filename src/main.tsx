// App entry: loads the design kit CSS, then the site layers (tokens, buttons, shell) so they win, starts the installed-app parts and mounts React.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './kit/design.css';
import './theme/site.css';
import './theme/buttons.css';
import './theme/shell.css';
import './theme/popover.css';
import './theme/pwa.css';
// Every stylesheet of the pages and dialogs that load on demand is listed here too: one stylesheet, in one order, whichever file is fetched first
// (rules of equal weight depend on it). The stock and market sheets keep theirs.
import './theme/focus.css';
import './features/auth/auth.css';
import './components/charts/lineChart.css';
import './theme/dashboard.css';
import './theme/liquid.css';
import './theme/buynext.css';
import './theme/watchlist.css';
import './theme/overview.css';
import './components/animatedNumber.css';
import './components/Select.css';
import './theme/quickactions.css';
import './theme/plan.css';
import './theme/evolution.css';
import './theme/charts.css';
import './theme/io.css';
import './theme/screenshot.css';
import './theme/risk.css';
import './components/charts/sparkline.css';
import './theme/dock.css';
import './theme/discover.css';
import './theme/legal.css';
import './theme/newsletter.css';
import './theme/cookies.css';
import './theme/earnings.css';
import './theme/markets.css';
import './theme/search.css';
import './theme/updates.css';
import './theme/footer.css';
import './theme/account.css';
import './theme/transitions.css';
import { App, warm } from './app/App';
import { startPwa } from './app/pwa';

startPwa();
addEventListener('load', warm);

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

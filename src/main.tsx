// App entry: loads the design kit CSS, then the site layers (tokens, buttons, shell) so they win, starts the installed-app parts and mounts React.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './kit/design.css';
import './theme/site.css';
import './theme/buttons.css';
import './theme/shell.css';
import './theme/popover.css';
import './theme/pwa.css';
import { App } from './app/App';
import { startPwa } from './app/pwa';

startPwa();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

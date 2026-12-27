// Site footer: one compact glass pill centred on the page, level with the floating toolbar's two sides. Phones: two centred rows.
// "Cookies" reopens the consent panel. Hosting, copyright and the disclaimer live on /legal. Styles: theme/footer.css.
import { Link } from 'react-router-dom';
import { openConsentPreferences } from '../features/cookies/consentStore';
import '../theme/footer.css';
import { Logo } from './Logo';

export const Footer = () => (
  <footer className="foot">
    <div className="foot-in lg">
      <Link className="foot-brand" to="/" viewTransition aria-label="ODYXS, home"><Logo />ODYXS</Link>
      <nav className="foot-links" aria-label="Legal">
        <Link to="/legal" viewTransition>Legal</Link>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={openConsentPreferences}>Cookies</button>
      </nav>
    </div>
  </footer>
);

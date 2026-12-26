// Site footer, full-bleed on the page's bottom edge. Phones: two centred rows (brand line, then the Legal and Cookies pills). Wider: one calm line.
// "Cookies" reopens the consent panel. Hosting, copyright and the full disclaimer live on /legal. Styles: theme/footer.css.
import { Link } from 'react-router-dom';
import { openConsentPreferences } from '../features/cookies/consentStore';
import '../theme/footer.css';

export const Footer = () => (
  <footer className="foot">
    <div className="foot-in">
      <p className="foot-brand"><Link to="/" viewTransition aria-label="ODYXS, home">ODYXS</Link> · Informational only</p>
      <nav className="foot-links" aria-label="Legal">
        <Link to="/legal" viewTransition aria-label="Legal notice" className="foot-pill">Legal</Link>
        <button type="button" className="foot-pill" onClick={openConsentPreferences}>Cookies</button>
      </nav>
    </div>
  </footer>
);

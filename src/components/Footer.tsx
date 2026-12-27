// Site footer, Revision Hub's (.rh-foot): three glass pills over the glass copyright pill, the block as tall as a corner bubble and on its line
// at the bottom of the page. "Cookies" reopens the consent panel. Hosting and the disclaimer live on /legal. Styles: theme/footer.css.
import { Link } from 'react-router-dom';
import { openConsentPreferences } from '../features/cookies/consentStore';
import '../theme/footer.css';
import { Icon } from './icons';
import { Logo } from './Logo';

// the pill is 26px high; this invisible layer makes the target 36px
const Hit = () => <span className="foot-hit" aria-hidden="true" />;

export const Footer = () => (
  <footer className="foot">
    <div className="foot-in">
      <nav className="foot-links" aria-label="Site">
        <Link className="pill lg" to="/" viewTransition aria-label="ODYXS, home"><Logo /><span>ODYXS</span><Hit /></Link>
        <Link className="pill lg" to="/legal" viewTransition><Icon name="doc" /><span>Legal</span><Hit /></Link>
        <button type="button" className="pill lg" onClick={openConsentPreferences}><Icon name="cookie" /><span>Cookies</span><Hit /></button>
      </nav>
      <p className="foot-copy lg">© {new Date().getFullYear()} Zadig Colin. All rights reserved.</p>
    </div>
  </footer>
);

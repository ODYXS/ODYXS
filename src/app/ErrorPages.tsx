// The branded 404 and the error screen (the router's errorElement, so its developer screen never shows). Both are one glass card.
import { GlassCard } from '../components/GlassCard';
import { Pill } from '../components/Pill';

export const NotFound = () => (
  <div className="page">
    <GlassCard eyebrow="404" display={<><b>Page</b> <span className="lite">not <em>found.</em></span></>} lede="This address does not lead anywhere on ODYXS. Check the link, or start again from one of these.">
      <div className="err-actions">
        <Pill to="/" variant="primary">Go to Discover</Pill>
        <Pill to="/dashboard">Open the dashboard</Pill>
      </div>
    </GlassCard>
  </div>
);

export const PageError = () => (
  <div className="page">
    <GlassCard eyebrow="Error" display={<><b>Something</b> <span className="lite">went <em>wrong.</em></span></>} lede="This page could not be shown. Reload it, or go back to the start.">
      <div className="err-actions">
        <Pill irid onClick={() => location.reload()}>Reload</Pill>
        <Pill to="/">Go to Discover</Pill>
      </div>
    </GlassCard>
  </div>
);

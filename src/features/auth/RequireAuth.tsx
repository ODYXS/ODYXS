// Guard for private pages: shows a skeleton, a "not configured" card, the sign-in block beside a sample preview, or the page. Never redirects, so no loops.
// The dashboard is the only private page, so the preview is a sample portfolio.
import type { ReactNode } from 'react';
import { GlassCard } from '../../components/GlassCard';
import { readHandoff } from '../plan/planForm';
import { authView } from './authView';
import { ConnectedLogin } from './LoginBlock';
import { SamplePreview } from './SamplePreview';
import { useAuth } from './useAuth';

const Card = ({ bold, light, lede }: { bold: string; light: string; lede: string }) => (
  <div className="page">
    <GlassCard eyebrow="Your space" display={<><b>{bold}</b> <span className="lite">{light}</span></>} lede={lede} />
  </div>
);

export const RequireAuth = ({ children }: { children: ReactNode }) => {
  const { status } = useAuth();
  switch (authView(status)) {
    case 'skeleton':
      return <div className="page"><section className="glass-card lg" role="status" aria-busy="true" aria-label="Loading" style={{ minHeight: 220 }} /></div>;
    case 'unconfigured':
      return <Card bold="Sign-in" light="not configured yet" lede="Accounts are not set up on this site yet. Check back soon." />;
    case 'sign-in':
      return (
        <div className="gate">
          {readHandoff() && <p className="dash-note gate-wide" role="status">Your calculator figures are kept in this browser. Sign in to check them in My Plan and save.</p>}
          <ConnectedLogin />
          <SamplePreview />
        </div>
      );
    case 'content':
      return <>{children}</>;
  }
};

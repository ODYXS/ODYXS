// Dev-only /dev/dashboard: the real DashboardView over the in-memory portfolio (portfolio/DevPortfolioProvider), with a scenario picker.
// ?nomigration (or ?nomigration=8) shows the page as before the migrations have run. Tree-shaken from production.
import { useState } from 'react';
import { Select } from '../../components/Select';
import { Toolbar } from '../dock/Toolbar';
import { DevPortfolioProvider } from '../portfolio/DevPortfolioProvider';
import { DashboardView } from './DashboardView';

const SCENARIO_OPTIONS = [
  { value: 'seed', label: 'Default' },
  { value: 'filled', label: 'Everything filled' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'one80', label: 'One at 80%' },
  { value: 'oneRegion', label: 'One region' },
  { value: 'highVol', label: 'High volatility' },
  { value: 'single', label: 'Single position' },
  { value: 'lots', label: 'Several lots' },
  { value: 'empty', label: 'Empty' },
];

export const DevDashboardPage = () => {
  const [scenario, setScenario] = useState('seed');
  return (
    <DevPortfolioProvider scenario={scenario}>
      <div className="dash">
        <section className="glass-card lg dash-card" aria-label="Dev scenarios">
          <p className="dash-k">Dev scenario for the risk check (in memory, nothing is saved)</p>
          <Select label="Scenario" value={scenario} options={SCENARIO_OPTIONS} onValueChange={setScenario} />
        </section>
      </div>
      <DashboardView />
      <Toolbar member />
    </DevPortfolioProvider>
  );
};

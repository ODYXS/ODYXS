// "Export" in the Positions card: CSV or JSON, made in this browser. With amounts hidden it asks once first, as the file holds the real ones.
import { useState } from 'react';
import { Pill } from '../../components/Pill';
import type { Position } from '../../lib/portfolio';
import { localToday } from '../dashboard/dashboardMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import '../../theme/io.css';
import { toCsv, toJson } from './csvMath';
import { requestExport } from './ioMath';

type Format = 'csv' | 'json';

// the BOM makes spreadsheets read accents in notes; parseImport drops it again
const save = (format: Format, positions: Position[]) => {
  const blob = format === 'csv' ? new Blob(['\uFEFF', toCsv(positions)], { type: 'text/csv;charset=utf-8' }) : new Blob([toJson(positions)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `odyxs-positions-${localToday()}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const ExportControl = ({ positions }: { positions: Position[] }) => {
  const { hidden } = useCurrency();
  const [asking, setAsking] = useState<{ format: Format; opener: HTMLElement } | null>(null);
  const none = positions.length === 0;
  return (
    <div className="io-export" role="group" aria-label="Export positions">
      <span aria-hidden="true">Export</span>
      {(['csv', 'json'] as const).map((format) => (
        <Pill key={format} variant="ghost" size="compact" disabled={none} aria-label={`Export ${format.toUpperCase()}`}
          onClick={(e) => { const opener = e.currentTarget as HTMLElement; requestExport(hidden, () => setAsking({ format, opener }), () => save(format, positions)); }}>
          {format.toUpperCase()}
        </Pill>
      ))}
      {asking && (
        <Dialog titleId="io-export-title" title="Export your real amounts?" opener={asking.opener} onClose={() => setAsking(null)}>
          <p>Amounts are hidden on screen, but the file holds your real quantities and prices.</p>
          <div className="dash-actions">
            <Pill data-autofocus onClick={() => setAsking(null)}>Cancel</Pill>
            <Pill variant="primary" onClick={() => { save(asking.format, positions); setAsking(null); }}>Export</Pill>
          </div>
        </Dialog>
      )}
    </div>
  );
};

// Export of the positions as CSV or JSON, made in this browser, for the account sheet. With amounts hidden it asks once first (ExportConfirm),
// as the file holds the real ones.
import { Pill } from '../../components/Pill';
import type { Position } from '../../lib/portfolio';
import { localToday } from '../dashboard/dashboardMath';
import { Dialog } from '../dashboard/Dialog';
import '../../theme/io.css';
import { toCsv, toJson } from './csvMath';

export type ExportFormat = 'csv' | 'json';

// the BOM makes spreadsheets read accents in notes; parseImport drops it again
export const saveExport = (format: ExportFormat, positions: Position[]) => {
  const blob = format === 'csv' ? new Blob(['\uFEFF', toCsv(positions)], { type: 'text/csv;charset=utf-8' }) : new Blob([toJson(positions)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `odyxs-positions-${localToday()}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const ExportConfirm = ({ format, positions, opener, onClose }: { format: ExportFormat; positions: Position[]; opener: HTMLElement | null; onClose: () => void }) => (
  <Dialog titleId="io-export-title" title="Export your real amounts?" opener={opener} onClose={onClose}>
    <p>Amounts are hidden on screen, but the file holds your real quantities and prices.</p>
    <div className="dash-actions">
      <Pill data-autofocus onClick={onClose}>Cancel</Pill>
      <Pill variant="primary" onClick={() => { saveExport(format, positions); onClose(); }}>Export</Pill>
    </div>
  </Dialog>
);

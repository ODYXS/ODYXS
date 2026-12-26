// The signed-in user's portfolio_positions. add / update validate with validatePosition before any request.
// `extras` says whether migration 0007 has run (the fees and asset_type columns): false or null means nothing may send them.
// `extras8` is the same for migration 0008 (the note): without it a note is left out here, whatever the form sent.
// Used once, by PortfolioProvider: read the positions with usePortfolio().
import { useCallback } from 'react';
import { validatePosition } from '../../../lib/portfolio';
import type { AssetType, Position, PositionInput } from '../../../lib/portfolio';
import { useColumns } from './useColumns';
import { useOwnedRows } from './useOwnedRows';

const COLUMNS_7 = { portfolio_positions: 'fees,asset_type' };

export const sendable = (input: PositionInput, extras8: boolean | null): PositionInput => {
  if (extras8 === true) return input;
  const { note: _note, ...rest } = input;
  return rest;
};

export const usePositions = (extras8: boolean | null, round = 0) => {
  const rows = useOwnedRows<Position, PositionInput>('portfolio_positions', validatePosition, round);
  const extras = useColumns(COLUMNS_7);

  const { add: insert, update: change, updateWhere } = rows;
  const add = useCallback((input: PositionInput) => insert(sendable(input, extras8)), [insert, extras8]);
  const update = useCallback((id: string, input: PositionInput) => change(id, sendable(input, extras8)), [change, extras8]);
  const setAssetType = useCallback((ticker: string, type: AssetType) => updateWhere('ticker', ticker, { asset_type: type }), [updateWhere]);

  return { ...rows, add, update, extras, setAssetType };
};

// What the issuers publish about a few common funds: yearly cost, size, ten largest holdings, sectors. No keyless service gives these, so they
// are copied by hand and age: each figure keeps the issuer's date, or `read`, the day it was copied. A fund that is not listed has no facts.
// Everything below was read on 2026-12-28 at the addresses written next to it. To refresh: read them again and replace figures AND dates together.
import type { FundFacts } from '../../src/lib/apiTypes';

const READ = '2026-12-28';
const VANGUARD = 'https://investor.vanguard.com/investment-products/etfs/profile';
const AMUNDI = 'https://www.amundietf.fr/fr/particuliers/produits/equity';

export const FUNDS: Record<string, FundFacts> = {
  VOO: {
    name: 'Vanguard S&P 500 ETF', issuer: 'Vanguard', page: `${VANGUARD}/voo`, read: READ,
    ter: { pct: 0.03, asOf: '2026-04-28' }, // investor.vanguard.com/vmf/api/VOO/profile
    assets: { value: 1.1e12, currency: 'USD', asOf: '2026-11-30' }, // .../VOO/characteristic, this share class, rounded by Vanguard
    // .../VOO/portfolio-holding/stock
    holdings: { asOf: '2026-11-30', rows: [['Apple', 8.15], ['NVIDIA', 5.83], ['Microsoft', 5.71], ['Amazon', 4.01], ['Alphabet A', 2.74], ['Broadcom', 2.43], ['Meta Platforms', 2.2], ['Alphabet C', 2.19], ['Tesla', 1.84], ['Eli Lilly', 1.76]] },
    // .../VOO/diversification
    sectors: { asOf: '2026-11-30', rows: [['Information Technology', 34.9], ['Financials', 12.6], ['Health Care', 10.5], ['Consumer Discretionary', 9.8], ['Communication Services', 9.2], ['Industrials', 8.4], ['Consumer Staples', 5.2], ['Energy', 3.6], ['Utilities', 2.1], ['Real Estate', 1.9], ['Materials', 1.8]] },
  },
  VT: {
    name: 'Vanguard Total World Stock ETF', issuer: 'Vanguard', page: `${VANGUARD}/vt`, read: READ,
    ter: { pct: 0.06, asOf: '2026-02-27' }, // investor.vanguard.com/vmf/api/VT/profile
    assets: { value: 82.6e9, currency: 'USD', asOf: '2026-11-30' }, // .../VT/characteristic, this share class
    // .../VT/portfolio-holding/stock
    holdings: { asOf: '2026-11-30', rows: [['Apple', 4.53], ['Microsoft', 3.21], ['NVIDIA', 3.15], ['Amazon', 2.22], ['Alphabet A', 1.56], ['Taiwan Semiconductor', 1.5], ['Broadcom', 1.34], ['Meta Platforms', 1.23], ['Alphabet C', 1.2], ['Tesla', 1.07]] },
    sectors: null, // .../VT/diversification answers with an empty sector list
  },
  SPY: {
    // everything: the page below
    name: 'State Street SPDR S&P 500 ETF Trust', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy', read: READ,
    ter: { pct: 0.0945 },
    assets: { value: 782_807_320_000, currency: 'USD', asOf: '2026-12-23' },
    holdings: { asOf: '2026-12-23', rows: [['Apple', 7.83], ['Microsoft', 5.38], ['NVIDIA', 5.34], ['Amazon', 4.23], ['Broadcom', 3], ['Alphabet A', 2.68], ['Meta Platforms', 2.54], ['Alphabet C', 2.15], ['Tesla', 1.75], ['Berkshire Hathaway B', 1.7]] },
    sectors: { asOf: '2026-12-24', rows: [['Information Technology', 35.23], ['Financials', 12.3], ['Health Care', 10.27], ['Consumer Discretionary', 9.75], ['Communication Services', 9.61], ['Industrials', 8.4], ['Consumer Staples', 5.1], ['Energy', 3.6], ['Utilities', 2.14], ['Real Estate', 1.93], ['Materials', 1.67]] },
  },
  IVV: {
    // everything but the holdings: the page below
    name: 'iShares Core S&P 500 ETF', issuer: 'iShares', page: 'https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf', read: READ,
    ter: { pct: 0.03 },
    assets: { value: 876_528_000_000, currency: 'USD', asOf: '2026-12-24' },
    // the page's own data: blackrock.com/varnish-api/blk-one01-product-data/product-data/api/v2/get-product-data (portfolioId 239726, component holdings)
    holdings: { asOf: '2026-12-24', rows: [['Apple', 7.83], ['Microsoft', 5.4], ['NVIDIA', 5.33], ['Amazon', 4.21], ['Broadcom', 2.97], ['Alphabet A', 2.69], ['Meta Platforms', 2.54], ['Alphabet C', 2.16], ['Tesla', 1.73], ['Berkshire Hathaway B', 1.69]] },
    sectors: { asOf: '2026-12-24', rows: [['Information Technology', 35.18], ['Financials', 12.28], ['Health Care', 10.26], ['Consumer Discretionary', 9.74], ['Communication Services', 9.6], ['Industrials', 8.38], ['Consumer Staples', 5.09], ['Energy', 3.59], ['Utilities', 2.14], ['Real Estate', 1.93], ['Materials', 1.67], ['Cash and derivatives', 0.15]] },
  },
  QQQ: {
    name: 'Invesco QQQ', issuer: 'Invesco', page: 'https://www.invesco.com/qqq-etf/en/about.html', read: READ,
    ter: { pct: 0.18 }, // dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/QQQ?variationType=fundDetails
    assets: { value: 478_445_816_372, currency: 'USD', asOf: '2026-12-24' }, // same
    // .../QQQ/holdings/fund
    holdings: { asOf: '2026-12-24', rows: [['Apple', 7.53], ['Microsoft', 5.2], ['NVIDIA', 5.12], ['Amazon', 4.45], ['Broadcom', 4.27], ['Meta Platforms', 3.66], ['Space Exploration Technologies', 3.54], ['Tesla', 3.49], ['Micron Technology', 3.46], ['Advanced Micro Devices', 3.45]] },
    // .../QQQ/weightedHoldings/fund?breakdown=sector
    sectors: { asOf: '2026-11-30', rows: [['Technology', 61.72], ['Consumer Discretionary', 18.31], ['Telecommunications', 6.13], ['Health Care', 5.16], ['Industrials', 3.42], ['Consumer Staples', 2.17], ['Basic Materials', 1.44], ['Utilities', 1.19], ['Energy', 0.47]] },
  },
  'EUNL.DE': {
    // cost and size: the page below (Gesamtkostenquote, Fondsvermögen of all share classes)
    name: 'iShares Core MSCI World UCITS ETF', issuer: 'iShares', page: 'https://www.ishares.com/de/privatanleger/de/produkte/251882/ishares-msci-world-ucits-etf-acc-fund', read: READ,
    ter: { pct: 0.2 },
    assets: { value: 146_790_543_501, currency: 'USD', asOf: '2026-12-24' },
    // the page's own data: blackrock.com/varnish-api/uk-retail01-product-data/product-data/api/v2/get-product-data (portfolioId 251882, component holdings)
    holdings: { asOf: '2026-12-24', rows: [['Apple', 5.76], ['Microsoft', 3.76], ['NVIDIA', 3.71], ['Amazon', 3.04], ['Broadcom', 2.06], ['Alphabet A', 1.96], ['Meta Platforms', 1.86], ['Alphabet C', 1.55], ['Tesla', 1.29], ['Eli Lilly', 1.23]] },
    sectors: { asOf: '2026-12-24', rows: [['Information Technology', 28.21], ['Financials', 15.95], ['Industrials', 11.02], ['Health Care', 10.33], ['Consumer Discretionary', 9.24], ['Communication Services', 8.11], ['Consumer Staples', 5.44], ['Energy', 4.13], ['Materials', 3.08], ['Utilities', 2.6], ['Real Estate', 1.61], ['Cash and derivatives', 0.26]] },
  },
  // The four Amundi funds: www.amundietf.fr/mapi/ProductAPI/getProductsData by ISIN (TER, FUND_AUM, INDEX_TOP10, INDEX_SECTORS). It dates the
  // weights (INDEX_BREAKDOWNS_AS_OF_DATE) but not the size.
  'CW8.PA': {
    name: 'Amundi MSCI World Swap UCITS ETF EUR Acc', issuer: 'Amundi', page: `${AMUNDI}/amundi-msci-world-swap-ucits-etf-eur-acc/lu1681043599`, read: READ, ofIndex: true,
    ter: { pct: 0.38 }, assets: { value: 7_670_943_565, currency: 'EUR' },
    holdings: { asOf: '2026-12-23', rows: [['Apple', 5.76], ['Microsoft', 3.74], ['NVIDIA', 3.72], ['Amazon', 3.06], ['Broadcom', 2.09], ['Alphabet A', 1.96], ['Meta Platforms', 1.86], ['Alphabet C', 1.55], ['Tesla', 1.3], ['Eli Lilly', 1.23]] },
    sectors: { asOf: '2026-12-23', rows: [['Information Technology', 28.34], ['Financials', 15.95], ['Industrials', 11.07], ['Health Care', 10.34], ['Consumer Discretionary', 9.26], ['Communication Services', 8.09], ['Consumer Staples', 5.47], ['Energy', 4.15], ['Materials', 3.1], ['Other', 4.25]] },
  },
  'PSP5.PA': {
    name: 'Amundi PEA S&P 500 UCITS ETF Acc', issuer: 'Amundi', page: `${AMUNDI}/amundi-pea-sp-500-ucits-etf-acc/fr0011871128`, read: READ, ofIndex: true,
    ter: { pct: 0.12 }, assets: { value: 1_645_217_276, currency: 'EUR' },
    holdings: { asOf: '2026-12-23', rows: [['Apple', 7.83], ['Microsoft', 5.38], ['NVIDIA', 5.34], ['Amazon', 4.23], ['Broadcom', 3], ['Alphabet A', 2.68], ['Meta Platforms', 2.54], ['Alphabet C', 2.16], ['Tesla', 1.75], ['Berkshire Hathaway B', 1.7]] },
    sectors: { asOf: '2026-12-23', rows: [['Information Technology', 35.32], ['Financials', 12.27], ['Health Care', 10.22], ['Consumer Discretionary', 9.78], ['Communication Services', 9.57], ['Industrials', 8.41], ['Consumer Staples', 5.1], ['Energy', 3.6], ['Utilities', 2.14], ['Other', 3.6]] },
  },
  'PUST.PA': {
    name: 'Amundi PEA Nasdaq-100 UCITS ETF Acc', issuer: 'Amundi', page: `${AMUNDI}/amundi-pea-nasdaq100-ucits-etf-acc/fr0011871110`, read: READ, ofIndex: true,
    ter: { pct: 0.3 }, assets: { value: 1_617_047_171, currency: 'EUR' },
    holdings: { asOf: '2026-12-23', rows: [['Apple', 7.51], ['Microsoft', 5.16], ['NVIDIA', 5.12], ['Amazon', 4.46], ['Broadcom', 4.3], ['Meta Platforms', 3.65], ['Space Exploration Technologies', 3.55], ['Micron Technology', 3.53], ['Advanced Micro Devices', 3.52], ['Tesla', 3.51]] },
    sectors: { asOf: '2026-12-23', rows: [['Information Technology', 54.53], ['Communication Services', 15.37], ['Consumer Discretionary', 11.95], ['Consumer Staples', 7.29], ['Health Care', 4.71], ['Industrials', 3.37], ['Utilities', 1.15], ['Materials', 1.01], ['Energy', 0.42], ['Other', 0.2]] },
  },
  'CAC.PA': {
    name: 'Amundi CAC 40 UCITS ETF Dist', issuer: 'Amundi', page: `${AMUNDI}/amundi-cac-40-ucits-etf-dist/fr0007052782`, read: READ, ofIndex: true,
    ter: { pct: 0.25 }, assets: { value: 4_314_168_352, currency: 'EUR' },
    holdings: { asOf: '2026-12-23', rows: [['TotalEnergies', 8.75], ['Schneider Electric', 7.36], ['Airbus', 6.74], ['Air Liquide', 6.36], ['Sanofi', 6.23], ["L'Oréal", 5.86], ['Safran', 5.56], ['BNP Paribas', 5.38], ['LVMH', 4.96], ['AXA', 4.65]] },
    sectors: { asOf: '2026-12-23', rows: [['Industrials', 29.72], ['Financials', 14.07], ['Consumer Discretionary', 9.87], ['Health Care', 9.59], ['Consumer Staples', 9.41], ['Energy', 8.75], ['Materials', 7.67], ['Utilities', 3.88], ['Information Technology', 3.35], ['Other', 3.7]] },
  },
  'ESE.PA': {
    // cost and size, holdings and sectors of the benchmark: the November factsheet, docfinder.bnpparibas-am.com/api/files/82f289ca-02b1-440c-bd34-f89cacbaa2eb/512
    name: 'BNP Paribas Easy S&P 500 UCITS ETF EUR C', issuer: 'BNP Paribas AM', page: 'https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-sp-500-ucits-etf-eur-c-fr0011550185/', read: READ, ofIndex: true,
    ter: { pct: 0.14, asOf: '2025-12-31' },
    assets: { value: 9_148_230_000, currency: 'EUR', asOf: '2026-11-30' },
    holdings: { asOf: '2026-11-30', rows: [['Apple', 8.16], ['NVIDIA', 5.83], ['Microsoft', 5.72], ['Amazon', 4.01], ['Alphabet A', 2.74], ['Broadcom', 2.44], ['Meta Platforms', 2.21], ['Alphabet C', 2.19], ['Tesla', 1.84], ['Eli Lilly', 1.76]] },
    sectors: { asOf: '2026-11-30', rows: [['Information Technology', 34.95], ['Financials', 12.62], ['Health Care', 10.47], ['Consumer Discretionary', 9.79], ['Communication Services', 9.21], ['Industrials', 8.37], ['Consumer Staples', 5.24], ['Energy', 3.56], ['Utilities', 2.15], ['Materials', 1.77], ['Other', 1.87], ['Cash', 0.01]] },
  },
  // The eleven Select Sector SPDR funds behind the sector rows of the Markets tab: each one's own page. pe: price/earnings on next year's forecast (FY1).
  XLK: {
    name: 'State Street Technology Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-technology-select-sector-spdr-etf-xlk', read: READ,
    ter: { pct: 0.08 }, assets: { value: 115_197_700_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 18.95, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Apple', 16.36], ['Microsoft', 11.29], ['NVIDIA', 11.13], ['Broadcom', 6.19], ['Advanced Micro Devices', 4.73], ['Micron Technology', 4.43], ['Cisco Systems', 3.38], ['Palantir', 3.1], ['Palo Alto Networks', 2.65], ['Intel', 1.84]] },
    sectors: { asOf: '2026-12-24', rows: [['Information Technology', 100]] },
  },
  XLF: {
    name: 'State Street Financial Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-financial-select-sector-spdr-etf-xlf', read: READ,
    ter: { pct: 0.08 }, assets: { value: 49_450_820_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 15.53, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Berkshire Hathaway B', 13.78], ['JPMorgan Chase', 10.49], ['Visa', 9.78], ['Mastercard', 6.99], ['Bank of America', 3.86], ['Wells Fargo', 3.04], ['Goldman Sachs', 3], ['Morgan Stanley', 2.54], ['Citigroup', 2.36], ['BlackRock', 2.08]] },
    sectors: { asOf: '2026-12-24', rows: [['Financials', 100]] },
  },
  XLV: {
    name: 'State Street Health Care Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-health-care-select-sector-spdr-etf-xlv', read: READ,
    ter: { pct: 0.08 }, assets: { value: 47_375_830_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 21.58, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Eli Lilly', 16.37], ['Johnson & Johnson', 9.41], ['AbbVie', 7.84], ['Merck', 5.19], ['UnitedHealth', 4.76], ['Thermo Fisher Scientific', 4.09], ['Amgen', 3.91], ['Gilead Sciences', 3.07], ['Abbott Laboratories', 2.84], ['Pfizer', 2.31]] },
    sectors: { asOf: '2026-12-24', rows: [['Health Care', 100]] },
  },
  XLE: {
    name: 'State Street Energy Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-energy-select-sector-spdr-etf-xle', read: READ,
    ter: { pct: 0.08 }, assets: { value: 38_776_940_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 11.01, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['ExxonMobil', 22.62], ['Chevron', 17.82], ['ConocoPhillips', 6.96], ['Valero Energy', 4.75], ['Williams', 4.6], ['Phillips 66', 4.57], ['Marathon Petroleum', 4.52], ['EOG Resources', 3.79], ['SLB', 3.44], ['Targa Resources', 3.36]] },
    sectors: { asOf: '2026-12-24', rows: [['Energy', 100]] },
  },
  XLY: {
    name: 'State Street Consumer Discretionary Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-consumer-discretionary-select-sector-spdr-etf-xly', read: READ,
    ter: { pct: 0.08 }, assets: { value: 23_389_890_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 23.88, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Amazon', 23.92], ['Tesla', 18.03], ['Home Depot', 5.39], ["McDonald's", 4.47], ['TJX', 3.88], ["Lowe's", 3.11], ['Starbucks', 3.07], ['Booking Holdings', 2.88], ['Marriott', 2.15], ['Hilton', 2.01]] },
    sectors: { asOf: '2026-12-24', rows: [['Consumer Discretionary', 100]] },
  },
  XLI: {
    name: 'State Street Industrial Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-industrial-select-sector-spdr-etf-xli', read: READ,
    ter: { pct: 0.08 }, assets: { value: 30_407_950_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 24.32, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['GE Aerospace', 6.91], ['RTX', 5.3], ['Caterpillar', 5.01], ['GE Vernova', 4], ['Union Pacific', 3.2], ['Deere', 2.99], ['Eaton', 2.42], ['Boeing', 2.39], ['Lockheed Martin', 2.36], ['Uber', 2.34]] },
    sectors: { asOf: '2026-12-24', rows: [['Industrials', 100]] },
  },
  XLP: {
    name: 'State Street Consumer Staples Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-consumer-staples-select-sector-spdr-etf-xlp', read: READ,
    ter: { pct: 0.08 }, assets: { value: 15_581_620_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 21.1, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Walmart', 11.01], ['Costco', 9.26], ['Procter & Gamble', 8.13], ['Coca-Cola', 7.24], ['Philip Morris', 5.71], ['PepsiCo', 4.75], ['Altria', 4.44], ['Colgate-Palmolive', 4.41], ['Mondelez', 4.39], ['Target', 4.13]] },
    sectors: { asOf: '2026-12-24', rows: [['Consumer Staples', 100]] },
  },
  XLU: {
    name: 'State Street Utilities Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-utilities-select-sector-spdr-etf-xlu', read: READ,
    ter: { pct: 0.08 }, assets: { value: 23_154_880_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 18.37, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['NextEra Energy', 12.79], ['Southern Company', 7.98], ['Duke Energy', 7.31], ['Constellation Energy', 6.66], ['American Electric Power', 5.01], ['Dominion Energy', 4.28], ['Sempra', 3.77], ['Xcel Energy', 3.71], ['Entergy', 3.7], ['Vistra', 3.45]] },
    sectors: { asOf: '2026-12-24', rows: [['Utilities', 100]] },
  },
  XLRE: {
    name: 'State Street Real Estate Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-real-estate-select-sector-spdr-etf-xlre', read: READ,
    ter: { pct: 0.08 }, assets: { value: 8_844_090_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 35.88, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Welltower', 13.5], ['Prologis', 8.72], ['Equinix', 7.33], ['American Tower', 6.54], ['Simon Property', 4.97], ['Vivmark Residential', 4.57], ['Ventas', 4.57], ['Digital Realty', 4.46], ['Realty Income', 4.4], ['Public Storage', 4.24]] },
    sectors: { asOf: '2026-12-24', rows: [['Real Estate', 100]] },
  },
  XLB: {
    name: 'State Street Materials Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-materials-select-sector-spdr-etf-xlb', read: READ,
    ter: { pct: 0.08 }, assets: { value: 7_752_840_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 16.58, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Linde', 13.79], ['Newmont', 6.68], ['Nucor', 4.82], ['Martin Marietta', 4.75], ['Sherwin-Williams', 4.65], ['Ecolab', 4.61], ['Steel Dynamics', 4.6], ['Vulcan Materials', 4.58], ['Air Products', 4.46], ['PPG Industries', 4.42]] },
    sectors: { asOf: '2026-12-24', rows: [['Materials', 100]] },
  },
  XLC: {
    name: 'State Street Communication Services Select Sector SPDR ETF', issuer: 'State Street', page: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-communication-services-select-sector-spdr-etf-xlc', read: READ,
    ter: { pct: 0.08 }, assets: { value: 24_425_800_000, currency: 'USD', asOf: '2026-12-24' }, pe: { value: 15.42, asOf: '2026-12-24' },
    holdings: { asOf: '2026-12-24', rows: [['Meta Platforms', 24.44], ['Alphabet A', 12.41], ['Alphabet C', 9.99], ['AppLovin', 4.89], ['AT&T', 4.62], ['Netflix', 4.62], ['Verizon', 4.48], ['T-Mobile US', 4.48], ['Disney', 4.32], ['Comcast', 4.26]] },
    sectors: { asOf: '2026-12-24', rows: [['Communication Services', 100]] },
  },
};

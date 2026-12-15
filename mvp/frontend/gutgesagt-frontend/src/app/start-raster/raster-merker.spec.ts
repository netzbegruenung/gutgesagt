import { MERKER_GILT_MS, RasterMerker } from './raster-merker';

describe('RasterMerker', () => {
  const SEITE = { beitraege: [], stand: { kacheln: [], zuZweit: 0, genug: true, anregungen: false } };
  let merker: RasterMerker;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-15T12:00:00Z'));
    merker = new RasterMerker();
    merker.merken('b-1', SEITE);
  });

  afterEach(() => jasmine.clock().uninstall());

  it('gilt für den Rückweg von genau diesem Beitrag', () => {
    expect(merker.fuer('b-1')?.stand).toBe(SEITE.stand);
    expect(merker.fuer('b-2')).toBeNull();
    // Ein anderer Weg zur Startseite hat sie neu geladen: Der alte Stand ist weg
    expect(merker.fuer('b-1')).toBeNull();
  });

  it('gilt nur kurze Zeit', () => {
    jasmine.clock().tick(MERKER_GILT_MS + 1);
    expect(merker.fuer('b-1')).toBeNull();
  });
});

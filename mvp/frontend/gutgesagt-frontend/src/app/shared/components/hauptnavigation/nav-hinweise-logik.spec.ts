import {
  BESUCHE_SCHLUESSEL,
  BESUCH_GEZAEHLT_SCHLUESSEL,
  KOPIERT_SCHLUESSEL,
  PERLE_ANGETIPPT_SCHLUESSEL,
  PerleLage,
  besuchZaehlen,
  perlePulst,
  uebenPunkt,
} from './nav-hinweise-logik';
import { gesehenMerkerLoeschen } from '../konto-menue/konto-menue.component';

const BASIS: PerleLage = { besuche: 3, kopiert: false, angetippt: false, schonGepulst: false, reduziert: false };

describe('Leise Zeichen an der Navigation: Regeln', () => {
  it('die Perle „Mitschreiben“ pulst ab dem dritten Besuch', () => {
    expect(perlePulst({ ...BASIS, besuche: 2 })).toBeFalse();
    expect(perlePulst({ ...BASIS, besuche: 3 })).toBeTrue();
  });

  it('nie im ersten Besuch, auch nicht nach dem Kopieren', () => {
    expect(perlePulst({ ...BASIS, besuche: 1, kopiert: true })).toBeFalse();
    expect(perlePulst({ ...BASIS, besuche: 2, kopiert: true })).toBeTrue();
  });

  it('nur bis zum ersten Antippen, einmal je Besuch und nie bei reduzierter Bewegung', () => {
    expect(perlePulst({ ...BASIS, angetippt: true })).toBeFalse();
    expect(perlePulst({ ...BASIS, schonGepulst: true })).toBeFalse();
    expect(perlePulst({ ...BASIS, reduziert: true })).toBeFalse();
  });

  it('Üben: ruhiger Punkt, solange diese Woche nichts geübt ist; unbekannt oder ohne Konto kein Punkt', () => {
    expect(uebenPunkt(false, true)).toBeTrue();
    expect(uebenPunkt(true, true)).toBeFalse();
    expect(uebenPunkt(null, true)).toBeFalse();
    expect(uebenPunkt(false, false)).toBeFalse();
  });

  it('zählt einen Besuch je Browser-Sitzung', () => {
    localStorage.removeItem(BESUCHE_SCHLUESSEL);
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL);
    expect(besuchZaehlen(localStorage, sessionStorage)).toBe(1);
    expect(besuchZaehlen(localStorage, sessionStorage)).toBe(1);
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL); // neue Sitzung
    expect(besuchZaehlen(localStorage, sessionStorage)).toBe(2);
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL);
    expect(besuchZaehlen(localStorage, sessionStorage)).toBe(3);
    localStorage.removeItem(BESUCHE_SCHLUESSEL);
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL);
  });

  it('„Mein Konto wie neu ansehen“ löscht alle Merker', () => {
    const merker = [BESUCHE_SCHLUESSEL, KOPIERT_SCHLUESSEL, PERLE_ANGETIPPT_SCHLUESSEL];
    merker.forEach((m) => localStorage.setItem(m, '1'));
    sessionStorage.setItem(BESUCH_GEZAEHLT_SCHLUESSEL, '1');
    gesehenMerkerLoeschen(localStorage);
    gesehenMerkerLoeschen(sessionStorage);
    merker.forEach((m) => expect(localStorage.getItem(m)).withContext(m).toBeNull());
    expect(sessionStorage.getItem(BESUCH_GEZAEHLT_SCHLUESSEL)).toBeNull();
  });
});

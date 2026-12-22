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

const BASIS: PerleLage = { besuche: 3, kopiert: false, angetippt: false, schonGepulst: false };

describe('Leise Zeichen an der Navigation: Regeln', () => {
  it('die Perle „Mitschreiben“ pulst ab dem dritten Besuch', () => {
    expect(perlePulst({ ...BASIS, besuche: 2 })).toBeFalse();
    expect(perlePulst({ ...BASIS, besuche: 3 })).toBeTrue();
  });

  it('nie im ersten Besuch, auch nicht nach dem Kopieren', () => {
    expect(perlePulst({ ...BASIS, besuche: 1, kopiert: true })).toBeFalse();
    expect(perlePulst({ ...BASIS, besuche: 2, kopiert: true })).toBeTrue();
  });

  it('nur bis zum ersten Antippen und einmal je Besuch', () => {
    expect(perlePulst({ ...BASIS, angetippt: true })).toBeFalse();
    expect(perlePulst({ ...BASIS, schonGepulst: true })).toBeFalse();
  });

  it('Üben: ruhiger Punkt nur, wenn eine Übung da ist, die noch nicht gemacht ist', () => {
    const uebung = { woche: '2026-12-21', art: 'antworten' } as const;
    expect(uebenPunkt([], () => false)).toBeFalse();
    expect(uebenPunkt([uebung], () => false)).toBeTrue();
    expect(uebenPunkt([uebung], () => true)).toBeFalse();
    expect(uebenPunkt([uebung, { ...uebung, art: 'nachfragen' }], (u) => u.art === 'antworten')).toBeTrue();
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

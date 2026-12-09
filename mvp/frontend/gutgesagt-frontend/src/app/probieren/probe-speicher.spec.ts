import { PROBE_SCHLUESSEL, probeLesen, probeLoeschen, probeSchreiben, ProbeStand } from './probe-speicher';

describe('probe-speicher (Probiermodus, Jura-Akte 09.12.2026 Bedingung 1)', () => {
  const stand: ProbeStand = {
    proben: [
      { art: 'kommentar', titel: 'Im Altbau läuft sie längst', text: 'Verstehe ich. In vielen Altbauten läuft sie seit Jahren.' },
      { art: 'einwurf', link: 'https://example.org/waermepumpe', hinweis: 'Drei Winter im Altbau' },
    ],
    hinweis: false,
  };

  afterEach(() => {
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
    localStorage.removeItem(PROBE_SCHLUESSEL);
  });

  it('legt nur im sessionStorage unter dem festen Schlüssel ab, nie im localStorage', () => {
    probeSchreiben(stand);
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).not.toBeNull();
    expect(localStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(probeLesen()).toEqual(stand);
  });

  it('speichert keine Kennung, keinen Zeitpunkt und keinen Prüfwert', () => {
    probeSchreiben(stand);
    const roh = JSON.parse(sessionStorage.getItem(PROBE_SCHLUESSEL)!);
    expect(Object.keys(roh).sort()).toEqual(['hinweis', 'proben']);
    for (const probe of roh.proben) {
      expect(Object.keys(probe)).not.toContain('konto');
      expect(Object.keys(probe)).not.toContain('zeit');
      expect(Object.keys(probe)).not.toContain('kennung');
    }
  });

  it('löschen nimmt den Schlüssel ganz weg', () => {
    probeSchreiben(stand);
    probeLoeschen();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(probeLesen()).toBeNull();
  });

  it('ohne Eintrag: kein Probiermodus (null)', () => {
    expect(probeLesen()).toBeNull();
  });

  it('einen unlesbaren Eintrag löscht es und meldet keinen Probiermodus', () => {
    sessionStorage.setItem(PROBE_SCHLUESSEL, '{kaputt');
    expect(probeLesen()).toBeNull();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
  });

  it('nimmt nur bekannte Felder und kürzt zu lange Texte', () => {
    sessionStorage.setItem(
      PROBE_SCHLUESSEL,
      JSON.stringify({
        proben: [
          { art: 'kommentar', titel: 'T'.repeat(500), text: 'x'.repeat(9000), konto: 42 },
          { art: 'unbekannt', text: 'weg' },
        ],
        hinweis: true,
        kennung: 'abc',
      }),
    );
    const gelesen = probeLesen()!;
    expect(gelesen.proben.length).toBe(1);
    const k = gelesen.proben[0];
    expect(k.art).toBe('kommentar');
    expect(Object.keys(k).sort()).toEqual(['art', 'text', 'titel']);
    expect(k.art === 'kommentar' && k.titel.length).toBeLessThan(500);
    expect(k.art === 'kommentar' && k.text.length).toBeLessThan(9000);
    expect(gelesen.hinweis).toBeTrue();
  });
});

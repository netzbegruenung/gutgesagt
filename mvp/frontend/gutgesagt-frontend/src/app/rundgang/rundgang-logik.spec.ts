import { IM_RUNDGANG, RUNDGAENGE, Rolle, RundgangId, rundgangBeschriftung, schritteFuer } from './rundgang-daten';
import {
  ERSATZ_NACH_MS,
  StartLage,
  liegtAuf,
  mobilerKopf,
  rolleAus,
  rundgaengeFuer,
  rundgangErlaubt,
  rundgangTaste,
  schrittAnzeige,
  startlinkAus,
  startlinkJetzt,
  startlinkLesen,
  zielSelektoren,
  zielWaehlen,
} from './rundgang-logik';

const IDS = Object.keys(RUNDGAENGE) as RundgangId[];
const ROLLEN: Rolle[] = ['besucher', 'angemeldet', 'admin'];

describe('Rundgänge: Drehbuch (rundgang-daten.ts)', () => {
  it('sind fünf in Hilfe und Menü und drei am Wegweiser, jeder mit eigener id, Name und Titel', () => {
    expect(IDS).toEqual(['antwort-finden', 'mitmachen', 'fangkorb', 'fortschritt', 'richtung-finden', 'richtung-ueben', 'richtung-mitschreiben', 'moderation']);
    expect(IDS.filter((id) => RUNDGAENGE[id].nurWegweiser)).toEqual(['richtung-finden', 'richtung-ueben', 'richtung-mitschreiben']);
    for (const id of IDS) {
      expect(RUNDGAENGE[id].id).withContext(id).toBe(id);
      expect(RUNDGAENGE[id].name).withContext(id).toBe(`Rundgang ${RUNDGAENGE[id].titel}`);
    }
  });

  for (const id of IDS) {
    for (const rolle of ROLLEN) {
      for (const mobil of [false, true]) {
        it(`${id}: ${rolle}${mobil ? ', Handy' : ''} hat 1 bis 5 Schritte, jeder mit Titel, Text, Symbol und Anker`, () => {
          const schritte = schritteFuer(RUNDGAENGE[id], { rolle, mobil });
          expect(schritte.length).toBeGreaterThan(0);
          expect(schritte.length).toBeLessThanOrEqual(5);
          for (const s of [...schritte, ...schritte.flatMap((x) => (x.ohneTreffer ? [x.ohneTreffer] : []))]) {
            expect(s.titel.trim()).withContext(s.titel).not.toBe('');
            expect(s.symbol).withContext(s.titel).toMatch(/^[a-z_]+$/);
            const texte = typeof s.text === 'string' ? [s.text] : [s.text.desktop, s.text.mobil];
            for (const t of texte) expect(t.trim()).withContext(s.titel).not.toBe('');
            for (const selektor of zielSelektoren(s)) {
              expect(selektor).withContext(s.titel).toContain('[data-rundgang="');
            }
          }
        });
      }
    }
  }

  // Geschwaetzigkeit 09.12.: der Hinweis auf die Hilfe einmal, im ersten Rundgang, nicht am Ende jedes Rundgangs
  it('nennt die Hilfe je Rolle genau einmal: ohne Konto in Antwort finden, angemeldet in Selbst beitragen', () => {
    const mitHilfe = IDS.flatMap((id) =>
      RUNDGAENGE[id].schritte
        .flatMap((x) => (x.ohneTreffer ? [x, x.ohneTreffer] : [x]))
        .filter((s) => (typeof s.text === 'string' ? s.text : `${s.text.desktop} ${s.text.mobil}`).includes('Hilfe'))
        .map((s) => `${id}: ${s.titel}`),
    );
    expect(mitHilfe).toEqual(['antwort-finden: Mit Konto mitmachen']);
    const mehr = IDS.flatMap((id) =>
      RUNDGAENGE[id].schritte
        .filter((s) => (typeof s.text === 'string' ? s.text : s.text.desktop).toLowerCase().includes('alle rundgänge'))
        .map((s) => `${id}: ${s.titel}`),
    );
    expect(mehr).toEqual(['antwort-finden: Mit Konto mitmachen', 'mitmachen: Deine Beiträge']);
  });

  // Zeigen statt erklären (Spiel-Tutorial, 08.12.2026): Das Bild ist das echte Element im
  // Lichtkegel, der Text höchstens ein Satz
  // Ausnahme (UX 08.12.2026): zwei ganz kurze Sätze lesen sich schneller als ein Schachtelsatz,
  // zusammen höchstens 100 Zeichen
  it('sagt je Schritt einen Satz, höchstens zwei ganz kurze', () => {
    for (const id of IDS) {
      for (const s of RUNDGAENGE[id].schritte.flatMap((x) => (x.ohneTreffer ? [x, x.ohneTreffer] : [x]))) {
        const texte = typeof s.text === 'string' ? [s.text] : [s.text.desktop, s.text.mobil];
        for (const t of texte) {
          const saetze = t.trim().split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„👍])/u);
          expect(saetze.length).withContext(`${id}: ${s.titel}: ${t}`).toBeLessThanOrEqual(2);
          if (saetze.length === 2) expect(t.length).withContext(`${id}: ${s.titel}: ${t}`).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('Antwort finden und Selbst beitragen sagen „Antwort“, nicht „Kommentar“: ein Wort je Sache (UX 08.12.2026)', () => {
    for (const s of [...RUNDGAENGE['antwort-finden'].schritte, ...RUNDGAENGE.mitmachen.schritte]) {
      expect(`${s.titel} ${s.text}`).withContext(s.titel).not.toMatch(/Kommentar/);
    }
  });

  it('Passende Treffer zeigt nur Treffer und Siegel; Kurz, Mittel, Lang entdeckt man selbst (ux-offen R26 #17)', () => {
    const schritt = RUNDGAENGE['antwort-finden'].schritte[1];
    expect(schritt.titel).toBe('Passende Treffer');
    expect(schritt.text).toContain('Bewertung');
    expect(schritt.text).not.toMatch(/Kurz|Mittel|Lang/);
  });

  it('lässt die Schritte, die nur einen Seitenwechsel auslösen, selbst tun: Antwort finden und Beitragen', () => {
    const tun = IDS.flatMap((id) => RUNDGAENGE[id].schritte.filter((s) => s.tun).map((s) => `${id}: ${s.titel} → ${s.tun}`));
    expect(tun).toEqual([
      'antwort-finden: Aussage eingeben → Antwort finden',
      'mitmachen: Beitragen → Mitschreiben',
      'richtung-finden: Aussage eingeben → Antwort finden',
    ]);
    // Der nächste Schritt wechselt die Seite: Der Knopf löst nur aus, was „Weiter“ ohnehin täte,
    // und schreibt nichts (keine Stimme, keine Kopie, die als Nutzung zählt)
    expect(RUNDGAENGE['antwort-finden'].schritte[1].seite?.pfad).toBe('/result');
    expect(RUNDGAENGE.mitmachen.schritte[1].seite?.pfad).toBe('/mitschreiben/fund');
  });

  // Geschwaetzigkeit 09.12.: ohne eigenen Schritt „Jederzeit wieder“
  it('Antwort finden endet ohne Konto beim Mitmachen, angemeldet beim Abstimmen', () => {
    const titel = (rolle: Rolle) => schritteFuer(RUNDGAENGE['antwort-finden'], { rolle, mobil: false }).map((s) => s.titel);
    expect(titel('besucher')).toEqual(['Aussage eingeben', 'Passende Treffer', 'Antwort kopieren', 'Abstimmen', 'Mit Konto mitmachen']);
    expect(titel('angemeldet')).toEqual(['Aussage eingeben', 'Passende Treffer', 'Antwort kopieren', 'Abstimmen']);
  });

  // Einführung A+ (12.12.2026): Kein Rundgang startet von selbst, auch nicht nach der Einwilligung
  for (const id of IDS) {
    it(`${id}: startet nie von selbst (kein Autostart in den Daten)`, () => {
      expect('autostart' in RUNDGAENGE[id]).toBeFalse();
    });
  }

  it('beschriftet Rundgänge mit Schrittzahl, ohne Konto Selbst beitragen mit Bildern', () => {
    expect(rundgangBeschriftung('antwort-finden', false)).toBe('Antwort finden (5 Schritte)');
    expect(rundgangBeschriftung('mitmachen', false)).toBe('Selbst beitragen (3 Bilder)');
    expect(rundgangBeschriftung('fangkorb')).toBe('Fundstücke (5 Schritte)');
    expect(rundgangBeschriftung('moderation', true, true)).toBe('Moderation (5 Schritte)');
  });

  it('lässt im Stapel „Deine Funde“ weg: „Nur meine“ gibt es dort nicht (15.12.2026)', () => {
    const titel = (stapel: boolean) =>
      schritteFuer(RUNDGAENGE['fangkorb'], { rolle: 'angemeldet', mobil: true, stapel }).map((s) => s.titel);
    expect(titel(false).at(-1)).toBe('Deine Funde');
    expect(titel(true)).toEqual(titel(false).slice(0, -1));
    expect(titel(true).at(-1)).toBe('Weitermachen');
    expect(rundgangBeschriftung('fangkorb', true, false, true)).toBe('Fundstücke (4 Schritte)');
    // Die Karte im Stapel fragt mal nach dem Satz, mal nach der Antwort: Kein Text sagt „Hier …“ (16.12.2026)
    for (const s of RUNDGAENGE['fangkorb'].schritte.filter((x) => x.zielImStapel)) {
      expect(s.text).withContext(s.titel).not.toMatch(/^Hier/);
    }
    // Kein Ziel, das dort fehlt: Auf ein Ersatzziel wartete „Weiter“ erst
    for (const s of schritteFuer(RUNDGAENGE['fangkorb'], { rolle: 'angemeldet', mobil: true, stapel: true })) {
      expect(zielSelektoren(s).join()).not.toMatch(/tab-|nur-meine/);
    }
  });
});

describe('Rundgänge: Einstieg aus einer Erklärung (IM_RUNDGANG)', () => {
  for (const [name, stelle] of Object.entries(IM_RUNDGANG)) {
    it(`${name}: Den Schritt „${stelle.schritt}“ gibt es angemeldet auf Handy und Desktop genau einmal`, () => {
      for (const mobil of [true, false]) {
        for (const stapel of [true, false]) {
          const titel = schritteFuer(RUNDGAENGE[stelle.rundgang], { rolle: 'angemeldet', mobil, stapel }).map((s) => s.titel);
          expect(titel.filter((t) => t === stelle.schritt).length).toBe(1);
        }
      }
    });
  }
});

describe('Rundgänge: Regeln (rundgang-logik.ts)', () => {
  it('liest die Rolle aus den Anmeldedaten', () => {
    expect(rolleAus(null)).toBe('besucher');
    expect(rolleAus({ isAuthenticated: false, isAdmin: true })).toBe('besucher');
    expect(rolleAus({ isAuthenticated: true })).toBe('angemeldet');
    expect(rolleAus({ isAuthenticated: true, isAdmin: true })).toBe('admin');
  });

  const ERLAUBT: [Rolle, RundgangId[]][] = [
    ['besucher', ['antwort-finden', 'mitmachen']],
    ['angemeldet', ['antwort-finden', 'mitmachen', 'fangkorb', 'fortschritt']],
    ['admin', ['antwort-finden', 'mitmachen', 'fangkorb', 'fortschritt', 'moderation']],
  ];
  for (const [rolle, ids] of ERLAUBT) {
    it(`zeigt ${rolle} genau: ${ids.join(', ')}`, () => {
      expect(rundgaengeFuer(rolle)).toEqual(ids);
      for (const id of IDS.filter((x) => !RUNDGAENGE[x].nurWegweiser)) expect(rundgangErlaubt(id, rolle)).withContext(id).toBe(ids.includes(id));
    });
  }

  // Wegweiser (17.12.2026): drei Schritte je Richtung, ohne Konto Mitschreiben nur als Vorschau
  it('die Rundgänge der Perlen haben je drei Schritte, Mitschreiben zwei (die Perle trägt Fundstücke und Selbstschreiben)', () => {
    for (const id of ['richtung-finden', 'richtung-ueben', 'richtung-mitschreiben'] as const) {
      for (const rolle of ['besucher', 'angemeldet'] as const) {
        if (!rundgangErlaubt(id, rolle)) continue;
        expect(schritteFuer(RUNDGAENGE[id], { rolle, mobil: false }).length).withContext(`${id}, ${rolle}`).toBe(id === 'richtung-mitschreiben' ? 2 : 3);
      }
    }
    expect(rundgangErlaubt('richtung-mitschreiben', 'besucher')).toBeFalse();
  });

  const STARTLINK_WERTE: [unknown, RundgangId | null][] = [
    ['fangkorb', 'fangkorb'],
    ['moderation', 'moderation'],
    ['antwort-finden', 'antwort-finden'],
    ['unbekannt', null],
    ['', null],
    ['__proto__', null],
    ['constructor', null],
    ['toString', null],
    ['hasOwnProperty', null],
    [['fangkorb'], null],
    [['fangkorb', 'mitmachen'], null],
    [null, null],
    [undefined, null],
    [42, null],
    [{ toString: () => 'fangkorb' }, null],
  ];
  for (const [wert, erwartet] of STARTLINK_WERTE) {
    it(`liest Startlink ${JSON.stringify(wert) ?? String(wert)} als ${erwartet}`, () => {
      expect(startlinkLesen(wert)).toBe(erwartet);
    });
  }

  const ADRESSEN: [string, { id: RundgangId | null; ohne: string } | null][] = [
    ['/search', null],
    ['/search?k=bdk', null],
    ['/search?rundgang=fangkorb', { id: 'fangkorb', ohne: '/search' }],
    ['/fangkorb?tab=ausformulieren&rundgang=fangkorb', { id: 'fangkorb', ohne: '/fangkorb?tab=ausformulieren' }],
    ['/search?rundgang=__proto__', { id: null, ohne: '/search' }],
    ['/search?rundgang=fangkorb&rundgang=mitmachen', { id: null, ohne: '/search' }],
    ['/search?rundgang=', { id: null, ohne: '/search' }],
    ['/about?rundgang=moderation#siegel', { id: 'moderation', ohne: '/about#siegel' }],
    ['/search#rundgang=fangkorb', null],
  ];
  for (const [url, erwartet] of ADRESSEN) {
    it(`nimmt den Startlink aus ${url}`, () => {
      expect(startlinkAus(url)).toEqual(erwartet);
    });
  }

  it('prüft Seiten auf Pfadgrenzen, ohne Query und Anker', () => {
    expect(liegtAuf('/search', '/search')).toBeTrue();
    expect(liegtAuf('/search?x=1', '/search')).toBeTrue();
    expect(liegtAuf('/admin/moderation#a', '/admin/moderation')).toBeTrue();
    expect(liegtAuf('/searchx', '/search')).toBeFalse();
    expect(liegtAuf('/einladung/anmelden', '/einladung')).toBeTrue();
    expect(liegtAuf('/admin', '/admin/moderation')).toBeFalse();
  });

  const BASIS: StartLage = { url: '/search', rolle: 'angemeldet', eingewilligt: true, dialogOffen: false, laeuft: false };
  const STARTLINK_FAELLE: [string, RundgangId, Partial<StartLage>, 'starten' | 'warten' | 'verwerfen'][] = [
    ['startet angemeldet', 'fangkorb', {}, 'starten'],
    ['wartet, solange die Rolle offen ist', 'fangkorb', { rolle: null }, 'warten'],
    ['wartet auf die Einwilligung', 'fangkorb', { eingewilligt: false }, 'warten'],
    ['wartet auf der Einwilligungsseite', 'fangkorb', { url: '/einwilligung' }, 'warten'],
    ['wartet auf der Einladung', 'fangkorb', { url: '/einladung?code=x' }, 'warten'],
    ['wartet auf „Willkommen“ nach der Einladung', 'fangkorb', { url: '/willkommen' }, 'warten'],
    ['wartet auf der Anmeldung', 'antwort-finden', { url: '/login', rolle: 'besucher' }, 'warten'],
    ['wartet über einem Dialog', 'fangkorb', { dialogOffen: true }, 'warten'],
    ['wartet, solange ein Rundgang läuft', 'fangkorb', { laeuft: true }, 'warten'],
    ['verwirft Moderation für Nicht-Admins', 'moderation', {}, 'verwerfen'],
    ['startet Moderation für Admins', 'moderation', { rolle: 'admin' }, 'starten'],
    ['wartet ohne Konto beim Fangkorb, bis jemand angemeldet ist', 'fangkorb', { rolle: 'besucher' }, 'warten'],
    ['wartet ohne Konto auch bei der Moderation', 'moderation', { rolle: 'besucher' }, 'warten'],
    ['startet Selbst beitragen ohne Konto (Vorschau)', 'mitmachen', { rolle: 'besucher' }, 'starten'],
  ];
  for (const [name, id, aenderung, erwartet] of STARTLINK_FAELLE) {
    it(`Startlink: ${name}`, () => {
      expect(startlinkJetzt(id, { ...BASIS, ...aenderung })).toBe(erwartet);
    });
  }

  it('wählt das erste Ziel sofort, ein Ersatzziel erst nach der Wartezeit', () => {
    expect(zielWaehlen(['a', 'b'], 0)).toBe('a');
    expect(zielWaehlen([null, 'b'], 0)).toBeNull();
    expect(zielWaehlen([null, 'b'], ERSATZ_NACH_MS - 1)).toBeNull();
    expect(zielWaehlen([null, 'b'], ERSATZ_NACH_MS)).toBe('b');
    expect(zielWaehlen([null, null, 'c'], ERSATZ_NACH_MS)).toBe('c');
    expect(zielWaehlen<string>([null, null], 99999)).toBeNull();
  });

  it('erkennt den mobilen Kopf an derselben Breite wie die App (unter 960 px)', () => {
    expect(mobilerKopf((q) => q === '(max-width: 959px)')).toBeTrue();
    expect(mobilerKopf(() => false)).toBeFalse();
  });

  it('zählt sichtbar kurz und für Screenreader ausgeschrieben', () => {
    expect(schrittAnzeige(0, 5)).toEqual({ kurz: '1/5', lang: 'Schritt 1 von 5' });
    expect(schrittAnzeige(1, 5)).toEqual({ kurz: '2/5', lang: 'Schritt 2 von 5' });
    expect(schrittAnzeige(3, 4)).toEqual({ kurz: '4/4', lang: 'Schritt 4 von 4' });
  });

  const TASTEN: [string, ReturnType<typeof rundgangTaste>][] = [
    ['Escape', 'ende'],
    ['Esc', 'ende'],
    ['ArrowRight', 'weiter'],
    ['ArrowLeft', 'zurueck'],
    ['Enter', null],
    ['Tab', null],
  ];
  for (const [taste, aktion] of TASTEN) {
    it(`Taste ${taste}: ${aktion}`, () => expect(rundgangTaste(taste)).toBe(aktion));
  }
});

describe('Rundgänge: nichts Falsches über die Speicherung (Review #1088 Befund 3)', () => {
  // Mit Art.-9-Einwilligung kann der Spickzettel ins Konto (Glossar „Spickzettel“); „nur im Browser“ stimmt dann nicht
  it('kein Schritt sagt, etwas stehe nur im Browser', () => {
    const texte = IDS.flatMap((id) => RUNDGAENGE[id].schritte).map((s) => JSON.stringify(s.text));
    expect(texte.filter((t) => /nur in deinem Browser/.test(t))).toEqual([]);
  });
});

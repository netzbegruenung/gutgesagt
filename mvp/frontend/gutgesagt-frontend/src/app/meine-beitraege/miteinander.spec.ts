import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { MiteinanderStand } from '../services/miteinander.service';
import { TeilenService } from '../shared/teilen.service';
import { HerausforderungComponent } from './herausforderung.component';
import { KleineRanglisteComponent } from './kleine-rangliste.component';
import { TeamRanglisteComponent } from './team-rangliste.component';

const BASIS = `${environment.baseUrl}/api/v1/rangliste`;
const URL = `${BASIS}/miteinander`;
const THEMA = { schluessel: 'energie-heizen', name: 'Energie' };

function frage(ja: boolean) {
  return { ja, wortlaut: 'w-1', text: 'Ich willige ausdrücklich ein …' };
}

function stand(): MiteinanderStand {
  return {
    aktiv: true,
    spielt_mit: true,
    klein: {
      frage: frage(true),
      moeglich: true,
      plaetze: [
        { platz: 1, name: 'Kühne Otter 7', zahl: 80, ich: false },
        { platz: 2, name: 'Flinke Amsel 42', zahl: 55, ich: false },
        { platz: 3, name: 'Wache Ente 11', zahl: 45, ich: true },
      ],
      eigene_punkte: 45,
      abstand: 10,
      naechster_platz: 2,
      mitspielende: 3,
      ab: 10,
      ab_personen: 3,
    },
    teams: [
      {
        mitgliedschaft_id: 'm1',
        team_name: 'BDK',
        frage: frage(true),
        plaetze: [
          { platz: 1, name: 'Stille Eule 3', zahl: 6, ich: false },
          { platz: 2, name: 'Leise Robbe 8', zahl: 1, ich: true },
          { platz: 3, name: 'Kühne Otter 7', zahl: 0, ich: false },
        ],
        ab_personen: 3,
        gemeinsam: 7,
        ziel: 15,
      },
    ],
    herausforderung: { frage: frage(true), ziel: 3, einladungen: [], laufend: [], eingeladen: [], einladbar: [] },
  };
}

describe('Rangliste miteinander', () => {
  let http: HttpTestingController;
  let teilen: jasmine.SpyObj<TeilenService>;
  let fixture: ComponentFixture<unknown>;

  beforeEach(() => {
    teilen = jasmine.createSpyObj<TeilenService>('TeilenService', ['teilen']);
    teilen.teilen.and.resolveTo('kopiert');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: TeilenService, useValue: teilen },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function starten<T>(typ: Type<T>, daten: MiteinanderStand, eingaben: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(typ as Type<unknown>);
    Object.entries(eingaben).forEach(([k, v]) => fixture.componentRef.setInput(k, v));
    fixture.detectChanges();
    laden(daten);
  }

  function laden(daten: MiteinanderStand): void {
    http.expectOne({ method: 'GET', url: URL }).flush(daten);
    fixture.detectChanges();
  }

  function finde(testid: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testid}"]`);
  }

  function text(testid: string): string {
    // Je Absatz eine Lücke: Angular nimmt die Zeilenumbrüche zwischen Elementen heraus
    const ort = finde(testid)?.cloneNode(true) as HTMLElement | undefined;
    ort?.querySelectorAll('p, span, h3, h4, li, button').forEach((e) => e.after(' '));
    return ort?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function klick(testid: string): void {
    const ort = finde(testid)!;
    (ort instanceof HTMLButtonElement ? ort : ort.querySelector('button')!).click();
    fixture.detectChanges();
  }

  function gespeichert(url: string, methode = 'POST') {
    const anfrage = http.expectOne({ method: methode, url });
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    return anfrage.request.body;
  }

  it('kleine Rangliste: eigener Stand, Abstand, Plätze und Weg bis zehn', () => {
    starten(KleineRanglisteComponent, stand());

    expect(text('kleine-rangliste')).toContain('45 Punkte');
    expect(text('abstand')).toBe('Noch 10 bis Platz 2');
    expect(text('kleine-rangliste')).toContain('3 Du 45');
    expect(text('kleine-rangliste')).not.toContain('Wache Ente 11');
    expect(text('weg-bis-zehn')).toBe('3 von 10 spielen mit Ab 10 wird es eine Saisonwertung.');
    klick('einladen');
    expect(teilen.teilen).toHaveBeenCalledTimes(1);
  });

  it('kleine Rangliste: ganz vorn, noch zu wenige und ohne Zahl der Mitspielenden', () => {
    const daten = stand();
    Object.assign(daten.klein!, { abstand: null, naechster_platz: null, mitspielende: null });
    starten(KleineRanglisteComponent, daten);
    expect(text('abstand')).toBe('Du liegst vorn.');
    expect(text('weg-bis-zehn')).not.toContain('spielen mit');

    klick('raus');
    expect(gespeichert(`${URL}/klein`, 'PUT')).toEqual({ ja: false, wortlaut: 'w-1' });
    daten.klein!.plaetze = [];
    laden(daten);
    expect(finde('abstand')).toBeNull();
    expect(text('noch-zu-wenige')).toBe('Du bist dabei. Sobald 3 mitmachen, steht hier die Liste.');
  });

  it('fragt erst auf „Mitmachen“ mit vollem Wortlaut; „Nein“ schickt nichts', () => {
    const daten = stand();
    Object.assign(daten.klein!, { frage: frage(false), plaetze: [] });
    starten(KleineRanglisteComponent, daten);
    expect(finde('wortlaut')).toBeNull();
    expect(finde('miteinander-platz')).toBeNull();

    klick('mitmachen');
    expect(text('wortlaut')).toContain('Ich willige ausdrücklich ein');
    expect(document.activeElement?.textContent).toContain('Ich willige');
    klick('nein');
    expect(finde('wortlaut')).toBeNull();
    expect(document.activeElement).toBe(finde('mitmachen'));

    klick('mitmachen');
    klick('ja');
    expect(gespeichert(`${URL}/klein`, 'PUT')).toEqual({ ja: true, wortlaut: 'w-1' });
    expect(document.activeElement?.textContent).toBe('Du machst mit.');
    laden(stand());
    expect(finde('miteinander-platz')).not.toBeNull();
  });

  it('ab zehn ohne eigenes Ja nichts, mit Ja nur noch der Ausstieg', () => {
    const daten = stand();
    Object.assign(daten.klein!, { moeglich: false, plaetze: [] });
    starten(KleineRanglisteComponent, daten);

    expect(finde('raus')).not.toBeNull();
    expect(finde('einladen')).toBeNull();
  });

  it('Team: Antworten je Person, Einzahl, gemeinsames Ziel und Antwort je Team', () => {
    starten(TeamRanglisteComponent, stand(), { mitgliedschaftId: 'm1' });

    expect(text('team-rangliste')).toContain('6 Antworten');
    expect(text('team-rangliste')).toContain('1 Antwort ');
    expect(text('gemeinsam')).toBe('7 von 15 Antworten Noch 8, dann ist das Wochenziel geschafft.');
    klick('raus');
    expect(gespeichert(`${URL}/team`, 'PUT')).toEqual({ ja: false, wortlaut: 'w-1', mitgliedschaft_id: 'm1' });
    laden(stand());
  });

  it('Team: unter drei Mitmachenden nur ein Satz, keine Zahl', () => {
    const daten = stand();
    Object.assign(daten.teams[0], { plaetze: [], gemeinsam: null, ziel: null });
    starten(TeamRanglisteComponent, daten, { mitgliedschaftId: 'm1' });

    expect(text('noch-zu-wenige')).toContain('Sobald 3 mitmachen');
    expect(finde('gemeinsam')).toBeNull();
    expect(finde('raus')).not.toBeNull();
  });

  it('Herausforderung: der eigene Schalter heißt „Herausforderungen annehmen“', () => {
    const daten = stand();
    daten.herausforderung!.frage = frage(false);
    starten(HerausforderungComponent, daten);

    expect(text('mitmachen')).toBe('Herausforderungen annehmen');
  });

  it('Team: für ein anderes Team nichts', () => {
    starten(TeamRanglisteComponent, stand(), { mitgliedschaftId: 'm2' });

    expect(finde('team-rangliste')).toBeNull();
  });

  it('Herausforderung: Einladung annehmen oder „Nicht jetzt“', () => {
    const daten = stand();
    daten.herausforderung!.einladungen = [{ id: 'e1', name: 'Kühne Otter 7', thema: THEMA }];
    starten(HerausforderungComponent, daten);
    expect(text('einladung-an-mich')).toBe(
      'Kühne Otter 7 lädt dich ein Wer beantwortet bis Sonntag zuerst 3 offene Fragen zu Energie?',
    );

    klick('nicht-jetzt');
    gespeichert(`${BASIS}/herausforderungen/e1/ablehnen`);
    laden(daten);
    klick('annehmen');
    gespeichert(`${BASIS}/herausforderungen/e1/annehmen`);
    laden(stand());
    expect(finde('annehmen')).toBeNull();
    expect(document.activeElement?.id).toBe('herausforderung-titel');
  });

  it('Herausforderung: beide Stände, Weg zu den Fragen, ohne Bonuspunkte', () => {
    const daten = stand();
    daten.herausforderung!.laufend = [{ name: 'Stille Eule 3', thema: THEMA, ich: 2, gegenueber: 1 }];
    starten(HerausforderungComponent, daten);

    expect(text('laufend')).toContain('Du: 2 von 3');
    expect(text('laufend')).toContain('Stille Eule 3: 1 von 3');
    expect(text('laufend')).not.toContain('Bonus');
    expect(finde('laufend')!.querySelector('a')!.getAttribute('href')).toBe('/hier-fehlt-eine-antwort?thema=energie-heizen');
  });

  it('Herausforderung: jemanden einladen, und bei einer Grenze ein Satz', () => {
    const daten = stand();
    daten.herausforderung!.einladbar = [{ adresse: 'a1', name: 'Stille Eule 3' }];
    starten(HerausforderungComponent, daten);

    klick('einladbar');
    http.expectOne(`${BASIS}/herausforderungen`).flush(null, { status: 409, statusText: 'Conflict' });
    laden(daten);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain('Das geht gerade nicht');

    klick('einladbar');
    expect(gespeichert(`${BASIS}/herausforderungen`)).toEqual({ adresse: 'a1' });
    daten.herausforderung!.einladbar = [];
    daten.herausforderung!.eingeladen = ['Stille Eule 3'];
    laden(daten);
    expect(text('eingeladen')).toBe('Eingeladen: Stille Eule 3');
  });

  it('Schalter aus: nichts zu sehen', () => {
    starten(HerausforderungComponent, { aktiv: false, spielt_mit: false, klein: null, teams: [], herausforderung: null });

    expect(finde('herausforderung')).toBeNull();
  });
});

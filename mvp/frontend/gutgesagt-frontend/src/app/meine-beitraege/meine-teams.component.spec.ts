import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { Clipboard } from '@angular/cdk/clipboard';

import { MeineTeamsComponent, verlassenFrage } from './meine-teams.component';
import { MeinTeam, MeineTeams, TeamLive } from '../services/teams.service';
import { environment } from '../../environments/environment';
import { TeilenService } from '../shared/teilen.service';
import { FunktionenService } from '../services/funktionen.service';

const URL = `${environment.baseUrl}/api/v1/teams`;

function team(teil: Partial<MeinTeam> & { id: string }): MeinTeam {
  return {
    team_name: 'BDK 26 Berlin',
    motiv: 'vogel',
    motiv_name: 'Vogel',
    saison: '2026',
    nummer: 37,
    eingetreten_am: '2026-11-25',
    aktuelle_saison: true,
    ...teil,
  };
}

const WORTLAUT = 'Ich willige ausdrücklich ein, dass andere Angemeldete an meinem Namen sehen …';

function stand(teil: Partial<MeineTeams> = {}): MeineTeams {
  return {
    aktuelle_saison: '2026',
    oeffentlich_verfuegbar: false,
    oeffentlich_zeigen: null,
    oeffentlich_kennung: null,
    oeffentlich_text: null,
    teams: [team({ id: 'm1' }), team({ id: 'm2', team_name: 'Bayreuth', motiv: 'waage', saison: '2025', nummer: 4, aktuelle_saison: false })],
    ...teil,
  };
}

describe('MeineTeamsComponent', () => {
  let fixture: ComponentFixture<MeineTeamsComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;
  /** Schalter laut FunktionenService; ohne Eintrag aus. */
  let schalter: Record<string, WritableSignal<boolean>>;

  beforeEach(async () => {
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    schalter = { team_stand: signal(false) };
    await TestBed.configureTestingModule({
      imports: [MeineTeamsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FunktionenService, useValue: { an: (name: string) => (schalter[name] ?? signal(false)).asReadonly() } },
      ],
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    fixture = TestBed.createComponent(MeineTeamsComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function laden(daten: MeineTeams): void {
    http.expectOne(`${URL}/meine`).flush(daten);
    fixture.detectChanges();
  }

  it('zeigt die Teams der aktuellen Saison als Liste und vergangene als Abzeichen', () => {
    laden(stand());

    const listen = el().querySelectorAll('ul[role="list"]');
    expect(listen.length).toBe(2);
    const aktuell = el().querySelector('[data-testid="team"]')!;
    expect(aktuell.textContent).toContain('BDK 26 Berlin');
    expect(aktuell.textContent).toContain('Nr. 37');
    expect(aktuell.textContent).toContain('2026');
    expect(aktuell.querySelector('img')!.getAttribute('src')).toBe('/meilensteine/vogel.svg');
    const vergangen = el().querySelector('[data-testid="team-vergangen"]')!;
    expect(vergangen.textContent).toContain('Bayreuth');
    expect(vergangen.textContent).toContain('Nr. 4');
    expect(vergangen.querySelector('.team-pille.vergangen')).not.toBeNull();
    expect(el().textContent).toContain('Vergangene Saisons');
    expect(el().querySelector('[data-testid="sichtbarkeit"]')!.textContent).toContain('Nur du siehst deine Teams.');
  });

  it('zeigt das Duell der Woche nur unter Teams der aktuellen Saison und lädt nach einer Antwort neu', () => {
    const duell = {
      eingewilligt: null,
      kennung: 'team-duell-2026-12-10',
      text: 'Wortlaut',
      knopf_ja: 'Ja, mit ins Duell',
      knopf_nein: 'Nein, ohne Duell',
      laufend: { teilnahme: 'wartet' as const, partner: null, liste: 0, beantwortet: 0, thema_name: null },
      ergebnis: null,
      wimpel: 0,
      bestmarke_stufe: 0,
      bestmarke_neu: false,
    };
    laden({
      ...stand(),
      teams: [team({ id: 'm1', duell }), team({ id: 'm2', team_name: 'Bayreuth', saison: '2025', aktuelle_saison: false, duell })],
    });

    expect(el().querySelector('[data-testid="team"] [data-testid="duell"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="team-vergangen"] [data-testid="duell"]')).toBeNull();

    (el().querySelector('[data-testid="duell-ja"]') as HTMLElement).click();
    http.expectOne(`${URL}/meine/m1/duell`).flush(null, { status: 204, statusText: 'No Content' });
    // Der frische Stand (Partner, Balken) kommt vom Server
    http.expectOne(`${URL}/meine`).flush(stand());
    fixture.detectChanges();
    expect(el().querySelector('.meine-teams-status')!.textContent).toContain('Duell der Woche von Team BDK 26 Berlin');
  });

  it('bietet „Ohne Duell weiter“ für jedes gespeicherte Ja, auch ohne Duell und in vergangenen Saisons (Jura 10.12.2026)', () => {
    // m1: aktuelle Saison, Schalter aus oder „nicht ins Duell“ (kein duell); m2: vergangene Saison
    laden({
      ...stand(),
      teams: [
        team({ id: 'm1', duell_ja_gespeichert: true }),
        team({ id: 'm2', team_name: 'Bayreuth', saison: '2025', aktuelle_saison: false, duell_ja_gespeichert: true }),
        team({ id: 'm3', team_name: 'Ohne Ja', duell_ja_gespeichert: false }),
      ],
    });

    expect(el().querySelectorAll('[data-testid="duell-ja-rest"]').length).toBe(2);
    expect(el().querySelector('[data-testid="team-vergangen"] [data-testid="duell-ja-rest"]')).not.toBeNull();

    (el().querySelector('[data-testid="duell-zurueck"]') as HTMLButtonElement).click();
    const anfrage = http.expectOne(`${URL}/meine/m1/duell`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ teilnehmen: false, wortlaut: '' });
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="duell-ja-rest"]').length).toBe(1);
    http.expectOne(`${URL}/meine`).flush(stand());
    fixture.detectChanges();
    expect(el().querySelector('.meine-teams-status')!.textContent).toContain('Du bist ohne Duell dabei.');
  });

  it('zeigt den Rest-Widerruf nicht, wenn das Duell selbst steht', () => {
    const duell = {
      eingewilligt: true,
      kennung: 'team-duell-2026-12-10',
      text: 'Wortlaut',
      knopf_ja: 'Ja, mit ins Duell',
      knopf_nein: 'Nein, ohne Duell',
      laufend: { teilnahme: 'wartet' as const, partner: null, liste: 0, beantwortet: 0, thema_name: null },
      ergebnis: null,
      wimpel: 0,
      bestmarke_stufe: 0,
      bestmarke_neu: false,
    };
    laden({ ...stand(), teams: [team({ id: 'm1', duell, duell_ja_gespeichert: true })] });
    expect(el().querySelector('[data-testid="duell"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="duell-ja-rest"]')).toBeNull();
  });

  it('zeigt ein Emoji-Motiv als Zeichen und den Namen des Motivs sichtbar daneben', () => {
    laden({ ...stand(), teams: [team({ id: 'm3', motiv: '🌱', motiv_name: 'Spross' })] });

    const eintrag = el().querySelector('[data-testid="team"]')!;
    const emoji = eintrag.querySelector('[data-testid="motiv-emoji"]')!;
    expect(emoji.textContent!.trim()).toBe('🌱');
    // Der Name steht sichtbar daneben; das Zeichen selbst liest der Screenreader nicht doppelt
    expect(emoji.getAttribute('aria-hidden')).toBe('true');
    expect(emoji.getAttribute('title')).toBe('Spross');
    // Sichtbar nur der Name, „Motiv:“ hoeren Screenreader (Geschwaetzigkeit 09.12.)
    const name = eintrag.querySelector('[data-testid="team-motiv-name"]')!;
    expect(name.textContent).toContain('Motiv: Spross');
    expect(name.querySelector('.cdk-visually-hidden')?.textContent).toBe('Motiv: ');
    expect(Array.from(name.childNodes).filter((n) => !(n instanceof HTMLElement)).map((n) => n.textContent).join('').trim()).toBe('Spross');
    expect(eintrag.querySelector('.medaillon.emoji')).not.toBeNull();
  });

  it('zeigt frühere Motive weiter als Bild, mit Namen daneben', () => {
    laden(stand());

    const eintrag = el().querySelector('[data-testid="team"]')!;
    expect(eintrag.querySelector('img')!.getAttribute('src')).toBe('/meilensteine/vogel.svg');
    expect(eintrag.querySelector('[data-testid="team-motiv-name"]')!.textContent).toContain('Motiv: Vogel');
  });

  it('zeigt ohne Schalter teams und ohne eigene Teams keine Karte (200 statt 404, Saal)', () => {
    laden(stand({ teams_aktiv: false, teams: [], oeffentlich_verfuegbar: false }));

    expect(el().querySelector('[data-testid="meine-teams"]')).toBeNull();
  });

  it('zeigt ohne Schalter teams bei einem älteren Backend (404) keine Karte', () => {
    http.expectOne(`${URL}/meine`).flush({ detail: 'Not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="meine-teams"]')).toBeNull();
  });

  it('zeigt bei Schalter teams aus die eigenen Teams weiter, mit „Team verlassen“ und ohne Umschalter', () => {
    laden(stand({ teams_aktiv: false }));

    expect(el().querySelector('[data-testid="meine-teams"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="teams-aus"]')!.textContent).toContain('weiter ansehen und verlassen');
    expect(el().querySelectorAll('[data-testid="verlassen"]').length).toBe(2);
    expect(el().querySelector('mat-slide-toggle')).toBeNull();
  });

  it('blendet die Karte bei Schalter teams aus aus, sobald keine eigenen Teams mehr da sind', () => {
    laden(stand({ teams_aktiv: false, teams: [] }));

    expect(el().querySelector('[data-testid="meine-teams"]')).toBeNull();
  });

  it('sagt ohne Teams in einem Satz, woher Teams kommen', () => {
    laden(stand({ teams: [] }));

    expect(el().querySelector('[data-testid="leer"]')!.textContent).toBe('Teams entstehen über Einladungslinks, zum Beispiel am Stand. Sobald du einem beitrittst, steht es hier.');
    expect(el().querySelector('ul')).toBeNull();
  });

  it('fehlt der Umschalter, solange teams_oeffentlich aus ist', () => {
    laden(stand());

    expect(el().querySelector('[data-testid="oeffentlich"]')).toBeNull();
    expect(el().querySelector('mat-slide-toggle')).toBeNull();
  });

  it('gibt die Einwilligung mit dem Wortlaut vor Augen und sagt den neuen Stand', () => {
    laden(stand({ oeffentlich_verfuegbar: true, oeffentlich_kennung: 'team-oeffentlich-2026-11-25', oeffentlich_text: WORTLAUT }));

    const block = el().querySelector('[data-testid="oeffentlich"]')!;
    expect(block.textContent).toContain(WORTLAUT);
    const knopf = block.querySelector('mat-slide-toggle button') as HTMLButtonElement;
    expect(knopf.getAttribute('aria-checked')).toBe('false');
    expect(knopf.getAttribute('aria-describedby')).toContain('oeffentlich-wortlaut');
    knopf.click();
    fixture.detectChanges();

    const anfrage = http.expectOne(`${URL}/oeffentlich`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ zeigen: true, wortlaut: 'team-oeffentlich-2026-11-25' });
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="sichtbarkeit"]')!.textContent).toContain('Andere Angemeldete sehen an deinem Namen');
    expect(el().querySelector('[role="status"]')!.textContent).toContain('stehen jetzt an deinem Namen');
    // Die Karte laedt nach der Handlung selbst nach
    http.expectOne(`${URL}/meine`).flush(
      stand({ oeffentlich_verfuegbar: true, oeffentlich_zeigen: true, oeffentlich_kennung: 'team-oeffentlich-2026-11-25', oeffentlich_text: WORTLAUT }),
    );
  });

  it('verlässt ein Team erst nach der Rückfrage und nimmt es sofort aus der Liste', () => {
    laden(stand());
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

    (el().querySelector('[data-testid="verlassen"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual(verlassenFrage(stand().teams[0]));
    const anfrage = http.expectOne(`${URL}/meine/m1`);
    expect(anfrage.request.method).toBe('DELETE');
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="team"]')).toBeNull();
    expect(el().querySelectorAll('[data-testid="team-vergangen"]').length).toBe(1);
    expect(el().querySelector('[role="status"]')!.textContent).toContain('Team BDK 26 Berlin verlassen');
    http.expectOne(`${URL}/meine`).flush(stand({ teams: [stand().teams[1]] }));
  });

  it('setzt den Fokus nach „Team verlassen“ auf die Überschrift, nicht auf <body> (WCAG 2.4.3)', async () => {
    document.body.appendChild(fixture.nativeElement);
    laden(stand());
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    const knopf = el().querySelector('[data-testid="verlassen"]') as HTMLButtonElement;
    knopf.focus();

    knopf.click();
    http.expectOne(`${URL}/meine/m1`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(el().querySelector('#meine-teams-titel'));
    http.expectOne(`${URL}/meine`).flush(stand({ teams: [stand().teams[1]] }));
    fixture.nativeElement.remove();
  });

  it('meldet nach jedem Stand und nach dem letzten Verlassen, ob sie etwas zeigt (Reiter Teams)', () => {
    const meldungen: boolean[] = [];
    fixture.componentInstance.sichtbarGemeldet.subscribe((sichtbar) => meldungen.push(sichtbar));
    laden(stand({ teams_aktiv: false, teams: [stand().teams[0]] }));
    expect(meldungen).toEqual([true]);

    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    (el().querySelector('[data-testid="verlassen"]') as HTMLButtonElement).click();
    http.expectOne(`${URL}/meine/m1`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(meldungen).toEqual([true, false]);
    http.match(`${URL}/meine`).forEach((r) => r.flush(stand({ teams_aktiv: false, teams: [] })));
  });

  it('verlässt kein Team, wenn die Rückfrage abgebrochen wird', () => {
    laden(stand());
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

    (el().querySelector('[data-testid="verlassen"]') as HTMLButtonElement).click();

    http.expectNone(`${URL}/meine/m1`);
    expect(el().textContent).toContain('BDK 26 Berlin');
  });

  it('nennt das Team im Namen des Knopfs „Team verlassen“', () => {
    laden(stand());

    const knopf = el().querySelector('[data-testid="verlassen"]')!;
    expect(knopf.textContent!.trim()).toBe('Team verlassen');
    expect(knopf.getAttribute('aria-label')).toBe('Team verlassen: BDK 26 Berlin, Saison 2026');
  });
  describe('Team-Fortschritt und Team-Quest', () => {
    const wirkung = {
      woche: '2026-11-16',
      waechst_noch: false,
      beitraege: 'rund 15',
      bewertungen: 'weniger als 10',
      gepostet: 'rund 40',
    };
    const quest = {
      woche: '2026-11-23',
      ziel: 4,
      thema: 'energie-heizen',
      thema_name: 'Energie und Heizen',
      thema_motiv: 'themen/energie-heizen.svg',
      vorige_geschafft: false,
      vorige_thema_name: null,
    };

    /** Vor der gezeigten Woche beigetreten, wenn nicht anders gesagt. */
    function mit(teil: Partial<MeinTeam>): MeineTeams {
      return stand({ teams: [team({ id: 'm1', eingetreten_am: '2026-11-10', ...teil })] });
    }

    it('zeigt statt einer Woche vor dem eigenen Beitritt „Eure erste gemeinsame Woche läuft“ (UX-Review 26.11.)', () => {
      // Beigetreten am Donnerstag der BDK; gezeigt würde die Vorwoche 16.11. bis 22.11.
      laden(mit({ wirkung, quest: { ...quest, vorige_geschafft: true, vorige_thema_name: 'Klima' }, eingetreten_am: '2026-11-26' }));

      expect(el().querySelector('[data-testid="team-erste-woche"]')!.textContent).toContain(
        'Eure erste gemeinsame Woche läuft. Am Montag seht ihr hier, was ihr zusammen geschafft habt.',
      );
      expect(el().querySelector('[data-testid="team-zahlen"]')).toBeNull();
      expect(el().textContent).not.toContain('Letzte Woche gemeinsam');
      expect(el().textContent).not.toContain('weniger als 10');
      // Die Quest: ein „geschafft“ aus der Zeit davor nicht (das Wochenziel steht nur grau unter „Zum Sammeln“)
      expect(el().querySelector('[data-testid="quest-geschafft"]')).toBeNull();
    });

    it('zeigt die Woche, wenn der Beitritt in ihr lag (bis Sonntag)', () => {
      laden(mit({ wirkung, eingetreten_am: '2026-11-22' }));
      expect(el().querySelector('[data-testid="team-zahlen"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="team-erste-woche"]')).toBeNull();
    });

    it('unter 5 Mitgliedern bleibt „wächst noch“, auch in der ersten Woche', () => {
      laden(mit({ wirkung: { ...wirkung, waechst_noch: true }, eingetreten_am: '2026-11-26' }));
      expect(el().querySelector('[data-testid="team-waechst"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="team-erste-woche"]')).toBeNull();
    });

    it('zeigt die abgeschlossene Woche mit den gerundeten Texten des Servers', () => {
      laden(mit({ wirkung }));

      const block = el().querySelector('[data-testid="team-fortschritt"]')!;
      expect(block.textContent).toContain('Letzte Woche gemeinsam (16.11. bis 22.11.)');
      const zahlen = block.querySelector('[data-testid="team-zahlen"]')!;
      expect(zahlen.textContent).toContain('Beiträge');
      expect(zahlen.textContent).toContain('rund 15');
      expect(zahlen.textContent).toContain('weniger als 10');
      expect(zahlen.textContent).toContain('„Ja, gepostet“');
      expect(zahlen.textContent).toContain('rund 40');
      expect(zahlen.getAttribute('aria-labelledby')).toBe('wirkung-m1');
      expect(el().querySelector('#wirkung-m1')).not.toBeNull();
    });

    it('Häppchen (#936): nur „geschafft“ der Vorwoche und ihre Zahl, kein Ziel der laufenden Woche (13.12.2026)', () => {
      laden(mit({ wirkung: { ...wirkung, haeppchen: 'rund 10' }, quest, haeppchen_ziel: { ziel: 4, vorige_geschafft: true } }));

      expect(el().querySelector('[data-testid="team-haeppchen"]')!.textContent).toContain('rund 10');
      const ziel = el().querySelector('[data-testid="haeppchen-ziel"]')!.textContent!;
      expect(ziel).toContain('Letzte Woche Häppchen-Ziel geschafft.');
      expect(ziel).not.toMatch(/Diese Woche|4 Häppchen|kontern/);
      expect(el().querySelector('[data-testid="haeppchen-ziel"] a')).toBeNull();
    });

    it('Häppchen-Ziel nicht geschafft: keine Zeile', () => {
      laden(mit({ wirkung, haeppchen_ziel: { ziel: 4, vorige_geschafft: false } }));
      expect(el().querySelector('[data-testid="haeppchen-ziel"]')).toBeNull();
    });

    it('Häppchen-Ziel geschafft, aber vor dem eigenen Beitritt: keine Zeile', () => {
      laden(mit({ wirkung, haeppchen_ziel: { ziel: 4, vorige_geschafft: true }, eingetreten_am: '2026-11-26' }));
      expect(el().querySelector('[data-testid="haeppchen-ziel"]')).toBeNull();
    });

    it('sagt unter 5 Mitgliedern nur, dass das Team noch wächst', () => {
      laden(mit({ wirkung: { ...wirkung, waechst_noch: true, beitraege: null, bewertungen: null, gepostet: null } }));

      expect(el().querySelector('[data-testid="team-waechst"]')!.textContent).toContain(
        'Euer Team wächst noch, ab 5 zeigen wir eure gemeinsame Wirkung.',
      );
      expect(el().querySelector('[data-testid="team-zahlen"]')).toBeNull();
    });

    // 13./14.12.2026: Erfolge zeigen; was erreichbar ist, hinten grau als Platz, ohne Stand und ohne Aufruf
    it('zeigt das Wochenziel hinten grau unter „Zum Sammeln“, ohne Stand und ohne Link', () => {
      laden(mit({ wirkung, quest }));

      expect(el().querySelector('[data-testid="quest-ziel"]')).toBeNull();
      const sammeln = el().querySelector('[data-testid="team-sammeln"]')!;
      expect(sammeln.querySelector('h3')!.textContent!.trim()).toBe('Zum Sammeln');
      const platz = sammeln.querySelector('[data-testid="platz-wochenziel"]')!;
      expect(platz.textContent).toContain('Wochenziel');
      expect(platz.querySelector('[data-testid="platz-weg"]')!.textContent!.trim()).toBe(
        'Gemeinsam 4-mal beitragen, bewerten oder „Ja, gepostet“ melden. Gern im Thema Energie und Heizen.',
      );
      expect(sammeln.querySelector('a, button, .duell-balken, [role="progressbar"]')).toBeNull();
      expect(sammeln.textContent).not.toMatch(/noch \d|\d+ von \d+|diese Woche/i);
      // Hinten: nach dem Fortschritt der Vorwoche
      const fortschritt = el().querySelector('[data-testid="team-fortschritt"]')!;
      expect(fortschritt.compareDocumentPosition(sammeln) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(el().querySelector('a[href="/hier-fehlt-eine-antwort"]')).toBeNull();
      expect(el().querySelector('[data-testid="quest-geschafft"]')).toBeNull();
    });

    it('Wochenziel ohne Thema: nur der Weg, kein „Gern im Thema“', () => {
      laden(mit({ wirkung, quest: { ...quest, thema: null, thema_name: null, thema_motiv: null } }));
      expect(el().querySelector('[data-testid="platz-wochenziel"] [data-testid="platz-weg"]')!.textContent!.trim()).toBe(
        'Gemeinsam 4-mal beitragen, bewerten oder „Ja, gepostet“ melden.',
      );
    });

    it('Häppchen-Ziel hinten grau als Platz, auch ohne Team-Quest', () => {
      laden(mit({ wirkung, haeppchen_ziel: { ziel: 4, vorige_geschafft: false } }));
      const platz = el().querySelector('[data-testid="platz-haeppchen"]')!;
      expect(platz.textContent).toContain('Häppchen-Ziel');
      expect(platz.querySelector('[data-testid="platz-weg"]')!.textContent!.trim()).toBe('Gemeinsam 4 Häppchen üben.');
      expect(el().querySelector('[data-testid="platz-wochenziel"]')).toBeNull();
    });

    it('ohne Quest-Ziel und ohne Häppchen-Ziel kein „Zum Sammeln“', () => {
      laden(mit({ wirkung, quest: { ...quest, ziel: null } }));
      expect(el().querySelector('[data-testid="team-sammeln"]')).toBeNull();
    });

    it('mit Live-Stand (team_live) kein grauer Wochenziel-Platz: dort stehen die Drittel', () => {
      const live = { laeuft_noch: false, mitglieder: 20, bis: 14, tagessumme: 'rund 30', quest_stufe: 1, hinweis_neu: false };
      laden(mit({ wirkung, quest, live }));
      expect(el().querySelector('[data-testid="platz-wochenziel"]')).toBeNull();
    });

    it('Live-Stand mit Quest-Stufe 0: keine Drittel-Zeile, also bleibt der graue Platz', () => {
      const live = { laeuft_noch: false, mitglieder: 20, bis: 14, tagessumme: 'rund 30', quest_stufe: 0, hinweis_neu: false };
      laden(mit({ wirkung, quest, live }));
      expect(el().querySelector('[data-testid="team-live-quest"]')).toBeNull();
      expect(el().querySelector('[data-testid="platz-wochenziel"]')).not.toBeNull();
    });

    it('vergangene Saison: kein „Zum Sammeln“', () => {
      laden(mit({ wirkung, quest, haeppchen_ziel: { ziel: 4, vorige_geschafft: false }, aktuelle_saison: false }));
      expect(el().querySelector('[data-testid="team-sammeln"]')).toBeNull();
    });

    it('Zeichen der Plätze sind nur Bild (aria-hidden), der Zustand steht in der Überschrift', () => {
      laden(mit({ wirkung, quest }));
      const zeichen = el().querySelector('[data-testid="platz-wochenziel"] .team-platz-zeichen')!;
      expect(zeichen.getAttribute('aria-hidden')).toBe('true');
    });

    it('sagt nach Wochenende nur „geschafft“, ein verfehltes Ziel nie', () => {
      laden(mit({ quest: { ...quest, vorige_geschafft: true, vorige_thema_name: 'Klima' } }));
      expect(el().querySelector('[data-testid="quest-geschafft"]')!.textContent).toContain(
        'Euer Wochenziel letzte Woche im Beet Klima ist geschafft. Danke, dass du dabei bist.',
      );
      expect(el().textContent).not.toContain('verfehlt');
      expect(el().textContent).not.toContain('nicht geschafft');
    });

    it('fehlt ohne Schalter (Felder null) und bei vergangenen Saisons', () => {
      laden(
        stand({
          teams: [
            team({ id: 'm1', wirkung: null, quest: null }),
            team({ id: 'm2', saison: '2025', aktuelle_saison: false, wirkung, quest }),
          ],
        }),
      );

      expect(el().querySelector('[data-testid="team-fortschritt"]')).toBeNull();
    });

    describe('Team-Stand (Schalter team_stand, Jura-Linie 08.12.2026)', () => {
      const SATZ =
        'Bei Beiträgen, Bewertungen und „Ja, gepostet“ seid ihr letzte Woche noch unter 10. Jeder Beitrag, jede Bewertung und jedes „Ja, gepostet“ bringt euch der ersten Zahl näher.';
      const klein = { ...wirkung, beitraege: 'weniger als 10', gepostet: 'weniger als 10', alle_unter_zehn: true };

      it('kleines Team: ein Satz statt dreimal „weniger als 10“, auch bei null', () => {
        laden(mit({ wirkung: klein }));

        const block = el().querySelector('[data-testid="team-fortschritt"]')!;
        expect(block.textContent).toContain('Letzte Woche gemeinsam (16.11. bis 22.11.)');
        expect(el().querySelector('[data-testid="team-unter-zehn"]')!.textContent!.trim()).toBe(SATZ);
        expect(el().querySelector('[data-testid="team-zahlen"]')).toBeNull();
        expect(block.textContent).not.toContain('weniger als 10');
      });

      it('mit Häppchen (haeppchen_punkte): die Zeile „Häppchen geschafft“ steht neben dem Satz', () => {
        laden(mit({ wirkung: { ...klein, haeppchen: 'weniger als 10' } }));

        expect(el().querySelector('[data-testid="team-unter-zehn"]')!.textContent!.trim()).toBe(SATZ);
        const zahlen = el().querySelector('[data-testid="team-zahlen"]')!;
        expect(zahlen.querySelectorAll('dt').length).toBe(1);
        expect(el().querySelector('[data-testid="team-haeppchen"]')!.textContent).toContain('Häppchen geschafft');
        expect(el().querySelector('[data-testid="team-haeppchen"]')!.textContent).toContain('weniger als 10');
        expect(zahlen.textContent).not.toContain('Beiträge');
      });

      it('ist eine Art ab 10, bleiben die drei Zeilen', () => {
        laden(mit({ wirkung: { ...wirkung, alle_unter_zehn: false } }));

        expect(el().querySelector('[data-testid="team-zahlen"]')).not.toBeNull();
        expect(el().querySelector('[data-testid="team-unter-zehn"]')).toBeNull();
      });

      it('ohne Schalter (Feld fehlt oder null) die drei Zeilen wie bisher', () => {
        laden(mit({ wirkung: { ...klein, alle_unter_zehn: null } }));

        expect(el().querySelector('[data-testid="team-zahlen"]')).not.toBeNull();
        expect(el().querySelector('[data-testid="team-unter-zehn"]')).toBeNull();
      });
    });
  });

  describe('Team live (Basisfunktion)', () => {
    const live: TeamLive = {
      laeuft_noch: false,
      mitglieder: 40,
      bis: 14,
      tagessumme: 'rund 80',
      quest_stufe: 2,
      hinweis_neu: false,
    };
    const HINWEIS =
      'Neu: Ab jetzt siehst du die Summe deines Teams auch für den Vortag, an angekündigten Veranstaltungstagen zur ' +
      'vollen Stunde, nie mit einzelnen Namen. ' +
      'Mehr in der Datenschutzerklärung.';

    function mit(teil: Partial<TeamLive>, extra: Partial<MeinTeam> = {}): MeineTeams {
      return stand({ teams: [team({ id: 'm1', eingetreten_am: '2026-11-10', live: { ...live, ...teil }, ...extra })] });
    }

    function text(testid: string): string | null {
      return el().querySelector(`[data-testid="${testid}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    }

    it('zeigt die Tagessumme bis zur vollen Stunde, die Mitglieder und die Quest-Stufe', () => {
      laden(mit({}));

      expect(text('team-live-tag')).toBe('Heute bis 14 Uhr: rund 80');
      expect(text('team-live-mitglieder')).toBe('Mindestens 40 sind dabei.');
      expect(text('team-live-quest')).toBe('Euer Wochenziel: zwei Drittel geschafft.');
      expect(el().querySelector('[data-testid="team-live-stunde"]')).toBeNull();
    });

    it('Alltag: zeigt den Stand des Vortags', () => {
      laden(mit({ vortag: true, bis: null, tagessumme: 'rund 30' }));

      expect(text('team-live-tag')).toBe('Gestern: rund 30');
      expect(text('team-live-mitglieder')).toBe('Mindestens 40 sind dabei.');
    });

    it('Alltag: unter zehn Beitragenden am Vortag keine Zahl', () => {
      laden(mit({ vortag: true, bis: null, tagessumme: null }));

      expect(text('team-live-tag')).toBe('Gestern: weniger als 10 haben beigetragen.');
    });

    it('sagt „läuft noch“, solange heute nichts freigegeben ist', () => {
      laden(mit({ bis: null, tagessumme: null, laeuft_noch: true, quest_stufe: 0 }));

      expect(text('team-live-tag')).toBe('Heute: läuft noch');
      expect(el().querySelector('[data-testid="team-live-quest"]')).toBeNull();
    });

    it('nennt neben der Tagessumme, dass die letzte Stunde noch läuft', () => {
      laden(mit({ laeuft_noch: true, tagessumme: 'weniger als 10', bis: 11 }));

      expect(text('team-live-tag')).toBe('Heute bis 11 Uhr: weniger als 10 · Die letzte Stunde läuft noch.');
    });

    const STUFEN: [number | null, string | null][] = [
      [1, 'Euer Wochenziel: ein Drittel geschafft.'],
      [3, 'Euer Wochenziel ist geschafft. Danke, dass du dabei bist.'],
      [null, null],
    ];
    for (const [stufe, erwartet] of STUFEN) {
      it(`Quest-Stufe ${stufe}: ${erwartet ?? 'ohne Quest nichts'}`, () => {
        laden(mit({ quest_stufe: stufe }));
        expect(text('team-live-quest')).toBe(erwartet);
      });
    }

    it('fehlt ohne Live-Stand (null) und bei vergangenen Saisons', () => {
      laden(stand({ teams: [team({ id: 'm1', live: null }), team({ id: 'm2', aktuelle_saison: false, live })] }));

      expect(el().querySelector('[data-testid="team-live"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-live-hinweis"]')).toBeNull();
    });

    it('zeigt Bestandsmitgliedern den Hinweis wortgleich aus der Akte, mit Verweis auf die Erklärung', () => {
      laden(mit({ hinweis_neu: true }));

      expect(text('team-live-hinweis')).toBe(HINWEIS);
      const verweis = el().querySelector('[data-testid="team-live-hinweis"] a')!;
      expect(verweis.getAttribute('href')).toBe('/datenschutz#teams');
    });

    it('zeigt den Hinweis nur, wenn der Server ihn meldet', () => {
      laden(mit({ hinweis_neu: false }));

      expect(el().querySelector('[data-testid="team-live-hinweis"]')).toBeNull();
    });

    it('zeigt den Hinweis einmal je Sitzung: in der Karte bleibt er, eine neue Karte zeigt ihn nicht mehr', () => {
      laden(mit({ hinweis_neu: true }));
      expect(el().querySelector('[data-testid="team-live-hinweis"]')).not.toBeNull();

      const zweite = TestBed.createComponent(MeineTeamsComponent);
      zweite.detectChanges();
      http.expectOne(`${URL}/meine`).flush(mit({ hinweis_neu: true }));
      zweite.detectChanges();

      expect((zweite.nativeElement as HTMLElement).querySelector('[data-testid="team-live-hinweis"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-live-hinweis"]')).not.toBeNull();
      zweite.destroy();
    });
  });

  describe('Hinweis nach der Umbenennung in ein Team nach Gruppe', () => {
    const WORTLAUT_HINWEIS =
      'Dein Team heißt jetzt ‚Initiative Sonnenfeld‘, mit Zustimmung der Gruppe, und gilt für die ganze Saison. ' +
      'Verantwortlich ist allein die Netzbegrünung; die Gruppe bekommt keine Daten über dich. ' +
      'Du kannst jederzeit ‚Team verlassen‘.';

    function umbenannt(hinweis: boolean): MeineTeams {
      return stand({ teams: [team({ id: 'm1', team_name: 'Initiative Sonnenfeld', umbenennung_hinweis: hinweis })] });
    }

    it('zeigt ihn wörtlich und meldet ihn einmal als gesehen; nachgeladen bleibt er in der Karte stehen', () => {
      laden(umbenannt(true));

      expect(el().querySelector('[data-testid="team-umbenennung-hinweis"]')!.textContent!.trim()).toBe(WORTLAUT_HINWEIS);
      const gesehen = http.expectOne(`${URL}/meine/m1/umbenennung-gesehen`);
      expect(gesehen.request.method).toBe('POST');
      gesehen.flush(null, { status: 204, statusText: 'No Content' });

      // Der Server meldet ihn danach nicht mehr; in dieser Karte steht er bis zum Schließen
      fixture.componentInstance['anstoss$'].next();
      http.expectOne(`${URL}/meine`).flush(umbenannt(false));
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="team-umbenennung-hinweis"]')).not.toBeNull();
      http.expectNone(`${URL}/meine/m1/umbenennung-gesehen`);
    });

    it('lässt bei einem Team einer vergangenen Saison „und gilt für die ganze Saison“ weg', () => {
      laden(
        stand({
          teams: [
            team({
              id: 'm1',
              team_name: 'Initiative Sonnenfeld',
              saison: '2025',
              aktuelle_saison: false,
              umbenennung_hinweis: true,
            }),
          ],
        }),
      );

      expect(el().querySelector('[data-testid="team-umbenennung-hinweis"]')!.textContent!.trim()).toBe(
        'Dein Team heißt jetzt ‚Initiative Sonnenfeld‘, mit Zustimmung der Gruppe. ' +
          'Verantwortlich ist allein die Netzbegrünung; die Gruppe bekommt keine Daten über dich. ' +
          'Du kannst jederzeit ‚Team verlassen‘.',
      );
      http.expectOne(`${URL}/meine/m1/umbenennung-gesehen`).flush(null, { status: 204, statusText: 'No Content' });
    });

    it('fehlt ohne Meldung des Servers', () => {
      laden(umbenannt(false));

      expect(el().querySelector('[data-testid="team-umbenennung-hinweis"]')).toBeNull();
      http.expectNone(`${URL}/meine/m1/umbenennung-gesehen`);
    });
  });

  describe('Leute einladen', () => {
    /** Der Knopf am (einzigen) Team der aktuellen Saison, m1. */
    function knopf(): HTMLButtonElement {
      return el().querySelector('[data-testid="team"] [data-testid="einladen"]') as HTMLButtonElement;
    }

    function aufklappen(): void {
      knopf().click();
      fixture.detectChanges();
    }

    it('steht nur an Teams der aktuellen Saison', () => {
      laden(stand());

      expect(el().querySelectorAll('[data-testid="einladen"]').length).toBe(1);
      expect(el().querySelector('[data-testid="team-vergangen"] [data-testid="einladen"]')).toBeNull();
    });

    it('fehlt, wenn der Schalter teams aus ist', () => {
      laden(stand({ teams_aktiv: false }));

      expect(el().querySelector('[data-testid="einladen"]')).toBeNull();
    });

    it('zeigt den offenen Teamlink dieses Teams mit „Noch Plätze frei“, ohne Zahl', () => {
      laden(stand());
      aufklappen();
      expect(knopf().getAttribute('aria-expanded')).toBe('true');
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'Ab3dEf6hIj9kLm2nOp4qRs', plaetze: 'viele' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-satz"]')!.textContent!.trim()).toBe(
        'Bring Leute mit: Über diesen Link kommen sie ins Team BDK 26 Berlin. Noch Plätze frei.',
      );
      expect(el().querySelector('[data-testid="einladen-feld"]')!.textContent).not.toMatch(/\d+ Pl/);
      const link = el().querySelector('[data-testid="einladen-link"]') as HTMLInputElement;
      expect(link.value).toBe(`${window.location.origin}/einladung#Ab3dEf6hIj9kLm2nOp4qRs`);
      expect(el().querySelector('[data-testid="einladen-kopieren"]')).not.toBeNull();
    });

    it('sagt bei der Stufe „wenige“ „Nur noch wenige Plätze.“', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'wenige' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-satz"]')!.textContent!.trim()).toBe(
        'Bring Leute mit: Über diesen Link kommen sie ins Team BDK 26 Berlin. Nur noch wenige Plätze.',
      );
    });

    it('ohne offenen Link nur der Hinweis, kein Knopf zum Kopieren oder Teilen', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: null, plaetze: null });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-keiner"]')!.textContent!.trim()).toBe(
        'Gerade ist kein Einladungslink offen.',
      );
      expect(el().querySelector('[data-testid="einladen-link"]')).toBeNull();
      expect(el().querySelector('[data-testid="einladen-kopieren"]')).toBeNull();
      expect(el().querySelector('[data-testid="einladen-teilen"]')).toBeNull();
    });

    it('404 (nicht mehr im Team): Hinweis statt Link, und die Liste lädt nach', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush(null, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-keiner"]')).not.toBeNull();
      http.expectOne(`${URL}/meine`).flush(stand({ teams: [] }));
    });

    it('anderer Fehler: Hinweis zum erneuten Versuch', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-fehler"]')).not.toBeNull();
    });

    it('kopiert den Link und zeigt „Kopiert“', () => {
      const clipboard = TestBed.inject(Clipboard);
      spyOn(clipboard, 'copy').and.returnValue(true);
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'wenige' });
      fixture.detectChanges();

      (el().querySelector('[data-testid="einladen-kopieren"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(clipboard.copy).toHaveBeenCalledWith(`${window.location.origin}/einladung#abc`);
      expect(el().querySelector('[data-testid="einladen-kopieren"]')!.textContent!.trim()).toBe('Kopiert');
    });

    it('teilt über das Teilen-Menü mit Link und kurzem Text', () => {
      const teilen = spyOn(TestBed.inject(TeilenService), 'teilen').and.resolveTo('geteilt');
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'wenige' });
      fixture.detectChanges();

      fixture.componentInstance.einladenTeilen(stand().teams[0]);

      expect(teilen).toHaveBeenCalledWith({
        url: `${window.location.origin}/einladung#abc`,
        text: 'Komm ins Team BDK 26 Berlin bei Gut gesagt:',
        titel: 'Team BDK 26 Berlin',
      });
    });

    it('scheitert das Kopieren, steht ein Hinweis da', () => {
      spyOn(TestBed.inject(Clipboard), 'copy').and.returnValue(false);
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'wenige' });
      fixture.detectChanges();

      (el().querySelector('[data-testid="einladen-kopieren"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-kopieren-fehler"]')!.textContent).toContain('Kopieren hat nicht geklappt');
      expect(el().querySelector('[data-testid="einladen-kopieren"]')!.textContent!.trim()).toBe('Link kopieren');
    });

    it('verweist erst aufgeklappt per aria-controls aufs Feld, das Ergebnisse ansagt', () => {
      laden(stand());
      expect(knopf().getAttribute('aria-expanded')).toBe('false');
      expect(knopf().hasAttribute('aria-controls')).toBeFalse();

      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: null, plaetze: null });
      fixture.detectChanges();

      const feld = el().querySelector('[data-testid="einladen-feld"]')!;
      expect(knopf().getAttribute('aria-controls')).toBe(feld.id);
      expect(feld.getAttribute('aria-live')).toBe('polite');
    });

    it('behält beim Nachladen den Fokus im offenen Feld', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'viele' });
      fixture.detectChanges();
      const kopieren = el().querySelector('[data-testid="einladen-kopieren"]') as HTMLButtonElement;
      kopieren.focus();
      expect(document.activeElement).toBe(kopieren);

      // Neuer Stand mit neuen Objekten, wie beim Nachladen alle 30 s
      (fixture.componentInstance as unknown as { anstoss$: { next(): void } }).anstoss$.next();
      http.expectOne(`${URL}/meine`).flush(stand());
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladen-kopieren"]')).toBe(kopieren);
      expect(document.activeElement).toBe(kopieren);
    });

    it('klappt beim zweiten Klick wieder zu', () => {
      laden(stand());
      aufklappen();
      http.expectOne(`${URL}/meine/m1/teamlink`).flush({ code: 'abc', plaetze: 'wenige' });
      fixture.detectChanges();
      aufklappen();

      expect(el().querySelector('[data-testid="einladen-feld"]')).toBeNull();
      expect(knopf().getAttribute('aria-expanded')).toBe('false');
    });
  });
});

import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { FortschrittComponent, SAISON_WARTEZEIT_MS, punkteSatz } from './fortschritt.component';
import { FortschrittStandService } from './fortschritt-navigation';
import { SpielgefuehlComponent } from '../meine-beitraege/spielgefuehl.component';
import { MeilensteineComponent } from '../meine-beitraege/meilensteine.component';
import { PunkteComponent } from '../meine-beitraege/punkte.component';
import { RanglisteComponent } from '../meine-beitraege/rangliste.component';
import { MeineTeamsComponent } from '../meine-beitraege/meine-teams.component';
import { PunkteflugComponent } from '../shared/punkteflug/punkteflug.component';
import { MeineTeams, TeamsService } from '../services/teams.service';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { SaisonBalken, SaisonService } from '../services/saison.service';

/** Platzhalter der Karten; ihre Inhalte prüfen ihre eigenen Specs. */
@Component({ selector: 'app-spielgefuehl', standalone: true, template: '' })
class SpielgefuehlAttrappe {
  @Input() modus = 'budget';
}
@Component({ selector: 'app-meilensteine', standalone: true, template: '' })
class MeilensteineAttrappe {}
@Component({ selector: 'app-punkte', standalone: true, template: '' })
class PunkteAttrappe {}
@Component({ selector: 'app-rangliste', standalone: true, template: '' })
class RanglisteAttrappe {
  @Input() wahlPfad = '/einwilligung';
  @Input() wahlAnker = 'spielgefuehl';
  @Output() readonly einladungSichtbar = new EventEmitter<boolean>();
}
@Component({ selector: 'app-meine-teams', standalone: true, template: '' })
class MeineTeamsAttrappe {
  @Output() readonly sichtbarGemeldet = new EventEmitter<boolean>();
}
@Component({ selector: 'app-punkteflug', standalone: true, template: '' })
class PunkteflugAttrappe {
  @Input() ort = 'rand';
}

/**
 * Seite „Fortschritt“ (Sebastian 01.12.): Spielgefühl aus oder offen → die Wahl als Einladung und
 * darunter Teams; an → Reiter „Rangliste“ · Teams · Meilensteine, die Wahl in den
 * Datenschutz-Einstellungen.
 */
describe('FortschrittComponent', () => {
  let fixture: ComponentFixture<FortschrittComponent>;
  let stand$: BehaviorSubject<any>;
  let neuerMeilenstein$: BehaviorSubject<boolean>;
  let punkte$: BehaviorSubject<number | null>;
  let wirkung$: BehaviorSubject<number | null>;
  let punkteGeklaert$: BehaviorSubject<boolean>;
  let gesehen: jasmine.Spy;
  let tabParam: string | null;
  let params$: BehaviorSubject<any>;
  /** Antwort von GET /teams/meine; Standard: Paket Teams an, keine eigenen Teams. */
  let teamsAntwort: Observable<MeineTeams>;
  /** Antwort von GET /saisons/aktuell; wie echt erst nach dem Aufbau der Seite. */
  let saison$: Subject<SaisonBalken | null>;

  function teams(felder: Partial<MeineTeams> = {}): Observable<MeineTeams> {
    return of({
      teams_aktiv: true,
      aktuelle_saison: '2026',
      oeffentlich_verfuegbar: false,
      oeffentlich_zeigen: null,
      oeffentlich_kennung: null,
      oeffentlich_text: null,
      teams: [],
      ...felder,
    });
  }

  function stand(stufe: string | null): any {
    return { stufe, mit_anzeigename: null, aktueller_wortlaut: { stufen: [], namenswahl: {} } };
  }

  async function erstellen(anfang: any = undefined, punkteAktiv = true): Promise<void> {
    stand$ = new BehaviorSubject<any>(anfang);
    params$ = new BehaviorSubject<any>(convertToParamMap(tabParam ? { tab: tabParam } : {}));
    neuerMeilenstein$ = new BehaviorSubject<boolean>(false);
    punkte$ = new BehaviorSubject<number | null>(null);
    wirkung$ = new BehaviorSubject<number | null>(null);
    punkteGeklaert$ = new BehaviorSubject<boolean>(true);
    gesehen = jasmine.createSpy('meilensteineGesehen').and.callFake(() => neuerMeilenstein$.next(false));
    TestBed.configureTestingModule({
      imports: [FortschrittComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params$ } },
        { provide: SpielgefuehlService, useValue: { stand$ } },
        { provide: UsageTrackingService, useValue: { punkteStatus: () => of({ aktiv: punkteAktiv, abzeichen_sichtbar: false }) } },
        { provide: TeamsService, useValue: { meine: () => teamsAntwort } },
        { provide: SaisonService, useValue: { aktuell: () => saison$ } },
        {
          provide: FortschrittStandService,
          useValue: { neuerMeilenstein$, punkte$, wirkung$, punkteGeklaert$, aktualisieren: jasmine.createSpy('aktualisieren'), meilensteineGesehen: gesehen },
        },
      ],
    });
    TestBed.overrideComponent(FortschrittComponent, {
      remove: { imports: [SpielgefuehlComponent, MeilensteineComponent, PunkteComponent, RanglisteComponent, MeineTeamsComponent, PunkteflugComponent] },
      add: { imports: [SpielgefuehlAttrappe, MeilensteineAttrappe, PunkteAttrappe, RanglisteAttrappe, MeineTeamsAttrappe, PunkteflugAttrappe] },
    });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(FortschrittComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    tabParam = null;
    saison$ = new Subject();
    teamsAntwort = teams();
  });

  function element(selektor: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selektor);
  }

  function tabs(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'));
  }

  function sichtbar(selektor: string): boolean {
    const el = element(selektor);
    return !!el && !el.closest('[hidden]');
  }

  function aktiv(): string {
    return tabs().find((t) => t.getAttribute('aria-selected') === 'true')!.textContent!.trim();
  }

  it('zeigt bis zum Stand nur die Karte, die ihn lädt', async () => {
    await erstellen(undefined);

    expect(element('app-spielgefuehl')).not.toBeNull();
    expect(tabs().length).toBe(0);
  });

  for (const stufe of [null, 'aus']) {
    it(`zeigt bei Spielgefühl ${stufe ?? 'offen'} die Wahl als Frage und darunter Teams, ohne Reiterleiste`, async () => {
      await erstellen(stand(stufe));

      const karte = fixture.debugElement.query((d) => d.componentInstance instanceof SpielgefuehlAttrappe)
        .componentInstance as SpielgefuehlAttrappe;
      expect(karte.modus).toBe('frage');
      expect(tabs().length).toBe(0);
      expect(element('app-punkte')).toBeNull();
      // Teams hängen nicht am Spielgefühl (Sebastian 01.12.)
      expect(sichtbar('app-meine-teams')).toBeTrue();
      expect(element('#fortschritt-bereich-teams')!.getAttribute('role')).toBeNull();
    });
  }

  it('neu gefragt (Jura 17.12.2026, b1): oben die Frage, darunter wie bisher Punkte und Reiter', async () => {
    await erstellen({ ...stand('fuer_mich'), neu_fragen: true });

    const karte = fixture.debugElement.query((d) => d.componentInstance instanceof SpielgefuehlAttrappe)
      .componentInstance as SpielgefuehlAttrappe;
    expect(karte.modus).toBe('frage');
    expect(tabs().length).toBe(3);
  });

  it('behält die Karte nach einer Wahl hier für diesen Besuch, die Reiter kommen darunter dazu', async () => {
    await erstellen(stand(null));

    stand$.next(stand('fuer_mich'));
    fixture.detectChanges();

    expect(element('app-spielgefuehl')).not.toBeNull();
    expect(tabs().length).toBe(3);
    expect(element('[data-testid="spielgefuehl-aendern"]')).toBeNull();
  });

  it('zeigt bei Stufe „Rangliste“ die Reiter „Rangliste“ · Teams · Meilensteine, oben die Punkte', async () => {
    await erstellen(stand('rangliste'));

    expect(element('app-spielgefuehl')).toBeNull();
    expect(tabs().map((t) => t.textContent!.trim())).toEqual(['Rangliste', 'Teams', 'Meilensteine']);
    expect(aktiv()).toBe('Rangliste');
    expect(sichtbar('app-rangliste')).toBeTrue();
    // Die Aufschlüsselung der Punkte steht oben hinter ⓘ, nicht mehr im Reiter (16.12.2026)
    const bereich = element('#fortschritt-bereich-rangliste')!;
    expect(Array.from(bereich.children).map((k) => k.tagName.toLowerCase())).toEqual(['app-rangliste']);
    expect(element('app-meine-teams')).toBeNull();
    // Erst beim Öffnen geladen: Meilensteine gelten sonst als gesehen
    expect(element('app-meilensteine')).toBeNull();
    const link = element('[data-testid="spielgefuehl-aendern"]') as HTMLAnchorElement;
    expect(link.textContent!.trim()).toBe('Spielgefühl ändern');
    expect(link.getAttribute('href')).toBe('/einwilligung#spielgefuehl');
  });

  // Prod-Screenshot 08.12.: Wer am Handy scrollt, schob die Reiter halb unter den festen Kopf.
  // Mit festem Kopf (app-mobile-header) klebt die Leiste direkt darunter (--kopf-klebt,
  // styles.css); main ist dafür auf dieser Seite kein Scroll-Container (overflow: clip), und
  // was per Tastatur in den Blick scrollt, landet unter Kopf und Leiste (WCAG 2.4.11).
  describe('Reiterleiste klebt unter dem festen Kopf am Handy', () => {
    let zusatz: HTMLElement[] = [];

    function dazu<T extends HTMLElement>(e: T): T {
      document.body.appendChild(e);
      zusatz.push(e);
      return e;
    }

    afterEach(() => {
      zusatz.forEach((e) => e.remove());
      zusatz = [];
      document.documentElement.style.removeProperty('--kopf-klebt');
    });

    it('klebt mit top in Kopfhöhe und liegt unter dem Kopf, über dem Inhalt', async () => {
      dazu(document.createElement('app-mobile-header'));
      document.documentElement.style.setProperty('--kopf-klebt', '57px');
      await erstellen(stand('rangliste'));

      const stil = getComputedStyle(element('[role="tablist"]')!);
      expect(stil.position).toBe('sticky');
      expect(stil.top).toBe('57px');
      expect(Number(stil.zIndex)).toBeGreaterThan(0);
      expect(Number(stil.zIndex)).toBeLessThan(100);
    });

    it('klebt ohne festen Kopf (Desktop) nicht', async () => {
      await erstellen(stand('rangliste'));

      expect(getComputedStyle(element('[role="tablist"]')!).position).not.toBe('sticky');
    });

    it('hält Fokus frei: scroll-padding-top reicht unter Kopf und gemessene Leiste', async () => {
      dazu(document.createElement('app-mobile-header'));
      document.documentElement.style.setProperty('--kopf-klebt', '57px');
      await erstellen(stand('rangliste'));
      await new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig)));

      const leiste = element('[role="tablist"]')!.getBoundingClientRect().height;
      expect(leiste).toBeGreaterThan(0);
      const abstand = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      expect(abstand).toBeGreaterThanOrEqual(57 + leiste);
    });

    it('räumt die gemessene Höhe beim Verlassen der Seite weg', async () => {
      await erstellen(stand('rangliste'));
      await new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig)));
      expect(document.documentElement.style.getPropertyValue('--reiter-hoehe')).not.toBe('');

      fixture.destroy();
      expect(document.documentElement.style.getPropertyValue('--reiter-hoehe')).toBe('');
    });

    it('schlägt mit overflow: clip die gekapselte Regel main[_ngcontent-…] { overflow: hidden }', async () => {
      dazu(document.createElement('app-mobile-header'));
      // Nachbau von app.component.css samt Kapselung, damit die Spezifität mitgeprüft ist
      const regel = dazu(document.createElement('style'));
      regel.textContent = 'main[_ngcontent-test] { overflow: hidden; }';
      const rahmen = dazu(document.createElement('main'));
      rahmen.id = 'hauptinhalt';
      rahmen.setAttribute('_ngcontent-test', '');
      const seite = rahmen.appendChild(document.createElement('div'));
      seite.className = 'fortschritt';
      seite.dataset['rundgang'] = 'fortschritt';
      seite.appendChild(document.createElement('div')).className = 'tabs';
      expect(getComputedStyle(rahmen).overflowY).toBe('clip');

      // Ohne Reiterleiste bleibt der Seitenrahmen wie überall (im Hellen ist er ab 1400 px offen, daher dunkel)
      seite.replaceChildren();
      const html = document.documentElement;
      const vorher = html.getAttribute('data-theme');
      html.setAttribute('data-theme', 'dark');
      const ohneLeiste = getComputedStyle(rahmen).overflowY;
      vorher === null ? html.removeAttribute('data-theme') : html.setAttribute('data-theme', vorher);
      expect(ohneLeiste).toBe('hidden');
    });
  });

  it('zeigt das Gemeinschaftsziel der Saison hier, auch bei Spielgefühl „Aus“ (13.12.2026: nicht mehr auf dem Start)', async () => {
    await erstellen(stand('aus'));
    expect(element('app-saison-ziel')).not.toBeNull();
  });

  describe('Erfolg der Saison zuoberst: erst wir, dann ich (Sebastian 15.12.2026)', () => {
    const balken: SaisonBalken = { name: 'Winter 2026/27', ziel: 500, erreicht: 312 };

    /** Steht die Saison vor (true) oder nach (false) der Wahl? null ohne eines von beiden. */
    function saisonVorWahl(): boolean | null {
      const saison = element('app-saison-ziel');
      const wahl = element('app-spielgefuehl');
      return saison && wahl ? !!(saison.compareDocumentPosition(wahl) & Node.DOCUMENT_POSITION_FOLLOWING) : null;
    }

    it('noch nichts gewählt: Saison oben, und die Seite erscheint erst mit ihr, damit nichts springt', async () => {
      await erstellen(stand(null));
      expect(saisonVorWahl()).toBeTrue();
      expect(fixture.nativeElement.querySelectorAll('app-saison-ziel').length).toBe(1);
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('hidden');

      saison$.next(balken);
      fixture.detectChanges();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      expect(element('app-saison-ziel')!.textContent).toContain('312-mal');
    });

    it('ohne laufende Saison oder nach einem Fehler steht gleich die Wahl da', async () => {
      await erstellen(stand(null));
      saison$.error({ status: 500 });
      fixture.detectChanges();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      expect(element('app-saison-ziel section')).toBeNull();
    });

    it('ohne laufende Saison zieht die leere Karte nach unten: Was später nachlädt, schiebt die Wahl nicht weg', async () => {
      await erstellen(stand(null));
      saison$.next(null);
      fixture.detectChanges();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      expect(saisonVorWahl()).toBeFalse();

      saison$.next(balken);
      fixture.detectChanges();
      expect(saisonVorWahl()).toBeFalse();
      expect(element('app-saison-ziel')!.textContent).toContain('312-mal');
    });

    it('fällt die Saison beim Nachladen weg, bleibt die Karte oben stehen: Die Wahl rutscht nicht hoch', async () => {
      await erstellen(stand(null));
      saison$.next(balken);
      saison$.next(null);
      fixture.detectChanges();
      expect(element('app-saison-ziel')!.textContent).toContain('312-mal');
    });

    it('kommt der Stand erst nach der Frist, bleibt die Seite sichtbar und die Saison, wo sie steht', async () => {
      jasmine.clock().install();
      try {
        await erstellen(undefined);
        jasmine.clock().tick(SAISON_WARTEZEIT_MS + 1);
        fixture.detectChanges();
        expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
        expect(saisonVorWahl()).toBeFalse();
        const karte = element('app-saison-ziel');

        stand$.next(stand(null));
        fixture.detectChanges();
        expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
        saison$.next(balken);
        fixture.detectChanges();
        expect(element('app-saison-ziel')).toBe(karte);
        expect(saisonVorWahl()).toBeFalse();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('zeigt nichts vorab: Teams und Saison sind da, der Stand noch nicht', async () => {
      await erstellen(undefined);
      saison$.next(balken);
      fixture.detectChanges();
      expect(element('app-meine-teams')).not.toBeNull();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('hidden');

      stand$.next(stand('rangliste'));
      fixture.detectChanges();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      expect(element('app-saison-ziel')!.classList).toContain('saison-oben');
    });

    it('schon gewählt und die Saison fällt aus: Die Seite steht sofort da, ohne Karte', async () => {
      await erstellen(stand('rangliste'));
      saison$.error({ status: 500 });
      fixture.detectChanges();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      expect(element('app-saison-ziel section')).toBeNull();
    });

    it('bleibt nach der Wahl für diesen Besuch oben', async () => {
      await erstellen(stand(null));
      saison$.next(balken);
      stand$.next(stand('rangliste'));
      fixture.detectChanges();
      expect(saisonVorWahl()).toBeTrue();
    });

    it('gilt auch bei „Aus“: Saison vor der Wahl', async () => {
      await erstellen(stand('aus'));
      saison$.next(balken);
      fixture.detectChanges();
      expect(saisonVorWahl()).toBeTrue();
      expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
    });

    for (const stufe of ['fuer_mich', 'rangliste'] as const) {
      it(`gilt auch bei „${stufe}“: Saison vor Pflanze, Punkten und Reitern, nur einmal`, async () => {
        await erstellen(stand(stufe));
        saison$.next(balken);
        punkte$.next(26);
        fixture.detectChanges();
        const saison = element('app-saison-ziel')!;
        for (const danach of ['app-punkteflug', '[data-testid="fortschritt-punkte"]', '[role="tablist"]']) {
          expect(!!(saison.compareDocumentPosition(element(danach)!) & Node.DOCUMENT_POSITION_FOLLOWING)).withContext(danach).toBeTrue();
        }
        expect(fixture.nativeElement.querySelectorAll('app-saison-ziel').length).toBe(1);
      });
    }

    it('antwortet die Saison nicht rechtzeitig, steht sie unten und die Seite ist da', async () => {
      jasmine.clock().install();
      try {
        await erstellen(stand(null));
        jasmine.clock().tick(SAISON_WARTEZEIT_MS);
        fixture.detectChanges();
        expect(saisonVorWahl()).toBeFalse();
        expect(getComputedStyle(element('.fortschritt')!).visibility).toBe('visible');
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  describe('Setzling: Punkte und Reiter rutschen nicht unter ihm weg', () => {
    const sichtbarkeit = () => getComputedStyle(element('.fortschritt')!).visibility;
    const pflanzeVorReitern = () =>
      !!(element('app-punkteflug')!.compareDocumentPosition(element('[role="tablist"]')!) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('mit Wahl erscheint die Seite erst, wenn auch das Level feststeht', async () => {
      await erstellen(stand('fuer_mich'));
      punkteGeklaert$.next(false);
      saison$.next(null);
      fixture.detectChanges();
      expect(sichtbarkeit()).toBe('hidden');

      punkteGeklaert$.next(true);
      fixture.detectChanges();
      expect(sichtbarkeit()).toBe('visible');
      expect(pflanzeVorReitern()).toBeTrue();
    });

    it('kommt das Level zu spät, steht er unten; länger als die Frist wartet niemand', async () => {
      jasmine.clock().install();
      try {
        await erstellen(stand('fuer_mich'));
        punkteGeklaert$.next(false);
        saison$.next(null);
        jasmine.clock().tick(SAISON_WARTEZEIT_MS);
        fixture.detectChanges();
        expect(sichtbarkeit()).toBe('visible');
        expect(fixture.nativeElement.querySelectorAll('app-punkteflug').length).toBe(1);
        expect(pflanzeVorReitern()).toBeFalse();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('ohne Wahl und nach einer Wahl auf der Seite wartet sie nicht auf das Level', async () => {
      await erstellen(stand(null));
      punkteGeklaert$.next(false);
      saison$.next(null);
      fixture.detectChanges();
      expect(sichtbarkeit()).toBe('visible');

      stand$.next(stand('fuer_mich'));
      fixture.detectChanges();
      expect(sichtbarkeit()).toBe('visible');
    });
  });

  it('sagt unter der Pflanze einen Wirkungssatz, auch bei 0; ohne Punkte keine Zeile', async () => {
    await erstellen(stand('fuer_mich'));
    expect(element('[data-testid="fortschritt-punkte"]')).toBeNull();

    punkte$.next(0);
    fixture.detectChanges();
    expect(element('[data-testid="fortschritt-punkte"]')?.textContent).toContain('Du hast insgesamt 0 Punkte.');

    punkte$.next(140);
    wirkung$.next(100);
    fixture.detectChanges();
    expect(element('[data-testid="fortschritt-punkte"]')?.textContent).toContain(
      '100 deiner 140 Punkte hast du, weil andere deine Beiträge nutzen oder ihnen zustimmen.',
    );
  });

  it('klappt die Aufschlüsselung hinter ⓘ auf, erst dann lädt sie', async () => {
    await erstellen(stand('fuer_mich'));
    punkte$.next(140);
    fixture.detectChanges();
    const knopf = element('[data-testid="punkte-info"]') as HTMLButtonElement;
    expect(knopf.getAttribute('aria-expanded')).toBe('false');
    expect(element('app-punkte')).toBeNull();

    knopf.click();
    fixture.detectChanges();

    expect(knopf.getAttribute('aria-expanded')).toBe('true');
    expect(sichtbar('app-punkte')).toBeTrue();
    expect(element('#punkte-aufschluesselung')!.contains(element('app-punkte'))).toBeTrue();
  });

  it('formuliert den Satz für Sonderfälle', () => {
    expect(punkteSatz(1, 1)).toBe('Du hast insgesamt 1 Punkt.');
    expect(punkteSatz(30, 30)).toBe('Alle deine 30 Punkte hast du, weil andere deine Beiträge nutzen oder ihnen zustimmen.');
    expect(punkteSatz(12, null)).toBe('Du hast insgesamt 12 Punkte.');
  });

  it('zeigt bei „Nur für mich“ die Punkte und statt der Rangliste, wie man mitspielt', async () => {
    await erstellen(stand('fuer_mich'));

    expect(aktiv()).toBe('Rangliste');
    expect(element('[data-testid="rangliste-hinweis"]')!.textContent).toContain('In der Saison-Rangliste mitspielen');
  });

  function rangliste(): RanglisteAttrappe[] {
    return fixture.debugElement
      .queryAll((d) => d.componentInstance instanceof RanglisteAttrappe)
      .map((d) => d.componentInstance as RanglisteAttrappe);
  }

  it('„Nur für mich“: Steht die Einladung der Rangliste (rangliste_fortschritt), entfällt der Hinweis', async () => {
    await erstellen(stand('fuer_mich'));
    expect(rangliste().length).toBe(1);
    expect(rangliste()[0].wahlAnker).toBe('spielgefuehl');

    rangliste()[0].einladungSichtbar.emit(true);
    fixture.detectChanges();
    expect(element('[data-testid="rangliste-hinweis"]')).toBeNull();

    rangliste()[0].einladungSichtbar.emit(false);
    fixture.detectChanges();
    expect(element('[data-testid="rangliste-hinweis"]')).not.toBeNull();
  });

  it('Spielgefühl „Aus“: unter der Wahl die Rangliste (nur ihre Einladung), mit Link auf die Wahl oben', async () => {
    await erstellen(stand('aus'));

    expect(element('app-spielgefuehl')!.id).toBe('spielgefuehl-wahl');
    expect(rangliste().length).toBe(1);
    expect(rangliste()[0].wahlPfad).toBe('/fortschritt');
    expect(rangliste()[0].wahlAnker).toBe('spielgefuehl-wahl');
  });

  it('Spielgefühl noch offen: keine Einladung neben der Frage', async () => {
    await erstellen(stand(null));

    expect(rangliste().length).toBe(0);
  });

  it('öffnet den Reiter aus der Adresse (?tab=meilensteine)', async () => {
    tabParam = 'meilensteine';
    await erstellen(stand('rangliste'));

    expect(aktiv()).toBe('Meilensteine');
    expect(sichtbar('app-meilensteine')).toBeTrue();
  });

  it('führt alte Links auf den Reiter Punkte (?tab=punkte) zu „Rangliste“', async () => {
    tabParam = 'punkte';
    await erstellen(stand('rangliste'));

    expect(aktiv()).toBe('Rangliste');
  });

  it('öffnet Teams aus der Adresse (?tab=teams), etwa nach dem Einlösen eines Teamlinks', async () => {
    tabParam = 'teams';
    await erstellen(stand('rangliste'));

    expect(aktiv()).toBe('Teams');
    expect(sichtbar('app-meine-teams')).toBeTrue();
  });

  describe('Teams', () => {
    it('ohne Paket Teams und ohne eigene Teams kein Reiter Teams', async () => {
      teamsAntwort = teams({ teams_aktiv: false });
      await erstellen(stand('rangliste'));

      expect(tabs().map((t) => t.textContent!.trim())).toEqual(['Rangliste', 'Meilensteine']);
      expect(element('#fortschritt-bereich-teams')).toBeNull();
    });

    it('ohne Paket, aber mit eigenen Teams: der Reiter bleibt zum Verlassen', async () => {
      teamsAntwort = teams({ teams_aktiv: false, teams: [{ id: 't1' } as any] });
      await erstellen(stand('rangliste'));

      expect(tabs().map((t) => t.textContent!.trim())).toContain('Teams');
    });

    it('über ?tab=teams auch ohne Teams erreichbar, mit einem Satz statt leer (Jura 01.12.)', async () => {
      teamsAntwort = teams({ teams_aktiv: false });
      tabParam = 'teams';
      await erstellen(stand('aus'));

      expect(element('app-meine-teams')).toBeNull();
      expect(element('[data-testid="teams-leer"]')!.textContent!.trim()).toBe('Du bist gerade in keinem Team.');
    });

    it('ein Fehler beim Laden blendet Teams aus, der Rest bleibt', async () => {
      teamsAntwort = throwError(() => ({ status: 404 }));
      await erstellen(stand(null));

      expect(element('app-meine-teams')).toBeNull();
      expect(element('app-spielgefuehl')).not.toBeNull();
    });

    it('sagt „in keinem Team“ erst nach einer sicheren Antwort, nicht beim Laden oder bei 5xx', async () => {
      tabParam = 'teams';
      teamsAntwort = NEVER;
      await erstellen(stand('aus'));
      expect(element('[data-testid="teams-leer"]')).toBeNull();
      fixture.destroy();
      TestBed.resetTestingModule();

      teamsAntwort = throwError(() => ({ status: 502 }));
      await erstellen(stand('aus'));
      expect(element('[data-testid="teams-leer"]')).toBeNull();
    });

    it('zeigt den Satz, wenn die Karte nach dem letzten Verlassen leer meldet', async () => {
      tabParam = 'teams';
      await erstellen(stand('rangliste'));
      const karte = fixture.debugElement.query((d) => d.componentInstance instanceof MeineTeamsAttrappe)
        .componentInstance as MeineTeamsAttrappe;
      expect(element('[data-testid="teams-leer"]')).toBeNull();

      karte.sichtbarGemeldet.emit(false);
      fixture.detectChanges();

      expect(element('[data-testid="teams-leer"]')).not.toBeNull();
    });
  });

  it('wechselt den Reiter, wenn die Adresse auf der Seite selbst wechselt (Snackbar „Ansehen“)', async () => {
    await erstellen(stand('rangliste'));

    params$.next(convertToParamMap({ tab: 'meilensteine' }));
    fixture.detectChanges();

    expect(aktiv()).toBe('Meilensteine');
  });

  it('verbindet Reiter und Bereiche, ein Tab-Stopp, Pfeiltasten', async () => {
    await erstellen(stand('rangliste'));
    saison$.next(null); // bis dahin ist die Seite unsichtbar und nimmt keinen Fokus
    fixture.detectChanges();

    for (const tab of tabs()) {
      const bereich = element(`#${tab.getAttribute('aria-controls')}`)!;
      expect(bereich.getAttribute('role')).toBe('tabpanel');
      expect(bereich.getAttribute('aria-labelledby')).toBe(tab.id);
    }
    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    tabs()[0].parentElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(aktiv()).toBe('Meilensteine');
    expect(document.activeElement).toBe(tabs()[2]);
  });

  describe('neuer Meilenstein (pulsiert)', () => {
    it('markiert den Reiter Meilensteine mit Punkt und „neu“, bis er offen war', async () => {
      await erstellen(stand('rangliste'));
      neuerMeilenstein$.next(true);
      fixture.detectChanges();

      const meilensteine = tabs()[2];
      expect(meilensteine.querySelector('[data-testid="meilensteine-neu"]')!.getAttribute('aria-hidden')).toBe('true');
      expect(meilensteine.getAttribute('aria-label')).toBe('Meilensteine, neu');
      expect(gesehen).not.toHaveBeenCalled();

      meilensteine.click();
      fixture.detectChanges();

      expect(gesehen).toHaveBeenCalled();
      expect(meilensteine.querySelector('[data-testid="meilensteine-neu"]')).toBeNull();
      expect(meilensteine.getAttribute('aria-label')).toBeNull();
    });

    it('gilt sofort als gesehen, wenn die Seite mit den Meilensteinen aufgeht', async () => {
      tabParam = 'meilensteine';
      await erstellen(stand('fuer_mich'));
      neuerMeilenstein$.next(true);
      fixture.detectChanges();

      expect(gesehen).toHaveBeenCalled();
    });
  });

  describe('ohne Schalter spielgefuehl_buehne (bisheriges Modell)', () => {
    it('zeigt die Reiter, solange die Punkte eingeschaltet sind; die Karten fragen selbst', async () => {
      await erstellen(null);

      expect(tabs().length).toBe(3);
      expect(sichtbar('app-rangliste')).toBeTrue();
      expect(element('[data-testid="spielgefuehl-aendern"]')).toBeNull();
    });

    it('zeigt ohne eingeschaltete Punkte nur Teams, ohne Satz', async () => {
      await erstellen(null, false);

      expect(tabs().length).toBe(0);
      expect(sichtbar('app-meine-teams')).toBeTrue();
      expect(element('[data-testid="fortschritt-aus"]')).toBeNull();
    });

    it('zeigt ohne Punkte und ohne Teams keine leeren Reiter, sondern einen Satz', async () => {
      teamsAntwort = teams({ teams_aktiv: false });
      await erstellen(null, false);

      expect(tabs().length).toBe(0);
      expect(element('[data-testid="fortschritt-aus"]')!.textContent!.trim()).toBe(
        'Punkte, Meilensteine und Rangliste sind gerade nicht eingeschaltet.',
      );
    });
  });
});

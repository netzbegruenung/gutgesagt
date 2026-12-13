import { MatDialog } from '@angular/material/dialog';
import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { AuthService, UserInfo } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { KopiertErfolgStelle } from '../beitragskarte/karten-aktionen/kopiert-erfolg-stelle';
import { RundgangService } from './rundgang.service';
import { WILLKOMMEN, WILLKOMMEN_DIREKTLINK } from './rundgang-daten';
import { MITMACHEN_SCHLUESSEL, WILLKOMMEN_SCHLUESSEL } from './rundgang-merker';

/**
 * Ankunft über einen Direktlink (/result?searchQuery=…, v1.1.1): Wer als erste Seite des Besuchs
 * Treffer öffnet und noch nichts beantwortet hat, liest über der besten Antwort eine Zeile, was
 * Gut gesagt ist. Weg mit dem Kreuz, dem ersten Kopieren oder der ersten eigenen Suche, dann
 * dauerhaft (Einführung A+, 12.12.2026); Vermerk wie beim Willkommen, kein neuer Schlüssel.
 */
describe('RundgangService: Ankunft über Direktlink', () => {
  let events: Subject<unknown>;
  let router: jasmine.SpyObj<Router> & { url: string };

  const besucher: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };
  const angemeldet: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null };
  const LINK = '/result?searchQuery=Die%20Gr%C3%BCnen%20wollen%20alles%20verbieten';

  function aufsetzen(info: UserInfo = besucher, ersterBesuch = false): RundgangService {
    events = new Subject();
    router = Object.assign(jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl']), {
      url: '/',
      events,
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: UsageTrackingService, useValue: { besuchStand$: new BehaviorSubject({ erster_besuch: ersterBesuch }) } },
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject(info), getUserInfo: () => info } },
        // Angemeldet ist die Einwilligung geklärt, sonst gäbe es gar kein Angebot
        { provide: Art9EinwilligungService, useValue: { geklaert$: new BehaviorSubject('u1'), geklaert: () => 'u1' } },
        { provide: KampagnenwortService, useValue: { wort: null } },
        { provide: MatDialog, useValue: { openDialogs: [], afterAllClosed: new Subject<void>() } },
      ],
    });
    const service = TestBed.inject(RundgangService);
    service.beobachten({ onDestroy: () => undefined } as unknown as DestroyRef);
    return service;
  }

  function navigiert(url: string): void {
    router.url = url;
    events.next(new NavigationEnd(1, url, url));
  }

  // Auch der Vermerk von Mitmachen: Bleibt er aus einer anderen Spec stehen, kommt kein Willkommen
  // (zufällige Reihenfolge, CI-Lauf 2769)
  const aufraeumen = (): void => [WILLKOMMEN_SCHLUESSEL, MITMACHEN_SCHLUESSEL].forEach((s) => localStorage.removeItem(s));
  beforeEach(aufraeumen);
  afterEach(aufraeumen);

  it('zeigt beim ersten Besuch über einen Direktlink die Zeile, ohne Rundgang-Knopf', () => {
    const service = aufsetzen();
    navigiert(LINK);

    const band = service.band()!;
    expect(band).toBe(WILLKOMMEN_DIREKTLINK);
    expect(band.imInhalt).toBeTrue();
    expect(band.ja).toBeUndefined();
    expect(band.rundgang).toBeUndefined();
    // Kein neuer Eintrag im Speicher: derselbe Vermerk wie das Willkommen
    expect(band.schluessel).toBe(WILLKOMMEN_SCHLUESSEL);
  });

  it('geht mit der ersten eigenen Suche im selben Besuch und kommt nicht wieder', () => {
    const service = aufsetzen();
    navigiert(LINK);
    TestBed.tick(); // gezeichnet: Die Zeile stand mit dem Wort auf der Bühne
    navigiert('/result?searchQuery=Windr%C3%A4der');

    expect(service.band()).toBeNull();
    expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
  });

  it('kommt nicht, wenn der Besuch auf der Startseite begann', () => {
    const service = aufsetzen();
    navigiert('/search');
    expect(service.band()).toBe(WILLKOMMEN);

    navigiert(LINK);
    expect(service.band()).toBeNull();
  });

  it('kommt nicht, wenn das Gerät schon einmal da war (Vermerk steht)', () => {
    localStorage.setItem(WILLKOMMEN_SCHLUESSEL, '1');
    const service = aufsetzen();
    navigiert(LINK);

    expect(service.band()).toBeNull();
  });

  it('verschwindet mit dem ersten Kopieren und kommt nicht wieder (Einführung A+)', () => {
    const service = aufsetzen();
    navigiert(LINK);
    expect(service.band()).toBe(WILLKOMMEN_DIREKTLINK);

    TestBed.inject(KopiertErfolgStelle).zeigen({});
    TestBed.tick();

    expect(service.band()).toBeNull();
    navigiert('/result?searchQuery=Windr%C3%A4der');
    expect(service.band()).toBeNull();
    // Vermerk wie „Ausblenden“: Wer kopiert hat, braucht „Neu hier?“ nicht bei jedem Besuch
    // (vorher nur für diesen Besuch, Review #1018); der Rundgang steht weiter in der Hilfe
    expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
  });

  it('steht nicht da, wenn ein Startlink auf Treffern einen Rundgang startet', async () => {
    const service = aufsetzen();
    const starten = spyOn(service, 'starten').and.callThrough();
    router.navigateByUrl.and.callFake((url) => {
      navigiert(String(url));
      return Promise.resolve(true);
    });
    navigiert(`${LINK}&rundgang=antwort-finden`);
    await Promise.resolve();

    expect(starten).toHaveBeenCalledWith('antwort-finden');
    expect(service.band()).toBeNull();
  });

  it('lässt ein Kopieren ohne gezeigtes Willkommen den Vermerk unberührt', () => {
    // Ein Konto, das zurückkehrt, bekommt kein Willkommen: Dann wird auch nichts gemerkt
    aufsetzen(angemeldet, false);
    navigiert(LINK);
    navigiert('/result?searchQuery=Windr%C3%A4der');

    TestBed.inject(KopiertErfolgStelle).zeigen({});
    TestBed.tick();

    expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBeNull();
  });

  it('beantwortet auch das Willkommen auf einer geteilten Beitragsseite mit dem ersten Kopieren', () => {
    const service = aufsetzen();
    navigiert('/beitrag/abc');
    expect(service.band()?.schluessel).toBe(WILLKOMMEN_SCHLUESSEL);

    TestBed.inject(KopiertErfolgStelle).zeigen({});
    TestBed.tick();

    expect(service.band()).toBeNull();
    expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
  });

  it('geht mit dem Kreuz weg und kommt nicht wieder', async () => {
    const service = aufsetzen();
    navigiert(LINK);

    await service.bandBeantworten(false);

    expect(service.band()).toBeNull();
    expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
    navigiert('/result?searchQuery=Windr%C3%A4der');
    expect(service.band()).toBeNull();
  });

  it('zeigt Angemeldeten die Zeile nur beim ersten Besuch des Kontos', () => {
    const zurueck = aufsetzen(angemeldet, false);
    navigiert(LINK);
    expect(zurueck.band()).toBeNull();

    TestBed.resetTestingModule();
    const neu = aufsetzen(angemeldet, true);
    navigiert(LINK);
    expect(neu.band()).toBe(WILLKOMMEN_DIREKTLINK);
  });
});

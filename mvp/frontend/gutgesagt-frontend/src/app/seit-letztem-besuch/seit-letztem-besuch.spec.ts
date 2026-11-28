import { TestBed, discardPeriodicTasks, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import {
  MAX_KACHELN,
  SeitLetztemBesuchComponent,
  ZEITRAUM,
  eigenesNeuesSichtbar,
  neuesListe,
  startKacheln,
  startVorrang,
} from './seit-letztem-besuch.component';
import { START_WARTEZEIT_MS, SeitLetztemBesuchService, alteBesuchMerkerEntfernen } from './seit-letztem-besuch.service';
import { rueckwegSichtbar } from './neues-liste';
import { AuthService, UserInfo } from '../auth/auth.service';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';

describe('Seit deinem letzten Besuch (Nutzerfuehrung 13.11.)', () => {
  describe('neuesListe', () => {
    /** Kurzform fuer die alten drei Zahlen. */
    const drei = (nutzung: number | null, einwuerfe: number, aussagen: number, mehr = false) =>
      neuesListe({
        nutzung_seit_letztem_besuch: nutzung as number,
        neue_einwuerfe: einwuerfe,
        unbeantwortete_aussagen: aussagen,
        unbeantwortete_aussagen_mehr: mehr,
      });

    it('nennt nur Kacheln mit Neuem, ohne „neu“ bei den Aussagen', () => {
      expect(drei(12, 3, 4).map((e) => [e.zahl, e.wort, e.ziel])).toEqual([
        ['12', 'Nutzungen deiner Beiträge', '/contributions'],
        ['3', 'neue Einwürfe im Fangkorb', '/fangkorb'],
        ['4', 'Aussagen ohne Antwort', '/hier-fehlt-eine-antwort'],
      ]);
      expect(drei(1, 1, 1).map((e) => e.wort)).toEqual(['Nutzung deiner Beiträge', 'neuer Einwurf im Fangkorb', 'Aussage ohne Antwort']);
    });

    it('reiht alle fuenf Arten, die eigenen zuerst, die neuen Beitraege zuletzt (20.11.)', () => {
      const liste = neuesListe({
        nutzung_seit_letztem_besuch: 12,
        ausformulierte_einwuerfe: 2,
        neue_einwuerfe: 3,
        unbeantwortete_aussagen: 4,
        neue_beitraege: 5,
      });
      expect(liste.map((e) => e.art)).toEqual(['nutzung', 'ausformuliert', 'einwuerfe', 'aussagen', 'beitraege']);
    });

    it('nennt neue Antworten auf eigene Aussagen zuerst und fuehrt auf „Meine Aussagen“ (#760)', () => {
      const liste = neuesListe({ nutzung_seit_letztem_besuch: 3, antworten_auf_eigene_aussagen: 2 });
      expect(liste.map((e) => e.art)).toEqual(['antworten', 'nutzung']);
      const [antworten] = liste;
      expect([antworten.zahl, antworten.wort, antworten.zeitraum]).toEqual(['2', 'neue Antworten auf deine Aussagen', ZEITRAUM]);
      expect([antworten.ziel, antworten.queryParams]).toEqual(['/contributions', { tab: 'aussagen' }]);
      expect(antworten.satz).toBe('2 neue Antworten auf deine Aussagen, letzte 7 Tage');
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 1 })[0].wort).toBe(
        'neue Antwort auf deine Aussagen',
      );
    });

    it('Wirkungs-Echo (#790): Zuwachs seit dem letzten Besuch nach der Nutzung, ehrlich ohne Menschen', () => {
      const liste = neuesListe({ nutzung_seit_letztem_besuch: 3, neu_oeffentlich_gepostet: 2, neue_beitraege: 1 });
      expect(liste.map((e) => e.art)).toEqual(['nutzung', 'echo', 'beitraege']);
      const echo = liste[1];
      // Seit dem letzten Besuch wie die Nutzung: kein Zeitraum, keine Summe „insgesamt“
      expect([echo.zahl, echo.wort, echo.zeitraum, echo.ziel]).toEqual(['2', 'mal öffentlich gepostet', undefined, '/contributions']);
      expect(echo.satz).toBe('2 mal öffentlich gepostet');
      expect(echo.satz).not.toContain('Menschen');
      expect(echo.zeile).not.toContain('insgesamt');
      // Ohne Schalter (null) und ohne Zuwachs (0) keine Kachel: der Block bleibt leer
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, neu_oeffentlich_gepostet: null })).toEqual([]);
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, neu_oeffentlich_gepostet: 0 })).toEqual([]);
    });

    it('Danke (Fund 8): Zuwachs seit dem letzten Besuch nach dem Echo, ohne Aufschluesselung je Beitrag', () => {
      const liste = neuesListe({ nutzung_seit_letztem_besuch: 0, neu_oeffentlich_gepostet: 1, neu_danke: 2, ausformulierte_einwuerfe: 1 });
      expect(liste.map((e) => e.art)).toEqual(['echo', 'danke', 'ausformuliert']);
      const danke = liste[1];
      expect([danke.zahl, danke.wort, danke.zeitraum, danke.ziel, danke.queryParams]).toEqual(['2', 'Danke für deine Beiträge', undefined, '/contributions', undefined]);
      expect(danke.satz).toBe('2 Danke für deine Beiträge');
      expect(danke.zeile).toBe('Danke für deine Beiträge.');
      // Ohne Schalter (null) und ohne Zuwachs (0) keine Kachel
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, neu_danke: null })).toEqual([]);
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, neu_danke: 0 })).toEqual([]);
    });

    it('zeigt ohne Schalter (null) und ohne neue Antworten keine Kachel dafuer (#760)', () => {
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: null })).toEqual([]);
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 0 })).toEqual([]);
    });

    it('fuehrt ausformulierte Einwuerfe auf „Meine Einwürfe“, neue Beitraege auf „Frisch aus der Community“', () => {
      const [ausformuliert, beitraege] = neuesListe({ nutzung_seit_letztem_besuch: 0, ausformulierte_einwuerfe: 2, neue_beitraege: 5 });
      expect([ausformuliert.ziel, ausformuliert.queryParams, ausformuliert.fragment]).toEqual(['/contributions', { tab: 'einwuerfe' }, undefined]);
      expect([beitraege.ziel, beitraege.queryParams, beitraege.fragment]).toEqual(['/search', undefined, 'recent-content']);
    });

    it('nennt den Zeitraum, wo die Zahl nicht seit dem letzten Besuch zaehlt', () => {
      const liste = neuesListe({ nutzung_seit_letztem_besuch: 2, ausformulierte_einwuerfe: 1, neue_beitraege: 1 });
      expect(liste.map((e) => [e.wort, e.zeitraum])).toEqual([
        ['Nutzungen deiner Beiträge', undefined],
        ['Einwurf von dir ausformuliert', ZEITRAUM],
        ['neuer Beitrag', ZEITRAUM],
      ]);
      expect(ZEITRAUM).toBe('letzte 7 Tage');
    });

    it('gibt jeder Kachel einen ganzen Satz, der den sichtbaren Text woertlich enthaelt (WCAG 2.5.3)', () => {
      const liste = drei(12, 1, 4);
      expect(liste.map((e) => e.satz)).toEqual([
        '12 Nutzungen deiner Beiträge',
        '1 neuer Einwurf im Fangkorb',
        '4 Aussagen ohne Antwort: Lücken in „Hier fehlt eine Antwort“',
      ]);
      expect(drei(1, 0, 0)[0].satz).toBe('1 Nutzung deiner Beiträge');
      expect(drei(0, 0, 1)[0].satz).toBe('1 Aussage ohne Antwort: Lücke in „Hier fehlt eine Antwort“');
      liste.forEach((e) => expect(e.satz).toContain(`${e.zahl} ${e.wort}`));

      const mitZeitraum = neuesListe({ nutzung_seit_letztem_besuch: 0, ausformulierte_einwuerfe: 2, neue_beitraege: 5 });
      expect(mitZeitraum.map((e) => e.satz)).toEqual([
        '2 Einwürfe von dir ausformuliert, letzte 7 Tage',
        '5 neue Beiträge, letzte 7 Tage',
      ]);
    });

    it('hat fuer die breite Zeile einen Satz, der nach der Zahl weiterliest, und einen Knopf', () => {
      const liste = neuesListe({
        nutzung_seit_letztem_besuch: 1,
        ausformulierte_einwuerfe: 2,
        neue_einwuerfe: 1,
        unbeantwortete_aussagen: 12,
        neue_beitraege: 5,
      });
      expect(liste.map((e) => [`${e.zahl} ${e.zeile}`, e.knopf])).toEqual([
        ['1 Nutzung deiner Beiträge. Sieh nach, welche genutzt werden.', 'Meine Beiträge'],
        ['2 Einwürfe von dir haben andere in den letzten 7 Tagen ausformuliert.', 'Meine Einwürfe'],
        ['1 neuer Einwurf wartet im Fangkorb.', 'Zum Fangkorb'],
        ['12 Aussagen warten auf eine Antwort.', 'Hier fehlt eine Antwort'],
        ['5 neue Beiträge aus der Community in den letzten 7 Tagen.', 'Frisch aus der Community'],
      ]);
    });

    it('zeigt an der Grenze der Liste „50+“', () => {
      expect(drei(0, 0, 50, true).map((e) => [e.zahl, e.satz, e.zeile])).toEqual([
        ['50+', '50+ Aussagen ohne Antwort: Lücken in „Hier fehlt eine Antwort“', 'Aussagen warten auf eine Antwort.'],
      ]);
    });

    it('zeigt nie eine negative oder leere Zahl', () => {
      expect(drei(null, 0, 0)).toEqual([]);
      expect(drei(-1, -3, -2)).toEqual([]);
      expect(neuesListe({ nutzung_seit_letztem_besuch: 0, ausformulierte_einwuerfe: -1, neue_beitraege: -2 })).toEqual([]);
    });
  });

  describe('alte Browser-Merker', () => {
    it('entfernt nur die alten Eintraege, liest nichts', () => {
      localStorage.setItem('gutgesagt-letzter-besuch', '{}');
      localStorage.setItem('gutgesagt-letzter-besuch-1a2b3c4d', '{}');
      localStorage.setItem('gutgesagt-anderes', 'bleibt');

      alteBesuchMerkerEntfernen();

      expect(localStorage.getItem('gutgesagt-letzter-besuch')).toBeNull();
      expect(localStorage.getItem('gutgesagt-letzter-besuch-1a2b3c4d')).toBeNull();
      expect(localStorage.getItem('gutgesagt-anderes')).toBe('bleibt');
      localStorage.removeItem('gutgesagt-anderes');
    });
  });

  describe('SeitLetztemBesuchComponent', () => {
    let info: BehaviorSubject<UserInfo | null>;
    let besuch: BehaviorSubject<BesuchResponse | null>;

    function erstellen() {
      info = new BehaviorSubject<UserInfo | null>(null);
      besuch = new BehaviorSubject<BesuchResponse | null>(null);
      TestBed.configureTestingModule({
        imports: [SeitLetztemBesuchComponent],
        providers: [
          provideRouter([]),
          { provide: AuthService, useValue: { userInfo$: info } },
          { provide: UsageTrackingService, useValue: { besuchStand$: besuch } },
        ],
      });
      // Ohne Karte daneben: Sie hätte schon „kein Vorschlag“ gemeldet
      TestBed.inject(SeitLetztemBesuchService).naechsterSchrittDa$.next(false);
      const fixture = TestBed.createComponent(SeitLetztemBesuchComponent);
      fixture.detectChanges();
      return fixture;
    }

    /** Was ein Screenreader je Kachel vorliest: der Satz aus aria-label. */
    const links = (fixture: any): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('a')).map((a: any) => a.getAttribute('aria-label'));

    it('zeigt Besuchern nichts', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: false } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 3, unbeantwortete_aussagen: 1 });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    });

    it('zeigt Angemeldeten die Zahlen aus der Antwort des Besuchs, ohne eigenen Abruf oder Browser-Speicher', () => {
      spyOn(Storage.prototype, 'setItem').and.callThrough();
      spyOn(Storage.prototype, 'getItem').and.callThrough();
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('nav')).toBeNull();

      besuch.next({ nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 3, unbeantwortete_aussagen: 4 });
      fixture.detectChanges();

      const nav: HTMLElement = fixture.nativeElement.querySelector('nav');
      expect(nav.getAttribute('aria-labelledby')).toBe('seit-besuch-titel');
      expect(nav.querySelector('h2#seit-besuch-titel')!.textContent).toBe('Seit deinem letzten Besuch');
      expect(links(fixture)).toEqual([
        '2 Nutzungen deiner Beiträge',
        '3 neue Einwürfe im Fangkorb',
        '4 Aussagen ohne Antwort: Lücken in „Hier fehlt eine Antwort“',
      ]);
      // Sichtbar: grosse Zahl und kurzer Text, das Icon ist fuer Screenreader versteckt
      const kachel: HTMLElement = nav.querySelector('a.nutzung')!;
      expect(kachel.querySelector('.seit-besuch-zahl')!.textContent).toBe('2');
      expect(kachel.querySelector('.seit-besuch-wort')!.textContent).toBe('Nutzungen deiner Beiträge');
      expect(kachel.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
      expect(Storage.prototype.setItem).not.toHaveBeenCalled();
      expect(Storage.prototype.getItem).not.toHaveBeenCalled();
    });

    it('blendet einen Link nach dem Klick aus, bis zum Kontowechsel', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 1, neue_einwuerfe: 3, unbeantwortete_aussagen: 2 });
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('a.einwuerfe') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(links(fixture)).toEqual(['1 Nutzung deiner Beiträge', '2 Aussagen ohne Antwort: Lücken in „Hier fehlt eine Antwort“']);

      info.next({ isAuthenticated: true, userId: 'bo-2' } as UserInfo);
      fixture.detectChanges();
      expect(links(fixture)).toContain('3 neue Einwürfe im Fangkorb');
      expect(TestBed.inject(SeitLetztemBesuchService).erledigt$.value.size).toBe(0);
    });

    it('zeigt hoechstens vier Kacheln nebeneinander, die neuen Beitraege fallen zuerst weg (20.11.)', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({
        nutzung_seit_letztem_besuch: 2,
        ausformulierte_einwuerfe: 1,
        neue_einwuerfe: 3,
        unbeantwortete_aussagen: 4,
        neue_beitraege: 5,
      });
      fixture.detectChanges();

      const liste: HTMLElement = fixture.nativeElement.querySelector('ul.seit-besuch-kacheln');
      expect(MAX_KACHELN).toBe(4);
      expect(liste.classList).toContain('vier');
      expect(liste.style.getPropertyValue('--seit-besuch-spalten')).toBe('4');
      expect(links(fixture)).toEqual([
        '2 Nutzungen deiner Beiträge',
        '1 Einwurf von dir ausformuliert, letzte 7 Tage',
        '3 neue Einwürfe im Fangkorb',
        '4 Aussagen ohne Antwort: Lücken in „Hier fehlt eine Antwort“',
      ]);
      const ausformuliert: HTMLAnchorElement = liste.querySelector('a.ausformuliert')!;
      expect(ausformuliert.getAttribute('href')).toBe('/contributions?tab=einwuerfe');
      expect(ausformuliert.querySelector('.seit-besuch-zeitraum')!.textContent).toBe('letzte 7 Tage');
      expect(liste.querySelector('a.nutzung .seit-besuch-zeitraum')).toBeNull();

      // Nach dem Klick auf eine Kachel rueckt die fuenfte nach
      (liste.querySelector('a.nutzung') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(links(fixture)).toContain('5 neue Beiträge, letzte 7 Tage');
      expect(fixture.nativeElement.querySelector('a.beitraege').getAttribute('href')).toBe('/search#recent-content');
    });

    it('macht aus einer einzelnen Kachel eine breite Zeile mit Satz und Knopf zum Ziel', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 0, unbeantwortete_aussagen: 12 });
      fixture.detectChanges();

      const nav: HTMLElement = fixture.nativeElement.querySelector('nav');
      expect(nav.querySelector('ul')).toBeNull();
      const zeile: HTMLElement = nav.querySelector('.seit-besuch-zeile.aussagen')!;
      const satz: HTMLElement = zeile.querySelector('p.seit-besuch-satz')!;
      expect(satz.textContent!.replace(/\s+/g, ' ').trim()).toBe('12 Aussagen warten auf eine Antwort.');
      expect(satz.querySelector('.seit-besuch-zahl')!.textContent).toBe('12');
      const knopf: HTMLAnchorElement = zeile.querySelector('a.seit-besuch-knopf')!;
      expect(knopf.textContent).toContain('Hier fehlt eine Antwort');
      expect(knopf.getAttribute('href')).toBe('/hier-fehlt-eine-antwort');
      // Der Knopf nennt das Ziel, der Satz daneben beschreibt ihn fuer Screenreader
      expect(knopf.getAttribute('aria-describedby')).toBe(satz.id);
      zeile.querySelectorAll('mat-icon').forEach((icon) => expect(icon.getAttribute('aria-hidden')).toBe('true'));

      knopf.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    });

    it('wird zur Zeile, wenn nach einem Klick nur eine Kachel bleibt', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3, neue_beitraege: 2 });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('ul a').length).toBe(2);

      (fixture.nativeElement.querySelector('a.einwuerfe') as HTMLAnchorElement).click();
      fixture.detectChanges();

      const knopf: HTMLAnchorElement = fixture.nativeElement.querySelector('.seit-besuch-zeile.beitraege a.seit-besuch-knopf');
      expect(knopf.getAttribute('href')).toBe('/search#recent-content');
      expect(knopf.textContent).toContain('Frisch aus der Community');
    });

    it('zeigt ohne Neues nichts, auch bei aelteren Antworten ohne die neuen Felder', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 0 });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    });

    it('zeigt beim allerersten Besuch nichts, auch mit wartenden Aussagen (Review 25.11.)', () => {
      const fixture = erstellen();
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 0, unbeantwortete_aussagen: 1, erster_besuch: true });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    });

    it('tritt hinter „Dein nächster Schritt“ zurück und kommt ohne Neuladen wieder (Review 25.11.)', () => {
      const fixture = erstellen();
      const neues = TestBed.inject(SeitLetztemBesuchService);
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3, unbeantwortete_aussagen: 2 });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();

      neues.naechsterSchrittDa$.next(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('nav')).toBeNull();

      neues.naechsterSchrittDa$.next(false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();
    });

    it('geht mit Neuem zu eigenen Beiträgen „Dein nächster Schritt“ vor, mit allen Kacheln', () => {
      const fixture = erstellen();
      TestBed.inject(SeitLetztemBesuchService).naechsterSchrittDa$.next(true);
      info.next({ isAuthenticated: true, userId: 'kim-1' } as UserInfo);
      besuch.next({ nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 3 });
      fixture.detectChanges();

      expect(links(fixture)).toEqual(['2 Nutzungen deiner Beiträge', '3 neue Einwürfe im Fangkorb']);
    });
  });

  describe('Vorrang auf der Startseite (Review Spielgefühl 25.11.)', () => {
    const keins: ReadonlySet<never> = new Set();

    it('erster Besuch: keine Kacheln und kein eigenes Neues', () => {
      const stand = { nutzung_seit_letztem_besuch: 3, unbeantwortete_aussagen: 1, erster_besuch: true };
      expect(startKacheln(stand, keins, startVorrang(stand, keins, false))).toEqual([]);
      expect(eigenesNeuesSichtbar(stand, keins)).toBeFalse();
      expect(startVorrang(stand, keins, true)).toBe('karte');
    });

    it('ohne Angabe zum ersten Besuch (ältere Antwort) wie bisher', () => {
      const stand = { nutzung_seit_letztem_besuch: 0, unbeantwortete_aussagen: 1 };
      expect(startKacheln(stand, keins, startVorrang(stand, keins, false)).length).toBe(1);
    });

    it('zählt nur Antworten, Nutzung, Echo, Danke und Ausformuliertes als eigenes Neues', () => {
      const allgemein = { nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 2, unbeantwortete_aussagen: 4, neue_beitraege: 5 };
      expect(eigenesNeuesSichtbar(allgemein, keins)).toBeFalse();
      expect(startVorrang(allgemein, keins, true)).toBe('karte');
      for (const feld of ['nutzung_seit_letztem_besuch', 'antworten_auf_eigene_aussagen', 'neu_oeffentlich_gepostet', 'neu_danke', 'ausformulierte_einwuerfe']) {
        expect(eigenesNeuesSichtbar({ ...allgemein, [feld]: 1 }, keins)).withContext(feld).toBeTrue();
        expect(startVorrang({ ...allgemein, [feld]: 1 }, keins, true)).withContext(feld).toBe('block');
      }
    });

    it('nach dem Klick auf das eigene Neue geht der Vorschlag wieder vor', () => {
      const stand = { nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 3 };
      const geklickt = new Set(['nutzung'] as const);
      expect(startVorrang(stand, geklickt, true)).toBe('karte');
      expect(startKacheln(stand, geklickt, 'karte')).toEqual([]);
      expect(startKacheln(stand, geklickt, startVorrang(stand, geklickt, false)).map((e) => e.art)).toEqual(['einwuerfe']);
    });

    it('wartet, solange Besuch oder Vorschläge noch ausstehen, statt etwas zu zeigen und wieder wegzunehmen', () => {
      const stand = { nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 };
      expect(startVorrang(undefined, keins, true)).toBe('offen');
      expect(startVorrang(stand, keins, undefined)).toBe('offen');
      expect(startKacheln(stand, keins, 'offen')).toEqual([]);
      // Kam keine Antwort zum Besuch (Fehler, Zeitgrenze), bekommt die Karte den Platz
      expect(startVorrang(null, keins, true)).toBe('karte');
    });

    it('Rückweg (Rundgang 28.11.): nur im Block, nicht beim ersten Besuch, zählt in die vier Kacheln', () => {
      const stand = { nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 3, unbeantwortete_aussagen: 4, neue_beitraege: 5, ausformulierte_einwuerfe: 1 };
      expect(rueckwegSichtbar(stand, 'block', true)).toBeTrue();
      expect(rueckwegSichtbar(stand, 'block', false)).toBeFalse();
      expect(rueckwegSichtbar(stand, 'karte', true)).toBeFalse();
      expect(rueckwegSichtbar(stand, 'spruch', true)).toBeFalse();
      expect(rueckwegSichtbar({ ...stand, erster_besuch: true }, 'block', true)).toBeFalse();
      expect(rueckwegSichtbar(null, 'block', true)).toBeFalse();
      expect(startKacheln(stand, keins, 'block').length).toBe(MAX_KACHELN);
      expect(startKacheln(stand, keins, 'block', true).length).toBe(MAX_KACHELN - 1);
    });

    it('ein geholter Vorschlag geht auch eigenem Neuen vor, aber nur mit Vorschlag', () => {
      const stand = { nutzung_seit_letztem_besuch: 2 };
      expect(startVorrang(stand, keins, true)).toBe('block');
      expect(startVorrang(stand, keins, true, false, true)).toBe('karte');
      expect(startVorrang(stand, keins, false, false, true)).toBe('block');
      expect(startVorrang(stand, keins, undefined, false, true)).toBe('offen');
    });

    it('ohne Stand nichts', () => {
      expect(startKacheln(null, keins, 'block')).toEqual([]);
      expect(eigenesNeuesSichtbar(null, keins)).toBeFalse();
    });
  });

  describe('SeitLetztemBesuchService.start$: Zeitgrenze', () => {
    let besuch: BehaviorSubject<BesuchResponse | null>;

    beforeEach(() => {
      besuch = new BehaviorSubject<BesuchResponse | null>(null);
      TestBed.configureTestingModule({ providers: [{ provide: UsageTrackingService, useValue: { besuchStand$: besuch } }] });
    });

    it('entscheidet nach START_WARTEZEIT_MS auch ohne Meldung der Karte', fakeAsync(() => {
      const service = TestBed.inject(SeitLetztemBesuchService);
      const gesehen: string[] = [];
      const abo = service.start$.subscribe((s) => gesehen.push(`${s.vorrang}:${s.kacheln.length}`));
      besuch.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
      expect(gesehen).toEqual(['offen:0']);
      tick(START_WARTEZEIT_MS);
      expect(gesehen).toEqual(['offen:0', 'block:1']);
      abo.unsubscribe();
    }));

    it('entscheidet sofort, wenn beide Antworten da sind', fakeAsync(() => {
      const service = TestBed.inject(SeitLetztemBesuchService);
      const gesehen: string[] = [];
      const abo = service.start$.subscribe((s) => gesehen.push(s.vorrang));
      service.naechsterSchrittDa$.next(true);
      besuch.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
      expect(gesehen).toEqual(['offen', 'karte']);
      abo.unsubscribe();
      discardPeriodicTasks();
      flush();
    }));
  });
});

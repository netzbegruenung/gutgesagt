import { FunktionenService } from '../services/funktionen.service';
import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BuehneService } from '../shared/buehne/buehne.service';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { AuthService, UserInfo } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { RundgangService } from './rundgang.service';
import { KopiertErfolgStelle } from '../beitragskarte/karten-aktionen/kopiert-erfolg-stelle';
import { RUNDGAENGE, WILLKOMMEN, WILLKOMMEN_ANGEMELDET } from './rundgang-daten';
import { HOT_TAKES, STARTBEISPIEL } from '../shared/startbeispiel';
import {
  FANGKORB_RUNDGANG_SCHLUESSEL,
  FORTSCHRITT_RUNDGANG_SCHLUESSEL,
  MITMACHEN_SCHLUESSEL,
  MODERATION_RUNDGANG_SCHLUESSEL,
  WILLKOMMEN_SCHLUESSEL,
} from './rundgang-merker';
import { MatDialog } from '@angular/material/dialog';

const ALLE_SCHLUESSEL = [
  WILLKOMMEN_SCHLUESSEL,
  MITMACHEN_SCHLUESSEL,
  FANGKORB_RUNDGANG_SCHLUESSEL,
  FORTSCHRITT_RUNDGANG_SCHLUESSEL,
  MODERATION_RUNDGANG_SCHLUESSEL,
];

/** Lässt laufende Promises (Navigation, erster Schritt) durchlaufen. */
async function ruhe(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await new Promise((weiter) => setTimeout(weiter));
  for (let i = 0; i < 10; i++) await Promise.resolve();
}
import { WegmarkenGeraetService } from '../shared/wegmarken-geraet/wegmarken-geraet.service';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';

describe('RundgangService', () => {
  let service: RundgangService;
  let events: Subject<unknown>;
  let router: jasmine.SpyObj<Router> & { url: string };
  let userInfo: BehaviorSubject<UserInfo | null>;
  let geklaert: BehaviorSubject<string | null>;
  let zerstoert: () => void;
  let wegmarken: jasmine.SpyObj<WegmarkenGeraetService>;
  /** Offene Dialoge, wie MatDialog sie meldet; ein Eintrag hält Rundgänge zurück. */
  let dialoge: unknown[];
  let alleZu: Subject<void>;
  /** Antwort auf den Besuch; ohne Angabe der allererste Besuch des Kontos. */
  let besuch: BehaviorSubject<BesuchResponse | null>;

  const angemeldet: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null };
  const besucher: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

  beforeEach(() => {
    ALLE_SCHLUESSEL.forEach((k) => localStorage.removeItem(k));
    dialoge = [];
    alleZu = new Subject<void>();
    besuch = new BehaviorSubject<BesuchResponse | null>({ nutzung_seit_letztem_besuch: 0, erster_besuch: true } as BesuchResponse);
    events = new Subject();
    userInfo = new BehaviorSubject<UserInfo | null>(besucher);
    geklaert = new BehaviorSubject<string | null>(null);
    router = Object.assign(
      jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl', 'createUrlTree', 'serializeUrl']),
      { url: '/search', events },
    );
    router.createUrlTree.and.callFake(((befehle: unknown[], extras?: { queryParams?: Record<string, string> }) => ({
      pfad: befehle[0],
      query: extras?.queryParams,
    })) as never);
    router.serializeUrl.and.callFake(((baum: { pfad: string; query?: Record<string, string> }) => {
      const q = new URLSearchParams(baum.query ?? {}).toString();
      return q ? `${baum.pfad}?${q}` : baum.pfad;
    }) as never);
    router.navigateByUrl.and.resolveTo(true);
    router.navigate.and.resolveTo(true);
    wegmarken = jasmine.createSpyObj<WegmarkenGeraetService>('WegmarkenGeraetService', ['rundgangFertig']);

    TestBed.configureTestingModule({
      providers: [
        { provide: WegmarkenGeraetService, useValue: wegmarken },
        { provide: UsageTrackingService, useValue: { besuchStand$: besuch } },
        { provide: MatDialog, useValue: { get openDialogs() { return dialoge; }, afterAllClosed: alleZu } },
        { provide: Router, useValue: router },
        {
          provide: AuthService,
          useValue: { userInfo$: userInfo, getUserInfo: () => userInfo.value },
        },
        {
          provide: Art9EinwilligungService,
          useValue: { geklaert$: geklaert, geklaert: () => geklaert.value },
        },
      ],
    });
    service = TestBed.inject(RundgangService);
    const hooks: Array<() => void> = [];
    zerstoert = () => hooks.forEach((h) => h());
    service.beobachten({ onDestroy: (h: () => void) => hooks.push(h) } as unknown as DestroyRef);
  });

  afterEach(() => {
    zerstoert();
    ALLE_SCHLUESSEL.forEach((k) => localStorage.removeItem(k));
  });

  /** Ein neuer Besuch: eine frische Instanz, wie nach dem Neuladen der App. */
  function neuerBesuch(): RundgangService {
    const neu = TestBed.runInInjectionContext(() => new RundgangService());
    neu.beobachten({ onDestroy: () => undefined } as unknown as DestroyRef);
    return neu;
  }

  function navigiert(url: string): void {
    router.url = url;
    events.next(new NavigationEnd(1, url, url));
  }


  describe('Erstbesuch', () => {
    it('zeigt beim ersten Besuch der Startseite das Willkommen als Band', () => {
      expect(service.band()).toBeNull();
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
    });

    it('zeigt es nach „Ausblenden“ nicht mehr, auch nicht beim nächsten Besuch', () => {
      navigiert('/search');
      service.bandBeantworten(false);
      expect(service.band()).toBeNull();
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');

      const zweiter = neuerBesuch();
      navigiert('/search');
      expect(zweiter.band()).toBeNull();
    });

    it('geht mit der ersten eigenen Suche und kommt im nächsten Besuch nicht wieder (Einführung A+)', () => {
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
      TestBed.tick(); // gezeichnet: Das Willkommen stand mit dem Wort auf der Bühne
      navigiert('/result?searchQuery=Tempolimit');
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
      navigiert('/search');
      expect(service.band()).toBeNull();

      const zweiter = neuerBesuch();
      navigiert('/search');
      expect(zweiter.band()).toBeNull();
      // Der Rundgang bleibt über die Hilfe startbar
      expect(service.aktiv()).toBeNull();
    });

    it('merkt nach der Suche nichts, wenn das Willkommen nie das Wort hatte (Probier-Band)', () => {
      TestBed.inject(BuehneService).melden('probe-band', 'tun', { fest: true });
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
      TestBed.tick();
      expect(service.bandWort()).toBeFalse();
      navigiert('/result?searchQuery=Tempolimit');
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBeNull();
    });

    it('merkt nach der Suche nichts, wenn kein Willkommen stand (Konto, das zurückkehrt)', () => {
      besuch.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: false } as BesuchResponse);
      userInfo.next(angemeldet);
      geklaert.next('u1');
      navigiert('/search');
      expect(service.band()).toBeNull();
      navigiert('/result?searchQuery=Tempolimit');
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBeNull();
    });

    it('merkt sich nichts, solange niemand reagiert: Das Band kommt beim nächsten Besuch wieder', () => {
      navigiert('/search');
      const zweiter = neuerBesuch();
      navigiert('/search');
      expect(zweiter.band()).toBe(WILLKOMMEN);
    });

    it('steht nur auf der Startseite, nicht über Treffern, Formularen, Einwilligung oder Rechtstexten (#599)', () => {
      // Treffer nach der ersten Seite sind eine eigene Suche: Danach kommt das Willkommen in diesem
      // Besuch nicht mehr (Pacing 14.12.2026), siehe „Ankunft auf einer Antwort“
      for (const seite of ['/einladung/abc', '/login', '/einwilligung?returnUrl=%2Fsearch', '/datenschutz', '/contribute']) {
        navigiert(seite);
        expect(service.band()).withContext(seite).toBeNull();
      }
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
    });

    it('verschwindet auf einer Seite ohne Angebot und kommt auf der Startseite wieder', () => {
      navigiert('/search');
      navigiert('/impressum');
      expect(service.band()).toBeNull();
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
    });

    it('geht ohne Speicher (privates Fenster) ohne Fehler und blendet sich für diesen Besuch aus', () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('gesperrt');
      spyOn(Storage.prototype, 'setItem').and.throwError('gesperrt');
      navigiert('/search');
      expect(() => service.bandBeantworten(false)).not.toThrow();
      expect(service.band()).toBeNull();
      navigiert('/result?searchQuery=x');
      expect(service.band()).toBeNull();
    });

    it('zeigt nichts, solange offen ist, ob jemand angemeldet ist (#587)', () => {
      userInfo.next(null);
      navigiert('/search');
      expect(service.band()).toBeNull();
      userInfo.next(besucher);
      expect(service.band()).toBe(WILLKOMMEN);
    });

    it('gilt als beantwortet, wenn derselbe Rundgang über Hilfe oder Menü startet', async () => {
      navigiert('/search');
      await service.starten('antwort-finden');
      service.beenden();
      expect(service.band()).toBeNull();
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
    });

    it('zeigt kein Willkommen, wer Mitmachen schon hatte (Merker aus der Zeit vor #587)', () => {
      localStorage.setItem(MITMACHEN_SCHLUESSEL, '1');
      navigiert('/search');
      expect(service.band()).toBeNull();
    });

    it('startet mit „Rundgang starten“ den Rundgang Antwort finden und blendet sich aus', () => {
      navigiert('/search');
      service.bandBeantworten(true);
      const stand = service.aktiv();
      expect(stand?.rundgang.id).toBe('antwort-finden');
      expect(stand?.index).toBe(0);
      expect(router.navigateByUrl).not.toHaveBeenCalled(); // schon auf /search
      expect(service.band()).toBeNull();
    });

    it('steht nicht neben einem Rundgang, auch nicht, solange dessen erster Schritt lädt (#585)', async () => {
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
      router.navigateByUrl.and.returnValue(new Promise(() => undefined));
      void service.starten('fangkorb'); // erster Schritt auf /fangkorb, lädt noch
      expect(service.aktiv()).toBeNull();
      expect(service.band()).toBeNull();
    });

    it('bleibt auf der Seite, wenn der erste Schritt schon hier spielt; Parameter wie ?von bleiben (Review PR 920)', async () => {
      navigiert('/search?von=teilen');
      await service.starten('antwort-finden');
      expect(service.aktiv()?.index).toBe(0);
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('bleibt nach einem Rundgang für diesen Besuch weg, ohne als beantwortet zu gelten (#585)', async () => {
      navigiert('/search');
      // Ein anderer Rundgang als der angebotene, den es nur angemeldet gibt
      userInfo.next(angemeldet);
      await service.starten('fangkorb');
      service.beenden();
      userInfo.next(besucher);
      navigiert('/search');
      expect(service.band()).toBeNull();
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBeNull();
      const naechster = neuerBesuch();
      navigiert('/search');
      expect(naechster.band()).toBe(WILLKOMMEN);
    });
  });

  describe('Ankunft auf einer Antwort (Bühnenregel, Pacing 14.12.2026)', () => {
    it('kein Willkommen auf geteiltem Beitrag, Varianten oder Treffern als erster Seite: dort zählt nur Kopieren', () => {
      for (const seite of ['/beitrag/abc', '/varianten/abc', '/result?searchQuery=x']) {
        const neu = neuerBesuch();
        navigiert(seite);
        expect(neu.band()).withContext(seite).toBeNull();
      }
    });

    it('angemeldet beim ersten Besuch des Kontos ebenso wenig', () => {
      userInfo.next(angemeldet);
      geklaert.next('u1');
      navigiert('/beitrag/abc');
      expect(service.band()).toBeNull();
    });

    it('ohne Kopieren bleibt das Willkommen der Startseite danach offen', () => {
      navigiert('/beitrag/abc');
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
    });

    it('nach dem ersten Kopieren kein „Neu hier?“ mehr in diesem Besuch, ohne Vermerk im Browser', () => {
      navigiert('/beitrag/abc');
      TestBed.inject(KopiertErfolgStelle).zeigen({});
      TestBed.tick();
      navigiert('/search');
      expect(service.band()).toBeNull();
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBeNull();
      // Nächster Besuch: wieder offen, es wurde nichts gemerkt
      const naechster = neuerBesuch();
      navigiert('/search');
      expect(naechster.band()).toBe(WILLKOMMEN);
    });

    it('ein gezeigtes Willkommen beantwortet das erste Kopieren mit dem Vermerk wie „Ausblenden“', () => {
      navigiert('/search');
      expect(service.band()).toBe(WILLKOMMEN);
      TestBed.tick();
      TestBed.inject(KopiertErfolgStelle).zeigen({});
      TestBed.tick();
      expect(service.band()).toBeNull();
      expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
    });

    it('der Neu-Punkt an „Beitragen“ schweigt auf dem Kernweg', () => {
      userInfo.next(angemeldet);
      geklaert.next('u1');
      navigiert('/fangkorb');
      TestBed.tick();
      const aufSeite = service.beitragenNeu();
      navigiert('/result?searchQuery=x');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
      expect(aufSeite).withContext('ausserhalb des Kernwegs zu sehen').toBeTrue();
    });
  });

  describe('Rundgang', () => {
    it('zeigt Besuchern Selbst beitragen als Bildergeschichte auf /mit-konto, mit Beitragen als Ziel', async () => {
      await service.starten('mitmachen');
      expect(router.navigate).toHaveBeenCalledWith(['/mit-konto'], {
        queryParams: { ansicht: 'rundgang', ziel: '/contribute' },
      });
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(service.aktiv()).toBeNull();
    });

    it('zeigt Angemeldeten Selbst beitragen in der echten Oberfläche', async () => {
      userInfo.next(angemeldet);
      await service.starten('mitmachen');
      expect(router.navigate).not.toHaveBeenCalled();
      expect(service.aktiv()?.rundgang.id).toBe('mitmachen');
    });

    it('führt für die Treffer-Schritte über die Beispielsuche, Schritt erst nach dem Laden', async () => {
      await service.starten('antwort-finden');
      const weiter = service.weiter();
      expect(service.aktiv()?.index).toBe(0);
      await weiter;
      expect(router.navigateByUrl).toHaveBeenCalledWith(
        jasmine.objectContaining({ pfad: '/result', query: { searchQuery: STARTBEISPIEL } }) as never,
      );
      expect(service.aktiv()?.index).toBe(1);
    });

    it('füllt in Schritt 1 das Startbeispiel vor, das die Treffer-Schritte suchen (#601)', () => {
      const schritte = RUNDGAENGE['antwort-finden'].schritte;
      expect(schritte[0].vorbelegen).toBe(STARTBEISPIEL);
      for (const schritt of schritte.slice(1, 4)) {
        expect(schritt.seite?.query).toEqual({ searchQuery: STARTBEISPIEL });
      }
    });

    it('zeigt in Selbst beitragen Schreiben, Aufbauen und Bewerten; die Kette hat der Fangkorb (07.12.2026)', () => {
      expect(RUNDGAENGE['mitmachen'].schritte.map((s) => s.titel)).toEqual([
        'Mitschreiben',
        'Antwort schreiben',
        'Weiterschreiben',
        'Bewerten',
        'Dein Profil',
      ]);
      expect(RUNDGAENGE['fangkorb'].schritte.map((s) => s.titel)).toEqual([
        'Fundstück ablegen',
        'In einem Satz sagen',
        'Antwort schreiben',
        'Weitermachen',
        'Deine Funde',
      ]);
    });

    it('blättert zurück, aber nicht vor den ersten Schritt', async () => {
      await service.starten('antwort-finden');
      await service.zurueck();
      expect(service.aktiv()?.index).toBe(0);
      await service.weiter();
      await service.zurueck();
      expect(service.aktiv()?.index).toBe(0);
    });

    it('ohne Treffer: Ersatzschritt statt „Passende Treffer“, Kopieren und Abstimmen fallen weg (Rundgang 2)', async () => {
      await service.starten('antwort-finden');
      await service.weiter();
      expect(service.aktiv()?.rundgang.schritte[1].titel).toBe('Passende Treffer');
      service.ohneTreffer();

      const s = service.aktiv()!;
      expect(s.index).toBe(1);
      // Ohne Konto endet er beim Mitmachen (07.12.2026)
      expect(s.rundgang.schritte.map((x) => x.titel)).toEqual(['Aussage eingeben', 'Noch keine Antwort', 'Mit Konto mitmachen']);
      // Weiter zählt jetzt 2 → 3 von 3, ohne Sprung
      await service.weiter();
      expect(service.aktiv()?.index).toBe(2);
      expect(service.aktiv()?.rundgang.schritte[2].titel).toBe('Mit Konto mitmachen');
      // Die Daten selbst bleiben: Ein neuer Start hat wieder alle fünf
      expect(RUNDGAENGE['antwort-finden'].schritte.length).toBe(5); // ohne Konto fünf, angemeldet vier
      await service.starten('antwort-finden');
      expect(service.aktiv()?.rundgang.schritte.length).toBe(5);
    });

    it('ohneTreffer tut nichts auf Schritten ohne Ersatz', async () => {
      await service.starten('antwort-finden');
      service.ohneTreffer();
      expect(service.aktiv()?.rundgang.schritte.length).toBe(5);
    });

    it('Rundgang-Beispiel und erster Platzhalter des Suchfelds sind derselbe Satz (Rundgang 2)', () => {
      expect(HOT_TAKES[0].text).toBe(STARTBEISPIEL);
      expect(RUNDGAENGE['antwort-finden'].schritte[0].vorbelegen).toBe(STARTBEISPIEL);
    });

    it('endet nach dem letzten Schritt mit Weiter', async () => {
      userInfo.next(angemeldet);
      await service.starten('mitmachen');
      for (let i = 0; i < RUNDGAENGE['mitmachen'].schritte.length; i++) await service.weiter();
      expect(service.aktiv()).toBeNull();
      // „Fertig“ am letzten Schritt: Wegmarke „Neugier befriedigt“ (Jura 28.11.)
      expect(wegmarken.rundgangFertig).toHaveBeenCalledTimes(1);
    });

    it('geht mit „Fertig“ gleich von der Bühne, damit der Moment danach das Wort hat', async () => {
      userInfo.next(angemeldet);
      const buehne = TestBed.inject(BuehneService);
      let freiBeimFertig: boolean | null = null;
      wegmarken.rundgangFertig.and.callFake(() => (freiBeimFertig = buehne.frei('wegmarke-moment', 'rueckmeldung')));
      await service.starten('mitmachen');
      expect(buehne.frei('wegmarke-moment', 'rueckmeldung')).toBeFalse();
      for (let i = 0; i < RUNDGAENGE['mitmachen'].schritte.length; i++) await service.weiter();
      expect(freiBeimFertig as boolean | null).toBeTrue();
    });

    it('lässt sich jederzeit beenden', async () => {
      await service.starten('antwort-finden');
      await service.weiter();
      service.beenden();
      expect(service.aktiv()).toBeNull();
      // Beenden ist kein Abschluss: keine Wegmarke (Jura 28.11.)
      expect(wegmarken.rundgangFertig).not.toHaveBeenCalled();
    });

    it('zeigt einen Schritt nicht mehr, wenn während des Ladens beendet wurde', async () => {
      await service.starten('antwort-finden');
      const weiter = service.weiter();
      service.beenden();
      await weiter;
      expect(service.aktiv()).toBeNull();
    });

    it('endet mit Zurück im Browser, auch während der nächste Schritt lädt', async () => {
      await service.starten('antwort-finden');
      await service.weiter();
      events.next(new NavigationStart(2, '/search', 'popstate'));
      expect(service.aktiv()).toBeNull();

      await service.starten('antwort-finden');
      const weiter = service.weiter();
      events.next(new NavigationStart(3, '/search', 'popstate'));
      await weiter;
      expect(service.aktiv()).toBeNull();
    });

    it('zeigt den ersten Schritt nicht, wenn Zurück kommt, während seine Seite lädt', async () => {
      router.url = '/fangkorb';
      const start = service.starten('antwort-finden');
      events.next(new NavigationStart(2, '/fangkorb', 'popstate'));
      await start;
      expect(service.aktiv()).toBeNull();
    });

    it('bleibt bei seinen eigenen Seitenwechseln stehen', async () => {
      await service.starten('antwort-finden');
      events.next(new NavigationStart(2, '/result', 'imperative'));
      expect(service.aktiv()?.index).toBe(0);
    });

    it('lässt sich wieder aufrufen, auch wenn das Willkommen schon gesehen ist', async () => {
      localStorage.setItem(WILLKOMMEN_SCHLUESSEL, '1');
      await service.starten('antwort-finden');
      expect(service.aktiv()?.rundgang.id).toBe('antwort-finden');
    });
  });

  describe('Selbst beitragen beim ersten Login (07.12.2026)', () => {
    /** Angemeldet, und die App führt nicht (mehr) auf die Einwilligung. */
    function angemeldetGeklaert(info: UserInfo = angemeldet): void {
      userInfo.next(info);
      geklaert.next(info.userId);
    }

    // Einführung A+ (12.12.2026): kein Autostart mehr, auch nicht nach der Einwilligung
    it('startet nach Anmeldung und Einwilligung nicht von selbst: Der Neu-Punkt bleibt, bis Beitragen zum ersten Mal aufgeht', async () => {
      localStorage.setItem(WILLKOMMEN_SCHLUESSEL, '1');
      navigiert('/search');
      angemeldetGeklaert();
      await ruhe();
      expect(service.aktiv()).toBeNull();
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBeNull();
      expect(service.beitragenNeu()).toBeTrue();
      navigiert('/contribute');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      // Kein Band mehr auf Beitragen; der Punkt ist mit dem ersten Öffnen erledigt (15.12.2026)
      expect(service.band()).toBeNull();
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBe('1');
      navigiert('/contributions');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
    });

    it('erledigt den Neu-Punkt auch, wenn die Einwilligung erst auf Beitragen feststeht', () => {
      userInfo.next(angemeldet);
      navigiert('/contribute');
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBeNull();
      geklaert.next('u1');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBe('1');
    });

    it('merkt ohne Konto auf Beitragen nichts', () => {
      navigiert('/contribute');
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBeNull();
    });

    it('einfache Startseite (start_einfach): Neu-Punkt nur auf der Startseite aus, sonst wie bisher', async () => {
      // Antwort von /api/v1/funktionen ohne HTTP im Test
      (TestBed.inject(FunktionenService) as unknown as { uebernehmen(f: Record<string, boolean>): void }).uebernehmen({
        start_einfach: true,
      });
      localStorage.setItem(WILLKOMMEN_SCHLUESSEL, '1');
      navigiert('/search');
      angemeldetGeklaert();
      await ruhe();
      expect(service.beitragenNeu()).toBeFalse();
      navigiert('/einwerfen');
      await ruhe();
      expect(service.beitragenNeu()).toBeTrue();
    });

    it('nicht über dem Einwerfen oder einem Formular: der Neu-Punkt bleibt', async () => {
      angemeldetGeklaert();
      navigiert('/einwerfen');
      navigiert('/workflow/add-commentary');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      expect(service.band()).toBeNull();
      expect(service.beitragenNeu()).toBeTrue();
    });

    it('startet auch in Fangkorb, Fortschritt und Moderation nichts von selbst und merkt nichts', async () => {
      angemeldetGeklaert({ ...angemeldet, isAdmin: true } as UserInfo);
      for (const url of ['/fangkorb', '/fortschritt', '/admin/moderation']) {
        navigiert(url);
        await ruhe();
        expect(service.aktiv()).withContext(url).toBeNull();
      }
      expect(localStorage.getItem(FANGKORB_RUNDGANG_SCHLUESSEL)).toBeNull();
      expect(localStorage.getItem(FORTSCHRITT_RUNDGANG_SCHLUESSEL)).toBeNull();
      expect(localStorage.getItem(MODERATION_RUNDGANG_SCHLUESSEL)).toBeNull();
    });

    describe('wer zurückkehrt (neues Gerät, Angebot nie beantwortet), bekommt ihn nur angeboten (08.12.2026)', () => {
      beforeEach(() => besuch.next({ nutzung_seit_letztem_besuch: 3, erster_besuch: false } as BesuchResponse));

      it('startet nicht von selbst auf der Startseite und zeigt dort kein „Neu hier?“: die Wirkung bleibt sichtbar', async () => {
        navigiert('/search');
        angemeldetGeklaert();
        await ruhe();
        expect(service.aktiv()).toBeNull();
        expect(service.band()).toBeNull();
        expect(service.beitragenNeu()).toBeTrue();
        expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBeNull();
      });

      it('zeigt auf Beitragen kein Band; über Hilfe und Menü startet der Rundgang weiter', async () => {
        angemeldetGeklaert();
        navigiert('/contribute');
        await ruhe();
        expect(service.aktiv()).toBeNull();
        expect(service.band()).toBeNull();
        await service.starten('mitmachen');
        expect(service.aktiv()?.rundgang.id).toBe('mitmachen');
      });

    });

    it('startet auch nach der Antwort zum Besuch und nach der Einwilligung nichts', async () => {
      besuch.next(null);
      userInfo.next(angemeldet);
      navigiert('/einwilligung?returnUrl=%2Fsearch');
      geklaert.next('u1');
      navigiert('/search');
      await ruhe();
      besuch.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: true } as BesuchResponse);
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('nie vor der Einwilligung, und ohne Kennung gilt nichts als eingewilligt', async () => {
      userInfo.next(angemeldet);
      navigiert('/contribute');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      expect(service.beitragenNeu()).toBeFalse();
      angemeldetGeklaert({ ...angemeldet, userId: null });
      navigiert('/contribute');
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('startet auch nach einem geschlossenen Dialog nichts', async () => {
      dialoge.push({});
      angemeldetGeklaert();
      navigiert('/search');
      dialoge.length = 0;
      alleZu.next();
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('startet nicht, solange ein anderer Rundgang läuft, und nicht nach ihm im selben Besuch', async () => {
      localStorage.setItem(WILLKOMMEN_SCHLUESSEL, '1');
      navigiert('/search');
      await service.starten('antwort-finden');
      angemeldetGeklaert();
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('antwort-finden');
      service.beenden();
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('lässt den Neu-Punkt, wenn Selbst beitragen vor Beitragen endet; erst dessen Öffnen wird vermerkt', async () => {
      angemeldetGeklaert();
      navigiert('/contributions');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeTrue();
      await service.starten('mitmachen');
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBeNull();
      service.beenden();
      TestBed.tick();
      expect(service.beitragenNeu()).toBeTrue();

      // Schritt 2 des Rundgangs spielt auf Beitragen: Das zählt wie jedes Öffnen
      await service.starten('mitmachen');
      navigiert('/contribute');
      expect(localStorage.getItem(MITMACHEN_SCHLUESSEL)).toBe('1');
    });

    it('lässt den Neu-Punkt schweigen, solange eine Rückmeldung spricht (Bühne)', () => {
      angemeldetGeklaert();
      navigiert('/einwerfen');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeTrue();
      const buehne = TestBed.inject(BuehneService);
      buehne.einmalig('punkteflug', 'rueckmeldung');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
      buehne.abmelden('punkteflug');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeTrue();
    });

    it('nimmt den Neu-Punkt nach dem Widerruf der Einwilligung weg', () => {
      angemeldetGeklaert();
      navigiert('/einwerfen');
      TestBed.tick();
      expect(service.beitragenNeu()).toBeTrue();
      geklaert.next(null);
      TestBed.tick();
      expect(service.beitragenNeu()).toBeFalse();
    });

    it('zeigt Besuchern keinen Neu-Punkt und startet nichts von selbst', async () => {
      navigiert('/search');
      await ruhe();
      expect(service.beitragenNeu()).toBeFalse();
      expect(service.aktiv()).toBeNull();
    });

    describe('solange ein Dialog den Start zurückhält', () => {
      beforeEach(() => dialoge.push({}));

      it('zeigt angemeldet das Willkommen ohne „Ein Konto brauchst du nicht“ (Review Spielgefühl 25.11.)', () => {
        navigiert('/search');
        expect(service.band()?.satz).toBe('Ein Konto brauchst du nicht');
        angemeldetGeklaert();
        expect(service.band()).toBe(WILLKOMMEN_ANGEMELDET);
        expect(service.band()?.satz).not.toContain('Konto');
        expect(service.band()?.rundgang).toBe('antwort-finden');
        // Die schlanke Zeile bricht nicht um: am Handy nicht länger als der Satz für Besucher
        expect(WILLKOMMEN_ANGEMELDET.satz.length).toBeLessThanOrEqual(WILLKOMMEN.satz.length);
      });

      it('gilt angemeldet beantwortet auch für Besucher, ein Schlüssel für beide', () => {
        navigiert('/search');
        angemeldetGeklaert();
        service.bandBeantworten(false);
        expect(localStorage.getItem(WILLKOMMEN_SCHLUESSEL)).toBe('1');
        userInfo.next(besucher);
        navigiert('/search');
        expect(service.band()).toBeNull();
      });
    });
  });

  describe('Startlink ?rundgang=<id> (07.12.2026)', () => {
    function angemeldetGeklaert(info: UserInfo = angemeldet): void {
      userInfo.next(info);
      geklaert.next(info.userId);
    }

    it('nimmt den Parameter aus der Adresse und startet danach den Rundgang', async () => {
      angemeldetGeklaert();
      navigiert('/search?rundgang=fangkorb');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/search', { replaceUrl: true });
      expect(service.aktiv()).toBeNull();
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fangkorb');
      // Und Selbst beitragen startet in diesem Besuch nicht mehr hinterher
      service.beenden();
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('lässt die Adresse stehen, wenn der Rundgang schon auf seiner Seite startet (?tab=teams bleibt)', async () => {
      angemeldetGeklaert();
      navigiert('/fortschritt?tab=teams&rundgang=fortschritt');
      // Nur der Startlink geht aus der Adresse, der Schritt selbst wechselt die Seite nicht
      expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/fortschritt?tab=teams', { replaceUrl: true });
      navigiert('/fortschritt?tab=teams');
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fortschritt');
      expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
    });

    it('wartet beim Fangkorb, bis der Schalter feststeht, und lässt im Stapel „Deine Funde“ weg', async () => {
      const funktionen = TestBed.inject(FunktionenService);
      const antwort = new Subject<boolean>();
      spyOn(funktionen, 'stand$').and.returnValue(antwort);
      angemeldetGeklaert();
      navigiert('/search?rundgang=fangkorb');
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()).toBeNull();

      (funktionen as unknown as { uebernehmen(f: Record<string, boolean>): void }).uebernehmen({ fangkorb_stapel: true });
      antwort.next(true);
      await ruhe();
      expect(service.aktiv()?.rundgang.schritte.map((s) => s.titel)).toEqual([
        'Fundstück ablegen',
        'In einem Satz sagen',
        'Antwort schreiben',
        'Weitermachen',
      ]);
    });

    it('startet nicht über einem Dialog, der beim Warten auf den Schalter aufging, sondern danach', async () => {
      const antwort = new Subject<boolean>();
      const gefragt = spyOn(TestBed.inject(FunktionenService), 'stand$').and.returnValue(antwort);
      angemeldetGeklaert();
      navigiert('/search?rundgang=fangkorb');
      navigiert('/search');
      navigiert('/contributions');
      dialoge.push({});
      antwort.next(false);
      await ruhe();
      expect(service.aktiv()).toBeNull();
      expect(gefragt).toHaveBeenCalledTimes(1);

      dialoge.pop();
      alleZu.next();
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fangkorb');
    });

    it('verfällt, wenn die Person beim Warten selbst einen Rundgang startet', async () => {
      const antwort = new Subject<boolean>();
      spyOn(TestBed.inject(FunktionenService), 'stand$').and.returnValue(antwort);
      angemeldetGeklaert();
      navigiert('/search?rundgang=fangkorb');
      navigiert('/search');
      await service.starten('antwort-finden');
      service.beenden();
      antwort.next(false);
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('verwirft einen Startlink, der kommt, während ein Rundgang läuft', async () => {
      angemeldetGeklaert();
      localStorage.setItem(MITMACHEN_SCHLUESSEL, '1');
      navigiert('/contributions');
      await service.starten('antwort-finden');
      navigiert('/search?rundgang=fangkorb');
      service.beenden();
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()).toBeNull();
    });

    it('behält die übrige Adresse', () => {
      navigiert('/result?searchQuery=Windkraft&rundgang=antwort-finden');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/result?searchQuery=Windkraft', { replaceUrl: true });
    });

    for (const wert of ['unbekannt', '__proto__', 'constructor', 'fangkorb&rundgang=mitmachen']) {
      it(`verwirft ${wert} still und nimmt ihn trotzdem aus der Adresse`, async () => {
        angemeldetGeklaert();
        localStorage.setItem(MITMACHEN_SCHLUESSEL, '1');
        navigiert(`/contributions?rundgang=${wert}`);
        expect(router.navigateByUrl).toHaveBeenCalledWith('/contributions', { replaceUrl: true });
        navigiert('/contributions');
        await ruhe();
        expect(service.aktiv()).toBeNull();
      });
    }

    it('wartet auf der Einwilligung und startet danach', async () => {
      userInfo.next(angemeldet);
      navigiert('/einwilligung?returnUrl=%2Fsearch&rundgang=fortschritt');
      navigiert('/einwilligung?returnUrl=%2Fsearch');
      geklaert.next('u1');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fortschritt');
    });

    it('wartet, bis ein offener Dialog zu ist', async () => {
      dialoge.push({});
      angemeldetGeklaert();
      navigiert('/contributions?rundgang=fangkorb');
      navigiert('/contributions');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      dialoge.length = 0;
      alleZu.next();
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fangkorb');
    });

    it('startet Moderation nur für Admins', async () => {
      angemeldetGeklaert();
      localStorage.setItem(MITMACHEN_SCHLUESSEL, '1');
      navigiert('/contributions?rundgang=moderation');
      navigiert('/contributions');
      await ruhe();
      expect(service.aktiv()).toBeNull();

      angemeldetGeklaert({ ...angemeldet, isAdmin: true });
      navigiert('/contributions?rundgang=moderation');
      navigiert('/contributions');
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('moderation');
      // Ohne Autostart kein Vermerk mehr, dass er schon kam (Einführung A+)
      expect(localStorage.getItem(MODERATION_RUNDGANG_SCHLUESSEL)).toBeNull();
    });

    it('lässt den Fangkorb ohne Konto warten und startet ihn nach der Anmeldung im selben Besuch', async () => {
      navigiert('/search?rundgang=fangkorb');
      navigiert('/search');
      await ruhe();
      expect(service.aktiv()).toBeNull();
      angemeldetGeklaert();
      await ruhe();
      expect(service.aktiv()?.rundgang.id).toBe('fangkorb');
    });

    it('zeigt Besuchern statt Selbst beitragen die Vorschau', async () => {
      navigiert('/search?rundgang=mitmachen');
      navigiert('/search');
      await ruhe();
      expect(router.navigate).toHaveBeenCalledWith(['/mit-konto'], {
        queryParams: { ansicht: 'rundgang', ziel: '/contribute' },
      });
    });
  });

  it('zeigt im Schritt „Abstimmen“ auf die Stimm-Knöpfe, mit dem Daumen als Bild (UX 08.12.2026)', () => {
    const schritt = RUNDGAENGE['antwort-finden'].schritte.find((s) => s.titel === 'Abstimmen');

    expect(schritt?.ziel).toBe('[data-rundgang="treffer"] [data-rundgang="bewerten"]');
    expect(schritt?.text).toContain('👍');
  });
});

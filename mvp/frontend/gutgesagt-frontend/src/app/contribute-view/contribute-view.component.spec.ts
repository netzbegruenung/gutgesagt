import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ContributeViewComponent } from './contribute-view.component';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { MatDialogModule } from '@angular/material/dialog';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { RUNDGAENGE } from '../rundgang/rundgang-daten';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';

describe('ContributeViewComponent', () => {
  let fixture: ComponentFixture<ContributeViewComponent>;
  let router: Router;

  let adresse: BehaviorSubject<ParamMap>;

  async function erstellen(queryParams: Record<string, string> = {}): Promise<void> {
    adresse = new BehaviorSubject(convertToParamMap(queryParams));
    await TestBed.configureTestingModule({
      imports: [
        ContributeViewComponent,
        MatDialogModule,
        BrowserAnimationsModule
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: adresse.asObservable() }
        }
      ]
    })
    .compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(ContributeViewComponent);
    fixture.detectChanges();
  }

  function zeilen(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('button.typ-zeile'));
  }

  // Desktop und Handy zeigen dieselbe Seite; ein Breakpoint wird nicht mehr gelesen.
  describe('Kette', () => {
    beforeEach(() => erstellen());

    // Sebastian 20.11.: oben die Kette in drei Schritten, darunter die vier Typen
    it('zeigt zuerst die drei Schritte der Kette, dann die vier Typen, zuletzt Meine Antworten und Meine Fundstücke', () => {
      expect(zeilen().map((zeile) => zeile.querySelector('.typ-titel')!.textContent!.trim()))
        .toEqual(['Fundstück ablegen', 'In einem Satz sagen', 'Antwort schreiben', 'Antwort', 'Hintergrundinfo', 'Bild', 'Post', 'Meine Antworten', 'Meine Fundstücke']);
    });

    it('ordnet die Schritte als Liste, mit Pfeilen nur zwischen den Kacheln und ohne Pfeile auf ihnen', () => {
      const liste: HTMLElement = fixture.nativeElement.querySelector('.ketten-abschnitt ol.ketten-liste');
      const schritte = Array.from(liste.children) as HTMLElement[];
      expect(schritte.map((li) => li.tagName)).toEqual(['LI', 'LI', 'LI']);
      const bloecke = ['einwerfen-block', 'destillieren-block', 'ausformulieren-block'];
      expect(schritte.map((li) => bloecke.find((k) => li.querySelector('button.typ-zeile')!.classList.contains(k))))
        .toEqual(bloecke);
      // Der Pfeil steht vor dem zweiten und dritten Schritt, dekorativ
      expect(schritte.map((li) => li.querySelectorAll('.ketten-pfeil').length)).toEqual([0, 1, 1]);
      for (const pfeil of Array.from(liste.querySelectorAll('.ketten-pfeil'))) {
        expect(pfeil.getAttribute('aria-hidden')).toBe('true');
        expect(pfeil.closest('button')).toBeNull();
      }
      expect(fixture.nativeElement.querySelector('.typ-zeile mat-icon, .typ-pfeil')).toBeNull();
    });

    it('stellt den Erstnutzer-Satz als Unterzeile unter „Vom Fundstück zur Antwort“ (20.12.2026)', () => {
      const satz: HTMLElement = fixture.nativeElement.querySelector('.erstnutzer-satz');
      expect(satz.textContent!.trim()).toBe(
        'Gut gesagt ist neu. Alles, was du hier einträgst, prägt mit, was hier Standard wird. Also: kein Quatsch.',
      );
      expect(satz.closest('section')!.matches('.ketten-abschnitt')).toBeTrue();
      expect(satz.previousElementSibling!.matches('.erklaerung-zeile')).toBeTrue();
    });

    it('zeigt Meine Antworten als eigene Kachel im Abschnitt „Deins“, ohne Trennlinie (Rundgang 28.11.)', () => {
      const kachel: HTMLButtonElement = fixture.nativeElement.querySelector('.meine-beitraege-kachel');
      const abschnitt = kachel.closest('section')!;
      expect(abschnitt.classList).toContain('deins-abschnitt');
      expect(abschnitt.querySelector('h2')!.textContent!.trim()).toBe('Deins');
      // Derselbe Stil wie die Kacheln darüber, mit Symbol, Titel und Untertitel
      expect(kachel.classList).toContain('typ-zeile');
      expect(kachel.querySelector('.typ-icon')!.textContent!.trim()).toBe('📦');
      expect(kachel.querySelector('.typ-icon')!.getAttribute('aria-hidden')).toBe('true');
      expect(kachel.querySelector('.typ-titel')!.textContent!.trim()).toBe('Meine Antworten');
      expect(kachel.querySelector('.typ-satz')!.textContent!.trim()).toBe(
        'Was du schon beigetragen hast und wie oft es genutzt wurde',
      );
      // Der Abschnitt steht zuletzt, nach „Direkt verfassen“; die alte Zeile mit Trennlinie ist weg
      expect(abschnitt.previousElementSibling!.matches('details.verfassen-abschnitt')).toBeTrue();
      expect(fixture.nativeElement.querySelector('.nebenweg-zeile')).toBeNull();

      kachel.click();
      expect(router.navigate).toHaveBeenCalledWith(['/contributions']);
    });

    // Sebastian 28.11.: je Reiter von „Meine Antworten“ eine Kachel, die ihn direkt öffnet
    function deins(): HTMLButtonElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.deins-abschnitt button.typ-zeile'));
    }

    function besuch(teil: Partial<BesuchResponse> | null): void {
      TestBed.inject(UsageTrackingService).besuchStand$.next(teil as BesuchResponse | null);
      fixture.detectChanges();
    }

    it('zeigt in „Deins“ Meine Fundstücke neben Meine Antworten, im selben Kachelstil, und öffnet den Reiter', () => {
      const [beitraege, einwuerfe] = deins();
      expect(deins().length).toBe(2);
      expect(einwuerfe.classList).toContain('meine-einwuerfe-kachel');
      for (const kachel of deins()) {
        expect(kachel.querySelector('.typ-icon')!.getAttribute('aria-hidden')).toBe('true');
        expect(kachel.querySelector('.typ-satz')!.textContent!.trim()).not.toBe('');
      }
      expect(einwuerfe.querySelector('.typ-icon')!.textContent!.trim()).toBe('📥');
      expect(einwuerfe.querySelector('.typ-satz')!.textContent!.trim()).toBe('Was du abgelegt hast und was daraus wurde');

      einwuerfe.click();
      expect(router.navigate).toHaveBeenCalledWith(['/contributions'], { queryParams: { tab: 'einwuerfe' } });
      beitraege.click();
      expect(router.navigate).toHaveBeenCalledWith(['/contributions']);
    });

    it('zeigt Meine Aussagen erst, wenn es den Reiter gibt (Besuch beim App-Start), und öffnet ihn', () => {
      expect(fixture.nativeElement.querySelector('.meine-aussagen-kachel')).toBeNull();

      besuch({ antworten_auf_eigene_aussagen: 0 });
      expect(deins().map((k) => k.querySelector('.typ-titel')!.textContent!.trim()))
        .toEqual(['Meine Antworten', 'Meine Fundstücke', 'Meine Aussagen']);
      const aussagen: HTMLButtonElement = fixture.nativeElement.querySelector('.meine-aussagen-kachel');
      expect(aussagen.querySelector('.typ-satz')!.textContent!.trim()).toBe('Was andere auf deine Aussagen geantwortet haben');
      aussagen.click();
      expect(router.navigate).toHaveBeenCalledWith(['/contributions'], { queryParams: { tab: 'aussagen' } });

      // Scheitert der Besuch, ist der Reiter weg und mit ihm die Kachel
      besuch(null);
      expect(fixture.nativeElement.querySelector('.meine-aussagen-kachel')).toBeNull();
    });

    it('traegt das Ziel des Rundgangs Selbst beitragen, das auf dieser Seite spielt', () => {
      const ziele = RUNDGAENGE['mitmachen'].schritte.filter((s) => s.seite?.pfad === '/contribute').map((s) => s.ziel);
      expect(ziele).toEqual(['[data-rundgang="kommentar-schreiben"]']);
      for (const ziel of ziele as string[]) {
        expect(fixture.nativeElement.querySelector(ziel)).withContext(ziel).not.toBeNull();
      }
    });

    it('erklärt hinter dem einen Info-Symbol, dass niemand alle Schritte machen muss (15.12.2026)', () => {
      const symbole: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('.erklaerung-umschalter'));
      expect(symbole.length).toBe(1);
      const [symbol] = symbole;
      expect(symbol.getAttribute('aria-label')).toBe('Muss ich alle drei Schritte machen?');
      expect(symbol.getAttribute('aria-expanded')).toBe('false');
      expect(fixture.nativeElement.querySelector('#kette-erklaerung')).toBeNull();
      symbol.click();
      fixture.detectChanges();
      expect(symbol.getAttribute('aria-expanded')).toBe('true');
      const text = fixture.nativeElement.querySelector('#' + symbol.getAttribute('aria-controls'));
      expect(text.textContent).toContain('Du musst nicht alle drei Schritte machen');
      symbol.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('#kette-erklaerung')).toBeNull();
    });

    it('sagt an jedem Schritt, was man tut (15.12.2026)', () => {
      expect(zeilen().slice(0, 3).map((zeile) => zeile.querySelector('.typ-satz')!.textContent!.trim())).toEqual([
        'Post oder Artikel aufgefallen? Link oder Hinweis reicht.',
        'Wähl ein Fundstück: Was ist der Punkt?',
        'Mach aus dem Satz eine Antwort.',
      ]);
    });

    it('nutzt einen Kartenstil fuer alle Zeilen', () => {
      expect(fixture.nativeElement.querySelector('.rahmen-kachel')).toBeNull();
    });

    it('bettet kein Formular und kein Akkordeon ein', () => {
      const seite: HTMLElement = fixture.nativeElement;
      expect(seite.querySelector('mat-expansion-panel')).toBeNull();
      expect(seite.querySelector('app-add-commentary-workflow, app-add-generictext-workflow, app-add-image-workflow'))
        .toBeNull();
    });

    it('gliedert die Seite in Kette, Verfassen und Deins mit Abschnittsueberschriften', () => {
      const ueberschriften: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('.typ-zwischenueberschrift'),
      );
      const [kette, verfassen] = ueberschriften;

      expect(ueberschriften.map((u) => u.textContent!.trim())).toEqual(['Vom Fundstück zur Antwort', 'Direkt verfassen', 'Deins']);
      expect(ueberschriften.every((u) => u.tagName === 'H2')).toBeTrue();
      expect(kette.closest('section')!.querySelectorAll('button.typ-zeile').length).toBe(3);
      // „Direkt verfassen“ ist die Zeile zum Aufklappen, die vier Typen stehen darunter
      const zeile = verfassen.parentElement!;
      expect(zeile.tagName).toBe('SUMMARY');
      expect(zeile.nextElementSibling!.matches('nav.typ-liste')).toBeTrue();
      expect(zeile.nextElementSibling!.querySelectorAll('button.typ-zeile').length).toBe(4);
    });

    it('hält „Direkt verfassen“ zu, bis jemand die Zeile antippt; die Kette steht offen davor (15.12.2026)', () => {
      const abschnitt: HTMLDetailsElement = fixture.nativeElement.querySelector('details.verfassen-abschnitt');
      const zeile = abschnitt.querySelector('summary')!;
      expect(abschnitt.open).toBeFalse();
      expect(zeile.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      // Der Rundgang zeigt auf die Zeile, nicht auf eine zugeklappte Kachel
      expect(zeile.getAttribute('data-rundgang')).toBe('kommentar-schreiben');
      zeile.click();
      expect(abschnitt.open).toBeTrue();
    });

    it('fuehrt Einwerfen zum Formular, Destillieren und Ausformulieren in ihre Arbeitsliste im Fangkorb', () => {
      const [einwerfen, destillieren, ausformulieren] = zeilen();
      einwerfen.click();
      expect(router.navigate).toHaveBeenCalledWith(['/einwerfen']);

      destillieren.click();
      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb'], { queryParams: { tab: 'destillieren' } });

      ausformulieren.click();
      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb'], { queryParams: { tab: 'ausformulieren' } });
    });

    it('oeffnet mit einer Typ-Zeile die Formularseite des Typs', () => {
      const [, , , kommentar, hintergrund, bild, post] = zeilen();

      kommentar.click();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-commentary']);
      hintergrund.click();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-generictext']);
      bild.click();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-image']);
      post.click();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-post']);
    });

    it('leitet ohne alte Parameter nirgendwohin weiter', () => {
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Weiterleitung alter Adressen', () => {
    it('fuehrt ?form= ins Formular und nimmt searchQuery mit', async () => {
      await erstellen({ form: 'commentary', searchQuery: 'Waermepumpen sind zu teuer' });

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-commentary'], {
        queryParams: { searchQuery: 'Waermepumpen sind zu teuer' },
        replaceUrl: true,
      });
    });

    it('fuehrt ?panel= ins Formular', async () => {
      await erstellen({ panel: 'generictext' });

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-generictext'], {
        queryParams: {},
        replaceUrl: true,
      });
    });

    it('fuehrt auch das Bild weiter', async () => {
      await erstellen({ form: 'image' });

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-image'], {
        queryParams: {},
        replaceUrl: true,
      });
    });

    it('leitet auch weiter, wenn der Parameter erst bei offener Seite kommt', async () => {
      await erstellen();
      expect(router.navigate).not.toHaveBeenCalled();

      adresse.next(convertToParamMap({ form: 'generictext', searchQuery: 'spaeter' }));

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-generictext'], {
        queryParams: { searchQuery: 'spaeter' },
        replaceUrl: true,
      });
    });

    it('bleibt bei einem unbekannten Typ auf der Uebersicht', async () => {
      await erstellen({ form: 'reference', panel: 'toString' });

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });
});

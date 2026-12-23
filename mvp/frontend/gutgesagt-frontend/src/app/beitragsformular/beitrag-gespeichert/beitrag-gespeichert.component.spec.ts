import { Component, Input, Type, forwardRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TEILEN_LINK_KOPIERT, TEILEN_NAVIGATOR, TEILEN_TOUCH, TeilenNavigator } from '../../shared/teilen.service';

import { BeitragGespeichertComponent, EINWURF_NICHT_MIT_NEUEM_VERKNUEPFT, beitragLink } from './beitrag-gespeichert.component';
import { GespeichertZustand, gespeichertEltern, lueckeZuMomentSatz, mitFundMomentGezeigt, mitLueckeZuGezeigt } from './gespeichert-adresse';
import { fundKette, fundMomentAnsage, nameInDerKette } from './fund-moment';
import { FunktionenService } from '../../services/funktionen.service';
import { FEIER_AUDIO, FEIER_TON_SCHLUESSEL } from '../../shared/feier/feier-ton.service';
import { CommentaryService } from '../../services/commentary.service';
import { GenericTextService } from '../../services/generic-text.service';
import { PostService } from '../../services/post.service';
import { ImageService } from '../../services/image.service';
import { LoggingService } from '../../services/logging.service';
import { NavigationService } from '../../services/navigation.service';
import { Einwurf, EinwurfService } from '../../services/einwurf.service';
import { FILTER_SCHLUESSEL, filterLaden } from '../../fangkorb/fangkorb-filter';
import { DestillierUebergabeService } from '../../destillieren/destillier-uebergabe.service';
import { BeitragskarteComponent } from '../../beitragskarte/beitragskarte.component';
import { BeitragskarteStubComponent } from '../../beitragskarte/beitragskarte.stub';
import { KartenDaten } from '../../beitragskarte/karten-daten';
import { ThemenService } from '../../services/themen.service';
import { AuthService } from '../../auth/auth.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { Meilenstein } from '../../services/usage-tracking.service';

const KLIMA = { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' };

/** Karte mit gewaehlter Fassung Kurz: steht fuer die echte Karte, damit die Seite ihren Text liest. */
@Component({
  selector: 'app-beitragskarte',
  standalone: true,
  template: '<article class="karte-stub">{{ daten?.titel }}</article>',
  providers: [{ provide: BeitragskarteComponent, useExisting: forwardRef(() => KarteMitKurzFassungStub) }],
})
class KarteMitKurzFassungStub extends BeitragskarteStubComponent {
  @Input() override daten?: KartenDaten;
  readonly kopierText = 'Kurz gesagt';
  readonly titelAnzeige = 'Titel wie angezeigt';
}

describe('BeitragGespeichertComponent', () => {
  let fixture: ComponentFixture<BeitragGespeichertComponent>;
  let commentaryService: jasmine.SpyObj<CommentaryService>;
  let postService: jasmine.SpyObj<PostService>;
  let imageService: jasmine.SpyObj<ImageService>;
  let uebergabe: jasmine.SpyObj<DestillierUebergabeService>;
  let navigation: jasmine.SpyObj<NavigationService>;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let themenService: jasmine.SpyObj<ThemenService>;
  /** Was das Nachladen des Einwurfs liefert; Standard: der eigene. */
  let geladenerEinwurf: Observable<Einwurf>;
  /** Das Teilen-Menue des Geraets; ohne share wie am Desktop ohne Web Share API. */
  let nav: TeilenNavigator;
  /** Was statt der echten Karte gerendert wird. */
  let karteStub: Type<unknown>;
  /** Steht statt router.events, wenn ein Test das Ende der Navigation selbst meldet. */
  let routerEvents: Subject<unknown> | null;
  /** Baut den AudioContext für „Ton bei Erfolgen“; null: kein Lautsprecher im Test. */
  let audio: jasmine.Spy;
  let hinweis: jasmine.SpyObj<MeilensteinHinweisService>;
  let neueMeilensteine: Observable<Meilenstein[]>;

  beforeEach(() => {
    audio = jasmine.createSpy('audio').and.returnValue(null);
    localStorage.removeItem(FEIER_TON_SCHLUESSEL);
    nav = {};
    neueMeilensteine = of([]);
    routerEvents = null;
    karteStub = BeitragskarteStubComponent;
    geladenerEinwurf = of({ id: 'e-1', ist_eigener_einwurf: true } as Einwurf);
  });

  afterEach(() => localStorage.removeItem(FEIER_TON_SCHLUESSEL));

  async function oeffnen(
    adresse: Record<string, string> = {},
    zustand: GespeichertZustand | undefined = undefined,
    laden = true,
    typ = 'commentary',
  ): Promise<void> {
    commentaryService = jasmine.createSpyObj('CommentaryService', ['getCommentaryById']);
    commentaryService.getCommentaryById.and.returnValue(
      laden
        ? of({ id: 'k-1', title: 'Wärmepumpe lohnt sich', text: 'Text', content_type: 'commentary', references: [] } as any)
        : throwError(() => new Error('404')),
    );
    postService = jasmine.createSpyObj('PostService', ['getPostById']);
    imageService = jasmine.createSpyObj('ImageService', ['getImageById']);
    imageService.getImageById.and.returnValue(
      of({ id: 'k-1', title: 'Solardach auf der Grundschule', text: 'Unterschrift', content_type: 'image', image_url: '/assets/dach.jpg' } as any),
    );
    postService.getPostById.and.returnValue(
      of({ id: 'k-1', title: 'Ein Reel zur Wärmepumpe', text: 'Text', content_type: 'post', platform: 'Instagram', author: '@konto' } as any),
    );
    uebergabe = jasmine.createSpyObj('DestillierUebergabeService', ['zumNaechsten', 'zumNaechstenAusformulieren']);
    navigation = jasmine.createSpyObj('NavigationService', ['navigateToResult', 'navigateToMeineEinwuerfe']);
    einwurfService = jasmine.createSpyObj('EinwurfService', ['einwurfLaden']);
    themenService = jasmine.createSpyObj('ThemenService', ['liste', 'vonAussage', 'aendern']);
    themenService.liste.and.returnValue(of([KLIMA]));
    themenService.vonAussage.and.returnValue(of([KLIMA]));
    einwurfService.einwurfLaden.and.callFake(() => geladenerEinwurf);

    hinweis = jasmine.createSpyObj<MeilensteinHinweisService>('MeilensteinHinweisService', ['neueErreichte', 'merken', 'pruefen']);
    hinweis.neueErreichte.and.callFake(() => neueMeilensteine);

    await TestBed.configureTestingModule({
      imports: [BeitragGespeichertComponent],
      providers: [
        provideRouter([]),
        { provide: CommentaryService, useValue: commentaryService },
        { provide: GenericTextService, useValue: jasmine.createSpyObj('GenericTextService', ['getGenericTextById']) },
        { provide: PostService, useValue: postService },
        { provide: ImageService, useValue: imageService },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn']) },
        { provide: DestillierUebergabeService, useValue: uebergabe },
        { provide: NavigationService, useValue: navigation },
        { provide: EinwurfService, useValue: einwurfService },
        { provide: ThemenService, useValue: themenService },
        { provide: MeilensteinHinweisService, useValue: hinweis },
        {
          provide: AuthService,
          useValue: { userInfo$: of({ isAuthenticated: true, userId: 'u-1', userName: null, claims: null }) },
        },
        { provide: TEILEN_NAVIGATOR, useFactory: () => nav },
        // Teilen-Menue nur auf Touch-Geraeten (17.12.2026)
        { provide: TEILEN_TOUCH, useValue: () => true },
        { provide: FEIER_AUDIO, useFactory: () => audio },
        // Kein Schalter: „Lücke zu!“ als großer Moment ist Basisfunktion (Schalter-Umbau 27.11.)
        { provide: FunktionenService, useValue: jasmine.createSpyObj('FunktionenService', ['an', 'frisch', 'stand$']) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { data: { typ }, queryParamMap: convertToParamMap(adresse) },
            paramMap: of(convertToParamMap({ id: 'k-1' })),
          },
        },
      ],
    })
      .overrideComponent(BeitragGespeichertComponent, {
        remove: { imports: [BeitragskarteComponent] },
        add: { imports: [karteStub] },
      })
      .compileComponents();

    // Router-State wie nach router.navigate(..., { state }); ohne ihn wie nach dem Neuladen.
    if (routerEvents) {
      Object.defineProperty(TestBed.inject(Router), 'events', { value: routerEvents });
    }
    spyOn(TestBed.inject(Router), 'getCurrentNavigation').and.returnValue(
      zustand ? ({ extras: { state: zustand } } as any) : null,
    );
    fixture = TestBed.createComponent(BeitragGespeichertComponent);
    fixture.detectChanges();
  }

  function seite(): HTMLElement {
    return fixture.nativeElement;
  }

  function knoepfe(): string[] {
    return Array.from(seite().querySelectorAll('.gespeichert-knoepfe > *')).map((k) => k.textContent!.trim());
  }

  it('zeigt den gespeicherten Kommentar', async () => {
    await oeffnen();

    expect(commentaryService.getCommentaryById).toHaveBeenCalledOnceWith('k-1');
    expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    expect(seite().querySelector('.gespeichert-karte')!.textContent).toContain('Wärmepumpe lohnt sich');
  });

  it('nennt neue Meilensteine als letzte Zeile mit Weg dorthin und merkt sie erst dann', async () => {
    const antwort = new Subject<Meilenstein[]>();
    neueMeilensteine = antwort;
    await oeffnen();
    expect(seite().querySelector('.meilenstein-region[role=status]')).not.toBeNull();
    expect(seite().querySelector('.meilenstein-zeile')).toBeNull();
    expect(hinweis.merken).not.toHaveBeenCalled();

    const neu = [{ kennung: 'gegenrede-1', name: 'Erste Gegenrede', erreicht: true } as Meilenstein];
    antwort.next(neu);
    fixture.detectChanges();

    expect(seite().querySelector('.meilenstein-zeile span')!.textContent).toBe('Meilenstein erreicht: Erste Gegenrede');
    expect(seite().querySelector('.meilenstein-zeile a')!.getAttribute('href')).toBe('/fortschritt?tab=meilensteine');
    expect(hinweis.merken).toHaveBeenCalledOnceWith(neu);
    // Unter Karte und Knöpfen: Die späte Antwort verschiebt nichts
    expect(seite().querySelector('.gespeichert')!.lastElementChild!.classList).toContain('meilenstein-region');

    fixture.destroy();
    expect(hinweis.pruefen).not.toHaveBeenCalled();
  });

  it('vor der Antwort verlassen: merkt nichts und überlässt sie dem Hinweis auf der nächsten Seite', async () => {
    const antwort = new Subject<Meilenstein[]>();
    neueMeilensteine = antwort;
    await oeffnen();
    fixture.destroy();

    expect(hinweis.pruefen).toHaveBeenCalledTimes(1);
    antwort.next([{ kennung: 'gegenrede-1', name: 'Erste Gegenrede', erreicht: true } as Meilenstein]);

    expect(hinweis.merken).not.toHaveBeenCalled();
  });

  it('sagt unter dem Beitrag, dass Löschen jederzeit geht (ux-offen P2 P36)', async () => {
    await oeffnen();

    expect(seite().querySelector('.loeschen-hinweis')!.textContent!.trim()).toBe(
      'Passt was nicht? Ändern oder löschen kannst du sie jederzeit unter „Meine Antworten“.',
    );
  });

  it('sagt beim Bild nur Löschen, in der passenden Form (ein Bild lässt sich nicht ändern)', async () => {
    await oeffnen({}, undefined, true, 'image');

    expect(seite().querySelector('.loeschen-hinweis')!.textContent).toContain('Passt was nicht? Löschen kannst du es jederzeit');
  });

  it('zeigt den gespeicherten Post und bietet noch einen an', async () => {
    await oeffnen({}, undefined, true, 'post');
    const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    expect(postService.getPostById).toHaveBeenCalledOnceWith('k-1');
    expect(commentaryService.getCommentaryById).not.toHaveBeenCalled();
    expect(seite().textContent).toContain('Dein Post ist gespeichert.');
    expect(seite().querySelector('.gespeichert-karte')!.textContent).toContain('Ein Reel zur Wärmepumpe');
    expect(knoepfe()).toEqual(['Noch einen Post', 'Teilen', 'Meine Antworten']);
    (seite().querySelector('.noch-einer') as HTMLButtonElement).click();
    expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-post']);
  });

  it('zeigt das gespeicherte Bild und bietet noch eins an (#619)', async () => {
    await oeffnen({}, { aussage: { id: 'a-1', text: 'Solar lohnt sich nicht' }, verknuepft: true }, true, 'image');
    const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    expect(imageService.getImageById).toHaveBeenCalledOnceWith('k-1');
    expect(seite().textContent).toContain('Dein Bild ist gespeichert.');
    expect(seite().querySelector('.gespeichert-karte')!.textContent).toContain('Solardach auf der Grundschule');
    expect(seite().textContent).toContain('Solar lohnt sich nicht');
    expect(knoepfe()).toEqual(['Noch ein Bild', 'Zur Aussage', 'Teilen', 'Meine Antworten']);
    (seite().querySelector('.noch-einer') as HTMLButtonElement).click();
    expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-image']);
  });

  describe('Knoepfe je Herkunft', () => {
    it('frei: noch einer und Meine Beitraege', async () => {
      await oeffnen();
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      expect(knoepfe()).toEqual(['Noch eine Antwort', 'Teilen', 'Meine Antworten']);
      (seite().querySelector('.noch-einer') as HTMLButtonElement).click();
      expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-commentary']);
      expect(seite().querySelector('a.meine-beitraege')!.getAttribute('href')).toBe('/contributions');
    });

    it('Fangkorb, eigener Einwurf: naechster Einwurf und zu meinen Einwuerfen', async () => {
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      expect(einwurfService.einwurfLaden).toHaveBeenCalledOnceWith('e-1');
      expect(knoepfe()).toEqual(['Nächstes Fundstück', 'Zu meinen Fundstücken', 'Teilen', 'Meine Antworten']);

      (seite().querySelector('.naechster-einwurf') as HTMLButtonElement).click();
      expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledOnceWith('e-1');

      // Ausformuliertes liegt in keinem Tab, sondern unter "Meine Einwuerfe" (#508, F1).
      (seite().querySelector('.zu-meinen-einwuerfen') as HTMLButtonElement).click();
      expect(navigation.navigateToMeineEinwuerfe).toHaveBeenCalledOnceWith();
      expect(navigieren).not.toHaveBeenCalled();
    });

    // F1 in #511: Fremde Einwuerfe stehen nicht unter "Meine Einwuerfe".
    for (const [fall, laden] of [
      ['fremder Einwurf', () => of({ id: 'e-1', ist_eigener_einwurf: false } as Einwurf)],
      ['Einwurf nicht ladbar', () => throwError(() => ({ status: 500 }))],
    ] as const) {
      it(`Fangkorb, ${fall}: zum Fangkorb nach Ausformulieren`, async () => {
        geladenerEinwurf = laden();
        await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
        const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

        expect(knoepfe()).toEqual(['Nächstes Fundstück', 'Zu den Fundstücken', 'Teilen', 'Meine Antworten']);
        (seite().querySelector('.zum-fangkorb') as HTMLButtonElement).click();

        expect(navigieren).toHaveBeenCalledOnceWith(['/fangkorb']);
        expect(navigation.navigateToMeineEinwuerfe).not.toHaveBeenCalled();
        expect(filterLaden().tab).toBe('ausformulieren');
        sessionStorage.removeItem(FILTER_SCHLUESSEL);
      });
    }

    it('Fangkorb: nicht verknuepft fuehrt nach Ausformulieren und sagt es', async () => {
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: false });

      expect(seite().querySelector('.verknuepfen-fehlgeschlagen')!.textContent).toContain(EINWURF_NICHT_MIT_NEUEM_VERKNUEPFT);
      (seite().querySelector('.naechster-einwurf') as HTMLButtonElement).click();
      expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledOnceWith('e-1');
    });

    it('Fangkorb: nicht verknuepft fuehrt "Zu den Fundstücken" nach Ausformulieren, wo der Einwurf noch liegt', async () => {
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: false });
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      (seite().querySelector('.zum-fangkorb') as HTMLButtonElement).click();

      expect(navigieren).toHaveBeenCalledOnceWith(['/fangkorb']);
      expect(navigation.navigateToMeineEinwuerfe).not.toHaveBeenCalled();
      expect(einwurfService.einwurfLaden).not.toHaveBeenCalled();
      expect(filterLaden().tab).toBe('ausformulieren');
      sessionStorage.removeItem(FILTER_SCHLUESSEL);
    });

    it('Suche: zurueck zur Suche mit der urspruenglichen Anfrage', async () => {
      await oeffnen({ von: 'suche', suche: 'Wärmepumpen zu teuer' });

      expect(knoepfe()).toEqual(['Zurück zur Suche', 'Teilen', 'Meine Antworten']);
      (seite().querySelector('.zur-suche') as HTMLButtonElement).click();
      expect(navigation.navigateToResult).toHaveBeenCalledOnceWith('Wärmepumpen zu teuer');
    });

    it('Suche ohne bekannte Anfrage: zur Startseite der Suche', async () => {
      await oeffnen({ von: 'suche' });
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      (seite().querySelector('.zur-suche') as HTMLButtonElement).click();
      expect(navigieren).toHaveBeenCalledOnceWith(['/search']);
    });
  });

  // Der kleine Satz steht nach dem Neuladen oder „Zurück“ (Vermerk lueckeZuGezeigt), direkt
  // nach dem Speichern der große Moment (unten).
  describe('Lücke zu (Nutzerfuehrung 13.11.)', () => {
    const aussage = { aussage: { id: 'a-1', text: 'Windkraft tötet Vögel' }, verknuepft: true, lueckeZuGezeigt: true };

    it('sagt nach "Hier fehlt eine Antwort" Lücke zu, mit der Nachfrage, und bietet die nächste an', async () => {
      await oeffnen({ von: 'hier-fehlt-eine-antwort', gesucht: '2' }, aussage);
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      expect(seite().querySelector('.luecke-zu-titel')!.textContent!.trim()).toBe('Lücke zu.');
      expect(seite().querySelector('.luecke-zu')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Lücke zu. 2 Personen haben danach gesucht, ab jetzt finden sie was.',
      );
      expect(seite().textContent).not.toContain('Deine Antwort ist gespeichert.');
      expect(knoepfe()[0]).toBe('Noch eine beantworten');
      expect(knoepfe()).not.toContain('Noch eine Antwort');
      (seite().querySelector('.naechste-luecke') as HTMLButtonElement).click();
      expect(navigieren).toHaveBeenCalledOnceWith(['/hier-fehlt-eine-antwort']);
    });

    it('spricht bei einer Person im Singular und ohne Zahl allgemein', async () => {
      await oeffnen({ von: 'hier-fehlt-eine-antwort', gesucht: '1' }, aussage);
      expect(seite().querySelector('.luecke-zu')!.textContent).toContain('Eine Person hat danach gesucht, ab jetzt findet sie was.');

      TestBed.resetTestingModule();
      await oeffnen({ von: 'hier-fehlt-eine-antwort' }, aussage);
      expect(seite().querySelector('.luecke-zu')!.textContent).toContain('Wer danach sucht, findet ab jetzt deine Antwort.');
    });

    it('bleibt beim allgemeinen Satz, wenn die Verknüpfung scheiterte oder es nicht von dort kam', async () => {
      await oeffnen({ von: 'hier-fehlt-eine-antwort', gesucht: '3' }, { ...aussage, verknuepft: false });
      expect(seite().querySelector('.luecke-zu')).toBeNull();
      expect(knoepfe()).toContain('Noch eine Antwort');

      TestBed.resetTestingModule();
      await oeffnen({ gesucht: '3' }, aussage);
      expect(seite().querySelector('.luecke-zu')).toBeNull();
    });
  });

  describe('„Lücke zu!“ als großer Moment (#787)', () => {
    const aussage = { aussage: { id: 'a-1', text: 'Windkraft tötet Vögel' }, verknuepft: true };
    const vonDort = { von: 'hier-fehlt-eine-antwort', gesucht: '4' };

    it('zeigt den Moment mit der Zahl, Überschrift im Fokus und „Noch eine beantworten“', async () => {
      await oeffnen(vonDort, aussage);
      await fixture.whenStable();
      fixture.detectChanges();
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const moment = seite().querySelector('.luecke-zu-moment')!;
      expect(moment).not.toBeNull();
      const titel = moment.querySelector('h2.luecke-zu-moment-titel') as HTMLElement;
      expect(titel.textContent!.trim()).toBe('Lücke zu!');
      expect(moment.querySelector('.luecke-zu-moment-satz')!.textContent!.trim()).toBe(
        '4 Personen haben danach gesucht und nichts gefunden. Ab jetzt finden sie deine Antwort.',
      );
      // Fokus auf die Ueberschrift, den Satz sagt die Live-Region an, die schon vorher stand
      expect(document.activeElement).toBe(titel);
      expect(seite().querySelector('[aria-live="polite"].luecke-zu-ansage')!.textContent!.trim()).toBe(
        '4 Personen haben danach gesucht und nichts gefunden. Ab jetzt finden sie deine Antwort.',
      );
      // Der kleine Satz und ein zweiter Knopf "Noch eine beantworten" entfallen
      expect(seite().querySelector('.luecke-zu')).toBeNull();
      expect(seite().querySelectorAll('.naechste-luecke').length).toBe(1);
      expect(knoepfe()).not.toContain('Noch eine Antwort');

      (moment.querySelector('.naechste-luecke') as HTMLButtonElement).click();
      expect(navigieren).toHaveBeenCalledOnceWith(['/hier-fehlt-eine-antwort']);
    });

    it('sagt ohne Zahl einen ruhigen Satz ohne Zahl und bei einer Person den Singular', async () => {
      await oeffnen({ von: 'hier-fehlt-eine-antwort' }, aussage);
      expect(seite().querySelector('.luecke-zu-moment-satz')!.textContent!.trim()).toBe(
        'Wer danach sucht, findet ab jetzt deine Antwort.',
      );
      expect(lueckeZuMomentSatz(0)).not.toMatch(/\d/);
      expect(lueckeZuMomentSatz(1)).toBe(
        'Eine Person hat danach gesucht und nichts gefunden. Ab jetzt findet sie deine Antwort.',
      );
    });

    it('kommt ohne Schalter, ohne Abfrage beim Server', async () => {
      await oeffnen(vonDort, aussage);
      const funktionen = TestBed.inject(FunktionenService) as jasmine.SpyObj<FunktionenService>;
      expect(seite().querySelector('.luecke-zu-moment')).not.toBeNull();
      expect(funktionen.frisch).not.toHaveBeenCalled();
      expect(funktionen.an).not.toHaveBeenCalled();
    });

    it('nach dem Neuladen der kleine Satz: kein Keim, kein Umschalter, kein Ton', async () => {
      localStorage.setItem(FEIER_TON_SCHLUESSEL, '1');
      await oeffnen(vonDort, { ...aussage, lueckeZuGezeigt: true });
      await fixture.whenStable();
      expect(seite().querySelector('.luecke-zu-moment')).toBeNull();
      expect(seite().querySelector('.luecke-zu-titel')!.textContent!.trim()).toBe('Lücke zu.');
      expect(seite().querySelector('app-feier-keim')).toBeNull();
      expect(seite().querySelector('app-feier-ton-schalter')).toBeNull();
      expect(audio).not.toHaveBeenCalled();
    });

    it('zeigt den wachsenden Keim und „Ton bei Erfolgen“, standardmäßig aus und still', async () => {
      await oeffnen(vonDort, aussage);
      await fixture.whenStable();
      fixture.detectChanges();
      const moment = seite().querySelector('.luecke-zu-moment')!;
      expect(moment.querySelector('app-feier-keim[aria-hidden="true"]')).not.toBeNull();
      const schalter = moment.querySelector('app-feier-ton-schalter button[role="switch"]')!;
      expect(schalter.getAttribute('aria-checked')).toBe('false');
      expect(moment.querySelector('app-feier-ton-schalter')!.textContent!.trim()).toBe('Ton bei Erfolgen');
      expect(audio).not.toHaveBeenCalled();
    });

    it('spielt den Ton im Moment, wenn die Person ihn eingeschaltet hat', async () => {
      localStorage.setItem(FEIER_TON_SCHLUESSEL, '1');
      await oeffnen(vonDort, aussage);
      await fixture.whenStable();
      expect(audio).toHaveBeenCalledTimes(1);
    });

    it('steht einmal je Antwort: Neuladen und „Zurück“ bringen den Vermerk mit', async () => {
      // Angular gibt den Router-State samt Vermerk aus history.state wieder
      await oeffnen(vonDort, { ...aussage, lueckeZuGezeigt: true });
      expect(seite().querySelector('.luecke-zu-moment')).toBeNull();
      expect(seite().querySelector('.luecke-zu')).not.toBeNull();

      // Ganz ohne Router-State (etwa ein neuer Tab): ebenso der kleine Satz
      TestBed.resetTestingModule();
      await oeffnen(vonDort);
      expect(seite().querySelector('.luecke-zu-moment')).toBeNull();
      expect(seite().querySelector('.luecke-zu')).not.toBeNull();
    });

    it('vermerkt den Moment nach dem Ende der Navigation im Verlaufseintrag', async () => {
      routerEvents = new Subject<unknown>();
      const ersetzen = spyOn(window.history, 'replaceState');
      await oeffnen(vonDort, aussage);
      expect(ersetzen).not.toHaveBeenCalled();

      routerEvents.next(new NavigationEnd(1, '/x', '/x'));
      expect(ersetzen).toHaveBeenCalledTimes(1);
      expect(ersetzen.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ lueckeZuGezeigt: true }));
    });

    it('vermerkt nichts nach dem Neuladen (kleiner Satz)', async () => {
      routerEvents = new Subject<unknown>();
      const ersetzen = spyOn(window.history, 'replaceState');
      await oeffnen(vonDort, { ...aussage, lueckeZuGezeigt: true });
      routerEvents.next(new NavigationEnd(1, '/x', '/x'));
      expect(ersetzen).not.toHaveBeenCalled();
    });

    it('zieht den Fokus nicht weg, wenn er schon woanders steht', async () => {
      const anderswo = document.createElement('button');
      document.body.appendChild(anderswo);
      anderswo.focus();
      try {
        await oeffnen(vonDort, aussage);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(seite().querySelector('.luecke-zu-moment')).not.toBeNull();
        expect(document.activeElement).toBe(anderswo);
      } finally {
        anderswo.remove();
      }
    });

    it('nicht, wenn die Verknüpfung scheiterte oder es nicht von dort kam', async () => {
      await oeffnen(vonDort, { ...aussage, verknuepft: false });
      expect(seite().querySelector('.luecke-zu-moment')).toBeNull();

      TestBed.resetTestingModule();
      await oeffnen({ gesucht: '4' }, aussage);
      expect(seite().querySelector('.luecke-zu-moment')).toBeNull();
    });

    it('der Vermerk ergänzt den Verlaufseintrag, ohne ihn zu ersetzen', () => {
      expect(mitLueckeZuGezeigt({ navigationId: 3, aussage: 1 })).toEqual({
        navigationId: 3,
        aussage: 1,
        lueckeZuGezeigt: true,
      });
      expect(mitLueckeZuGezeigt(null)).toEqual({ lueckeZuGezeigt: true });
    });
  });

  describe('Fund-Moment (V4, Entscheidung 28.11.2026)', () => {
    /** Ein Einwurf, aus dessen Satz s-1 eben der Beitrag k-1 entstanden ist; Beispielnamen. */
    function ausgeformt(overrides: Partial<Einwurf> = {}): Einwurf {
      return {
        id: 'e-1',
        ist_eigener_einwurf: false,
        submitted_by_name: 'Mira K.',
        drafts: [
          { id: 's-0', user_id: null, user_name: 'Lena', ist_eigener_satz: false, sentence: 'Anderer Satz', updated_at: '2026-11-28T09:00:00Z' },
          { id: 's-1', user_id: null, user_name: 'Jonas', ist_eigener_satz: true, sentence: 'Tempolimit spart sofort.', updated_at: '2026-11-28T10:00:00Z' },
        ],
        links: [{ content_id: 'k-1', content_type: 'commentary', draft_id: 's-1', processed_by: null, processed_at: '2026-11-28T10:05:00Z' }],
        ...overrides,
      } as Einwurf;
    }

    function zeilen(): string[] {
      return Array.from(seite().querySelectorAll('.fund-zeile')).map((z) => z.textContent!.replace(/\s+/g, ' ').trim());
    }

    it('zeigt Keim, Überschrift und die Kette mit den Namen von Karte und Satz', async () => {
      geladenerEinwurf = of(ausgeformt());
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      await fixture.whenStable();
      fixture.detectChanges();

      const moment = seite().querySelector('.fund-moment')!;
      expect(moment).not.toBeNull();
      expect(moment.querySelector('app-feier-keim[aria-hidden="true"]')).not.toBeNull();
      const titel = moment.querySelector('h2') as HTMLElement;
      expect(titel.textContent!.trim()).toBe('Aus dem Fund ist ein Beitrag geworden.');
      expect(zeilen()).toEqual([
        '📥 gefunden von Mira K.',
        '⚗️ auf den Punkt gebracht von dir',
        '🖋️ Antwort von dir',
      ]);
      expect(document.activeElement).toBe(titel);
      expect(seite().querySelector('[aria-live="polite"].luecke-zu-ansage')!.textContent!.trim()).toBe(
        'Aus dem Fund ist ein Beitrag geworden. Gefunden von Mira K., auf den Punkt gebracht von dir, Antwort von dir.',
      );
      // Ton aus: kein Umschalter, kein Klang; keine Team-Zeile
      expect(moment.querySelector('app-feier-ton-schalter')).toBeNull();
      expect(audio).not.toHaveBeenCalled();
      expect(moment.textContent).not.toContain('Team');
      // Statt der Quittung
      expect(seite().querySelector('.gespeichert-kopf')).toBeNull();
    });

    it('stellt "Nächstes Fundstück" und "Zu den Fundstücken" in den Moment, nicht nach unten', async () => {
      geladenerEinwurf = of(ausgeformt());
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const oben = Array.from(seite().querySelectorAll('.fund-moment-knoepfe > *')).map((k) => k.textContent!.trim());
      expect(oben).toEqual(['Nächstes Fundstück', 'Zu den Fundstücken']);
      expect(knoepfe()).toEqual(['Teilen', 'Meine Antworten']);

      (seite().querySelector('.fund-moment .zum-fangkorb') as HTMLButtonElement).click();
      expect(navigieren).toHaveBeenCalledOnceWith(['/fangkorb']);
      (seite().querySelector('.fund-moment .naechster-einwurf') as HTMLButtonElement).click();
      expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledOnceWith('e-1');
      sessionStorage.removeItem(FILTER_SCHLUESSEL);
    });

    it('nennt beim fremden Satz (Mit diesem Satz weiterschreiben) dessen Person', async () => {
      geladenerEinwurf = of(
        ausgeformt({
          links: [{ content_id: 'k-1', content_type: 'commentary', draft_id: 's-0', processed_by: null, processed_at: '2026-11-28T10:05:00Z' }],
        }),
      );
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });

      expect(zeilen()[1]).toBe('⚗️ auf den Punkt gebracht von Lena');
    });

    it('nennt beim eigenen Einwurf "von dir" und führt zu den eigenen Einwürfen', async () => {
      geladenerEinwurf = of(ausgeformt({ ist_eigener_einwurf: true }));
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });

      expect(zeilen()[0]).toBe('📥 gefunden von dir');
      expect(seite().querySelector('.fund-moment .zu-meinen-einwuerfen')).not.toBeNull();
    });

    it('vermerkt den Moment im Verlaufseintrag und zeigt ihn danach nicht noch einmal', async () => {
      routerEvents = new Subject<unknown>();
      const ersetzen = spyOn(window.history, 'replaceState');
      geladenerEinwurf = of(ausgeformt());
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      routerEvents.next(new NavigationEnd(1, '/x', '/x'));
      expect(ersetzen.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ fundMomentGezeigt: true }));

      TestBed.resetTestingModule();
      routerEvents = null;
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true, fundMomentGezeigt: true });
      expect(seite().querySelector('.fund-moment')).toBeNull();
      expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    });

    it('bleibt bei der Quittung ohne Satz an der Verknüpfung, ohne Verknüpfung oder nach dem Neuladen', async () => {
      geladenerEinwurf = of(ausgeformt({ links: [{ content_id: 'k-1', content_type: 'commentary', draft_id: null, processed_by: null, processed_at: '' }] }));
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      expect(seite().querySelector('.fund-moment')).toBeNull();
      expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');

      TestBed.resetTestingModule();
      geladenerEinwurf = of(ausgeformt());
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: false });
      expect(seite().querySelector('.fund-moment')).toBeNull();

      TestBed.resetTestingModule();
      await oeffnen({ einwurf: 'e-1' });
      expect(seite().querySelector('.fund-moment')).toBeNull();
      expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    });

    it('zeigt die Quittung, wenn der Einwurf nicht ladbar ist', async () => {
      geladenerEinwurf = throwError(() => ({ status: 500 }));
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      expect(seite().querySelector('.fund-moment')).toBeNull();
      expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    });

    it('zeigt nichts, solange der Einwurf laedt: kein Springen von der Quittung zum Moment', async () => {
      const einwurf$ = new Subject<Einwurf>();
      geladenerEinwurf = einwurf$;
      await oeffnen({ einwurf: 'e-1' }, { einwurfVerknuepft: true });
      expect(seite().querySelector('.gespeichert-kopf')).toBeNull();
      expect(seite().querySelector('.fund-moment')).toBeNull();

      einwurf$.next(ausgeformt());
      fixture.detectChanges();
      expect(seite().querySelector('.fund-moment')).not.toBeNull();
    });

    it('nennt Personen ohne Namen "jemandem" und laesst Unbekannte weg', () => {
      expect(nameInDerKette(true, 'Mira K.')).toBe('dir');
      expect(nameInDerKette(false, 'Mira K.')).toBe('Mira K.');
      expect(nameInDerKette(false, null)).toBe('jemandem');
      expect(nameInDerKette(false, '  ')).toBe('jemandem');
      expect(nameInDerKette(null, null)).toBeNull();

      const ohneEinwerfer = fundKette(ausgeformt({ ist_eigener_einwurf: null, submitted_by_name: null }), 'k-1')!;
      expect(ohneEinwerfer.map((z) => z.wer)).toEqual(['auf den Punkt gebracht von', 'Antwort von']);

      const fremderSatz = ausgeformt({
        drafts: [{ id: 's-1', user_id: null, user_name: null, ist_eigener_satz: false, sentence: 'X', updated_at: '' }],
      });
      expect(fundKette(fremderSatz, 'k-1')![1].name).toBe('jemandem');
      expect(fundMomentAnsage(fundKette(fremderSatz, 'k-1')!)).toBe(
        'Aus dem Fund ist ein Beitrag geworden. Gefunden von Mira K., auf den Punkt gebracht von jemandem, Antwort von dir.',
      );
    });

    it('gilt nur fuer die Verknuepfung mit genau diesem Beitrag', () => {
      expect(fundKette(ausgeformt(), 'anderer')).toBeNull();
      expect(fundKette(ausgeformt({ drafts: [] }), 'k-1')).toBeNull();
    });

    it('der Vermerk ergaenzt den Verlaufseintrag, ohne ihn zu ersetzen', () => {
      expect(mitFundMomentGezeigt({ navigationId: 3 })).toEqual({ navigationId: 3, fundMomentGezeigt: true });
      expect(mitFundMomentGezeigt(undefined)).toEqual({ fundMomentGezeigt: true });
    });
  });

  describe('Antwort auf', () => {
    it('zeigt die Aussage aus dem Router-State als Kopf-Karte', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true });

      expect(seite().querySelector('.gespeichert-aussage')!.textContent).toContain('Wärmepumpen sind zu teuer');
      expect(seite().querySelector('.verknuepfung-fehlgeschlagen')).toBeNull();
    });

    it('zeigt bei verknuepft:false keine Karte, nennt die Aussage aber im Hinweis', async () => {
      await oeffnen({}, { aussage: { id: '', text: 'Wärmepumpen sind zu teuer' }, verknuepft: false });

      expect(seite().querySelector('.gespeichert-aussage')).toBeNull();
      expect(seite().querySelector('.verknuepfung-fehlgeschlagen')!.textContent!.trim()).toBe(
        'Dein Beitrag ist gespeichert, konnte aber nicht mit „Wärmepumpen sind zu teuer“ verknüpft werden.',
      );
    });

    it('nennt ohne bekannten Aussagetext den allgemeinen Hinweis', async () => {
      await oeffnen({}, { verknuepft: false });

      expect(seite().querySelector('.verknuepfung-fehlgeschlagen')!.textContent).toContain('nicht mit der Aussage verknüpft');
    });

    it('sagt, wenn die gewaehlten Themen nicht galten (#455)', async () => {
      const hinweis = 'Diese Aussage gibt es schon. Themen: Klima.';
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true, themenHinweis: hinweis });

      expect(seite().querySelector('.themen-hinweis')!.textContent!.trim()).toBe(hinweis);
    });

    it('zeigt unter der Aussage ihre Themen zum Aendern', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true });

      expect(themenService.vonAussage).toHaveBeenCalledOnceWith('a-1');
      const themen = seite().querySelector('.gespeichert-aussage app-aussage-themen')!;
      expect(themen.querySelector('.thema-marke')!.textContent!.trim()).toBe('Klima');
      expect(themen.querySelector('.themen-umschalter')!.textContent!.trim()).toBe('Themen ändern');
    });

    it('fragt ohne verknuepfte Aussage keine Themen ab', async () => {
      await oeffnen({}, { aussage: { id: '', text: 'Wärmepumpen sind zu teuer' }, verknuepft: false });

      expect(themenService.vonAussage).not.toHaveBeenCalled();
      expect(seite().querySelector('app-aussage-themen')).toBeNull();
    });

    it('zeigt ohne Themenhinweis keinen', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true });

      expect(seite().querySelector('.themen-hinweis')).toBeNull();
    });

    it('markiert eine eben neu angelegte Aussage mit "neu" (#617)', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true, aussageNeu: true });

      expect(seite().querySelector('.gespeichert-label .neu-marke')!.textContent).toBe('neu');
    });

    it('markiert eine vorhandene Aussage nicht als neu', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true });

      expect(seite().querySelector('.neu-marke')).toBeNull();
    });

    it('fuehrt "Zur Aussage" in die Suche nach ihr (#617)', async () => {
      await oeffnen({}, { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true });

      expect(knoepfe()).toEqual(['Noch eine Antwort', 'Zur Aussage', 'Teilen', 'Meine Antworten']);
      (seite().querySelector('.zur-aussage') as HTMLButtonElement).click();
      expect(navigation.navigateToResult).toHaveBeenCalledOnceWith('Wärmepumpen sind zu teuer');
    });

    it('laesst "Zur Aussage" weg, wenn "Zurueck zur Suche" dorthin fuehrt', async () => {
      await oeffnen(
        { von: 'suche', suche: 'Wärmepumpen sind zu teuer' },
        { aussage: { id: 'a-1', text: 'Wärmepumpen sind zu teuer' }, verknuepft: true },
      );

      expect(seite().querySelector('.zur-aussage')).toBeNull();
      expect(seite().querySelector('.zur-suche')).toBeTruthy();
    });

    it('bietet "Zur Aussage" nicht an, wenn nicht verknuepft', async () => {
      await oeffnen({}, { aussage: { id: '', text: 'Wärmepumpen sind zu teuer' }, verknuepft: false });

      expect(seite().querySelector('.zur-aussage')).toBeNull();
    });

    it('kommt nach dem Neuladen ohne State ohne Antwort-auf aus', async () => {
      await oeffnen({ einwurf: 'e-1' });

      expect(seite().querySelector('.gespeichert-aussage')).toBeNull();
      expect(seite().querySelector('.gespeichert-warnung')).toBeNull();
      expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    });
  });

  describe('Teilen (B7, vorher Link kopieren #617)', () => {
    function teilenKnopf(): HTMLButtonElement {
      return seite().querySelector('.gespeichert-knoepfe button.teilen') as HTMLButtonElement;
    }

    it('oeffnet das Teilen-Menue des Geraets mit Text und eigener Adresse, ohne Nutzung', async () => {
      await oeffnen();
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
      const kopieren = spyOn(TestBed.inject(Clipboard), 'copy');

      await fixture.componentInstance.teilen();

      expect(nav.share).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ url: `${window.location.origin}/beitrag/k-1`, title: 'Wärmepumpe lohnt sich', text: 'Text' }),
      );
      expect(kopieren).not.toHaveBeenCalled();
    });

    it('schickt die auf der Karte gewaehlte Fassung, wie das Teilen-Symbol der Karte (P03)', async () => {
      karteStub = KarteMitKurzFassungStub;
      await oeffnen();
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);

      await fixture.componentInstance.teilen();

      expect(nav.share).toHaveBeenCalledOnceWith(jasmine.objectContaining({ text: 'Kurz gesagt', title: 'Titel wie angezeigt' }));
    });

    it('kopiert ohne Teilen-Menue die eigene Adresse und sagt es', async () => {
      await oeffnen();
      const kopieren = spyOn(TestBed.inject(Clipboard), 'copy').and.returnValue(true);
      const snack = spyOn(TestBed.inject(MatSnackBar), 'open').and.returnValue({ afterDismissed: () => of(undefined) } as never);

      teilenKnopf().click();
      await fixture.whenStable();

      expect(kopieren).toHaveBeenCalledOnceWith(`${window.location.origin}/beitrag/k-1`);
      expect(snack.calls.mostRecent().args[0]).toBe(TEILEN_LINK_KOPIERT);
    });

    it('sagt, wenn das Kopieren nicht klappt', async () => {
      await oeffnen();
      spyOn(TestBed.inject(Clipboard), 'copy').and.returnValue(false);
      const snack = spyOn(TestBed.inject(MatSnackBar), 'open').and.returnValue({ afterDismissed: () => of(undefined) } as never);

      await fixture.componentInstance.teilen();

      expect(snack.calls.mostRecent().args[0]).toBe(`Kopieren hat nicht geklappt. Der Link: ${window.location.origin}/beitrag/k-1`);
    });

    it('meldet nichts, wenn das Teilen abgebrochen wird', async () => {
      await oeffnen();
      nav.share = jasmine.createSpy('share').and.rejectWith(new DOMException('abgebrochen', 'AbortError'));
      const snack = spyOn(TestBed.inject(MatSnackBar), 'open').and.returnValue({ afterDismissed: () => of(undefined) } as never);

      await fixture.componentInstance.teilen();

      expect(snack).not.toHaveBeenCalled();
    });

    it('baut die Adresse mit kodierter ID', () => {
      expect(beitragLink('a b', 'https://example.org')).toBe('https://example.org/beitrag/a%20b');
    });

    it('fehlt, solange der Beitrag nicht ladbar ist', async () => {
      await oeffnen({}, undefined, false);
      expect(seite().querySelector('.teilen')).toBeNull();
    });
  });

  it('bleibt bei der Meldung, wenn der Beitrag nicht ladbar ist', async () => {
    await oeffnen({}, undefined, false);
    fixture.detectChanges();

    expect(seite().textContent).toContain('Deine Antwort ist gespeichert.');
    expect(seite().querySelector('.gespeichert-karte')).toBeNull();
    expect(seite().querySelector('.gespeichert-hinweis')!.textContent).toContain('Meine Antworten');
  });

  it('fuehrt mit dem Pfeil dorthin, woher das Formular kam', () => {
    const snapshot = (params: Record<string, string>) => ({ queryParamMap: convertToParamMap(params) }) as any;

    expect(gespeichertEltern(snapshot({ einwurf: 'e-1' }))).toBe('/fangkorb');
    expect(gespeichertEltern(snapshot({ von: 'suche', suche: 'a b' }))).toBe('/result?searchQuery=a%20b');
    expect(gespeichertEltern(snapshot({ von: 'suche' }))).toBe('/search');
    expect(gespeichertEltern(snapshot({}))).toBe('/contribute');
  });

  it('gibt der Karte die Herkunft mit Link, wie getById sie liefert (Persona-Test Gerd)', async () => {
    await oeffnen();
    commentaryService.getCommentaryById.and.returnValue(
      of({
        id: 'k-1',
        title: 'Wärmepumpe lohnt sich',
        text: 'Text',
        content_type: 'commentary',
        references: [{ reference_id: '6f1c2d3e-0000-4000-8000-000000000001', created: '', reference_text: 'https://example.org/studie' }],
      } as any),
    );
    fixture.componentInstance.ngOnInit();

    expect(fixture.componentInstance.karte!.quellen).toEqual([
      { id: '6f1c2d3e-0000-4000-8000-000000000001', url: 'https://example.org/studie', beschreibung: undefined },
    ]);
  });
});

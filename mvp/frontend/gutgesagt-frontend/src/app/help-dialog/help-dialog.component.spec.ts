import { ComponentFixture, TestBed } from '@angular/core/testing';
import { STIMMEN_AB } from '../beitragskarte/karten-aktionen/stimm-dank-texte';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { FunktionenService } from '../services/funktionen.service';
import { DestroyRef, WritableSignal, signal } from '@angular/core';
import { AppInstallierenService } from '../rundgang/app-installieren.service';
import { DefaultUrlSerializer, NavigationEnd, Router, provideRouter } from '@angular/router';
import { AuthService, UserInfo } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { RundgangService } from '../rundgang/rundgang.service';
import { KEINE_GENERATIVE_KI, SUCHE_MIT_SPRACHMODELLEN } from '../shared/ki-saetze';
import { FeedbackDialogComponent } from '../shared/feedback/feedback-dialog.component';

import {
  BDK_EINLADUNG_HINWEIS,
  HILFE_MITMACHEN,
  HILFE_PARAM,
  HelpDialogComponent,
  hilfeNachAnmeldung,
  hilfeOeffnen,
} from './help-dialog.component';
import { UMFRAGE_SCHLUESSEL, UmfrageService } from '../shared/umfrage/umfrage.service';
import { SELBST_PRUEFEN } from '../shared/schreibregeln';
import { VERHALTENSREGELN } from '../shared/leitbild';

describe('HelpDialogComponent', () => {
  let component: HelpDialogComponent;
  let fixture: ComponentFixture<HelpDialogComponent>;
  let geschlossen: Subject<void>;
  let rundgang: jasmine.SpyObj<RundgangService>;
  let angemeldet: boolean;
  let admin: boolean;
  /** Was GET /api/v1/funktionen zu „bdk_hinweis“ meldet (Paket k_begruessung und BDK-Tage). */
  let bdkHinweis: WritableSignal<boolean>;
  let stapel: WritableSignal<boolean>;

  beforeEach(async () => {
    bdkHinweis = signal(false);
    stapel = signal(false);
    geschlossen = new Subject<void>();
    rundgang = jasmine.createSpyObj<RundgangService>('RundgangService', ['starten']);
    angemeldet = false;
    admin = false;
    await TestBed.configureTestingModule({
      imports: [HelpDialogComponent, HttpClientTestingModule],
      providers: [
        // Router fuer die Links auf die Über-Seite (href plus zuUeber)
        provideRouter([]),
        {
          provide: MatDialogRef,
          useValue: {
            close: jasmine.createSpy('close').and.callFake(() => geschlossen.next()),
            afterClosed: () => geschlossen,
          }
        },
        { provide: RundgangService, useValue: rundgang },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: angemeldet, isAdmin: admin }) } },
        {
          provide: FunktionenService,
          useValue: {
            an: (name: string) => (name === 'bdk_hinweis' ? bdkHinweis : name === 'fangkorb_stapel' ? stapel : signal(false)),
            stand$: () => of(false),
          },
        },
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HelpDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Design-Audit A7 und Hilfe-Umbau (#512): mobil oeffnete die Hilfe ans Ende
  // gescrollt (Fokus auf dem ersten Link). Jetzt eine Seitenleiste rechts, volle
  // Hoehe, auf dem Handy Vollbild, Fokus auf dem Dialog selbst.
  describe('als Seitenleiste', () => {
    it('oeffnet rechts, volle Hoehe, 560 px breit, auf dem Handy ganze Breite, oben', () => {
      const dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);

      hilfeOeffnen(dialog);

      expect(dialog.open).toHaveBeenCalledWith(
        HelpDialogComponent,
        jasmine.objectContaining({
          autoFocus: 'dialog',
          position: { top: '0', right: '0' },
          width: '560px',
          maxWidth: '100vw',
          height: '100%',
          maxHeight: '100%',
          panelClass: 'hilfe-seitenleiste',
        }),
      );
    });

    it('hat einen festen Kopf mit Titel und Schliessen, nur der Inhalt scrollt', () => {
      const kopf: HTMLElement = fixture.nativeElement.querySelector('.hilfe-kopf');

      expect(kopf.querySelector('h2')!.textContent!.trim()).toBe('Hilfe zur Nutzung');
      expect(kopf.querySelector('button[mat-dialog-close]')!.getAttribute('aria-label')).toBe('Schließen');
      expect(fixture.nativeElement.querySelector('mat-dialog-actions')).toBeNull();
      const inhalt = fixture.nativeElement.querySelector('mat-dialog-content') as HTMLElement;
      expect(getComputedStyle(inhalt).maxHeight).toBe('none');
      expect(getComputedStyle(inhalt).overflowY).toBe('auto');
    });
  });

  // Rundgang wieder aufrufen (#389): gelber Kasten mit Wegweiser ganz oben
  describe('Rundgang', () => {
    it('steht als Kasten mit Wegweiser am Anfang des Inhalts', () => {
      const kasten = fixture.nativeElement.querySelector('mat-dialog-content > .rundgang-kasten') as HTMLElement;
      expect(kasten).not.toBeNull();
      expect(kasten.querySelector('img')!.getAttribute('src')).toBe('marke/wegweiser.svg');
      expect(kasten.querySelector('img')!.getAttribute('alt')).toBe('');
      expect(kasten.querySelector('h3')!.textContent).toContain('Lieber zeigen lassen?');
    });

    it('schliesst erst die Hilfe und startet dann den Rundgang Antwort finden', () => {
      const ref = TestBed.inject(MatDialogRef);
      const knopf = fixture.nativeElement.querySelector('.rundgang-starten') as HTMLButtonElement;
      expect(knopf.textContent!.trim()).toBe('Antwort finden (5 Schritte)');
      knopf.click();

      expect(ref.close).toHaveBeenCalled();
      expect(rundgang.starten).toHaveBeenCalledWith('antwort-finden');
    });

    it('bietet Besuchern Mitschreiben als Bildergeschichte an, ohne Sperre (17.11.)', () => {
      const knopf = fixture.nativeElement.querySelector('.rundgang-mitmachen') as HTMLButtonElement;
      expect(knopf.textContent!.trim()).toBe('Mitschreiben (3 Bilder)');
      expect(knopf.hasAttribute('aria-disabled')).toBeFalse();
      knopf.click();

      expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
      // Wohin es geht, entscheidet der Rundgang: ohne Konto auf /mit-konto
      expect(rundgang.starten).toHaveBeenCalledWith('mitmachen');
      expect(fixture.nativeElement.querySelector('.rundgang-mitmachen-hinweis')).toBeNull();
    });

    it('bietet Angemeldeten auch den Rundgang Mitschreiben an, mit Schrittzahl (#644)', () => {
      angemeldet = true;
      fixture = TestBed.createComponent(HelpDialogComponent);
      fixture.detectChanges();

      const knopf = fixture.nativeElement.querySelector('.rundgang-mitmachen') as HTMLButtonElement;
      expect(knopf.textContent!.trim()).toBe('Mitschreiben (3 Schritte)');
      knopf.click();

      expect(rundgang.starten).toHaveBeenCalledWith('mitmachen');
      expect(knopf.hasAttribute('aria-disabled')).toBeFalse();
      expect(fixture.nativeElement.querySelector('.rundgang-mitmachen-hinweis')).toBeNull();
    });

    // Alle Rundgänge der Rolle, ohne Konto dazu die Vorschau „So moderieren wir“ (07.12.2026)
    const LISTEN: [string, boolean, boolean, string[]][] = [
      ['ohne Konto', false, false, ['Antwort finden (5 Schritte)', 'Mitschreiben (3 Bilder)', 'So moderieren wir (4 Bilder)']],
      ['angemeldet', true, false, ['Antwort finden (4 Schritte)', 'Mitschreiben (3 Schritte)', 'Fundstücke (4 Schritte)', 'Fortschritt und Teams (5 Schritte)']],
      ['als Admin', true, true, ['Antwort finden (4 Schritte)', 'Mitschreiben (3 Schritte)', 'Fundstücke (4 Schritte)', 'Fortschritt und Teams (5 Schritte)', 'Moderation (5 Schritte)']],
    ];
    for (const [name, mitKonto, alsAdmin, erwartet] of LISTEN) {
      it(`listet ${name} genau diese Rundgänge und Vorschauen`, () => {
        angemeldet = mitKonto;
        admin = alsAdmin;
        fixture = TestBed.createComponent(HelpDialogComponent);
        fixture.detectChanges();
        const knoepfe = Array.from(fixture.nativeElement.querySelectorAll('.rundgang-kasten-knoepfe > *')) as HTMLElement[];
        expect(knoepfe.map((k) => k.textContent!.trim())).toEqual(erwartet);
      });
    }

    it('nennt mit Stapel einen Schritt weniger für Fundstücke, auch wenn der Schalter erst später feststeht', () => {
      angemeldet = true;
      fixture = TestBed.createComponent(HelpDialogComponent);
      fixture.detectChanges();
      stapel.set(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.rundgang-kasten-knoepfe').textContent).toContain('Fundstücke (3 Schritte)');
    });

    it('startet Moderation für Admins über die Hilfe, nach dem Schliessen', () => {
      angemeldet = true;
      admin = true;
      fixture = TestBed.createComponent(HelpDialogComponent);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('[data-rundgang-id="moderation"]') as HTMLButtonElement).click();
      expect(rundgang.starten).toHaveBeenCalledWith('moderation');
    });

    it('führt ohne Konto zur Vorschau „So moderieren wir“, erst nach dem Schliessen der Hilfe', () => {
      const router = TestBed.inject(Router);
      spyOn(router, 'navigate').and.resolveTo(true);
      const link = fixture.nativeElement.querySelector('.rundgang-moderation-vorschau') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/mit-konto?ansicht=moderation');
      link.click();
      expect(router.navigate).toHaveBeenCalledWith(['/mit-konto'], { queryParams: { ansicht: 'moderation' } });
    });
  });

  // R60 (#644): Einstieg ohne Versalien und ohne Fachbegriffe wie "Datenbank"
  it('beginnt mit Menschen statt mit "KEIN KI-Generator" und erklaert die Suche ohne Fachbegriffe', () => {
    const inhalt: string = fixture.nativeElement.querySelector('mat-dialog-content').textContent;
    expect(fixture.nativeElement.querySelector('.hilfe-einstieg').textContent).toContain(
      'Alles hier haben Menschen geschrieben und erprobt.',
    );
    expect(fixture.nativeElement.querySelector('.hilfe-suche').textContent).toContain(
      'Gib ein, was du gelesen hast – du bekommst Antworten darauf, keine ähnlichen Texte',
    );
    expect(inhalt).not.toContain('KEIN');
    expect(inhalt).not.toContain('Aussage-Antwort Zuordnung');
    expect(inhalt).not.toContain('in der Datenbank, indem');
  });

  // UX-Review B10: die Kette, Begriffe nach GLOSSARY, kein Jargon, organisationsneutral
  it('erklärt die Kette Einwerfen, Destillieren, Ausformulieren in drei Zeilen', () => {
    const schritte = Array.from(fixture.nativeElement.querySelectorAll('.hilfe-kette li')) as HTMLElement[];
    expect(schritte.map((s) => s.querySelector('strong')!.textContent)).toEqual([
      'Fundstück ablegen:',
      'In einem Satz sagen:',
      'Antwort schreiben:',
    ]);
    expect(schritte[0].textContent).toContain('Leg einen Link');
  });

  it('nennt Begriffe nach GLOSSARY, ohne Jargon und ohne Widerspruch zu den eigenen Modellen', () => {
    const inhalt: string = fixture.nativeElement.querySelector('mat-dialog-content').textContent;
    expect(inhalt).not.toContain('fertige Kommentare');
    expect(inhalt).not.toContain('grünen Mitglied');
    expect(inhalt).not.toContain('Vektordatenbank');
    expect(inhalt).not.toContain('semantisch');
    expect(inhalt).not.toContain('selbst aber keine KI');
    const technik = Array.from(fixture.nativeElement.querySelectorAll('.hilfe-technik'))
      .map((p) => (p as HTMLElement).textContent)
      .join(' ');
    expect(technik).toContain('auf unseren eigenen Servern');
    expect(technik).not.toContain('keine KI.');
  });

  // Designrunde 17.11.: die Hilfe sagt, wie man es jetzt nutzt; warum und wer steht auf der Über-Seite
  it('ordnet die Hilfe nach dem, was man zuerst braucht', () => {
    const ueberschriften = Array.from(fixture.nativeElement.querySelectorAll('mat-dialog-content h3'))
      .map((h) => (h as HTMLElement).textContent!.trim());
    expect(ueberschriften).toEqual([
      'Lieber zeigen lassen?',
      'Suchen und Kopieren',
      'Bewerten',
      'Beitragen',
      'So gehen wir miteinander um',
      'Mitmachen',
      'Als App aufs Handy',
      'Nutzt Gut gesagt KI?',
      'Feedback',
      'Häufige Fragen',
    ]);
  });

  it('nennt die Fassungen Kurz, Mittel, Lang und den Hinweis „passt auf Mastodon/Bluesky/X“', () => {
    const text = (fixture.nativeElement.querySelector('.hilfe-fassungen') as HTMLElement).textContent!;
    expect(text).toContain('Kurz, Mittel und Lang');
    expect(text).toContain('„passt auf Mastodon/Bluesky/X“');
  });

  // Rundgang 28.11.: Der Fuß nennt den Meldeweg nicht mehr, die Hilfe sagt ihn (auch ohne Konto)
  it('erklärt, wie man über die Karte meldet, auch ohne Konto', () => {
    const text = (fixture.nativeElement.querySelector('.hilfe-melden') as HTMLElement).textContent!.replace(/\s+/g, ' ').trim();
    expect(text).toBe('Fehler entdeckt oder passt ein Beitrag nicht hierher? Tipp an der Karte auf ⋮ und dann auf „Melden“, das geht auch ohne Konto.');
  });

  // Persona-Test 2, P64: überall dasselbe Wort, „ohne generative KI“
  it('nennt das Gegenlesen „ohne generative KI“', () => {
    const text = (fixture.nativeElement.querySelector('.hilfe-bewerten') as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('dem Gegenlesen ohne generative KI');
  });

  // Einführung A+: Der Dank nach der Stimme entfällt neben dem Setzling, die Schwelle steht hier
  it('nennt die Schwelle, ab der eine Stimme mitzählt (wie der Server, guete_stimmen_ab)', () => {
    const text = (fixture.nativeElement.querySelector('.hilfe-bewerten') as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain(`Deine Stimme zählt mit, sobald ${STIMMEN_AB} Leute abgestimmt haben.`);
    expect(STIMMEN_AB).toBe(3);
  });

  // Persona-Test Gerd: die Antwort auf „Nutzt Gut gesagt KI?“ bleibt, kurz, mit den Sätzen der Über-Seite
  it('beantwortet „Nutzt Gut gesagt KI?“ kurz mit den Sätzen der Über-Seite und verlinkt die Technik', () => {
    const ki = fixture.nativeElement.querySelector('.hilfe-ki') as HTMLElement;
    expect(ki.textContent).toContain(KEINE_GENERATIVE_KI);
    expect(ki.textContent).toContain(SUCHE_MIT_SPRACHMODELLEN);
    expect(ki.querySelector('a')!.getAttribute('href')).toBe('/about#technik');
    // Wie die Suche technisch arbeitet, steht jetzt unter /about#technik
    expect(fixture.nativeElement.textContent).not.toContain('Je mehr Mitwirkende beitragen und bewerten');
  });

  describe('Links auf die Über-Seite', () => {
    function link(selektor: string): HTMLAnchorElement {
      return fixture.nativeElement.querySelector(selektor) as HTMLAnchorElement;
    }

    it('verlinkt „Was bedeutet die Bewertung?“ auf /about#siegel, schliesst die Hilfe und navigiert danach', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const siegel = link('.hilfe-siegel-beispiele');
      expect(siegel.querySelector('.hilfe-siegel-link')!.textContent!.trim()).toBe('Was bedeutet die Bewertung?');
      expect(siegel.getAttribute('href')).toBe('/about#siegel');
      siegel.click();

      expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/about'], { fragment: 'siegel' });
    });

    // Designrunde 17.11.: drei Beispielsiegel (neu, mittel, top) gehören zum Link, nur Schmuck
    it('zeigt drei Beispielsiegel im Link auf /about#siegel, für Screenreader ausgeblendet', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const siegel = link('.hilfe-siegel-beispiele');
      const reihe = siegel.querySelector('.siegel-reihe') as HTMLElement;
      expect(reihe.getAttribute('aria-hidden')).toBe('true');
      expect(reihe.querySelectorAll('app-siegel').length).toBe(3);
      expect(siegel.textContent!.trim()).toBe('Was bedeutet die Bewertung?');

      (reihe.querySelector('app-siegel') as HTMLElement).click();
      expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/about'], { fragment: 'siegel' });
    });

    it('macht dasselbe bei „Mehr zur Technik“ und „Über Gut gesagt“', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const technik = link('.hilfe-technik-link');
      expect(technik.getAttribute('href')).toBe('/about#technik');
      technik.click();
      expect(navigate).toHaveBeenCalledWith(['/about'], { fragment: 'technik' });

      const ueber = link('.about-link-section a');
      expect(ueber.getAttribute('href')).toBe('/about');
      ueber.click();
      expect(navigate).toHaveBeenCalledWith(['/about'], { fragment: undefined });
      expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalledTimes(2);
    });

    it('lässt Strg-Klick dem Browser (neuer Tab), ohne die Hilfe zu schliessen', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      const ziel = link('.hilfe-siegel-beispiele');
      // Nach dem Handler der Komponente pruefen, ob sie den Klick dem Browser liess, und ihn
      // dann selbst abfangen: Sonst oeffnet Chrome wirklich einen Tab, der Testtab liegt
      // im Hintergrund, und Tests mit Sichtbarkeit, Fokus und requestAnimationFrame scheitern.
      let vonKomponenteVerhindert: boolean | undefined;
      ziel.addEventListener('click', (e) => {
        vonKomponenteVerhindert = e.defaultPrevented;
        e.preventDefault();
      }, { once: true });
      ziel.dispatchEvent(new MouseEvent('click', { ctrlKey: true, cancelable: true }));
      expect(vonKomponenteVerhindert).toBeFalse();
      expect(navigate).not.toHaveBeenCalled();
      expect(TestBed.inject(MatDialogRef).close).not.toHaveBeenCalled();
    });
  });

  it('Mitmachen (Rundgang 28.11.): Suchen ohne Konto, Konto per Einladung oder Teamlink, Warteliste', () => {
    const abschnitt = fixture.nativeElement.querySelector(`#${HILFE_MITMACHEN}`) as HTMLElement;
    expect(abschnitt.querySelector('h3')!.textContent!.trim()).toBe('Mitmachen');
    const text = (abschnitt.querySelector('.hilfe-konto') as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Suchen, lesen und kopieren geht ohne Konto.');
    expect(text).toContain('Einladung, etwa einem Teamlink am Stand oder von deiner Gruppe');
    expect(text).toContain('Netzbegrünung-Konto');
    expect(text).not.toMatch(/Ab \d/);
    // Nicht „Feedback“: Dort fehlen das Kennzeichen und die Mail-Adresse als Pflicht
    expect(text).toContain('Auf die Warteliste für eine Einladung kommst du auf der Anmeldeseite über „Einladung erbitten“.');
    expect(text).not.toContain('„Feedback“');
  });

  it('Mitmachen ohne Konto: Knopf „Einladung einlösen“ schliesst die Hilfe und führt auf /einladung (Rundgang 2)', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const knopf = fixture.nativeElement.querySelector(`#${HILFE_MITMACHEN} [data-testid="hilfe-einladung"]`) as HTMLAnchorElement;
    expect(knopf.textContent!.trim()).toBe('Einladung einlösen');
    expect(knopf.getAttribute('href')).toBe('/einladung');
    knopf.click();
    expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/einladung'], { fragment: undefined });
  });

  it('nennt den BDK-Stand nur, solange der Server „bdk_hinweis“ meldet (Paket an, BDK-Tage)', () => {
    const hinweis = () => fixture.nativeElement.querySelector('[data-testid="bdk-hinweis"]') as HTMLElement | null;
    expect(hinweis()).toBeNull();

    bdkHinweis.set(true);
    fixture.detectChanges();
    expect(hinweis()!.textContent!.trim()).toBe(BDK_EINLADUNG_HINWEIS);
    expect(hinweis()!.closest(`#${HILFE_MITMACHEN}`)).not.toBeNull();
    expect(BDK_EINLADUNG_HINWEIS).toContain('am Stand der Netzbegrünung im CityCube');
    expect(BDK_EINLADUNG_HINWEIS).not.toMatch(/Plakat|Aushang|Aushäng/);

    bdkHinweis.set(false);
    fixture.detectChanges();
    expect(hinweis()).toBeNull();
  });

  it('öffnet Feedback aus der Hilfe heraus', () => {
    // MatDialogModule im Komponenten-Import stellt einen eigenen MatDialog bereit
    const open = spyOn(fixture.debugElement.injector.get(MatDialog), 'open');
    (fixture.nativeElement.querySelector('.hilfe-feedback-knopf') as HTMLButtonElement).click();

    expect(open).toHaveBeenCalledWith(FeedbackDialogComponent, jasmine.anything());
  });

  it('hält die häufigen Fragen kurz: höchstens vier', () => {
    const fragen = fixture.nativeElement.querySelectorAll('.hilfe-fragen dt');
    expect(fragen.length).toBeGreaterThan(0);
    expect(fragen.length).toBeLessThanOrEqual(4);
    expect(fixture.nativeElement.querySelectorAll('.hilfe-fragen dd').length).toBe(fragen.length);
  });

  it('erklärt die Kette nur einmal, unter „Beitragen“', () => {
    expect(fixture.nativeElement.querySelectorAll('.hilfe-kette').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('.antworten-oder-liegen-lassen').length).toBe(1);
  });

  it('nennt die sechs Schreibregeln', () => {
    const regeln = fixture.nativeElement.querySelectorAll('.schreibregeln li');

    expect(regeln.length).toBe(6);
    expect(regeln[0].textContent).toContain('Unentschiedenen');
    expect(regeln[4].textContent).toContain('Erfinde nichts');
  });

  it('nennt, was das Gegenlesen nicht prüft, ohne die Schreibregeln zu wiederholen', () => {
    const punkte = Array.from(fixture.nativeElement.querySelectorAll('.selbst-pruefen li') as NodeListOf<HTMLElement>).map(
      (li) => li.textContent!.trim(),
    );

    expect(punkte.length).toBe(SELBST_PRUEFEN.length);
    expect(punkte.length).toBeLessThanOrEqual(7);
    expect(punkte.join(' ')).toContain('Ein Gedanke je Beitrag');
    expect(punkte.join(' ')).toContain('selbst geöffnet');
    expect(punkte.join(' ')).toContain('140 Zeichen');
    expect(punkte.join(' ')).not.toContain('gemeinsam');
    expect(punkte.join(' ')).not.toContain('Häme');
  });

  it('fragt „Antworten oder liegen lassen?“ mit denselben drei Lagen wie die Trefferseite', () => {
    const block = fixture.nativeElement.querySelector('.antworten-oder-liegen-lassen');
    expect(block.textContent).toContain('Antworten oder liegen lassen?');
    expect(block.querySelectorAll('app-antworten-oder-liegen-lassen li').length).toBe(3);
  });

  it('nennt erfundene Erlebnisse oder Zahlen als Grund zu melden', () => {
    expect(fixture.nativeElement.querySelector('.erfundenes-melden').textContent).toContain(
      'Erfundene Erlebnisse oder Zahlen',
    );
  });

  it('nennt die vier Verhaltensregeln vollständig und wörtlich unter „So gehen wir miteinander um“ (14.12.2026)', () => {
    const abschnitt = fixture.nativeElement.querySelector('#miteinander') as HTMLElement;
    expect(abschnitt.querySelector('h3')?.textContent?.trim()).toBe('So gehen wir miteinander um');
    const regeln = Array.from(abschnitt.querySelectorAll('.verhaltensregeln li')).map((li) => li.textContent?.trim());
    expect(regeln).toEqual(VERHALTENSREGELN.map((r) => `${['antwort', 'finden'].includes(r.emoji) ? '' : r.emoji}${r.text}`));
    expect(regeln.join(' ')).toContain('Nichts Erfundenes, Zahlen nur mit Quelle.');
    expect(regeln.join(' ')).toContain('beim zweiten Mal entfernt');
    expect(abschnitt.textContent).toContain('Melde es im Menü ⋮ an der Karte.');
    expect(abschnitt.querySelectorAll('button, input').length).toBe(0);
  });

  it('verweist auf den Meldegrund „Erfunden oder sachlich falsch“', () => {
    expect(fixture.nativeElement.querySelector('.erfundenes-melden').textContent).toContain(
      '„Erfunden oder sachlich falsch“',
    );
  });
});

// Nach der Anmeldung aus Hilfe oder Menü (Parameter HILFE_PARAM) öffnet die App die Hilfe wieder
describe('hilfeNachAnmeldung', () => {
  let events: Subject<unknown>;
  let userInfo: BehaviorSubject<UserInfo | null>;
  let geklaert: BehaviorSubject<string | null>;
  let navigate: jasmine.Spy;
  let dialog: { open: jasmine.Spy; openDialogs: MatDialogRef<unknown>[] };
  let hooks: Array<() => void>;

  const angemeldet: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null };
  const besucher: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

  beforeEach(() => {
    events = new Subject();
    userInfo = new BehaviorSubject<UserInfo | null>(null);
    geklaert = new BehaviorSubject<string | null>(null);
    dialog = { open: jasmine.createSpy('open'), openDialogs: [] };
    dialog.open.and.callFake(() => {
      const ref = { componentInstance: Object.create(HelpDialogComponent.prototype) } as MatDialogRef<unknown>;
      dialog.openDialogs.push(ref);
      return ref;
    });
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    const serializer = new DefaultUrlSerializer();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events, navigate, parseUrl: (u: string) => serializer.parse(u) } },
        { provide: MatDialog, useValue: dialog },
        { provide: AuthService, useValue: { userInfo$: userInfo } },
        { provide: Art9EinwilligungService, useValue: { geklaert$: geklaert } },
      ],
    });
    hooks = [];
    const destroyRef = { onDestroy: (h: () => void) => hooks.push(h) } as unknown as DestroyRef;
    TestBed.runInInjectionContext(() => hilfeNachAnmeldung(destroyRef));
  });

  afterEach(() => hooks.forEach((h) => h()));

  function navigiert(url: string): void {
    events.next(new NavigationEnd(1, url, url));
  }

  it('öffnet nicht vor der Einwilligung, danach schon, und nimmt den Parameter aus der Adresse', () => {
    navigiert(`/search?${HILFE_PARAM}=1`);
    userInfo.next(angemeldet);
    expect(dialog.open).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    geklaert.next('u1');
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { [HILFE_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('öffnet keinen zweiten Dialog, wenn erneut etwas kommt', () => {
    navigiert(`/search?${HILFE_PARAM}=1`);
    userInfo.next(angemeldet);
    geklaert.next('u1');
    userInfo.next({ ...angemeldet });
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('öffnet ohne Parameter nicht', () => {
    navigiert('/search');
    userInfo.next(angemeldet);
    geklaert.next('u1');
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('öffnet für Besucher, sobald feststeht, dass niemand angemeldet ist', () => {
    navigiert(`/search?${HILFE_PARAM}=1`);
    expect(dialog.open).not.toHaveBeenCalled();
    userInfo.next(besucher);
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('ohne Einwilligung weiter: Die Einwilligungsseite streicht den Parameter, die Hilfe bleibt zu', () => {
    // Ohne Einwilligung ist geklaert$ null; einwilligung.component nimmt HILFE_PARAM aus dem
    // Rückkehrziel (eigener Test dort), danach kommt die Seite ohne Parameter an
    userInfo.next(angemeldet);
    navigiert(`/einwilligung?returnUrl=%2Fsearch%3F${HILFE_PARAM}%3D1`);
    navigiert('/search');
    expect(dialog.open).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});

/** Abschnitt „Als App aufs Handy“ (Entscheidung Maintainer 18.11.2026). */
describe('HelpDialogComponent: Als App aufs Handy', () => {
  let fixture: ComponentFixture<HelpDialogComponent>;
  let app: { installierbar: WritableSignal<boolean>; installiert: WritableSignal<boolean>; installieren: jasmine.Spy };

  beforeEach(async () => {
    app = {
      installierbar: signal(false),
      installiert: signal(false),
      installieren: jasmine.createSpy('installieren').and.resolveTo('accepted'),
    };
    await TestBed.configureTestingModule({
      imports: [HelpDialogComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: MatDialogRef, useValue: { close: () => undefined, afterClosed: () => new Subject<void>() } },
        { provide: RundgangService, useValue: jasmine.createSpyObj<RundgangService>('RundgangService', ['starten']) },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: false }) } },
        { provide: AppInstallierenService, useValue: app },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HelpDialogComponent);
    fixture.detectChanges();
  });

  const abschnitt = (): HTMLElement => fixture.nativeElement.querySelector('section#als-app');
  const text = (): string => abschnitt().textContent!.replace(/\s+/g, ' ').trim();
  const knopf = (): HTMLButtonElement | null => abschnitt().querySelector('button.hilfe-als-app-knopf');

  it('nennt die Schritte für iPhone/iPad, Android und Computer', () => {
    expect(abschnitt().querySelector('h3')?.textContent).toBe('Als App aufs Handy');
    expect(abschnitt().getAttribute('aria-labelledby')).toBe('hilfe-als-app-titel');
    expect(text()).toContain('Tippe auf Teilen (oder erst auf ···), dann auf „Zum Home-Bildschirm“.');
    expect(text()).toContain('Menü ⋮, dann auf „App installieren“ oder „Zum Startbildschirm hinzufügen“.');
    expect(text()).toContain('Klick rechts in der Adressleiste auf das Symbol zum Installieren.');
    const geraete = Array.from(abschnitt().querySelectorAll('dt')).map((dt) => dt.textContent!.trim());
    expect(geraete).toEqual(['iPhone und iPad (Safari)', 'Android (Chrome)', 'Computer (Chrome oder Edge)']);
    expect(abschnitt().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('ohne Angebot des Browsers kein Knopf', () => {
    expect(knopf()).toBeNull();
  });

  it('mit Angebot ein Knopf „Installieren“, der den Dialog des Browsers öffnet', () => {
    app.installierbar.set(true);
    fixture.detectChanges();
    expect(knopf()!.textContent!.trim()).toBe('Installieren');
    expect(knopf()!.classList).toContain('rundgang-knopf');
    knopf()!.click();
    expect(app.installieren).toHaveBeenCalledTimes(1);
  });

  it('nach „Installieren“ steht der Fokus auf der Überschrift des Abschnitts', async () => {
    document.body.appendChild(fixture.nativeElement);
    app.installierbar.set(true);
    fixture.detectChanges();
    await fixture.componentInstance.installieren();
    expect(document.activeElement?.id).toBe('hilfe-als-app-titel');
    fixture.nativeElement.remove();
  });

  it('schon als App: sagt das statt der Schritte', () => {
    app.installiert.set(true);
    fixture.detectChanges();
    expect(abschnitt().querySelector('.hilfe-als-app-installiert')?.textContent).toBe(
      'Du nutzt Gut gesagt hier schon als App.',
    );
    expect(abschnitt().querySelector('dl')).toBeNull();
    expect(knopf()).toBeNull();
  });
});

describe('HelpDialogComponent mit Abschnitt (Rundgang 28.11.)', () => {
  it('springt beim Öffnen zu „Mitmachen“ und setzt den Fokus auf die Überschrift', async () => {
    const geoeffnet = new Subject<void>();
    await TestBed.configureTestingModule({
      imports: [HelpDialogComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: MatDialogRef, useValue: { close: () => undefined, afterClosed: () => new Subject(), afterOpened: () => geoeffnet } },
        { provide: MAT_DIALOG_DATA, useValue: { abschnitt: HILFE_MITMACHEN } },
        { provide: RundgangService, useValue: jasmine.createSpyObj<RundgangService>('RundgangService', ['starten']) },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: false }) } },
        { provide: FunktionenService, useValue: { an: () => signal(false), stand$: () => of(false) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(HelpDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      geoeffnet.next();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#hilfe-mitmachen-titel'));
    } finally {
      fixture.nativeElement.remove();
    }
  });

  it('hilfeOeffnen gibt den Abschnitt mit', () => {
    const dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    hilfeOeffnen(dialog, HILFE_MITMACHEN);
    expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ abschnitt: HILFE_MITMACHEN });
  });
});

describe('HelpDialogComponent: Deine Meinung', () => {
  const LINK = 'https://umfrage.example.org/r?tool=gutgesagt';

  function hilfe(link: string | null, weggeklickt = jasmine.createSpy('weggeklickt')): HTMLElement {
    TestBed.configureTestingModule({
      imports: [HelpDialogComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: MatDialogRef, useValue: { close: () => undefined, afterClosed: () => new Subject<void>() } },
        { provide: RundgangService, useValue: jasmine.createSpyObj<RundgangService>('RundgangService', ['starten']) },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: false }) } },
        { provide: UmfrageService, useValue: { link: signal(link), weggeklickt } },
      ],
    });
    const fixture = TestBed.createComponent(HelpDialogComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('ohne Link kein Eintrag', () => {
    expect(hilfe(null).textContent).not.toContain('Deine Meinung');
  });

  it('mit Link: unverändert, im neuen Tab, ohne Referrer; der Klick merkt, der Aufbau nicht', () => {
    const schreiben = spyOn(localStorage, 'setItem');
    const weggeklickt = jasmine.createSpy('weggeklickt');
    const a = hilfe(LINK, weggeklickt).querySelector<HTMLAnchorElement>('[data-testid="umfrage-link"]')!;
    expect(a.getAttribute('href')).toBe(LINK);
    expect(a.rel).toBe('noopener noreferrer');
    expect(a.target).toBe('_blank');
    expect(weggeklickt).not.toHaveBeenCalled();
    expect(schreiben.calls.allArgs().map(([name]) => name)).not.toContain(UMFRAGE_SCHLUESSEL);
    a.addEventListener('click', (e) => e.preventDefault());
    a.click();
    expect(weggeklickt).toHaveBeenCalledTimes(1);
  });
});

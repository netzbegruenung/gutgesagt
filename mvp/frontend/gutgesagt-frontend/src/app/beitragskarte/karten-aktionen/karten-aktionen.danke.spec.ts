import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { of, Subject } from 'rxjs';

import { KartenAktionenComponent } from './karten-aktionen.component';
import { AuthService } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { DankeErgebnis, GEPOSTET_NICHT_ANGEBOTEN, UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { FunktionenService } from '../../services/funktionen.service';
import { TEILEN_NAVIGATOR } from '../../shared/teilen.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { DANKE_ANGEKOMMEN, DANKE_FEHLER, DANKE_GESAGT, DANKE_NICHT_GEZAEHLT } from '../../shared/wirkung-texte';
import { KopiertErfolgStelle } from './kopiert-erfolg-stelle';

/** „Danke an die Autorin“ nach dem Kopieren (#791): nur mit dem Paket Wirkungs-Echo, nie am eigenen Beitrag. */
describe('KartenAktionenComponent - Danke an die Autorin', () => {
  const INHALT_ID = '123e4567-e89b-12d3-a456-426614174000';
  let fixture: ComponentFixture<KartenAktionenComponent>;
  let component: KartenAktionenComponent;
  let usage: jasmine.SpyObj<UsageTrackingService>;
  let auth: jasmine.SpyObj<AuthService>;
  let schalter: Record<string, WritableSignal<boolean>>;

  beforeEach(async () => {
    schalter = { wirkungs_echo: signal(false), danke_ohne_konto: signal(false) };
    usage = jasmine.createSpyObj('UsageTrackingService', [
      'trackContentUsage',
      'gepostetAngeboten',
      'gepostetBekannt',
      'gepostetMelden',
      'dankeSagen',
    ]);
    usage.gepostetBekannt.and.returnValue(false);
    auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'kim' } as any);
    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent, NoopAnimationsModule],
      providers: [
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['logInteraction', 'error']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        { provide: UsageTrackingService, useValue: usage },
        { provide: AuthService, useValue: auth },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: TEILEN_NAVIGATOR, useValue: {} },
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: WegmarkenGeraetService, useValue: jasmine.createSpyObj('WegmarkenGeraetService', ['antwortGepostet']) },
        {
          provide: FunktionenService,
          useValue: { an: (name: string) => (schalter[name] ?? signal(false)).asReadonly() },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(KartenAktionenComponent);
    component = fixture.componentInstance;
    component.inhaltId = INHALT_ID;
    component.kopierText = 'Windkraft schafft Arbeitsplätze.';
    fixture.detectChanges();
  });

  function knopf(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('app-danke-knopf .danke-knopf');
  }

  function kopieren(): void {
    component.kopieren();
    fixture.detectChanges();
  }

  /** Der Danke-Knopf erscheint erst, wenn der Kasten zu ist (Maintainer 14.12.2026). */
  function kopierenUndSchliessen(): void {
    kopieren();
    component.kopiertErfolgSchliessen();
    fixture.detectChanges();
  }

  it('ohne Schalter kein Knopf, auch nach dem Kopieren', () => {
    kopieren();
    expect(knopf()).toBeNull();
  });

  it('mit Schalter erst nach dem Kopieren, mit sichtbarem Namen', () => {
    schalter['wirkungs_echo'].set(true);
    fixture.detectChanges();
    expect(knopf()).toBeNull();

    kopieren();
    expect(knopf()).withContext('solange der Kasten steht').toBeNull();
    component.kopiertErfolgSchliessen();
    fixture.detectChanges();

    expect(knopf()!.textContent).toContain('Danke an die Autorin');
  });

  it('nicht am eigenen Beitrag, nicht im Album und nicht in der Vorschau', () => {
    schalter['wirkungs_echo'].set(true);
    kopierenUndSchliessen();

    component.eigeneStimmeImZaehler = false;
    expect(component.dankeSichtbar).toBeFalse();
    component.eigeneStimmeImZaehler = true;
    component.album = true;
    expect(component.dankeSichtbar).toBeFalse();
    component.album = false;
    component.vorschau = true;
    expect(component.dankeSichtbar).toBeFalse();
  });

  it('ohne Konto nur mit dem Unterschalter', () => {
    auth.getUserInfo.and.returnValue({ isAuthenticated: false } as any);
    schalter['wirkungs_echo'].set(true);
    kopierenUndSchliessen();
    expect(component.dankeSichtbar).toBeFalse();

    schalter['danke_ohne_konto'].set(true);
    expect(component.dankeSichtbar).toBeTrue();
  });

  it('sagt nach dem Klick, dass das Danke angekommen ist, und schickt nur die ID', () => {
    schalter['wirkungs_echo'].set(true);
    usage.dankeSagen.and.returnValue(of<DankeErgebnis>('gezaehlt'));
    kopierenUndSchliessen();

    knopf()!.click();
    fixture.detectChanges();

    expect(usage.dankeSagen).toHaveBeenCalledOnceWith(INHALT_ID);
    // Der Knopf bleibt stehen (Fokus, WCAG 2.4.3), gesperrt und neu beschriftet
    expect(knopf()!.getAttribute('aria-disabled')).toBe('true');
    expect(knopf()!.textContent).toContain(DANKE_GESAGT);
    const status = fixture.nativeElement.querySelector('app-danke-knopf [role="status"]');
    expect(status.textContent).toContain(DANKE_ANGEKOMMEN);
  });

  it('nicht gezaehlt: nur die Regel nennen, nichts ueber die Person behaupten, kein zweites Senden', () => {
    schalter['wirkungs_echo'].set(true);
    usage.dankeSagen.and.returnValue(of<DankeErgebnis>('nicht_gezaehlt'));
    kopierenUndSchliessen();

    knopf()!.click();
    fixture.detectChanges();
    knopf()!.click();

    expect(usage.dankeSagen).toHaveBeenCalledTimes(1);
    expect(knopf()!.getAttribute('aria-disabled')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain(DANKE_NICHT_GEZAEHLT);
    expect(DANKE_NICHT_GEZAEHLT).not.toContain('Dein');
  });

  it('der Fokus bleibt nach dem Danke auf dem Knopf', () => {
    schalter['wirkungs_echo'].set(true);
    usage.dankeSagen.and.returnValue(of<DankeErgebnis>('gezaehlt'));
    kopierenUndSchliessen();
    document.body.appendChild(fixture.nativeElement);

    knopf()!.focus();
    knopf()!.click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(knopf());
    fixture.nativeElement.remove();
  });

  it('bei einem Fehler bleibt der Knopf zum erneuten Versuch', () => {
    schalter['wirkungs_echo'].set(true);
    usage.dankeSagen.and.returnValue(of<DankeErgebnis>('fehler'));
    kopierenUndSchliessen();

    knopf()!.click();
    fixture.detectChanges();

    expect(knopf()).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain(DANKE_FEHLER);
  });

  it('während des Sendens gesperrt, ein Doppeltipp schickt nur einmal', () => {
    schalter['wirkungs_echo'].set(true);
    const antwort = new Subject<DankeErgebnis>();
    usage.dankeSagen.and.returnValue(antwort.asObservable());
    kopierenUndSchliessen();

    knopf()!.click();
    fixture.detectChanges();
    knopf()!.click();

    expect(knopf()!.getAttribute('aria-disabled')).toBe('true');
    expect(knopf()!.disabled).toBeFalse();
    expect(usage.dankeSagen).toHaveBeenCalledTimes(1);
  });

  describe('erst nach dem Kasten, unter der Leiste (Maintainer 14.12.2026, „Erst nach dem Kasten“)', () => {
    function alleDankeKnoepfe(): HTMLButtonElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.danke-knopf'));
    }

    it('solange der Kasten steht, kein Danke-Knopf, im Kasten nur „Ja, gepostet“', () => {
      schalter['wirkungs_echo'].set(true);
      usage.gepostetBekannt.and.returnValue(true);
      kopieren();

      const zeile = fixture.nativeElement.querySelector('app-kopiert-erfolg .erfolg-aktionen') as HTMLElement;
      expect(zeile.querySelector('.ja-gepostet')).not.toBeNull();
      expect(alleDankeKnoepfe().length).toBe(0);
    });

    it('nach dem Schließen genau ein Knopf unter der Leiste, auch ohne Frage „Gepostet?“', () => {
      schalter['wirkungs_echo'].set(true);
      kopieren();
      expect(component.gepostetStand).toBe('aus');
      component.kopiertErfolgSchliessen();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-kopiert-erfolg .danke-knopf')).toBeNull();
      expect(alleDankeKnoepfe().length).toBe(1);
    });

    it('„Ja, gepostet“ sagt kein Danke, und das Danke meldet nicht „gepostet“', () => {
      schalter['wirkungs_echo'].set(true);
      usage.gepostetBekannt.and.returnValue(true);
      // Die Meldung bleibt unterwegs: Hier zählt nur, was jeder Knopf auslöst
      usage.gepostetMelden.and.returnValue(new Subject<number | null>().asObservable());
      usage.dankeSagen.and.returnValue(of<DankeErgebnis>('gezaehlt'));
      kopieren();

      (fixture.nativeElement.querySelector('.ja-gepostet') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(usage.dankeSagen).not.toHaveBeenCalled();
      component.kopiertErfolgSchliessen();
      fixture.detectChanges();
      expect(knopf()!.getAttribute('aria-disabled')).not.toBe('true');

      knopf()!.click();
      fixture.detectChanges();
      expect(usage.gepostetMelden).toHaveBeenCalledTimes(1);
      expect(usage.dankeSagen).toHaveBeenCalledTimes(1);
    });

    it('erneutes Kopieren blendet ihn aus, danach steht er mit demselben Stand, kein zweites Danke', () => {
      schalter['wirkungs_echo'].set(true);
      usage.dankeSagen.and.returnValue(of<DankeErgebnis>('gezaehlt'));
      kopierenUndSchliessen();
      knopf()!.click();
      fixture.detectChanges();

      kopieren();
      expect(alleDankeKnoepfe().length).toBe(0);
      component.kopiertErfolgSchliessen();
      fixture.detectChanges();

      expect(alleDankeKnoepfe().length).toBe(1);
      expect(knopf()!.textContent).toContain(DANKE_GESAGT);
      expect(knopf()!.getAttribute('aria-disabled')).toBe('true');
      knopf()!.click();
      expect(usage.dankeSagen).toHaveBeenCalledTimes(1);
    });

    it('nach ✕ per Tastatur geht der Fokus auf den Danke-Knopf, der jetzt erscheint', () => {
      schalter['wirkungs_echo'].set(true);
      kopieren();
      document.body.appendChild(fixture.nativeElement);

      const schliessen = fixture.nativeElement.querySelector('.erfolg-schliessen') as HTMLButtonElement;
      schliessen.focus();
      schliessen.click();
      fixture.detectChanges();

      expect(knopf()).not.toBeNull();
      expect(document.activeElement).toBe(knopf());
      fixture.nativeElement.remove();
    });

    it('ohne Danke-Knopf geht der Fokus nach ✕ auf „Kopieren“', () => {
      kopieren();
      document.body.appendChild(fixture.nativeElement);

      const schliessen = fixture.nativeElement.querySelector('.erfolg-schliessen') as HTMLButtonElement;
      schliessen.focus();
      schliessen.click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.kopieren-knopf'));
      fixture.nativeElement.remove();
    });

    it('auch nach „Ja, gepostet“ erst, wenn der Kasten zu ist', () => {
      schalter['wirkungs_echo'].set(true);
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of(GEPOSTET_NICHT_ANGEBOTEN));
      kopieren();

      (fixture.nativeElement.querySelector('.ja-gepostet') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(alleDankeKnoepfe().length).toBe(0);

      component.kopiertErfolgSchliessen();
      fixture.detectChanges();
      expect(alleDankeKnoepfe().length).toBe(1);
    });

    it('kopiert jemand eine andere Karte, erscheint der Knopf hier, ohne den Fokus zu nehmen', () => {
      schalter['wirkungs_echo'].set(true);
      kopieren();
      const vorher = document.activeElement;

      TestBed.inject(KopiertErfolgStelle).zeigen({});
      fixture.detectChanges();

      expect(alleDankeKnoepfe().length).toBe(1);
      expect(document.activeElement).toBe(vorher);
    });

    it('ist das Danke schon gesagt, geht der Fokus nach ✕ auf „Kopieren“ und die alte Meldung kommt nicht noch einmal', () => {
      schalter['wirkungs_echo'].set(true);
      usage.dankeSagen.and.returnValue(of<DankeErgebnis>('gezaehlt'));
      kopierenUndSchliessen();
      knopf()!.click();
      fixture.detectChanges();
      kopieren();
      document.body.appendChild(fixture.nativeElement);

      const schliessen = fixture.nativeElement.querySelector('.erfolg-schliessen') as HTMLButtonElement;
      schliessen.focus();
      schliessen.click();
      fixture.detectChanges();

      expect(knopf()!.textContent).toContain(DANKE_GESAGT);
      expect(fixture.nativeElement.querySelector('app-danke-knopf [role="status"]').textContent.trim()).toBe('');
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.kopieren-knopf'));
      fixture.nativeElement.remove();
    });

    it('mit Vornamen „Danke an Anna“, sonst „Danke an die Autorin“', () => {
      schalter['wirkungs_echo'].set(true);
      component.autorVorname = 'Anna';
      kopierenUndSchliessen();
      expect(knopf()!.textContent).toContain('Danke an Anna');

      fixture.componentRef.setInput('autorVorname', '  ');
      fixture.detectChanges();
      expect(knopf()!.textContent).toContain('Danke an die Autorin');
    });
  });

  it('Ja, gepostet nimmt die ID mit; ob sie gesendet wird, entscheidet der Dienst', () => {
    usage.gepostetBekannt.and.returnValue(true);
    usage.gepostetMelden.and.returnValue(of(3));
    kopieren();

    (fixture.nativeElement.querySelector('.ja-gepostet') as HTMLButtonElement).click();

    expect(usage.gepostetMelden).toHaveBeenCalledOnceWith('kim', INHALT_ID);
  });

  describe('an einer Anregung („Mach ich auch“, #804)', () => {
    beforeEach(() => {
      component.alsAnregung = true;
      schalter['wirkungs_echo'].set(true);
      schalter['danke_ohne_konto'].set(true);
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
    });

    it('angemeldet mit Art.-9-Einwilligung nach dem Kopieren der Knopf', () => {
      kopierenUndSchliessen();
      expect(knopf()).not.toBeNull();
    });

    it('angemeldet ohne Art.-9-Einwilligung kein Knopf', () => {
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      kopierenUndSchliessen();
      expect(knopf()).toBeNull();
    });

    it('ohne Konto nie, auch mit danke_ohne_konto', () => {
      auth.getUserInfo.and.returnValue({ isAuthenticated: false } as any);
      kopierenUndSchliessen();
      expect(knopf()).toBeNull();
    });

    it('kein „Als Bild teilen“', () => {
      expect(component.sharepicSichtbar).toBeFalse();
    });
  });
});

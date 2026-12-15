import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, EMPTY } from 'rxjs';

import { BeitragskarteComponent, SATZ_WARTEN_MS } from './beitragskarte.component';
import { ausSuchergebnis } from './karten-daten';
import { AuthService, UserInfo } from '../auth/auth.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { LoggingService } from '../services/logging.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { VotingService } from '../services/voting.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { UebergangService } from '../netz/uebergang';

/**
 * Einstieg in die Beitragsseite (Schalter detail_netz, Variante A „Ranken“): Titel und Satz
 * einer vollen Trefferkarte oeffnen /beitrag/:id. Oben rechts bleibt das Siegel, ein eigenes
 * Zeichen gibt es nicht (Sebastian 09.12.). Ohne Schalter bleibt alles wie vorher.
 */
describe('Beitragskarte: Einstieg in die Beitragsseite', () => {
  const ID = '123e4567-e89b-12d3-a456-426614174999';
  let fixture: ComponentFixture<BeitragskarteComponent>;
  let netzAn: WritableSignal<boolean>;
  let uebergang: jasmine.SpyObj<UebergangService>;
  let router: Router;

  function daten(felder: Record<string, unknown> = {}) {
    return ausSuchergebnis({
      score: 0.9,
      statement_text: null,
      statement_similarity_score: null,
      reply_relevance: null,
      user_vote: null,
      commentary_result: {
        id: ID,
        text: 'Wärmepumpen laufen mit Strom, der immer grüner wird.',
        content_type: 'commentary',
        created: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
        title: 'Wärmepumpen sparen Geld',
        references: [],
        usage_count: 3,
        ...felder,
      },
    } as any);
  }

  function zeigen(inputs: Record<string, unknown> = {}, felder: Record<string, unknown> = {}): HTMLElement {
    fixture = TestBed.createComponent(BeitragskarteComponent);
    fixture.componentRef.setInput('daten', daten(felder));
    fixture.componentRef.setInput('einstieg', true);
    for (const [name, wert] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, wert);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }


  beforeEach(async () => {
    netzAn = signal(true);
    uebergang = jasmine.createSpyObj('UebergangService', ['starten', 'rueckFokusNehmen']);
    uebergang.rueckFokusNehmen.and.returnValue(null);
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: false } as UserInfo);
    (auth as any).userInfo$ = new BehaviorSubject<UserInfo | null>({ isAuthenticated: false } as UserInfo);

    await TestBed.configureTestingModule({
      imports: [BeitragskarteComponent, NoopAnimationsModule],
      providers: [
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: ContentService, useValue: jasmine.createSpyObj('ContentService', ['beitragLaden']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AuthService, useValue: auth },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        {
          provide: UsageTrackingService,
          useValue: jasmine.createSpyObj('UsageTrackingService', { trackContentUsage: undefined, gepostetBekannt: false }),
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn', 'logInteraction', 'logError']),
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => EMPTY }) } },
        { provide: FunktionenService, useValue: { an: (name: string) => (name === 'detail_netz' ? netzAn : signal(false)) } },
        { provide: UebergangService, useValue: uebergang },
        provideRouter([]),
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
  });

  it('ohne Schalter: Titel und Satz sind kein Einstieg', () => {
    netzAn.set(false);
    const el = zeigen();
    (el.querySelector('.karte-text') as HTMLElement).click();
    expect(router.navigate).not.toHaveBeenCalled();
    (el.querySelector('a.titel-link') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten).not.toHaveBeenCalled();
  });

  it('kein eigenes Zeichen: oben rechts steht das Siegel', () => {
    const el = zeigen({}, { guete: 7, guete_erfuellt: ['quelle'] });
    expect(el.querySelector('.karte-badges .siegel-knopf')).not.toBeNull();
  });

  it('nur auf Trefferkarten der Suche (Eingabe einstieg)', () => {
    const el = zeigen({ einstieg: false });
    expect(el.querySelector('.karte-text.antippbar')).toBeNull();
    (el.querySelector('a.titel-link') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten).not.toHaveBeenCalled();
  });

  it('Titel und Satz melden den Einstieg mit der angetippten Karte', fakeAsync(() => {
    const el = zeigen();
    const karte = el.querySelector('article.karte');
    (el.querySelector('a.titel-link') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten).toHaveBeenCalledWith(jasmine.objectContaining({ id: ID }), 'titel', karte as HTMLElement);

    (el.querySelector('.karte-text') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail: 1 }));
    expect(router.navigate).not.toHaveBeenCalled();
    tick(SATZ_WARTEN_MS);
    expect(uebergang.starten.calls.mostRecent().args[1]).toBe('satz');
    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', ID]);
  }));

  it('Klick mit Zusatztaste (neuer Tab) meldet keinen Einstieg', () => {
    const el = zeigen();
    const titel = el.querySelector('a.titel-link') as HTMLElement;
    titel.addEventListener('click', (e) => e.preventDefault());
    titel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    titel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 }));
    expect(uebergang.starten).not.toHaveBeenCalled();
  });

  it('Doppelklick zum Markieren öffnet die Seite nicht', fakeAsync(() => {
    const el = zeigen();
    const satz = el.querySelector('.karte-text') as HTMLElement;
    satz.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail: 1 }));
    satz.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail: 2 }));
    tick(SATZ_WARTEN_MS * 2);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(uebergang.starten).not.toHaveBeenCalled();
  }));

  it('der Satz öffnet nicht beim Markieren, mit Zusatztaste oder auf dem Platzhalter', fakeAsync(() => {
    const el = zeigen({}, { text: 'Sag es so: [Hier deine Stadt] heizt grün.' });
    const satz = el.querySelector('.karte-text') as HTMLElement;
    satz.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, ctrlKey: true }));
    (el.querySelector('mark.vorlagen-luecke') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));

    const bereich = document.createRange();
    bereich.selectNodeContents(satz);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(bereich);
    satz.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    window.getSelection()!.removeAllRanges();

    tick(SATZ_WARTEN_MS);
    expect(router.navigate).not.toHaveBeenCalled();
  }));

  it('eingeklappt (Trefferseite): Titel ist Aufklapp-Knopf, oben rechts das Siegel, kein Einstieg', () => {
    const el = zeigen({ aufklappbar: true, schlicht: true }, { guete: 7, guete_erfuellt: ['quelle'] });
    expect(el.querySelector('a.titel-link')).toBeNull();
    expect(el.querySelector('button.aufklapp-knopf')).not.toBeNull();
    expect(el.querySelector('.karte-badges .siegel-knopf')).not.toBeNull();
    expect(el.querySelector('.karte-text.antippbar')).toBeNull();
  });

  it('aufgeklappte Akkordeon-Karte: der Satz ist ein Link, auch mit der Tastatur', () => {
    const el = zeigen({ aufklappbar: true, schlicht: true });
    const satz = () => el.querySelector('.karte-text') as HTMLElement | null;
    expect(satz()).toBeNull();
    (el.querySelector('button.aufklapp-knopf') as HTMLElement).click();
    fixture.detectChanges();
    expect(satz()!.getAttribute('role')).toBe('link');
    expect(satz()!.getAttribute('tabindex')).toBe('0');
    satz()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(uebergang.starten.calls.mostRecent().args[1]).toBe('satz');
    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', ID]);
  });

  it('volle Karte mit Titel-Link: der Satz bleibt ohne Tab-Stopp', () => {
    const satz = zeigen().querySelector('.karte-text') as HTMLElement;
    expect(satz.hasAttribute('role')).toBeFalse();
    expect(satz.hasAttribute('tabindex')).toBeFalse();
  });

  it('zurück auf eine eingeklappte Karte: der Fokus geht an den Aufklapp-Knopf', fakeAsync(() => {
    uebergang.rueckFokusNehmen.and.returnValue('satz');
    const el = zeigen({ aufklappbar: true, schlicht: true });
    document.body.appendChild(el);
    tick();
    expect(document.activeElement).toBe(el.querySelector('button.aufklapp-knopf'));
    el.remove();
  }));

  it('nicht auf der Beitragsseite selbst und nicht in der Vorschau', () => {
    expect(zeigen({ ansichtVerlinkt: false }).querySelector('.karte-text.antippbar')).toBeNull();
    expect(zeigen({ vorschau: true }).querySelector('.karte-text.antippbar')).toBeNull();
  });

  it('die Überschrift ist auf Wunsch per Skript fokussierbar', () => {
    const el = zeigen({ titelFokussierbar: true, ansichtVerlinkt: false });
    expect(el.querySelector('.karte-titel')!.getAttribute('tabindex')).toBe('-1');
    expect(zeigen().querySelector('.karte-titel')!.hasAttribute('tabindex')).toBeFalse();
  });

  it('zurück: der Fokus geht an den Titel-Link', fakeAsync(() => {
    uebergang.rueckFokusNehmen.and.returnValue('satz');
    const el = zeigen();
    document.body.appendChild(el);
    tick();
    expect(document.activeElement).toBe(el.querySelector('a.titel-link'));
    el.remove();
  }));
});

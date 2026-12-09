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
import { KEIMLING_MIT_NETZ, KEIMLING_OHNE_NETZ } from '../netz/keimling.component';
import { UebergangService } from '../netz/uebergang';

/**
 * Einstieg in die Beitragsseite (Schalter detail_netz, Klickdummy 09.12., Variante A): Titel,
 * Satz und der Keimling oben rechts oeffnen /beitrag/:id. Ohne Schalter bleibt alles wie vorher.
 */
describe('Beitragskarte: Einstieg in Merkmale und Netz', () => {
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

  const keimling = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('app-keimling a');

  beforeEach(async () => {
    netzAn = signal(true);
    uebergang = jasmine.createSpyObj('UebergangService', ['starten', 'rueckFokusNehmen', 'erstesZeigen']);
    uebergang.rueckFokusNehmen.and.returnValue(null);
    uebergang.erstesZeigen.and.returnValue(true);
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
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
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

  it('ohne Schalter: kein Keimling, der Satz ist kein Einstieg', () => {
    netzAn.set(false);
    const el = zeigen({}, { nachbarn_anzahl: 3 });
    expect(keimling(el)).toBeNull();
    (el.querySelector('.karte-text') as HTMLElement).click();
    expect(router.navigate).not.toHaveBeenCalled();
    (el.querySelector('a.titel-link') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten).not.toHaveBeenCalled();
  });

  it('nur auf Trefferkarten der Suche (Eingabe einstieg)', () => {
    expect(keimling(zeigen({ einstieg: false }, { nachbarn_anzahl: 3 }))).toBeNull();
    const el = zeigen({ einstieg: false }, { nachbarn_anzahl: 3 });
    expect(el.querySelector('.karte-text.antippbar')).toBeNull();
  });

  it('mit Nachbarn: Link zur Beitragsseite, Zahl, Name, mit dem Titel verknüpft', () => {
    const el = zeigen({}, { nachbarn_anzahl: 4 });
    const k = keimling(el)!;
    expect(k.getAttribute('href')).toBe(`/beitrag/${ID}`);
    expect(k.getAttribute('aria-label')).toBe(KEIMLING_MIT_NETZ);
    expect(k.classList).toContain('mit-netz');
    expect(k.querySelector('.zahl')!.textContent!.trim()).toBe('4');
    expect(k.querySelector('.zahl')!.getAttribute('aria-hidden')).toBe('true');
    const titel = el.querySelector('.karte-titel')!;
    // Beschreibung: Titel und, fuer Screenreader, die Zahl der Verbindungen
    const [titelId, zahlId] = k.getAttribute('aria-describedby')!.split(' ');
    expect(titelId).toBe(titel.id);
    expect(document.getElementById(zahlId) ?? k.querySelector(`#${zahlId}`)).not.toBeNull();
    expect(k.querySelector(`#${zahlId}`)!.textContent!.trim()).toBe('4 Verbindungen');
    expect(k.querySelector(`#${zahlId}`)!.classList).toContain('visually-hidden');
    // Sichtbar nur ein Zeichen, kein Erklaersatz
    const sichtbar = Array.from(k.querySelectorAll('span:not(.visually-hidden)')).map((s) => s.textContent!.trim());
    expect(sichtbar).toEqual(['4']);
  });

  it('ohne Netz: Umriss, ohne Zahl, eigener Name; unbekannt: gefüllt, still', () => {
    const ohne = keimling(zeigen({}, { nachbarn_anzahl: 0 }))!;
    expect(ohne.getAttribute('aria-label')).toBe(KEIMLING_OHNE_NETZ);
    expect(ohne.classList).toContain('ohne-netz');
    expect(ohne.classList).not.toContain('mit-netz');
    expect(ohne.querySelector('.zahl')).toBeNull();

    const unbekannt = keimling(zeigen())!;
    expect(unbekannt.getAttribute('aria-label')).toBe(KEIMLING_MIT_NETZ);
    expect(unbekannt.classList).not.toContain('mit-netz');
    expect(unbekannt.classList).not.toContain('ohne-netz');
  });

  it('pulsiert nur mit Nachbarn, zweimal und in unter 5 s', () => {
    const k = keimling(zeigen({}, { nachbarn_anzahl: 2 }))!;
    const stil = getComputedStyle(k.querySelector('.teil-3')!);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      expect(stil.animationName).toBe('none');
      return;
    }
    expect(stil.animationIterationCount).toBe('2');
    const sekunden = (wert: string) => parseFloat(wert);
    expect(sekunden(stil.animationDelay) + 2 * sekunden(stil.animationDuration)).toBeLessThan(5);
    const still = keimling(zeigen({}, { nachbarn_anzahl: 0 }))!;
    expect(getComputedStyle(still.querySelector('.teil-1')!).animationName).toBe('none');
  });

  it('pulsiert nur beim ersten Zeigen der Karte', () => {
    uebergang.erstesZeigen.and.returnValue(false);
    const k = keimling(zeigen({}, { nachbarn_anzahl: 2 }))!;
    expect(uebergang.erstesZeigen).toHaveBeenCalledWith(ID);
    expect(k.classList).not.toContain('pulst');
    expect(getComputedStyle(k.querySelector('.teil-1')!).animationName).toBe('none');
  });

  it('Titel, Keimling und Satz melden den Einstieg mit der angetippten Karte', fakeAsync(() => {
    const el = zeigen({}, { nachbarn_anzahl: 1 });
    const karte = el.querySelector('article.karte');
    (el.querySelector('a.titel-link') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten).toHaveBeenCalledWith(jasmine.objectContaining({ id: ID }), 'titel', karte as HTMLElement);

    keimling(el)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(uebergang.starten.calls.mostRecent().args[1]).toBe('keimling');

    (el.querySelector('.karte-text') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, detail: 1 }));
    expect(router.navigate).not.toHaveBeenCalled();
    tick(SATZ_WARTEN_MS);
    expect(uebergang.starten.calls.mostRecent().args[1]).toBe('satz');
    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', ID]);
  }));

  it('Klick mit Zusatztaste (neuer Tab) meldet keinen Einstieg', () => {
    const el = zeigen({}, { nachbarn_anzahl: 1 });
    const titel = el.querySelector('a.titel-link') as HTMLElement;
    titel.addEventListener('click', (e) => e.preventDefault());
    titel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    keimling(el)!.addEventListener('click', (e) => e.preventDefault());
    keimling(el)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 }));
    expect(uebergang.starten).not.toHaveBeenCalled();
  });

  it('Doppelklick zum Markieren öffnet die Seite nicht', fakeAsync(() => {
    const el = zeigen({}, { nachbarn_anzahl: 1 });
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

  it('eingeklappt (Trefferseite): der Titel bleibt Aufklapp-Knopf, der Keimling ist der Einstieg', () => {
    const el = zeigen({ aufklappbar: true, schlicht: true }, { nachbarn_anzahl: 2 });
    expect(el.querySelector('a.titel-link')).toBeNull();
    expect(el.querySelector('button.aufklapp-knopf')).not.toBeNull();
    expect(keimling(el)).not.toBeNull();
    // Siegel und Pillen bleiben eingeklappt weg
    expect(el.querySelector('.siegel-knopf')).toBeNull();
  });

  it('nicht auf der Beitragsseite selbst und nicht in der Vorschau', () => {
    expect(keimling(zeigen({ ansichtVerlinkt: false }, { nachbarn_anzahl: 2 }))).toBeNull();
    expect(keimling(zeigen({ vorschau: true }, { nachbarn_anzahl: 2 }))).toBeNull();
  });

  it('die Überschrift ist auf Wunsch per Skript fokussierbar', () => {
    const el = zeigen({ titelFokussierbar: true, ansichtVerlinkt: false });
    expect(el.querySelector('.karte-titel')!.getAttribute('tabindex')).toBe('-1');
    expect(zeigen().querySelector('.karte-titel')!.hasAttribute('tabindex')).toBeFalse();
  });

  it('zurück: der Fokus geht an den Auslöser, hier den Keimling', fakeAsync(() => {
    uebergang.rueckFokusNehmen.and.returnValue('keimling');
    const el = zeigen({}, { nachbarn_anzahl: 2 });
    document.body.appendChild(el);
    tick();
    expect(uebergang.rueckFokusNehmen).toHaveBeenCalledWith(ID, el.querySelector('article.karte') as HTMLElement);
    expect(document.activeElement).toBe(keimling(el));
    el.remove();
  }));

  it('zurück über den Titel: der Fokus geht an den Titel-Link', fakeAsync(() => {
    uebergang.rueckFokusNehmen.and.returnValue('satz');
    const el = zeigen({}, { nachbarn_anzahl: 2 });
    document.body.appendChild(el);
    tick();
    expect(document.activeElement).toBe(el.querySelector('a.titel-link'));
    el.remove();
  }));
});

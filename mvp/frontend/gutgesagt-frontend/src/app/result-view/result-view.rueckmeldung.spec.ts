import { ChangeDetectorRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { of, Subject } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

import { ResultViewComponent } from './result-view.component';
import { AuthService } from '../auth/auth.service';
import { StatementService } from '../services/statement.service';
import { StateManagementService } from '../services/state-management.service';
import { FunktionenService } from '../services/funktionen.service';
import { SuchRueckmeldungDialogComponent } from '../such-rueckmeldung/such-rueckmeldung-dialog.component';
import { SuchRueckmeldungKontext } from '../such-rueckmeldung/such-rueckmeldung.service';

/**
 * Suchrueckmeldung (GLOSSARY.md): "Passt nicht zu meiner Suche" im ⋮-Menue jeder offenen
 * Trefferkarte, "Sag uns Bescheid" einmal im Kasten "Nicht dabei?", auch ganz ohne Treffer; hinter dem Not-Aus
 * suche_rueckmeldung. "Schon gemeldet" merkt sich die Seite nur im Arbeitsspeicher.
 */
describe('ResultViewComponent: Suchrueckmeldung', () => {
  const AUSSAGE = '22222222-2222-4333-8444-555555555555';
  const ANDERE = '33333333-2222-4333-8444-555555555555';

  function kommentar(id: string, score: number, aussage: string, text: string) {
    return {
      score,
      statement_id: aussage,
      statement_text: text,
      statement_similarity_score: score,
      reply_relevance: 0.8,
      commentary_result: { id, content_type: 'commentary', title: `Titel ${id}`, text: 'Text', references: [] },
    };
  }

  let fixture: ComponentFixture<ResultViewComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let geschlossen: Subject<boolean | undefined>;

  function oeffnen(schalterAn: boolean, naechstbeste = false, leer = false): HTMLElement {
    const statementService = jasmine.createSpyObj('StatementService', ['aehnlicheAussagen']);
    statementService.aehnlicheAussagen.and.returnValue(of([]));
    geschlossen = new Subject();
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => geschlossen } as any);
    TestBed.configureTestingModule({
      imports: [ResultViewComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: StatementService, useValue: statementService },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
        { provide: FunktionenService, useValue: { an: (name: string) => signal(name === 'suche_rueckmeldung' && schalterAn) } },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    if (leer) {
      // Das leere Ergebnis prüfen wir ausdrücklich ohne Konto (Abnahme 24.12.)
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: false, userId: null, userName: null, claims: null });
    }
    const kommentare = leer
      ? []
      : naechstbeste
      ? [{ ...kommentar('k-9', 0.2, ANDERE, ''), statement_id: null, statement_text: null }]
      : [
          kommentar('k-1', 0.9, AUSSAGE, 'Wärmepumpen sind zu teuer'),
          kommentar('k-2', 0.7, AUSSAGE, 'Wärmepumpen sind zu teuer'),
          kommentar('k-3', 0.4, ANDERE, 'Heizen ist zu teuer'),
        ];
    TestBed.inject(StateManagementService).setSearchResults({
      query_was_newly_added_as_statement: false,
      statement_id: leer ? null : AUSSAGE,
      statement_text: leer ? 'waermepumpe teuer' : 'Wärmepumpen sind zu teuer',
      commentary_search_results_count: kommentare.length,
      commentary_search_results: kommentare as any,
      generictext_search_results_count: 0,
      generictext_search_results: [],
      naechstbeste,
    } as any);
    fixture = TestBed.createComponent(ResultViewComponent);
    fixture.detectChanges();
    fixture.componentInstance.searchQuery = 'waermepumpe teuer';
    fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  /** Die Karte mit dieser ID (Titel "Titel <id>"). */
  function karte(seite: HTMLElement, id: string): HTMLElement {
    const karten = Array.from(seite.querySelectorAll<HTMLElement>('app-beitragskarte'));
    const treffer = karten.find((k) => k.querySelector('.karte-titel')?.textContent?.includes(`Titel ${id}`));
    expect(treffer).withContext(`Karte ${id}`).toBeDefined();
    return treffer!;
  }

  function menueKnopf(seite: HTMLElement, id: string): HTMLButtonElement {
    return karte(seite, id).querySelector<HTMLButtonElement>('.menue-knopf')!;
  }

  /** „Melden“ im ⋮-Menü der Karte. */
  function hinweisKnopf(seite: HTMLElement, id: string): HTMLButtonElement | null {
    menueKnopf(seite, id).click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel [data-testid="hinweis-geben"]')).at(-1) ?? null;
  }

  /** Ob „Hinweis geben“ an der Karte „Passt nicht zu meiner Suche“ anbietet (Dialog ohne Wahl geschlossen). */
  function passtNichtAngeboten(seite: HTMLElement, id: string): boolean {
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
    hinweisKnopf(seite, id)!.click();
    const daten = dialog.open.calls.mostRecent().args[1]!.data as { unpassendAngeboten?: boolean };
    dialog.open.and.returnValue({ afterClosed: () => geschlossen } as any);
    return !!daten.unpassendAngeboten;
  }

  /** „Hinweis geben“ → „Passt nicht zu meiner Suche“; danach öffnet die Seite die Bestätigung. */
  function passtNichtWaehlen(seite: HTMLElement, id: string): void {
    dialog.open.and.returnValues({ afterClosed: () => of('unpassend') } as any, { afterClosed: () => geschlossen } as any);
    hinweisKnopf(seite, id)!.click();
  }

  it('bietet mit Schalter aus weder „Passt nicht“ noch "Nichts Passendes dabei?" an', () => {
    const seite = oeffnen(false);

    expect(passtNichtAngeboten(seite, 'k-1')).toBeFalse();
    expect(seite.querySelector('[data-testid="nichts-passend-melden"]')).toBeNull();
  });

  it('steht nicht unter der Karte, sondern als Wahl in „Hinweis geben“ (16.12.2026)', () => {
    const seite = oeffnen(true);

    expect(seite.querySelector('.unpassend-link')).toBeNull();
    expect(seite.textContent).not.toContain('Passt nicht zu meiner Suche');
    expect(passtNichtAngeboten(seite, 'k-1')).toBeTrue();
  });

  it('steht "Sag uns Bescheid" im Kasten "Nicht dabei?", ohne zweite Frage', () => {
    const seite = oeffnen(true);

    const zeile = seite.querySelector<HTMLElement>('.nicht-dabei-unten app-nicht-dabei .nichts-passend');
    expect(zeile?.closest('.nicht-dabei')?.querySelector('h2')?.textContent).toBe('Nicht dabei?');
    expect(zeile?.textContent).not.toContain('Nichts Passendes dabei?');
    // Sonst sagte der Screenreader nach jeder Suche diese Zeile an statt des Ergebnisses
    expect(zeile?.closest('[aria-live]')).toBeNull();
    expect(zeile?.querySelector('[data-testid="nichts-passend-melden"]')?.textContent?.trim()).toBe('Sag uns Bescheid');
    expect(seite.querySelectorAll('[data-testid="nichts-passend-melden"]').length).toBe(1);
  });

  it('öffnet die Bestätigung mit Suchtext, Aussage, gezeigten Treffern samt Gruppe und Score und dem markierten', () => {
    const seite = oeffnen(true);

    passtNichtWaehlen(seite, 'k-1');

    expect(dialog.open).toHaveBeenCalledTimes(2);
    const [komponente, optionen] = dialog.open.calls.mostRecent().args as [unknown, { data: SuchRueckmeldungKontext }];
    expect(komponente).toBe(SuchRueckmeldungDialogComponent);
    expect(optionen.data).toEqual({
      suchtext: 'waermepumpe teuer',
      aussage_id: AUSSAGE,
      aussage_text: 'Wärmepumpen sind zu teuer',
      themenfilter: null,
      gezeigte_treffer: [
        { beitrag_id: 'k-1', gruppe: 'beste', score: 0.9 },
        { beitrag_id: 'k-2', gruppe: 'beste', score: 0.7 },
        { beitrag_id: 'k-3', gruppe: 'weniger', score: 0.4 },
      ],
      markierter_treffer: 'k-1',
    });
  });

  it('"Nichts Passendes dabei?" schickt keinen markierten Treffer und dankt danach, ohne Browser-Speicher', () => {
    const seite = oeffnen(true);
    const speichern = spyOn(Storage.prototype, 'setItem').and.callThrough();

    seite.querySelector<HTMLButtonElement>('[data-testid="nichts-passend-melden"]')!.click();
    const optionen = dialog.open.calls.mostRecent().args[1] as { data: SuchRueckmeldungKontext };
    expect(optionen.data.markierter_treffer).toBeNull();

    geschlossen.next(true);
    fixture.detectChanges();

    expect(seite.querySelector('[data-testid="nichts-passend-melden"]')).toBeNull();
    const dank = seite.querySelector<HTMLElement>('.nichts-passend-danke');
    expect(dank?.textContent).toContain('Danke, das hilft uns, die Suche zu verbessern.');
    expect(dank?.closest('[aria-live="polite"]')).not.toBeNull();
    expect(document.activeElement).toBe(dank);
    expect(speichern).not.toHaveBeenCalled();
  });

  it('bietet auch bei Naechstbeste (nur schwache direkte Treffer) beide Wege an', () => {
    const seite = oeffnen(true, true);

    expect(seite.querySelector('.naechstbeste')).not.toBeNull();
    expect(passtNichtAngeboten(seite, 'k-9')).toBeTrue();
    expect(seite.querySelectorAll('[data-testid="nichts-passend-melden"]').length).toBe(1);
    expect(seite.querySelector('.naechstbeste app-nicht-dabei [data-testid="nichts-passend-melden"]')).not.toBeNull();
    // Hier steht "Meintest du …?" darueber oder gar kein Titel: die Frage bleibt
    expect(seite.querySelector('.naechstbeste .nichts-passend')?.textContent).toContain('Nichts Passendes dabei?');
    seite.querySelector<HTMLButtonElement>('[data-testid="nichts-passend-melden"]')!.click();
    const optionen = dialog.open.calls.mostRecent().args[1] as { data: SuchRueckmeldungKontext };
    expect(optionen.data.gezeigte_treffer).toEqual([{ beitrag_id: 'k-9', gruppe: 'weniger', score: 0.2 }]);
  });

  it('bietet "Sag uns Bescheid" auch ganz ohne Treffer und ohne Konto an, mit leerer Trefferliste', () => {
    const seite = oeffnen(true, false, true);

    const knopf = seite.querySelector<HTMLButtonElement>('.unified-empty-state [data-testid="nichts-passend-melden"]')!;
    expect(knopf.textContent?.trim()).toBe('Sag uns Bescheid');
    expect(seite.querySelectorAll('[data-testid="nichts-passend-melden"]').length).toBe(1);
    knopf.click();
    const [komponente, optionen] = dialog.open.calls.mostRecent().args as [unknown, { data: SuchRueckmeldungKontext }];
    expect(komponente).toBe(SuchRueckmeldungDialogComponent);
    expect(optionen.data).toEqual({
      suchtext: 'waermepumpe teuer',
      aussage_id: null,
      aussage_text: null,
      themenfilter: null,
      gezeigte_treffer: [],
      markierter_treffer: null,
    });

    geschlossen.next(true);
    fixture.detectChanges();
    expect(document.activeElement).toBe(seite.querySelector('.nichts-passend-danke'));
  });

  it('bietet ganz ohne Treffer mit Schalter aus nichts an', () => {
    const seite = oeffnen(false, false, true);

    expect(seite.querySelector('.unified-empty-state')).not.toBeNull();
    expect(seite.querySelector('[data-testid="nichts-passend-melden"]')).toBeNull();
  });

  // Review #962: Der Dialog davor ist zu; abgebrochen geht der Fokus auf das ⋮-Menü der Karte
  it('setzt nach einem Abbruch den Fokus auf das ⋮-Menü der Karte', () => {
    const seite = oeffnen(true);

    passtNichtWaehlen(seite, 'k-1');
    geschlossen.next(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(menueKnopf(seite, 'k-1'));
  });

  it('markiert eine gemeldete Karte als gemeldet, abgebrochen bleibt „Passt nicht“', () => {
    const seite = oeffnen(true);

    passtNichtWaehlen(seite, 'k-1');
    geschlossen.next(false);
    fixture.detectChanges();
    expect(passtNichtAngeboten(seite, 'k-1')).toBeTrue();

    passtNichtWaehlen(seite, 'k-1');
    geschlossen.next(true);
    fixture.detectChanges();
    const dank = seite.querySelector<HTMLElement>('[data-gemeldet="k-1"]');
    expect(dank?.textContent).toContain('Danke, gemeldet');
    expect(dank?.closest('[aria-live="polite"]')).not.toBeNull();
    expect(document.activeElement).toBe(dank);
    expect(passtNichtAngeboten(seite, 'k-1')).toBeFalse();
  });
});

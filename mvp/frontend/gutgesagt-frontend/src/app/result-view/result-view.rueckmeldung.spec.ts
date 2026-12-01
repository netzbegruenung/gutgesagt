import { ChangeDetectorRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { of, Subject } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

import { ResultViewComponent } from './result-view.component';
import { StatementService } from '../services/statement.service';
import { StateManagementService } from '../services/state-management.service';
import { FunktionenService } from '../services/funktionen.service';
import { SuchRueckmeldungDialogComponent } from '../such-rueckmeldung/such-rueckmeldung-dialog.component';
import { SuchRueckmeldungKontext } from '../such-rueckmeldung/such-rueckmeldung.service';

/**
 * Suchrueckmeldung (GLOSSARY.md): "Passt nicht zu meiner Suche" an jeder Trefferkarte,
 * "Nichts Passendes dabei?" einmal unter den Treffern; hinter dem Not-Aus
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

  function oeffnen(schalterAn: boolean, naechstbeste = false): HTMLElement {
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
    const kommentare = naechstbeste
      ? [{ ...kommentar('k-9', 0.2, ANDERE, ''), statement_id: null, statement_text: null }]
      : [
          kommentar('k-1', 0.9, AUSSAGE, 'Wärmepumpen sind zu teuer'),
          kommentar('k-2', 0.7, AUSSAGE, 'Wärmepumpen sind zu teuer'),
          kommentar('k-3', 0.4, ANDERE, 'Heizen ist zu teuer'),
        ];
    TestBed.inject(StateManagementService).setSearchResults({
      query_was_newly_added_as_statement: false,
      statement_id: AUSSAGE,
      statement_text: 'Wärmepumpen sind zu teuer',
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

  function meldeLinks(seite: HTMLElement): HTMLButtonElement[] {
    return Array.from(seite.querySelectorAll('[data-testid="unpassend-melden"]'));
  }

  it('zeigt mit Schalter aus weder die Links an den Karten noch die Zeile darunter', () => {
    const seite = oeffnen(false);

    expect(meldeLinks(seite).length).toBe(0);
    expect(seite.querySelector('[data-testid="nichts-passend-melden"]')).toBeNull();
  });

  it('zeigt an jeder sichtbaren Karte "Passt nicht zu meiner Suche" als Knopf mit Namen der Karte', () => {
    const seite = oeffnen(true);

    const links = meldeLinks(seite);
    expect(links.length).toBe(2);
    expect(links[0].textContent?.trim()).toBe('Passt nicht zu meiner Suche');
    expect(links[0].getAttribute('aria-label')).toBe('Passt nicht zu meiner Suche: Titel k-1');
    expect(seite.querySelector('.nichts-passend')?.textContent).toContain('Nichts Passendes dabei?');
  });

  it('öffnet die Bestätigung mit Suchtext, Aussage, gezeigten Treffern samt Gruppe und Score und dem markierten', () => {
    const seite = oeffnen(true);

    meldeLinks(seite)[1].click();

    expect(dialog.open).toHaveBeenCalledTimes(1);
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
      markierter_treffer: 'k-2',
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
    expect(meldeLinks(seite).length).toBe(1);
    seite.querySelector<HTMLButtonElement>('[data-testid="nichts-passend-melden"]')!.click();
    const optionen = dialog.open.calls.mostRecent().args[1] as { data: SuchRueckmeldungKontext };
    expect(optionen.data.gezeigte_treffer).toEqual([{ beitrag_id: 'k-9', gruppe: 'weniger', score: 0.2 }]);
  });

  it('markiert eine gemeldete Karte als gemeldet, abgebrochen bleibt der Link', () => {
    const seite = oeffnen(true);

    meldeLinks(seite)[0].click();
    geschlossen.next(false);
    fixture.detectChanges();
    expect(meldeLinks(seite).length).toBe(2);

    meldeLinks(seite)[0].click();
    geschlossen.next(true);
    fixture.detectChanges();
    expect(meldeLinks(seite).length).toBe(1);
    const dank = seite.querySelector<HTMLElement>('[data-gemeldet="k-1"]');
    expect(dank?.textContent).toContain('Danke, gemeldet');
    expect(document.activeElement).toBe(dank);
  });
});

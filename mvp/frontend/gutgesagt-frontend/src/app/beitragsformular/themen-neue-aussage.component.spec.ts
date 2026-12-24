import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { of } from 'rxjs';

import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { FunktionenService } from '../services/funktionen.service';
import { ThemenService } from '../services/themen.service';
import { THEMEN_STIMME_TEXTE } from '../shared/themen/themen-stimme-texte';
import { VORSCHLAG_PAUSE_MS } from '../shared/themen/themen-vorschlaege';
import { aussageFuerAnfrage, themenHinweisNachSpeichern } from './aussage-fuer-anfrage';
import { ThemenNeueAussageComponent } from './themen-neue-aussage.component';
import { ThemenWahl } from './themen-wahl';

const KLIMA = { schluessel: 'klima', name: 'Klima' };
const NEUE_AUSSAGE = { id: '', text: 'Windräder sind zu laut', neuGewaehlt: true };

describe('Themen der neuen Aussage', () => {
  let fixture: ComponentFixture<ThemenNeueAussageComponent>;
  let wahl: ThemenWahl;
  let vorschlaege: jasmine.Spy;
  const themen = new FormControl<string[]>([]);

  function erstellen(reiter: boolean, gemeinsam = false): void {
    themen.setValue([]);
    vorschlaege = jasmine.createSpy('vorschlaege').and.returnValue(of(['klima']));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FunktionenService,
          useValue: { an: (name: string) => signal(name === 'themen_gemeinsam' ? gemeinsam : reiter) },
        },
        { provide: ThemenService, useValue: { liste: () => of([KLIMA]), vorschlaegeAn: () => of(true), vorschlaege } },
        { provide: Art9EinwilligungZustand, useValue: { entwurfErlaubt$: of(true) } },
      ],
    });
    wahl = TestBed.runInInjectionContext(() => new ThemenWahl(themen));
    wahl.anAussageAnpassen(NEUE_AUSSAGE);
    fixture = TestBed.createComponent(ThemenNeueAussageComponent);
    fixture.componentRef.setInput('wahl', wahl);
    zeichnen();
  }

  function zeichnen(): void {
    fixture.componentRef.setInput('gewaehlt', themen.value);
    fixture.detectChanges();
  }

  const chips = () => fixture.nativeElement.querySelectorAll('.thema-chip').length;
  const zeile = () => fixture.nativeElement.querySelector('.themen-aufklappen') as HTMLButtonElement | null;

  it('Schalter aus: offen wie bisher, Vorschläge gleich', fakeAsync(() => {
    erstellen(false);
    tick(VORSCHLAG_PAUSE_MS);

    expect(zeile()).toBeNull();
    expect(chips()).toBe(1);
    expect(vorschlaege).toHaveBeenCalledTimes(1);
  }));

  it('Schalter an: zu hinter „Thema (optional)“, Vorschläge erst aufgeklappt', fakeAsync(() => {
    erstellen(true);
    tick(VORSCHLAG_PAUSE_MS);

    expect(zeile()!.textContent!.replace(/\s+/g, ' ')).toContain('Thema (optional)');
    expect(zeile()!.getAttribute('aria-expanded')).toBe('false');
    expect(chips()).toBe(0);
    expect(vorschlaege).not.toHaveBeenCalled();

    zeile()!.click();
    zeichnen();
    tick(VORSCHLAG_PAUSE_MS);

    expect(zeile()!.getAttribute('aria-expanded')).toBe('true');
    expect(chips()).toBe(1);
    expect(vorschlaege).toHaveBeenCalledTimes(1);
  }));

  it('nennt gewählte Themen auch zugeklappt', () => {
    erstellen(true);
    themen.setValue(['klima']);
    zeichnen();

    expect(zeile()!.textContent).toContain('Klima');
    expect(chips()).toBe(0);
  });

  it('mit „Themen gemeinsam zuordnen“ steht vor dem Speichern, dass die Wahl zum Konto gespeichert wird, auch eingeklappt', () => {
    for (const eingeklappt of [false, true]) {
      TestBed.resetTestingModule();
      erstellen(eingeklappt, true);
      expect(fixture.nativeElement.textContent).toContain(THEMEN_STIMME_TEXTE.hinweis);
    }
    TestBed.resetTestingModule();
    erstellen(false);
    expect(fixture.nativeElement.textContent).not.toContain(THEMEN_STIMME_TEXTE.hinweis);
  });

  it('schickt die Themen nur mit gezeigtem Hinweis als Wahl', () => {
    expect(aussageFuerAnfrage(NEUE_AUSSAGE, ['klima'], true).themen_wahl).toBeTrue();
    expect(aussageFuerAnfrage(NEUE_AUSSAGE, ['klima']).themen_wahl).toBeUndefined();
    expect(aussageFuerAnfrage(NEUE_AUSSAGE, [], true).themen_wahl).toBeUndefined();
    const anfrage = { themen: ['klima'], themen_wahl: true };
    expect(themenHinweisNachSpeichern(anfrage, { themen: [] }, true).themenHinweis).toBe(THEMEN_STIMME_TEXTE.nochNicht);
  });
});

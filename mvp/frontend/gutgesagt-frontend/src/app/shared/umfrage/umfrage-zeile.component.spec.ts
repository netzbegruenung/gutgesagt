import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService, UmfrageAngabe } from '../../services/funktionen.service';
import { UMFRAGE_SCHLUESSEL, UmfrageService } from './umfrage.service';
import { UmfrageZeileComponent } from './umfrage-zeile.component';

const LINK = 'https://umfrage.example.org/r?tool=gutgesagt';

describe('UmfrageZeileComponent', () => {
  let fixture: ComponentFixture<UmfrageZeileComponent>;
  let seite: HTMLElement;

  beforeEach(() => {
    localStorage.removeItem(UMFRAGE_SCHLUESSEL);
    const angabe = signal<UmfrageAngabe | null>({ link: LINK, zeile: true, runde: '2027-02-01' });
    TestBed.configureTestingModule({
      imports: [UmfrageZeileComponent],
      providers: [{ provide: FunktionenService, useValue: { umfrage: () => angabe } }],
    });
    fixture = TestBed.createComponent(UmfrageZeileComponent);
    fixture.detectChanges();
    seite = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => localStorage.removeItem(UMFRAGE_SCHLUESSEL));

  function zeigen(): void {
    TestBed.inject(UmfrageService).aufgabeErledigt();
    fixture.detectChanges();
  }

  it('der Status-Behälter steht von Anfang an da, leer', () => {
    const status = seite.querySelector('[role="status"]')!;
    expect(status).not.toBeNull();
    expect(status.textContent!.trim()).toBe('');
    zeigen();
    expect(seite.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toContain('Wie läuft Gut gesagt für dich?');
  });

  it('gibt mit dem Link nichts mit: unverändert, ohne Referrer und opener, im neuen Tab', () => {
    zeigen();
    const link = seite.querySelector<HTMLAnchorElement>('a')!;
    expect(link.getAttribute('href')).toBe(LINK);
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.target).toBe('_blank');
    expect(link.textContent).toContain('2 Min.');
    expect(link.textContent).toContain('neuem Tab');
  });

  it('nimmt keinen Fokus', () => {
    const vorher = document.activeElement;
    zeigen();
    expect(document.activeElement).toBe(vorher);
  });

  it('„✕“ nimmt die Zeile weg und merkt die Runde', fakeAsync(() => {
    zeigen();
    const knopf = seite.querySelector<HTMLButtonElement>('button[aria-label="Hinweis schließen"]')!;
    knopf.click();
    tick();
    fixture.detectChanges();
    expect(seite.querySelector('.umfrage-zeile')).toBeNull();
    expect(localStorage.getItem(UMFRAGE_SCHLUESSEL)).toBe('2027-02-01');
  }));

  it('Tippflächen mindestens 40 × 44, Zeile mindestens 52 hoch', () => {
    document.body.appendChild(seite);
    zeigen();
    for (const element of Array.from(seite.querySelectorAll<HTMLElement>('a, button'))) {
      expect(element.offsetWidth).toBeGreaterThanOrEqual(40);
      expect(element.offsetHeight).toBeGreaterThanOrEqual(44);
    }
    expect(seite.querySelector<HTMLElement>('.umfrage-zeile')!.offsetHeight).toBeGreaterThanOrEqual(52);
    seite.remove();
  });

  it('nach Link oder „✕“ per Tastatur geht der Fokus dorthin zurück, wo er war', fakeAsync(() => {
    for (const auswahl of ['a', 'button']) {
      const vorher = document.createElement('button');
      document.body.append(vorher, seite);
      // Jeder Durchgang braucht eine neue Zeile
      TestBed.resetTestingModule();
      localStorage.removeItem(UMFRAGE_SCHLUESSEL);
      const angabe = signal<UmfrageAngabe | null>({ link: LINK, zeile: true, runde: '2027-02-01' });
      TestBed.configureTestingModule({
        imports: [UmfrageZeileComponent],
        providers: [{ provide: FunktionenService, useValue: { umfrage: () => angabe } }],
      });
      const neu = TestBed.createComponent(UmfrageZeileComponent);
      document.body.append(neu.nativeElement);
      TestBed.inject(UmfrageService).aufgabeErledigt();
      neu.detectChanges();
      const ziel = (neu.nativeElement as HTMLElement).querySelector<HTMLElement>(auswahl)!;
      ziel.addEventListener('click', (e) => e.preventDefault());
      vorher.focus();
      ziel.focus();
      // Ohne Fensterfokus feuert headless kein focusin: selbst auslösen
      ziel.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: vorher }));
      ziel.click();
      expect(document.activeElement).withContext(auswahl).toBe(vorher);
      tick();
      vorher.remove();
      neu.nativeElement.remove();
      seite.remove();
    }
  }));
});

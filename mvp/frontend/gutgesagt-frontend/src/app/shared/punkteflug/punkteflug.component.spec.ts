import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

import { PunkteflugComponent } from './punkteflug.component';
import { PunkteflugMeldungService } from './punkteflug-meldung.service';
import { Levelstand } from './punkteflug';
import { FEIER_BEWEGUNG } from '../feier/feier-keim.component';
import { FunktionenService } from '../../services/funktionen.service';
import { FortschrittStandService } from '../../fortschritt/fortschritt-navigation';

describe('PunkteflugComponent: der Setzling (#564)', () => {
  let fixture: ComponentFixture<PunkteflugComponent>;
  let level$: BehaviorSubject<Levelstand | null>;
  let an: ReturnType<typeof signal<boolean>>;
  let meldung: PunkteflugMeldungService;

  function bauen(stand: Levelstand | null, schalter = true): void {
    level$ = new BehaviorSubject<Levelstand | null>(stand);
    an = signal(schalter);
    TestBed.configureTestingModule({
      imports: [PunkteflugComponent],
      providers: [
        provideRouter([]),
        // Ohne Bewegung: kein Flug, der Setzling steht sofort auf dem neuen Stand
        { provide: FEIER_BEWEGUNG, useValue: false },
        { provide: FunktionenService, useValue: { an: () => an } },
        { provide: FortschrittStandService, useValue: { level$ } },
      ],
    });
    fixture = TestBed.createComponent(PunkteflugComponent);
    meldung = TestBed.inject(PunkteflugMeldungService);
    fixture.detectChanges();
  }

  /** Effekt, Rendern und afterNextRender laufen je in einem Durchlauf */
  function ticken(): void {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      flush();
    }
  }

  const setzling = () => fixture.nativeElement.querySelector('[data-testid="setzling"]') as HTMLAnchorElement | null;
  const ansage = () => (fixture.nativeElement.querySelector('[data-testid="punkteflug-ansage"]') as HTMLElement).textContent!.trim();
  const levelup = () => fixture.nativeElement.querySelector('[data-testid="levelup"]') as HTMLElement | null;

  it('ohne Level vom Server (ohne Konto, Spielgefühl „Aus“) kein Setzling', () => {
    bauen(null);
    expect(setzling()).toBeNull();
  });

  it('ohne Schalter kein Setzling, auch mit Level', () => {
    bauen({ level: 2, punkte: 8, spanne: 30 }, false);
    expect(setzling()).toBeNull();
  });

  it('zeigt nur das Level; die Zahlen stehen im zugänglichen Namen, der Link führt zum Fortschritt', () => {
    bauen({ level: 2, punkte: 8, spanne: 30 });
    const a = setzling()!;
    expect(a.getAttribute('aria-label')).toBe(
      'Setzling, Level 2: 8 von 30 Punkten bis zum nächsten Level. Zum Fortschritt',
    );
    expect(a.getAttribute('href')).toBe('/fortschritt');
    expect(a.textContent).toContain('2');
    expect(a.textContent).not.toContain('8');
    // Eine Blüte im Beet für Level 2
    expect(a.querySelectorAll('.beet svg').length).toBe(1);
  });

  it('ohne Bewegung: Punkte kommen sofort an, mit Ansage', fakeAsync(() => {
    bauen({ level: 1, punkte: 10, spanne: 30 });
    meldung.melden({ punkte_dazu: 1, level_vorher: 1, level: 1, level_punkte: 11, level_spanne: 30 });
    ticken();
    expect(setzling()!.getAttribute('aria-label')).toContain('Level 1: 11 von 30');
    expect(ansage()).toBe('Plus 1 Punkt. Level 1: 11 von 30 Punkten.');
    expect(levelup()).toBeNull();
  }));

  it('Level-up: einmal „Level 2!“, Fokus auf Weiter, Escape schließt, Blüte im Beet', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden({ punkte_dazu: 15, level_vorher: 1, level: 2, level_punkte: 10, level_spanne: 50 });
    ticken();
    const dialog = fixture.nativeElement.querySelector('[data-testid="levelup"]') as HTMLElement;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.textContent).toContain('Level 2!');
    expect(dialog.textContent).toContain('Dein Setzling blüht.');
    expect(document.activeElement?.getAttribute('data-testid')).toBe('levelup-weiter');

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ticken();
    expect(fixture.nativeElement.querySelector('[data-testid="levelup"]')).toBeNull();
    expect(setzling()!.getAttribute('aria-label')).toContain('Level 2: 10 von 50');
    expect(setzling()!.querySelectorAll('.beet svg').length).toBe(1);

    // Dieselbe Antwort feiert nicht noch einmal: nichts dazu, Level gleich
    meldung.melden({ punkte_dazu: 0, level_vorher: 2, level: 2, level_punkte: 10, level_spanne: 50 });
    ticken();
    expect(fixture.nativeElement.querySelector('[data-testid="levelup"]')).toBeNull();
  }));

  it('ein neuer Stand vom Server ersetzt den gemeldeten und kann sinken', fakeAsync(() => {
    bauen({ level: 3, punkte: 5, spanne: 70 });
    level$.next({ level: 2, punkte: 40, spanne: 50 });
    fixture.detectChanges();
    expect(setzling()!.getAttribute('aria-label')).toContain('Level 2: 40 von 50');
    level$.next(null);
    fixture.detectChanges();
    expect(setzling()).toBeNull();
  }));
});

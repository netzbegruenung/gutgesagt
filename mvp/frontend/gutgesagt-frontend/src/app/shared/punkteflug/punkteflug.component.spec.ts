import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

import { DRAUSSEN_MS, LEVELUP_MS, NACH_HALTEN_MS, PunkteflugComponent } from './punkteflug.component';
import { PunkteflugMeldungService } from './punkteflug-meldung.service';
import { PunkteflugService } from './punkteflug.service';
import { BuehneService } from '../buehne/buehne.service';
import { Levelstand, PunkteflugAntwort } from './punkteflug';
import { FEIER_BEWEGUNG } from '../feier/feier-keim.component';
import { FunktionenService } from '../../services/funktionen.service';
import { FortschrittStandService } from '../../fortschritt/fortschritt-navigation';

describe('PunkteflugComponent: der Setzling (#564)', () => {
  let fixture: ComponentFixture<PunkteflugComponent>;
  let level$: BehaviorSubject<Levelstand | null>;
  let an: ReturnType<typeof signal<boolean>>;
  let meldung: PunkteflugMeldungService;

  function einrichten(stand: Levelstand | null, schalter = true): void {
    level$ = new BehaviorSubject<Levelstand | null>(stand);
    an = signal(schalter);
    TestBed.configureTestingModule({
      imports: [PunkteflugComponent],
      providers: [
        provideRouter([{ path: 'fortschritt', children: [] }]),
        // Ohne Bewegung: kein Flug, der Setzling steht sofort auf dem neuen Stand
        { provide: FEIER_BEWEGUNG, useValue: false },
        { provide: FunktionenService, useValue: { an: () => an } },
        { provide: FortschrittStandService, useValue: { level$ } },
      ],
    });
    meldung = TestBed.inject(PunkteflugMeldungService);
  }

  function erzeugen(ort: 'rand' | 'seite' = 'rand'): ComponentFixture<PunkteflugComponent> {
    const f = TestBed.createComponent(PunkteflugComponent);
    f.componentRef.setInput('ort', ort);
    f.detectChanges();
    return f;
  }

  function bauen(stand: Levelstand | null, schalter = true, ort: 'rand' | 'seite' = 'rand'): void {
    einrichten(stand, schalter);
    fixture = erzeugen(ort);
  }

  /** Effekte und Rendern, dann `ms` Zeit vergehen lassen */
  function schritt(ms = 0, f = fixture): void {
    f.detectChanges();
    tick(ms);
    f.detectChanges();
  }

  const setzling = (f = fixture) => f.nativeElement.querySelector('[data-testid="setzling"]') as HTMLElement | null;
  const draussen = (f = fixture) => (f.nativeElement as HTMLElement).classList.contains('draussen');
  const ansage = () => (fixture.nativeElement.querySelector('[data-testid="punkteflug-ansage"]') as HTMLElement).textContent!.trim();
  const levelup = () => fixture.nativeElement.querySelector('[data-testid="levelup"]') as HTMLElement | null;

  const plusEins: PunkteflugAntwort = { punkte_dazu: 1, level_vorher: 1, level: 1, level_punkte: 11, level_spanne: 30 };
  const aufLevel2: PunkteflugAntwort = { punkte_dazu: 15, level_vorher: 1, level: 2, level_punkte: 10, level_spanne: 50 };
  /** Bis er nach einem Level-up ohne Halten wieder drin ist */
  const BIS_DRIN = LEVELUP_MS + DRAUSSEN_MS;

  it('ohne Level vom Server (ohne Konto, Spielgefühl „Aus“) kein Setzling', () => {
    bauen(null);
    expect(setzling()).toBeNull();
  });

  it('ohne Schalter kein Setzling, auch mit Level', () => {
    bauen({ level: 2, punkte: 8, spanne: 30 }, false);
    expect(setzling()).toBeNull();
  });

  it('am Rand ist er ohne Punkte drin: nicht sichtbar, nicht bedienbar', () => {
    bauen({ level: 2, punkte: 8, spanne: 30 });
    expect(draussen()).toBeFalse();
    expect(setzling()!.hasAttribute('inert')).toBeTrue();
    expect(setzling()!.getAttribute('aria-hidden')).toBe('true');
  });

  it('Punkte ohne neues Level: er bleibt drin und sagt nichts an, der Stand zählt still mit', fakeAsync(() => {
    bauen({ level: 1, punkte: 10, spanne: 30 });
    meldung.melden(plusEins);
    schritt(DRAUSSEN_MS);
    expect(draussen()).toBeFalse();
    expect(ansage()).toBe('');
    expect(TestBed.inject(PunkteflugService).stand()).toEqual({ level: 1, punkte: 11, spanne: 30 });
    // Leiser: Punkte ohne Level-up nehmen niemandem die Bühne
    expect(TestBed.inject(BuehneService).sprechend().size).toBe(0);
  }));

  it('nach einem Level-Aufstieg fährt er herein, zeigt nur das Level, sagt an und fährt danach wieder hinaus', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt();
    expect(draussen()).toBeTrue();
    const a = setzling()!;
    expect(a.hasAttribute('inert')).toBeFalse();
    expect(a.getAttribute('aria-label')).toBe('Setzling, Level 1. Zum Fortschritt');
    expect(a.getAttribute('href')).toBe('/fortschritt');
    expect(a.querySelector('.leiste')).toBeNull();
    expect(ansage()).toBe('Level 2 erreicht, dein Setzling blüht.');

    schritt(BIS_DRIN - 100);
    expect(draussen()).toBeTrue();
    expect(setzling()!.getAttribute('aria-label')).toBe('Setzling, Level 2. Zum Fortschritt');
    expect(setzling()!.textContent).not.toContain('10');
    expect(setzling()!.querySelectorAll('.beet svg').length).toBe(1);
    schritt(100);
    expect(draussen()).toBeFalse();
  }));

  it('nimmt den Fokus nicht weg', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    const knopf = document.createElement('button');
    document.body.appendChild(knopf);
    knopf.focus();
    meldung.melden(aufLevel2);
    schritt();
    expect(document.activeElement).toBe(knopf);
    knopf.remove();
    flush();
  }));

  it('Hover hält ihn draußen; danach fährt er etwas früher hinaus', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt();
    setzling()!.dispatchEvent(new MouseEvent('mouseenter'));
    schritt(DRAUSSEN_MS * 2);
    expect(draussen()).toBeTrue();
    setzling()!.dispatchEvent(new MouseEvent('mouseleave'));
    schritt(NACH_HALTEN_MS);
    expect(draussen()).toBeFalse();
  }));

  it('Fokus hält ihn draußen, auch wenn die Maus geht; erst ohne Fokus fährt er hinaus', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt();
    const a = setzling()!;
    a.focus();
    a.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    a.dispatchEvent(new MouseEvent('mouseenter'));
    a.dispatchEvent(new MouseEvent('mouseleave'));
    schritt(DRAUSSEN_MS * 2);
    expect(draussen()).toBeTrue();
    a.blur();
    a.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    schritt(NACH_HALTEN_MS);
    expect(draussen()).toBeFalse();
  }));

  it('Antippen: er fährt sofort hinaus (auf Fortschritt steht er groß)', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt();
    setzling()!.dispatchEvent(new MouseEvent('mouseenter'));
    setzling()!.click();
    schritt();
    expect(draussen()).toBeFalse();
    flush();
  }));

  it('ein Punkt während des Level-ups: kein zweiter Flug, er landet auf dem neuen Stand', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt(500);
    meldung.melden({ punkte_dazu: 1, level_vorher: 2, level: 2, level_punkte: 11, level_spanne: 50 });
    schritt(BIS_DRIN - 600);
    expect(draussen()).toBeTrue();
    expect(TestBed.inject(PunkteflugService).stand()).toEqual({ level: 2, punkte: 11, spanne: 50 });
    schritt(100);
    expect(draussen()).toBeFalse();
  }));

  it('zwei Level-Aufstiege kurz hintereinander: ein Flug, das höhere Level, danach drin', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden(aufLevel2);
    schritt(500);
    meldung.melden({ punkte_dazu: 40, level_vorher: 2, level: 3, level_punkte: 0, level_spanne: 70 });
    schritt();
    expect(levelup()!.textContent).toContain('Level 3!');
    expect(ansage()).toBe('Level 3 erreicht, dein Setzling blüht.');
    schritt(BIS_DRIN);
    expect(draussen()).toBeFalse();
    expect(TestBed.inject(PunkteflugService).stand()).toEqual({ level: 3, punkte: 0, spanne: 70 });
  }));

  it('Level-up ohne Dialog: „Level 2!“ im Setzling, länger draußen, dann Blüte im Beet; nur einmal', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden({ punkte_dazu: 15, level_vorher: 1, level: 2, level_punkte: 10, level_spanne: 50 });
    schritt();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(levelup()!.textContent).toContain('Level 2!');
    expect(setzling()!.querySelector('.pflanze')!.classList).toContain('blueht');
    expect(ansage()).toBe('Level 2 erreicht, dein Setzling blüht.');

    schritt(LEVELUP_MS);
    expect(setzling()!.getAttribute('aria-label')).toBe('Setzling, Level 2. Zum Fortschritt');
    expect(setzling()!.querySelectorAll('.beet svg').length).toBe(1);
    expect(draussen()).toBeTrue();
    schritt(DRAUSSEN_MS);
    expect(draussen()).toBeFalse();
    expect(levelup()).toBeNull();

    // Dieselbe Antwort feiert nicht noch einmal: nichts dazu, Level gleich
    meldung.melden({ punkte_dazu: 0, level_vorher: 2, level: 2, level_punkte: 10, level_spanne: 50 });
    schritt();
    expect(levelup()).toBeNull();
    expect(draussen()).toBeFalse();
  }));

  it('auf der Seite Fortschritt dauerhaft, ohne Link; die Sterne gehen zu ihm, der Rand bleibt drin', fakeAsync(() => {
    einrichten({ level: 2, punkte: 8, spanne: 30 });
    const seite = erzeugen('seite');
    const rand = erzeugen('rand');
    const s = setzling(seite)!;
    expect(s.getAttribute('role')).toBe('img');
    expect(s.hasAttribute('href')).toBeFalse();
    expect(s.getAttribute('aria-label')).toBe('Setzling, Level 2.');
    expect(s.querySelector('.leiste')).toBeNull();
    expect(draussen(seite)).toBeTrue();

    meldung.melden({ punkte_dazu: 1, level_vorher: 2, level: 2, level_punkte: 9, level_spanne: 30 });
    schritt(0, seite);
    schritt(0, rand);
    expect(draussen(rand)).toBeFalse();
    expect(TestBed.inject(PunkteflugService).stand()).toEqual({ level: 2, punkte: 9, spanne: 30 });

    meldung.melden({ punkte_dazu: 25, level_vorher: 2, level: 3, level_punkte: 4, level_spanne: 70 });
    schritt(0, seite);
    schritt(0, rand);
    expect(draussen(rand)).toBeFalse();
    expect(seite.nativeElement.querySelector('[data-testid="levelup"]').textContent).toContain('Level 3!');
    rand.destroy();
    seite.destroy();
    discardPeriodicTasks();
    flush();
  }));

  it('ein neuer Stand vom Server ersetzt den gemeldeten und kann sinken', fakeAsync(() => {
    bauen({ level: 3, punkte: 5, spanne: 70 }, true, 'seite');
    level$.next({ level: 2, punkte: 40, spanne: 50 });
    fixture.detectChanges();
    expect(setzling()!.getAttribute('aria-label')).toBe('Setzling, Level 2.');
    level$.next(null);
    fixture.detectChanges();
    expect(setzling()).toBeNull();
  }));

  describe('mit Bewegung (Sterne fliegen)', () => {
    const aufstieg: PunkteflugAntwort = { punkte_dazu: 15, level_vorher: 1, level: 2, level_punkte: 10, level_spanne: 50 };
    const LANG = 400 + LEVELUP_MS + DRAUSSEN_MS + 100;

    function mitBewegung(stand: Levelstand): void {
      level$ = new BehaviorSubject<Levelstand | null>(stand);
      an = signal(true);
      // Die Sterne landen sofort (WAAPI im Test ohne Zeit)
      spyOn(Element.prototype, 'animate').and.callFake(() => ({ finished: Promise.resolve() }) as unknown as Animation);
      TestBed.configureTestingModule({
        imports: [PunkteflugComponent],
        providers: [
          provideRouter([{ path: 'fortschritt', children: [] }]),
          { provide: FEIER_BEWEGUNG, useValue: true },
          { provide: FunktionenService, useValue: { an: () => an } },
          { provide: FortschrittStandService, useValue: { level$ } },
        ],
      });
      meldung = TestBed.inject(PunkteflugMeldungService);
    }

    it('Level-up, dann gleich noch ein Punkt: danach blüht nichts mehr, der Punkt zählt still mit', fakeAsync(() => {
      mitBewegung({ level: 1, punkte: 25, spanne: 30 });
      fixture = erzeugen('rand');
      meldung.melden(aufstieg);
      schritt(400);
      expect(levelup()).not.toBeNull();
      meldung.melden({ punkte_dazu: 1, level_vorher: 2, level: 2, level_punkte: 11, level_spanne: 50 });
      schritt(LANG);
      expect(setzling()!.querySelector('.pflanze')!.classList).not.toContain('blueht');
      expect(setzling()!.getAttribute('aria-label')).toBe('Setzling, Level 2. Zum Fortschritt');
      expect(TestBed.inject(PunkteflugService).stand()).toEqual({ level: 2, punkte: 11, spanne: 50 });
      expect(ansage()).toBe('Level 2 erreicht, dein Setzling blüht.');
      expect(draussen()).toBeFalse();
    }));

    it('Fortschritt öffnet mitten im Flug: der Rand fliegt unsichtbar zu Ende, die Seite bleibt sauber', fakeAsync(() => {
      mitBewegung({ level: 1, punkte: 25, spanne: 30 });
      const rand = erzeugen('rand');
      meldung.melden(aufstieg);
      schritt(100, rand);
      expect(draussen(rand)).toBeTrue();

      const seite = erzeugen('seite');
      schritt(0, seite);
      schritt(0, rand);
      // Auf Fortschritt nie zusätzlich der am Rand
      expect(draussen(rand)).toBeFalse();
      schritt(LANG, rand);
      schritt(0, seite);
      const s = setzling(seite)!;
      expect(s.getAttribute('aria-label')).toBe('Setzling, Level 2.');
      expect(s.querySelector('.pflanze')!.classList).not.toContain('blueht');
      expect(seite.nativeElement.querySelector('[data-testid="levelup"]')).toBeNull();

      // Fortschritt verlassen: der am Rand bleibt drin
      seite.destroy();
      schritt(DRAUSSEN_MS, rand);
      expect(draussen(rand)).toBeFalse();
      rand.destroy();
      flush();
    }));
  });

  it('abgemeldet, während er draußen ist: weg, auch das Level-up', fakeAsync(() => {
    bauen({ level: 1, punkte: 25, spanne: 30 });
    meldung.melden({ punkte_dazu: 15, level_vorher: 1, level: 2, level_punkte: 10, level_spanne: 50 });
    schritt();
    expect(levelup()).not.toBeNull();
    level$.next(null);
    schritt(LEVELUP_MS + DRAUSSEN_MS);
    expect(setzling()).toBeNull();
    expect(draussen()).toBeFalse();
  }));
});

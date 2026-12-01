import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { FortschrittComponent } from './fortschritt.component';
import { FortschrittStandService } from './fortschritt-navigation';
import { SpielgefuehlComponent } from '../meine-beitraege/spielgefuehl.component';
import { MeilensteineComponent } from '../meine-beitraege/meilensteine.component';
import { PunkteComponent } from '../meine-beitraege/punkte.component';
import { RanglisteComponent } from '../meine-beitraege/rangliste.component';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { UsageTrackingService } from '../services/usage-tracking.service';

/** Platzhalter der Karten; ihre Inhalte prüfen ihre eigenen Specs. */
@Component({ selector: 'app-spielgefuehl', standalone: true, template: '' })
class SpielgefuehlAttrappe {
  @Input() modus = 'budget';
}
@Component({ selector: 'app-meilensteine', standalone: true, template: '' })
class MeilensteineAttrappe {}
@Component({ selector: 'app-punkte', standalone: true, template: '' })
class PunkteAttrappe {}
@Component({ selector: 'app-rangliste', standalone: true, template: '' })
class RanglisteAttrappe {}

/**
 * Seite „Fortschritt“ (Sebastian 01.12.): Spielgefühl aus oder offen → die Wahl als Einladung;
 * an → Reiter Rangliste · Punkte · Meilensteine, die Wahl in den Datenschutz-Einstellungen.
 */
describe('FortschrittComponent', () => {
  let fixture: ComponentFixture<FortschrittComponent>;
  let stand$: BehaviorSubject<any>;
  let neuerMeilenstein$: BehaviorSubject<boolean>;
  let punkte$: BehaviorSubject<number | null>;
  let gesehen: jasmine.Spy;
  let tabParam: string | null;
  let params$: BehaviorSubject<any>;

  function stand(stufe: string | null): any {
    return { stufe, mit_anzeigename: null, aktueller_wortlaut: { stufen: [], namenswahl: {} } };
  }

  async function erstellen(anfang: any = undefined, punkteAktiv = true): Promise<void> {
    stand$ = new BehaviorSubject<any>(anfang);
    params$ = new BehaviorSubject<any>(convertToParamMap(tabParam ? { tab: tabParam } : {}));
    neuerMeilenstein$ = new BehaviorSubject<boolean>(false);
    punkte$ = new BehaviorSubject<number | null>(null);
    gesehen = jasmine.createSpy('meilensteineGesehen').and.callFake(() => neuerMeilenstein$.next(false));
    TestBed.configureTestingModule({
      imports: [FortschrittComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params$ } },
        { provide: SpielgefuehlService, useValue: { stand$ } },
        { provide: UsageTrackingService, useValue: { punkteStatus: () => of({ aktiv: punkteAktiv, abzeichen_sichtbar: false }) } },
        {
          provide: FortschrittStandService,
          useValue: { neuerMeilenstein$, punkte$, aktualisieren: jasmine.createSpy('aktualisieren'), meilensteineGesehen: gesehen },
        },
      ],
    });
    TestBed.overrideComponent(FortschrittComponent, {
      remove: { imports: [SpielgefuehlComponent, MeilensteineComponent, PunkteComponent, RanglisteComponent] },
      add: { imports: [SpielgefuehlAttrappe, MeilensteineAttrappe, PunkteAttrappe, RanglisteAttrappe] },
    });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(FortschrittComponent);
    fixture.detectChanges();
  }

  beforeEach(() => (tabParam = null));

  function element(selektor: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selektor);
  }

  function tabs(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'));
  }

  function sichtbar(selektor: string): boolean {
    const el = element(selektor);
    return !!el && !el.closest('[hidden]');
  }

  function aktiv(): string {
    return tabs().find((t) => t.getAttribute('aria-selected') === 'true')!.textContent!.trim();
  }

  it('zeigt bis zum Stand nur die Karte, die ihn lädt', async () => {
    await erstellen(undefined);

    expect(element('app-spielgefuehl')).not.toBeNull();
    expect(tabs().length).toBe(0);
  });

  for (const stufe of [null, 'aus']) {
    it(`zeigt bei Spielgefühl ${stufe ?? 'offen'} die Wahl als Frage, ohne Reiter`, async () => {
      await erstellen(stand(stufe));

      const karte = fixture.debugElement.query((d) => d.componentInstance instanceof SpielgefuehlAttrappe)
        .componentInstance as SpielgefuehlAttrappe;
      expect(karte.modus).toBe('frage');
      expect(tabs().length).toBe(0);
      expect(element('app-punkte')).toBeNull();
    });
  }

  it('behält die Karte nach einer Wahl hier für diesen Besuch, die Reiter kommen darunter dazu', async () => {
    await erstellen(stand(null));

    stand$.next(stand('fuer_mich'));
    fixture.detectChanges();

    expect(element('app-spielgefuehl')).not.toBeNull();
    expect(tabs().length).toBe(3);
    expect(element('[data-testid="spielgefuehl-aendern"]')).toBeNull();
  });

  it('zeigt bei Stufe „Rangliste“ die Reiter Rangliste · Punkte · Meilensteine, Rangliste zuerst', async () => {
    await erstellen(stand('rangliste'));

    expect(element('app-spielgefuehl')).toBeNull();
    expect(tabs().map((t) => t.textContent!.trim())).toEqual(['Rangliste', 'Punkte', 'Meilensteine']);
    expect(aktiv()).toBe('Rangliste');
    expect(sichtbar('app-rangliste')).toBeTrue();
    // Erst beim Öffnen geladen: Meilensteine gelten sonst als gesehen
    expect(element('app-meilensteine')).toBeNull();
    const link = element('[data-testid="spielgefuehl-aendern"]') as HTMLAnchorElement;
    expect(link.textContent!.trim()).toBe('Spielgefühl ändern');
    expect(link.getAttribute('href')).toBe('/einwilligung#spielgefuehl');
  });

  it('nennt die Punktzahl im Kopf der Seite, auch 0; ohne Punkte keine Zeile', async () => {
    await erstellen(stand('fuer_mich'));
    expect(element('[data-testid="fortschritt-punkte"]')).toBeNull();

    punkte$.next(0);
    fixture.detectChanges();
    expect(element('[data-testid="fortschritt-punkte"]')?.textContent).toContain('Deine Punkte: 0');

    punkte$.next(128);
    fixture.detectChanges();
    expect(element('[data-testid="fortschritt-punkte"]')?.textContent).toContain('Deine Punkte: 128');
  });

  it('beginnt bei „Nur für mich“ mit Punkten; der Reiter Rangliste sagt, wie man mitspielt', async () => {
    await erstellen(stand('fuer_mich'));

    expect(aktiv()).toBe('Punkte');
    expect(sichtbar('app-punkte')).toBeTrue();
    tabs()[0].click();
    fixture.detectChanges();
    expect(element('app-rangliste')).toBeNull();
    expect(element('[data-testid="rangliste-hinweis"]')!.textContent).toContain('In der Saison-Rangliste mitspielen');
  });

  it('öffnet den Reiter aus der Adresse (?tab=meilensteine)', async () => {
    tabParam = 'meilensteine';
    await erstellen(stand('rangliste'));

    expect(aktiv()).toBe('Meilensteine');
    expect(sichtbar('app-meilensteine')).toBeTrue();
  });

  it('wechselt den Reiter, wenn die Adresse auf der Seite selbst wechselt (Snackbar „Ansehen“)', async () => {
    await erstellen(stand('rangliste'));

    params$.next(convertToParamMap({ tab: 'meilensteine' }));
    fixture.detectChanges();

    expect(aktiv()).toBe('Meilensteine');
  });

  it('verbindet Reiter und Bereiche, ein Tab-Stopp, Pfeiltasten', async () => {
    await erstellen(stand('rangliste'));

    for (const tab of tabs()) {
      const bereich = element(`#${tab.getAttribute('aria-controls')}`)!;
      expect(bereich.getAttribute('role')).toBe('tabpanel');
      expect(bereich.getAttribute('aria-labelledby')).toBe(tab.id);
    }
    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    tabs()[0].parentElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(aktiv()).toBe('Meilensteine');
    expect(document.activeElement).toBe(tabs()[2]);
  });

  describe('neuer Meilenstein (pulsiert)', () => {
    it('markiert den Reiter Meilensteine mit Punkt und „neu“, bis er offen war', async () => {
      await erstellen(stand('rangliste'));
      neuerMeilenstein$.next(true);
      fixture.detectChanges();

      const meilensteine = tabs()[2];
      expect(meilensteine.querySelector('[data-testid="meilensteine-neu"]')!.getAttribute('aria-hidden')).toBe('true');
      expect(meilensteine.getAttribute('aria-label')).toBe('Meilensteine, neu');
      expect(gesehen).not.toHaveBeenCalled();

      meilensteine.click();
      fixture.detectChanges();

      expect(gesehen).toHaveBeenCalled();
      expect(meilensteine.querySelector('[data-testid="meilensteine-neu"]')).toBeNull();
      expect(meilensteine.getAttribute('aria-label')).toBeNull();
    });

    it('gilt sofort als gesehen, wenn die Seite mit den Meilensteinen aufgeht', async () => {
      tabParam = 'meilensteine';
      await erstellen(stand('fuer_mich'));
      neuerMeilenstein$.next(true);
      fixture.detectChanges();

      expect(gesehen).toHaveBeenCalled();
    });
  });

  describe('ohne Schalter spielgefuehl_buehne (bisheriges Modell)', () => {
    it('zeigt die Reiter, solange die Punkte eingeschaltet sind; die Karten fragen selbst', async () => {
      await erstellen(null);

      expect(tabs().length).toBe(3);
      expect(sichtbar('app-rangliste')).toBeTrue();
      expect(element('[data-testid="spielgefuehl-aendern"]')).toBeNull();
    });

    it('zeigt ohne eingeschaltete Punkte keine leeren Reiter, sondern einen Satz', async () => {
      await erstellen(null, false);

      expect(tabs().length).toBe(0);
      expect(element('[data-testid="fortschritt-aus"]')!.textContent!.trim()).toBe(
        'Punkte, Meilensteine und Rangliste sind gerade nicht eingeschaltet.',
      );
    });
  });
});

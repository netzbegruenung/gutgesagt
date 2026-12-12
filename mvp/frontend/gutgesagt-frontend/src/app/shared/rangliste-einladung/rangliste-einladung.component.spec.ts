import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';

import { RanglisteEinladungComponent } from './rangliste-einladung.component';
import { RanglisteEinladung, RanglisteEinladungService } from './rangliste-einladung.service';

describe('RanglisteEinladungComponent: Karte mit Zahl, Leiste und zwei Knöpfen', () => {
  let fixture: ComponentFixture<RanglisteEinladungComponent>;
  const karte = signal<RanglisteEinladung | null>(null);
  const dienst = { karte, sichtbar: karte, oben: signal(false), schliessen: jasmine.createSpy('schliessen').and.callFake(() => karte.set(null)) };

  function bauen(einladung: RanglisteEinladung | null): HTMLElement {
    karte.set(einladung);
    TestBed.configureTestingModule({
      imports: [RanglisteEinladungComponent],
      providers: [provideRouter([]), { provide: RanglisteEinladungService, useValue: dienst }],
    });
    fixture = TestBed.createComponent(RanglisteEinladungComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const mit = (teil: Partial<RanglisteEinladung> = {}): RanglisteEinladung => ({
    zeigen: true,
    stufe: null,
    fortschritt: { teilnehmende: 7, ab: 6 },
    min_teilnehmende: 10,
    ...teil,
  });

  beforeEach(() => dienst.schliessen.calls.reset());

  it('ohne Karte steht nichts da, nur die leere Live-Region', () => {
    const el = bauen(null);
    expect(el.querySelector('[data-testid=rangliste-einladung]')).toBeNull();
    expect(el.querySelector('[aria-live=polite]')!.textContent!.trim()).toBe('');
  });

  it('die Live-Region sagt nur die kurze Statuszeile, die Karte steht daneben', () => {
    const el = bauen(mit());
    const ansage = el.querySelector('[aria-live=polite]')!;
    expect(ansage.textContent!.trim()).toBe('Saison-Rangliste: 7 von 10 machen schon mit.');
    expect(ansage.contains(el.querySelector('[data-testid=rangliste-einladung]'))).toBeFalse();
  });

  it('zeigt „N von 10 machen schon mit“ mit Leiste, die Zahl im Text', () => {
    const el = bauen(mit());
    expect(el.querySelector('[data-testid=einladung-zahl]')!.textContent).toContain('7 von 10 machen schon mit');
    const leiste = el.querySelector('[role=progressbar]')!;
    expect(leiste.getAttribute('aria-valuenow')).toBe('7');
    expect(leiste.getAttribute('aria-valuemax')).toBe('10');
    expect((el.querySelector('.einladung-fuellung') as HTMLElement).style.width).toBe('70%');
  });

  it('unter sechs ohne Zahl und ohne Leiste', () => {
    const el = bauen(mit({ fortschritt: { teilnehmende: null, ab: 6 } }));
    expect(el.querySelector('[data-testid=einladung-zahl]')).toBeNull();
    expect(el.querySelector('[role=progressbar]')).toBeNull();
    expect(el.querySelector('[data-testid=einladung-start]')!.textContent).toContain('Startet ab 10');
  });

  it('ohne Fortschritt (ab zehn) nur die Einladung', () => {
    const el = bauen(mit({ fortschritt: null }));
    expect(el.querySelector('[data-testid=einladung-zahl]')).toBeNull();
    expect(el.querySelector('[data-testid=einladung-start]')).toBeNull();
    expect(el.textContent).toContain('Mach mit, wenn du magst.');
  });

  it('zwei gleich gewichtete Knöpfe, keiner vorbelegt, keine Zustimmung in der Karte', () => {
    const el = bauen(mit());
    const wahl = el.querySelector('[data-testid=einladung-wahl]')!;
    const spaeter = el.querySelector('[data-testid=einladung-spaeter]')!;
    expect(wahl.textContent!.trim()).toBe('Zur Spielgefühl-Wahl');
    expect(spaeter.textContent!.trim()).toBe('Später');
    expect(wahl.className).toContain('mat-mdc-outlined-button');
    expect(spaeter.className).toContain('mat-mdc-outlined-button');
    expect(el.querySelector('input, mat-checkbox')).toBeNull();
  });

  it('ohne Wahl und bei „Aus“ führt sie zur Wahl auf „Fortschritt“', () => {
    for (const stufe of [null, 'aus']) {
      TestBed.resetTestingModule();
      const el = bauen(mit({ stufe }));
      expect(el.querySelector('[data-testid=einladung-wahl]')!.getAttribute('href')).toBe('/fortschritt#spielgefuehl-wahl');
    }
  });

  it('bei „Nur für mich“ in die Datenschutz-Einstellungen, wo die Wahl dann steht', () => {
    const el = bauen(mit({ stufe: 'fuer_mich' }));
    expect(el.querySelector('[data-testid=einladung-wahl]')!.getAttribute('href')).toBe('/einwilligung#spielgefuehl');
  });

  it('„Später“ schließt die Karte, Escape auch mit dem Fokus außerhalb', () => {
    const el = bauen(mit());
    (el.querySelector('[data-testid=einladung-spaeter]') as HTMLButtonElement).click();
    expect(dienst.schliessen).toHaveBeenCalledTimes(1);

    karte.set(mit());
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(dienst.schliessen).toHaveBeenCalledTimes(2);

    // Ohne Karte tut Escape nichts
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(dienst.schliessen).toHaveBeenCalledTimes(2);
  });

  it('stand der Fokus in der Karte, geht er nach „Später“ dorthin zurück, wo er vorher war', () => {
    const vorher = document.createElement('button');
    document.body.appendChild(vorher);
    const el = bauen(mit());
    document.body.appendChild(el);
    vorher.focus();
    (el.querySelector('[data-testid=einladung-spaeter]') as HTMLButtonElement).focus();

    (el.querySelector('[data-testid=einladung-spaeter]') as HTMLButtonElement).click();

    expect(document.activeElement).toBe(vorher);
    vorher.remove();
    el.remove();
  });
});

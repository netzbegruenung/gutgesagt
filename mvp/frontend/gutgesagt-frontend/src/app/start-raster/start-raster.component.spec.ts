import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { START_WARTEZEIT_MS } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { Anregung, AnregungenService } from '../services/anregungen.service';
import { FunktionenService } from '../services/funktionen.service';
import { UebergangService } from '../netz/uebergang';
import { KNIFFE } from '../shared/kniffe';
import { RasterDaten } from './raster';
import { ANREGUNGEN_ANZAHL, StartRasterComponent } from './start-raster.component';

@Component({
  standalone: true,
  imports: [StartRasterComponent],
  template: `<app-start-raster [daten]="daten()"><p id="einstieg">Einstieg</p></app-start-raster>`,
})
class HuelleComponent {
  readonly daten = signal<RasterDaten | undefined>(undefined);
}

const daten = (n: number): RasterDaten => ({
  beitraege: Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    result_type: 'commentary',
    text: `Text ${i}`,
    guete: i === 0 ? 9 : null,
    aussage: { text: `Aussage ${i}`, themen: [{ schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' }] },
  })),
  schonDa: [],
  schonGezeigt: [],
});
const ANREGUNGEN = [1, 2, 3].map((i) => ({ id: `n${i}`, title: `Anregung ${i}`, platform: 'TikTok', kniffe: [KNIFFE[i].wert] }) as Anregung);

describe('StartRasterComponent', () => {
  let fixture: ComponentFixture<HuelleComponent>;
  let el: HTMLElement;
  let liste: jasmine.Spy;

  function starten(d: RasterDaten | undefined, antwort$: Observable<Anregung[] | null> = of(ANREGUNGEN), an: boolean | null = true): void {
    liste = jasmine.createSpy('liste').and.returnValue(antwort$);
    TestBed.configureTestingModule({
      imports: [HuelleComponent],
      providers: [
        provideRouter([]),
        { provide: AnregungenService, useValue: { liste } },
        { provide: FunktionenService, useValue: { stand$: () => of(an) } },
      ],
    });
    fixture = TestBed.createComponent(HuelleComponent);
    el = fixture.nativeElement;
    setzen(d);
  }
  function setzen(d: RasterDaten | undefined): void {
    fixture.componentInstance.daten.set(d);
    fixture.detectChanges();
    fixture.detectChanges();
  }
  const kacheln = () => Array.from(el.querySelectorAll<HTMLElement>('.kachel'));
  const links = () => Array.from(el.querySelectorAll('.schluss a')).map((a) => a.getAttribute('href'));

  it('wartet auf die Seite und fragt bis dahin nichts ab', () => {
    starten(undefined);
    expect(liste).not.toHaveBeenCalled();
    expect(el.querySelector('#einstieg')).toBeNull();
    setzen(daten(12));
    expect(liste).toHaveBeenCalledOnceWith(null, ANREGUNGEN_ANZAHL);
    expect(kacheln().length).toBe(3);
  });

  it('voll: eine Überschrift, je Kachel genau ein Link, kein Knopf, kein Einstieg', () => {
    starten(daten(12));
    expect(el.querySelector('h2')?.textContent).toBe('Mehr zum Stöbern');
    for (const k of kacheln()) {
      expect(k.querySelectorAll('h3 a').length).toBe(1);
      expect(k.querySelectorAll('a').length).toBe(1);
    }
    expect(el.querySelector('button, .knopf')).toBeNull();
    expect(el.querySelector('#einstieg')).toBeNull();
    expect(links()).toEqual(['/search#suchen', '/anregungen']);
  });

  // Navigation v1.9.0 („Alles auf Karten“): keine Sprechblasen mehr, die Karte wie „Zuletzt ergänzt“
  it('die Antwort ist eine Karte: Aussage fett, „Antwort ansehen“ darunter, Pfeil, kein Daumen, und führt zum Beitrag', () => {
    starten(daten(12));
    const k = kacheln()[0];
    expect(k.querySelector('.kopf')).toBeNull();
    expect(k.textContent).not.toContain('Klima');
    expect(k.querySelector('h3')?.textContent).toBe('Aussage: „Aussage 0“');
    expect(k.querySelector('.klein')?.textContent).toBe('Antwort ansehen: Text 0');
    expect(k.querySelector('.nachricht, .blase, .reaktion')).toBeNull();
    expect(k.querySelector('a')?.getAttribute('href')).toBe('/beitrag/b0');
    expect(k.querySelector('.pfeil')?.getAttribute('aria-hidden')).toBe('true');
  });

  // „Karte leise, Seite voll“ (17.12.2026): nur der Name klein unter der Antwort, ohne Datum
  it('zeigt den Namen leise unter der Antwort, vorgelesen „Von …“, und ohne Namen nichts', () => {
    const d = daten(12);
    starten({ ...d, beitraege: d.beitraege.map((b, i) => (i === 0 ? { ...b, autor_name: 'Lena K.' } : b)) });
    const name = kacheln()[0].querySelector('[data-testid="kachel-name"]') as HTMLElement;
    expect(name.textContent).toBe('Von Lena K.');
    expect(name.querySelector('.visually-hidden')?.textContent).toBe('Von ');
    expect(getComputedStyle(name).fontSize).toBe('14px');
    expect(kacheln()[0].querySelector('time')).toBeNull();
    expect(kacheln()[1].querySelector('[data-testid="kachel-name"]')).toBeNull();
  });

  it('Tipp auf eine Antwort dreht sie um, mit allem, was die Kachel weiß; mit Zusatztaste nicht', () => {
    starten(daten(12));
    const start = spyOn(TestBed.inject(UebergangService), 'starten');
    const link = kacheln()[0].querySelector('a')!;
    link.addEventListener('click', (e) => e.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    expect(start).not.toHaveBeenCalled();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const [karte, von, element, drehung] = start.calls.mostRecent().args;
    expect(karte).toEqual(jasmine.objectContaining({ id: 'b0', typ: 'commentary', text: 'Text 0' }));
    expect(von).toBe('titel');
    expect(element).toBe(kacheln()[0]);
    expect(drehung).toEqual({ aussage: null });
  });

  it('auf dem Rückweg steht derselbe Stand sofort da, ohne Abruf, und die Kachel nimmt den Fokus', () => {
    starten(daten(12));
    const link = kacheln()[1].querySelector('a')!;
    link.addEventListener('click', (e) => e.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.destroy();
    liste.calls.reset();

    const uebergang = TestBed.inject(UebergangService);
    spyOnProperty(uebergang, 'rueckwegVon').and.returnValue('b1');
    spyOn(uebergang, 'rueckFokusNehmen').and.returnValues('titel', null);
    const stand = spyOn(uebergang, 'standZurueck');
    fixture = TestBed.createComponent(HuelleComponent);
    el = fixture.nativeElement;
    setzen(undefined);
    TestBed.tick();
    expect(kacheln().length).toBe(3);
    expect(liste).not.toHaveBeenCalled();
    expect(stand).toHaveBeenCalledOnceWith(kacheln()[1]);
    expect(document.activeElement).toBe(kacheln()[1].querySelector('a'));
  });

  it('ohne gemerkten Stand (zu lange her) holt die späte Kachel den Fokus nicht', () => {
    starten(undefined);
    const uebergang = TestBed.inject(UebergangService);
    spyOnProperty(uebergang, 'rueckwegVon').and.returnValue('b1');
    const fokus = spyOn(uebergang, 'rueckFokusNehmen').and.returnValue('titel');
    setzen(daten(12));
    TestBed.tick();
    expect(kacheln().length).toBe(3);
    expect(fokus).not.toHaveBeenCalled();
  });

  // Themen-Reihe darüber (Entwurf start-karten V1, 17.12.2026): drei Kacheln, Üben steht im Wegweiser
  it('Üben hat im Raster keinen Platz mehr, die dritte Kachel ist eine Anregung', () => {
    starten(daten(12));
    expect(el.querySelector('[data-testid="kachel-ueben"]')).toBeNull();
    expect(kacheln().map((k) => k.getAttribute('data-testid'))).toEqual(['kachel-antwort', 'kachel-antwort', 'kachel-anregung']);
  });

  for (const [fall, antwort$, an] of [
    ['Schalter aus', of(ANREGUNGEN), false],
    ['Server sagt aus', of(null), true],
    ['leer', of([]), true],
    ['Fehler', throwError(() => new Error('500')), true],
  ] as const) {
    it(`Anregungen ${fall}: Antworten füllen die Plätze, der Link fehlt`, () => {
      starten(daten(12), antwort$, an);
      expect(kacheln().length).toBe(3);
      expect(el.querySelector('[data-testid="kachel-anregung"]')).toBeNull();
      expect(links()).toEqual(['/search#suchen']);
      expect(liste).toHaveBeenCalledTimes(an ? 1 : 0);
    });
  }

  it('wartet nur kurz auf die Anregungen; spätere ändern nichts mehr', fakeAsync(() => {
    const spaet = new Subject<Anregung[]>();
    starten(daten(12), spaet);
    expect(kacheln().length).toBe(0);
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(kacheln().length).toBe(3);
    spaet.next(ANREGUNGEN);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="kachel-anregung"]')).toBeNull();
  }));

  it('eine Antwort ist zu dünn für ein Raster, dann steht nur der Einstieg; zwei sind genug', () => {
    starten(daten(1));
    expect(kacheln().length).toBe(0);
    expect(el.querySelector('#einstieg')).not.toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten(daten(2));
    expect(kacheln().length).toBe(3);
    expect(el.querySelectorAll('.zu-zweit').length).toBe(0);
    expect(el.querySelector('#einstieg')).toBeNull();
  });

  it('ohne Antworten: kein Raster, kein Abruf, nur der Einstieg', () => {
    starten(daten(0), NEVER);
    expect(liste).not.toHaveBeenCalled();
    expect(el.querySelector('section, .schluss')).toBeNull();
    expect(el.querySelector('#einstieg')).not.toBeNull();
  });
});

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import { FarbschemaService } from '../services/farbschema.service';
import { SCHWUNG_DAUER_MS as SCHWUNG_MS } from '../shared/components/siegel/siegel.component';
import { DAUMEN_MS, PUNKTE_WEG_MS, STOCKEN_MS, StartBlaseComponent, StartBlaseStand, TEXT_MS, WEITER_MS } from './start-blase.component';

const ENDE_MS = DAUMEN_MS + SCHWUNG_MS;

describe('StartBlaseComponent: das Logo in groß, Öffnung der einfachen Startseite', () => {
  let fixture: ComponentFixture<StartBlaseComponent>;
  let el: HTMLElement;

  function starten(angemeldet: boolean | undefined, wartet = false): void {
    fixture = TestBed.createComponent(StartBlaseComponent);
    fixture.componentRef.setInput('titel', 'Nie wieder sprachlos');
    fixture.componentRef.setInput('saetze', ['Gute Antworten.', 'Ein Projekt.']);
    fixture.componentRef.setInput('angemeldet', angemeldet);
    fixture.componentRef.setInput('wartet', wartet);
    fixture.detectChanges();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function nach(ms: number): void {
    tick(ms);
    fixture.detectChanges();
  }

  const winkel = () => Number(/rotate\(([\d.]+)deg\)/.exec(el.querySelector<SVGGElement>('.siegel-hand')!.style.transform)![1]);
  const punkte = () => el.querySelector('.punkte')!.className.replace('punkte', '').trim();
  const funken = () => el.querySelectorAll('.siegel-funke').length;
  const textDa = () => el.classList.contains('da');

  function erwarteEndbild(): void {
    expect([textDa(), winkel(), punkte(), funken()]).toEqual([true, 0, '', 0]);
    // Bliebe die Klasse, gäbe die Blase nach jedem Aus- und Einblenden noch einmal nach
    expect(el.querySelector('.federt')).toBeNull();
  }

  function erwarteSchwung(): void {
    expect([textDa(), winkel(), punkte(), funken()]).toEqual([true, 0, '', 7]);
    expect(el.querySelector('app-siegel')!.classList).toContain('springt');
    const ab = (s: string) => getComputedStyle(el.querySelector(s)!).animationDelay;
    expect(ab('.form.federt')).withContext('Blase und Funken im selben Moment').toBe(ab('.siegel-funke'));
  }

  function reduziert(an: boolean): void {
    const echt = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((q: string) =>
      q.includes('prefers-reduced-motion') ? ({ matches: an } as MediaQueryList) : echt(q),
    );
  }

  afterEach(() => fixture?.destroy());

  it('ohne Konto: Punkte laufen, stocken, gehen weg, dann der Text, dann schwingt der Daumen, einmal Funken', fakeAsync(() => {
    reduziert(false);
    starten(false);
    expect([textDa(), winkel(), punkte()]).toEqual([false, 90, 'laufen']);
    nach(STOCKEN_MS);
    expect(punkte()).toBe('stocken');
    nach(WEITER_MS - STOCKEN_MS);
    expect(punkte()).toBe('laufen');
    nach(PUNKTE_WEG_MS - WEITER_MS);
    expect([punkte(), textDa()]).toEqual(['', false]);
    nach(TEXT_MS - PUNKTE_WEG_MS);
    expect([textDa(), winkel()]).toEqual([true, 90]);
    nach(DAUMEN_MS - TEXT_MS);
    erwarteSchwung();
    nach(SCHWUNG_MS);
    erwarteEndbild();
  }));

  it('der Slogan steht von Anfang an als Text da und ist für Hilfstechnik nicht versteckt, die Zierde schon', fakeAsync(() => {
    reduziert(false);
    starten(false);
    const slogan = el.querySelector<HTMLElement>('.slogan')!;
    expect(slogan.textContent).toBe('Nie wieder sprachlos');
    expect(slogan.closest('[aria-hidden], [hidden]')).toBeNull();
    expect(getComputedStyle(slogan).visibility).toBe('visible');
    expect(el.querySelector('.saetze')?.textContent?.trim()).toBe('Gute Antworten. Ein Projekt.');
    for (const s of ['.punkte', 'app-siegel', '.flaeche']) {
      expect(el.querySelector(s)?.closest('[aria-hidden="true"]')).withContext(s).not.toBeNull();
    }
  }));

  it('nichts ändert die Größe: Die Blase ist von Anfang an so hoch wie am Ende', fakeAsync(() => {
    reduziert(false);
    starten(false);
    const vorher = el.getBoundingClientRect().height;
    expect(vorher).toBeGreaterThan(50);
    nach(ENDE_MS + 1000);
    expect(el.getBoundingClientRect().height).toBe(vorher);
  }));

  it('läuft einmal je App-Start, auch wenn jemand mittendrin weggeht', fakeAsync(() => {
    reduziert(false);
    starten(false);
    nach(STOCKEN_MS);
    // Ohne offene Timer: fakeAsync wirft sonst
    fixture.destroy();
    starten(false);
    erwarteEndbild();
  }));

  it('bei reduzierter Bewegung mit und ohne Konto gleich das Endbild', fakeAsync(() => {
    reduziert(true);
    for (const konto of [false, true]) {
      starten(konto);
      erwarteEndbild();
      nach(ENDE_MS);
      erwarteEndbild();
      fixture.destroy();
    }
  }));

  it('mit Konto: der Gruß steht sofort da, ohne Punkte; nur der Daumen schwingt, einmal Funken, nach 1,35 s Ruhe', fakeAsync(() => {
    reduziert(false);
    starten(true);
    expect([textDa(), punkte(), winkel(), funken()]).toEqual([true, '', 90, 0]);
    nach(0);
    erwarteSchwung();
    nach(SCHWUNG_MS);
    erwarteEndbild();
    // Zurück auf der Seite, auch abgemeldet
    for (const konto of [true, false]) {
      fixture.destroy();
      starten(konto);
      erwarteEndbild();
      nach(ENDE_MS);
      erwarteEndbild();
    }
  }));

  it('solange nichts feststeht oder die Seite die Blase noch verbirgt, läuft nichts; danach genau einmal', fakeAsync(() => {
    reduziert(false);
    const stand = TestBed.inject(StartBlaseStand);
    starten(undefined, true);
    nach(ENDE_MS);
    expect([el.querySelector('app-siegel'), textDa(), punkte(), stand.gelaufen]).toEqual([null, false, '', false]);
    fixture.componentRef.setInput('angemeldet', true);
    nach(0);
    nach(ENDE_MS);
    expect([winkel(), stand.gelaufen]).toEqual([90, false]);
    fixture.componentRef.setInput('wartet', false);
    nach(0);
    nach(0);
    erwarteSchwung();
    expect(stand.gelaufen).toBeTrue();
    // Ein zweites Umschalten beginnt nicht von vorn
    fixture.componentRef.setInput('wartet', true);
    nach(0);
    fixture.componentRef.setInput('wartet', false);
    nach(0);
    nach(SCHWUNG_MS);
    erwarteEndbild();
  }));

  it('meldet sich jemand mitten in der Ankunft an, steht gleich das Endbild da und nichts läuft weiter', fakeAsync(() => {
    reduziert(false);
    starten(false);
    nach(STOCKEN_MS);
    fixture.componentRef.setInput('angemeldet', true);
    fixture.detectChanges();
    fixture.detectChanges();
    expect([textDa(), winkel(), punkte()]).toEqual([true, 0, '']);
    nach(ENDE_MS);
    erwarteEndbild();
    expect(el.querySelector('.federt')).toBeNull();
  }));

  it('mitten im Drehen und danach: Abmelden auf der offenen Seite führt gleich zum Endbild, ohne Funken', fakeAsync(() => {
    reduziert(false);
    for (const ms of [SCHWUNG_MS / 4, ENDE_MS]) {
      TestBed.inject(StartBlaseStand).gelaufen = false;
      starten(true);
      nach(ms);
      for (const konto of [false, true]) {
        fixture.componentRef.setInput('angemeldet', konto);
        nach(0);
        erwarteEndbild();
        expect(el.querySelector('.federt')).toBeNull();
        nach(ENDE_MS);
        erwarteEndbild();
      }
      fixture.destroy();
    }
  }));

  it('nach dem Abmelden auf der offenen Seite bleibt das Endbild', fakeAsync(() => {
    reduziert(false);
    starten(true);
    fixture.componentRef.setInput('angemeldet', false);
    fixture.detectChanges();
    fixture.detectChanges();
    erwarteEndbild();
    nach(ENDE_MS);
    erwarteEndbild();
  }));

  it('die Fläche behält während der Ankunft ihre Farbe', fakeAsync(() => {
    reduziert(false);
    starten(false);
    const farben = new Set<string>();
    for (let ms = 0; ms <= ENDE_MS + 1000; ms += 100) {
      farben.add(getComputedStyle(el.querySelector('.flaeche')!).backgroundColor);
      nach(100);
    }
    expect([...farben]).toEqual(['rgb(0, 84, 55)']);
  }));

  it('weiße Schrift erreicht auf der Blase in beiden Modi 4,5:1', () => {
    for (const dunkel of [false, true]) {
      spyOn(TestBed.inject(FarbschemaService), 'dunkel').and.returnValue(dunkel);
      starten(true);
      const rgb = getComputedStyle(el.querySelector('.flaeche')!).backgroundColor.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)).withContext(`dunkel: ${dunkel}`).toBeGreaterThan(4.5);
      fixture.destroy();
      TestBed.resetTestingModule();
    }
  });
});

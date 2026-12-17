import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RundgangComponent, TIPP_SPERRE_MS, ZIEL_WARTEZEIT_MS } from './rundgang.component';
import { RundgangService, RundgangStand } from './rundgang.service';
import { Rundgang } from './rundgang-daten';
import { ERSATZ_NACH_MS } from './rundgang-logik';

/** Ein Rundgang über zwei Elemente, die der Test selbst auf die Seite legt. */
const PROBE: Rundgang = {
  id: 'antwort-finden',
  name: 'Rundgang Probe',
  titel: 'Probe',
  schritte: [
    { titel: 'Erster', symbol: 'info', text: 'Text eins', ziel: '#probe-eins' },
    { titel: 'Zweiter', symbol: 'info', text: { desktop: 'Text breit', mobil: 'Text schmal' }, ziel: '#probe-fehlt, #probe-zwei' },
    { titel: 'Dritter', symbol: 'info', text: 'Ohne Ziel', ziel: '#gibt-es-nicht' },
  ],
};

/** Ein Suchfeld wie app-search: OnPush, Wert über ngModel. */
@Component({
  selector: 'app-probe-suche',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div id="probe-feld" style="position:absolute;left:40px;top:300px;width:200px;height:40px">
    <input [(ngModel)]="suche" name="suche"></div>`,
})
class ProbeSucheComponent {
  suche = '';
}

/** Ein Schritt, der ein Beispiel in das Feld im Ziel schreibt. */
/** Ein Schritt, den man selbst tut: Knopf und Tippen in den Lichtkegel lösen ihn aus. */
const ZUM_TUN: Rundgang = {
  id: 'antwort-finden',
  name: 'Rundgang zum Tun',
  titel: 'zum Tun',
  schritte: [
    { titel: 'Suchen', symbol: 'search', text: 'Tipp auf Suchen.', ziel: '#probe-eins', tun: 'Suchen' },
    { titel: 'Danach', symbol: 'info', text: 'Text zwei', ziel: '#probe-zwei' },
  ],
};

const MIT_BEISPIEL: Rundgang = {
  id: 'antwort-finden',
  name: 'Rundgang mit Beispiel',
  titel: 'mit Beispiel',
  schritte: [{ titel: 'Eingeben', symbol: 'info', text: 'Mit Beispiel', ziel: '#probe-feld', vorbelegen: 'Ein Beispiel' }],
};

class FakeRundgangService {
  readonly aktiv = signal<RundgangStand | null>(null);
  weiter = jasmine.createSpy('weiter').and.callFake(() => {
    const s = this.aktiv();
    if (!s) return;
    this.aktiv.set(s.index < s.rundgang.schritte.length - 1 ? { ...s, index: s.index + 1 } : null);
  });
  zurueck = jasmine.createSpy('zurueck').and.callFake(() => {
    const s = this.aktiv();
    if (s && s.index > 0) this.aktiv.set({ ...s, index: s.index - 1 });
  });
  beenden = jasmine.createSpy('beenden').and.callFake(() => this.aktiv.set(null));
}

function matchMediaMit(treffer: Record<string, boolean>): void {
  const echt = window.matchMedia.bind(window);
  spyOn(window, 'matchMedia').and.callFake(
    (q: string) => (q in treffer ? ({ matches: treffer[q], media: q } as MediaQueryList) : echt(q)),
  );
}

describe('RundgangComponent', () => {
  let fixture: ComponentFixture<RundgangComponent>;
  let service: FakeRundgangService;
  let seite: HTMLElement;
  let ausloeser: HTMLButtonElement;

  function aufbauen(): void {
    TestBed.configureTestingModule({
      imports: [RundgangComponent],
      providers: [{ provide: RundgangService, useClass: FakeRundgangService }],
    });
    service = TestBed.inject(RundgangService) as unknown as FakeRundgangService;
    fixture = TestBed.createComponent(RundgangComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  beforeEach(() => {
    seite = document.createElement('div');
    seite.innerHTML = `
      <button id="ausloeser">Hilfe</button>
      <div id="probe-eins" style="position:absolute;left:40px;top:60px;width:200px;height:40px">eins</div>
      <div id="probe-zwei" style="position:absolute;left:300px;top:200px;width:120px;height:30px">zwei</div>
      <div id="probe-feld" style="position:absolute;left:40px;top:300px;width:200px;height:40px"><input></div>`;
    document.body.appendChild(seite);
    ausloeser = seite.querySelector('#ausloeser') as HTMLButtonElement;
  });

  afterEach(() => {
    seite.remove();
    fixture?.nativeElement.remove();
  });

  function starten(index = 0): void {
    service.aktiv.set({ rundgang: PROBE, index });
    fixture.detectChanges();
    tick();
  }

  const blase = () => fixture.nativeElement.querySelector('.blase') as HTMLElement | null;
  const kegel = () => fixture.nativeElement.querySelector('.kegel') as HTMLElement | null;
  const taste = (key: string, ziel: EventTarget = document.activeElement ?? document) =>
    ziel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  describe('Darstellung', () => {
    beforeEach(() => {
      matchMediaMit({ '(max-width: 599px)': false, '(max-width: 959px)': false, '(prefers-reduced-motion: reduce)': false });
      aufbauen();
    });

    it('zeigt nichts, solange kein Rundgang läuft', () => {
      expect(blase()).toBeNull();
    });

    it('hebt das Ziel mit dem Lichtkegel hervor und zeigt Titel, Text und Fortschritt', fakeAsync(() => {
      starten();
      expect(blase()?.querySelector('h3')?.textContent).toContain('Erster');
      expect(blase()?.textContent).toContain('Text eins');
      // Sichtbar kurz „1/3“, vorgelesen „Schritt 1 von 3“ (07.12.2026)
      expect(blase()?.querySelector('.stand')?.textContent?.trim()).toBe('1/3');
      expect(blase()?.querySelector('.stand')?.getAttribute('aria-hidden')).toBe('true');
      // Symbol des Schritts statt Wegweiser; der Daumen bleibt Siegel und Stimmen vorbehalten (16.11.)
      expect(blase()?.querySelector('.kopf .symbol mat-icon')?.textContent?.trim()).toBe('info');
      const r = (seite.querySelector('#probe-eins') as HTMLElement).getBoundingClientRect();
      const k = kegel()!.getBoundingClientRect();
      expect(k.left).toBeCloseTo(r.left - 8, 0);
      expect(k.width).toBeCloseTo(r.width + 16, 0);
      flush();
    }));

    it('ist ein modaler Dialog mit Namen und Beschreibung für Screenreader', fakeAsync(() => {
      starten();
      const b = blase()!;
      expect(b.getAttribute('role')).toBe('dialog');
      expect(b.getAttribute('aria-modal')).toBe('true');
      expect(b.getAttribute('aria-label')).toBe('Rundgang Probe');
      // Den Schritt sagt die Statuszeile in der Blase, auch als Beschreibung des Dialogs
      const status = b.querySelector('[role="status"]')!;
      expect(status.textContent).toContain('Schritt 1 von 3: Erster');
      expect(status.textContent).toContain('Text eins');
      expect(b.getAttribute('aria-describedby')).toBe(status.id);
      // Die Live-Region ausserhalb meldet nur das Ende
      expect(fixture.nativeElement.querySelector('[aria-live]').textContent.trim()).toBe('');
      flush();
    }));

    it('nimmt bei mehreren Selektoren das erste sichtbare Ziel und den Desktop-Text', fakeAsync(() => {
      starten(1);
      const r = (seite.querySelector('#probe-zwei') as HTMLElement).getBoundingClientRect();
      expect(kegel()!.getBoundingClientRect().top).toBeCloseTo(r.top - 8, 0);
      expect(blase()?.textContent).toContain('Text breit');
      flush();
    }));

    it('misst den Rahmen neu, wenn das Ziel wächst oder die Seite es verschiebt (Rundgang 2, V1)', async () => {
      const zweiBilder = () => new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig)));
      const haupt = document.createElement('main');
      haupt.id = 'hauptinhalt';
      haupt.style.height = '10px';
      seite.appendChild(haupt);
      service.aktiv.set({ rundgang: PROBE, index: 0 });
      fixture.detectChanges();
      await fixture.whenStable();
      await zweiBilder();
      expect(parseFloat(kegel()!.style.height)).toBeCloseTo(40 + 16, 0);

      // Das Feld wächst nach dem Einsetzen des Beispiels: ohne Scrollen, ohne neue Fenstergröße
      const ziel = seite.querySelector('#probe-eins') as HTMLElement;
      ziel.style.height = '100px';
      await zweiBilder();
      expect(parseFloat(kegel()!.style.height)).toBeCloseTo(100 + 16, 0);

      // Eine Karte darüber lädt nach (der Hauptinhalt wird höher) und schiebt das Ziel
      ziel.style.top = '160px';
      haupt.style.height = '400px';
      await zweiBilder();
      expect(parseFloat(kegel()!.style.top)).toBeCloseTo(ziel.getBoundingClientRect().top - 8, 0);
      service.beenden();
      fixture.detectChanges();
    });

    it('ohne Treffer: meldet dem Dienst den Ersatzschritt, statt auf das Ziel zu warten (Rundgang 2, V2)', fakeAsync(() => {
      const mitErsatz: Rundgang = {
        ...PROBE,
        schritte: [
          { titel: 'Treffer', symbol: 'info', text: 't', ziel: '#gibt-es-nicht', ohneTreffer: { titel: 'Keine', symbol: 'info', text: 'k', ziel: '#probe-zwei' } },
          { titel: 'Kopieren', symbol: 'info', text: 'c', ziel: '#gibt-es-nicht .knopf', nurMitTreffern: true },
        ],
      };
      const ohneTreffer = jasmine.createSpy('ohneTreffer');
      (service as unknown as { ohneTreffer: jasmine.Spy }).ohneTreffer = ohneTreffer;
      service.aktiv.set({ rundgang: mitErsatz, index: 0 });
      fixture.detectChanges();
      tick();
      expect(ohneTreffer).toHaveBeenCalledTimes(1);
      // Gezeigt wird nichts vom alten Schritt: Den Ersatz setzt der Dienst
      expect(blase()).toBeNull();
      flush();
    }));

    it('zeigt den Schritt ohne Lichtkegel, wenn das Ziel nicht erscheint', fakeAsync(() => {
      starten(2);
      expect(blase()).toBeNull();
      tick(ZIEL_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(blase()?.textContent).toContain('Ohne Ziel');
      expect(kegel()).toBeNull();
      expect(fixture.nativeElement.querySelector('.schleier')).not.toBeNull();
      flush(200); // sucht das fehlende Ziel noch eine Weile nach
    }));

    it('füllt ein leeres Eingabefeld im Ziel mit dem Beispiel, wie beim Tippen (#601)', fakeAsync(() => {
      const feld = seite.querySelector('#probe-feld input') as HTMLInputElement;
      const getippt = jasmine.createSpy('input');
      feld.addEventListener('input', getippt);
      service.aktiv.set({ rundgang: MIT_BEISPIEL, index: 0 });
      fixture.detectChanges();
      tick();
      expect(feld.value).toBe('Ein Beispiel');
      expect(getippt).toHaveBeenCalledTimes(1);
      flush();
    }));

    it('übergibt das Beispiel an ngModel eines OnPush-Suchfelds, auch direkt nach dem Laden', fakeAsync(() => {
      seite.querySelector('#probe-feld')!.remove();
      const suche = TestBed.createComponent(ProbeSucheComponent);
      document.body.appendChild(suche.nativeElement);
      // Rundgang startet, bevor das Feld seine erste Änderungserkennung hatte
      service.aktiv.set({ rundgang: MIT_BEISPIEL, index: 0 });
      fixture.detectChanges();
      suche.detectChanges();
      tick();
      suche.detectChanges();
      tick();
      const feld = suche.nativeElement.querySelector('input') as HTMLInputElement;
      expect(suche.componentInstance.suche).toBe('Ein Beispiel');
      expect(feld.value).toBe('Ein Beispiel');
      suche.nativeElement.remove();
      flush();
    }));

    it('lässt stehen, was schon im Eingabefeld steht', fakeAsync(() => {
      const feld = seite.querySelector('#probe-feld input') as HTMLInputElement;
      feld.value = 'Eigener Text';
      service.aktiv.set({ rundgang: MIT_BEISPIEL, index: 0 });
      fixture.detectChanges();
      tick();
      expect(feld.value).toBe('Eigener Text');
      flush();
    }));

    it('zeigt auf das Ziel mit einem Puls, je Schritt neu (zeigen statt erklären, 08.12.2026)', fakeAsync(() => {
      starten();
      const puls = fixture.nativeElement.querySelector('.puls') as HTMLElement;
      expect(puls).not.toBeNull();
      expect(puls.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(puls).animationName).toContain('puls');
      expect(puls.style.left).toBe(kegel()!.style.left);
      // Abgelaufen (nach drei Pulsen) läuft sie beim nächsten Schritt neu an (Review PR 944)
      puls.getAnimations().forEach((a) => a.finish());
      expect(puls.getAnimations().length).toBe(0);
      service.aktiv.set({ rundgang: PROBE, index: 1 });
      fixture.detectChanges();
      tick(ERSATZ_NACH_MS + 200);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.puls')).toBe(puls);
      expect(puls.getAnimations().length).toBeGreaterThan(0);
      expect(puls.style.left).toBe(kegel()!.style.left);
      flush();
    }));

    it('beschriftet einen Schritt zum Tun mit der Handlung und zeigt die Hand', fakeAsync(() => {
      service.aktiv.set({ rundgang: ZUM_TUN, index: 0 });
      fixture.detectChanges();
      tick();
      expect(blase()?.querySelector('.weiter')?.textContent?.trim()).toBe('Suchen');
      expect(fixture.nativeElement.querySelector('.hand')).not.toBeNull();
      service.aktiv.set({ rundgang: ZUM_TUN, index: 1 });
      fixture.detectChanges();
      tick();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.hand')).toBeNull();
      flush();
    }));

    it('lässt die Hand auf das Element tippen, das die Handlung auslöst (tunZiel)', fakeAsync(() => {
      const knopf = document.createElement('button');
      knopf.className = 'probe-knopf';
      knopf.style.cssText = 'position:absolute;left:150px;top:5px;width:40px;height:20px';
      const eins = seite.querySelector('#probe-eins') as HTMLElement;
      eins.appendChild(knopf);
      const schritt = { ...ZUM_TUN.schritte[0], tunZiel: '.probe-knopf' };
      service.aktiv.set({ rundgang: { ...ZUM_TUN, schritte: [schritt, ZUM_TUN.schritte[1]] }, index: 0 });
      fixture.detectChanges();
      tick();
      const r = knopf.getBoundingClientRect();
      const hand = fixture.nativeElement.querySelector('.hand') as HTMLElement;
      expect(parseFloat(hand.style.left)).toBeCloseTo(r.left + r.width / 2, 0);
      // Fingerspitze im unteren Drittel, die Beschriftung bleibt frei
      expect(parseFloat(hand.style.top)).toBeCloseTo(r.top + (r.height * 2) / 3, 0);
      flush();
    }));

    it('ein Tipp in den Lichtkegel tut den Schritt, daneben nicht', fakeAsync(() => {
      service.aktiv.set({ rundgang: ZUM_TUN, index: 0 });
      fixture.detectChanges();
      tick();
      const sperre = fixture.nativeElement.querySelector('.sperre') as HTMLElement;
      const r = (seite.querySelector('#probe-eins') as HTMLElement).getBoundingClientRect();
      sperre.dispatchEvent(new MouseEvent('click', { clientX: r.right + 200, clientY: r.bottom + 200, bubbles: true }));
      expect(service.weiter).not.toHaveBeenCalled();
      sperre.dispatchEvent(new MouseEvent('click', { clientX: r.left + 10, clientY: r.top + 10, bubbles: true }));
      expect(service.weiter).toHaveBeenCalledTimes(1);
      flush();
    }));

    it('ohne Handlung führt ein Tipp in den Lichtkegel nicht weiter', fakeAsync(() => {
      starten();
      const r = (seite.querySelector('#probe-eins') as HTMLElement).getBoundingClientRect();
      const sperre = fixture.nativeElement.querySelector('.sperre') as HTMLElement;
      sperre.dispatchEvent(new MouseEvent('click', { clientX: r.left + 10, clientY: r.top + 10, bubbles: true }));
      expect(service.weiter).not.toHaveBeenCalled();
      flush();
    }));

    it('schneidet den Rand des Lichtkegels am Fensterrand nicht ab (Ziel ganz oben, UX 08.12.2026)', fakeAsync(() => {
      const eins = seite.querySelector('#probe-eins') as HTMLElement;
      eins.style.position = 'fixed';
      eins.style.top = '2px';
      eins.style.left = '0px';
      starten();
      const k = kegel()!.getBoundingClientRect();
      // 4 px Rand um den Kegel bleiben im Bild
      expect(k.top).toBeGreaterThanOrEqual(4);
      expect(k.left).toBeGreaterThanOrEqual(4);
      expect(k.bottom).toBeGreaterThanOrEqual(eins.getBoundingClientRect().bottom);
      flush();
    }));

    it('beschriftet den letzten Schritt mit „Fertig“, den ersten ohne „Zurück“', fakeAsync(() => {
      starten();
      expect(blase()?.querySelector('.zurueck')).toBeNull();
      expect(blase()?.querySelector('.weiter')?.textContent?.trim()).toBe('Weiter');
      service.aktiv.set({ rundgang: PROBE, index: 2 });
      fixture.detectChanges();
      tick(ZIEL_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(blase()?.querySelector('.weiter')?.textContent?.trim()).toBe('Fertig');
      expect(blase()?.querySelector('.zurueck')).not.toBeNull();
      flush(200);
    }));
  });

  describe('Tastatur und Fokus', () => {
    beforeEach(() => {
      matchMediaMit({ '(max-width: 599px)': false, '(max-width: 959px)': false, '(prefers-reduced-motion: reduce)': false });
      aufbauen();
    });

    it('setzt den Fokus in die Sprechblase', fakeAsync(() => {
      ausloeser.focus();
      starten();
      expect(document.activeElement).toBe(blase());
      flush();
    }));

    it('fängt den Fokus in der Sprechblase (Fokusfalle mit Ankern davor und danach)', fakeAsync(() => {
      starten();
      const b = blase()!;
      const vor = b.previousElementSibling;
      const nach = b.nextElementSibling;
      expect(vor?.classList).toContain('cdk-focus-trap-anchor');
      expect(nach?.classList).toContain('cdk-focus-trap-anchor');
      // Der Anker hinter der Blase führt zurück auf den ersten Knopf darin
      (nach as HTMLElement).focus();
      expect(b.contains(document.activeElement)).toBeTrue();
      flush();
    }));

    it('blättert mit den Pfeiltasten', fakeAsync(() => {
      starten();
      taste('ArrowRight', blase()!);
      expect(service.weiter).toHaveBeenCalled();
      tick();
      fixture.detectChanges();
      taste('ArrowLeft', blase()!);
      expect(service.zurueck).toHaveBeenCalled();
      flush();
    }));

    it('beendet mit Escape und gibt den Fokus zurück', fakeAsync(() => {
      ausloeser.focus();
      starten();
      taste('Escape', blase()!);
      expect(service.beenden).toHaveBeenCalled();
      tick();
      fixture.detectChanges();
      expect(blase()).toBeNull();
      expect(document.activeElement).toBe(ausloeser);
      expect(fixture.nativeElement.querySelector('[aria-live]').textContent).toContain('Rundgang beendet');
      flush();
    }));

    it('fängt nach „Beenden“ kurz den zweiten Tipp eines Doppeltipps ab, der Fokus ist sofort zurück', fakeAsync(() => {
      ausloeser.focus();
      starten();
      const r = blase()!.querySelector('.beenden')!.getBoundingClientRect();
      const getroffen = () => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      (blase()!.querySelector('.beenden') as HTMLButtonElement).click();
      tick();
      fixture.detectChanges();
      expect(blase()).toBeNull();
      expect(document.activeElement).toBe(ausloeser);

      tick(TIPP_SPERRE_MS - 50);
      fixture.detectChanges();
      expect(getroffen()?.classList).toContain('sperre');
      tick(50);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.sperre')).toBeNull();
      flush();
    }));

    it('gibt den Fokus an „Mehr“, wenn der Ausgangspunkt weg ist (Start aus Hilfe oder Menü)', fakeAsync(() => {
      const navigation = document.createElement('app-hauptnavigation');
      const hilfe = document.createElement('button');
      hilfe.className = 'mehr-knopf';
      navigation.appendChild(hilfe);
      seite.appendChild(navigation);
      ausloeser.focus();
      starten();
      ausloeser.remove();
      taste('Escape', blase()!);
      tick();
      fixture.detectChanges();
      expect(document.activeElement).toBe(hilfe);
      flush();
    }));

    it('gibt den Fokus nach einem Rundgang von selbst (nichts hatte ihn) an den Seiteninhalt', fakeAsync(() => {
      const haupt = document.createElement('main');
      haupt.id = 'hauptinhalt';
      document.body.appendChild(haupt);
      try {
        (document.activeElement as HTMLElement | null)?.blur();
        starten();
        taste('Escape');
        fixture.detectChanges();
        tick();
        expect(document.activeElement).toBe(haupt);
        expect(haupt.getAttribute('tabindex')).toBe('-1');
      } finally {
        haupt.remove();
      }
      flush();
    }));

    it('vergisst den Ausgangspunkt, wenn schon beim Suchen des ersten Ziels beendet wird', fakeAsync(() => {
      ausloeser.focus();
      starten(2); // Ziel fehlt, der Schritt wartet noch
      service.aktiv.set(null);
      fixture.detectChanges();
      tick(ZIEL_WARTEZEIT_MS);
      const anderer = document.createElement('button');
      seite.appendChild(anderer);
      anderer.focus();
      starten();
      taste('Escape', blase()!);
      tick();
      fixture.detectChanges();
      expect(document.activeElement).toBe(anderer);
      flush(200);
    }));

    it('bricht mit „Beenden“ in jedem Schritt ab', fakeAsync(() => {
      starten(1);
      (blase()!.querySelector('.beenden') as HTMLButtonElement).click();
      tick();
      fixture.detectChanges();
      expect(service.beenden).toHaveBeenCalled();
      expect(blase()).toBeNull();
      flush();
    }));

    it('sperrt die Seite darunter', fakeAsync(() => {
      starten();
      const sperre = fixture.nativeElement.querySelector('.sperre') as HTMLElement;
      expect(getComputedStyle(sperre).position).toBe('fixed');
      const r = (seite.querySelector('#probe-eins') as HTMLElement).getBoundingClientRect();
      const oben = document.elementFromPoint(r.left + 5, r.top + 5);
      expect(seite.contains(oben)).toBeFalse();
      flush();
    }));

    it('setzt die Seite dahinter inert und gibt sie am Ende wieder frei (07.12.2026)', fakeAsync(() => {
      starten();
      expect(seite.inert).toBeTrue();
      expect(fixture.nativeElement.inert).toBeFalse();
      service.beenden();
      fixture.detectChanges();
      tick();
      expect(seite.inert).toBeFalse();
      flush();
    }));

    it('lässt den Fokus beim Weiterblättern auf „Weiter“ und sagt den Schritt in der Blase an', fakeAsync(() => {
      starten();
      const weiter = blase()!.querySelector('.weiter') as HTMLButtonElement;
      weiter.focus();
      weiter.click();
      fixture.detectChanges();
      tick();
      expect(document.activeElement).toBe(weiter);
      expect(blase()!.querySelector('[role="status"]')!.textContent).toContain('Schritt 2 von 3: Zweiter');
      expect(blase()!.querySelector('.stand')!.textContent!.trim()).toBe('2/3');
      flush();
    }));
  });

  describe('Ersatzziele', () => {
    beforeEach(() => {
      matchMediaMit({ '(max-width: 599px)': false, '(max-width: 959px)': false, '(prefers-reduced-motion: reduce)': false });
      aufbauen();
    });

    const MIT_ERSATZ: Rundgang = {
      ...PROBE,
      schritte: [{ titel: 'Ersatz', symbol: 'info', text: 't', ziel: ['#kommt-spaeter', '#probe-zwei'] }],
    };

    it('nimmt das Ersatzziel erst nach kurzer Wartezeit, das bessere sofort, wenn es nachlädt', fakeAsync(() => {
      service.aktiv.set({ rundgang: MIT_ERSATZ, index: 0 });
      fixture.detectChanges();
      tick(ERSATZ_NACH_MS - 200);
      expect(blase()).toBeNull();
      const spaet = document.createElement('div');
      spaet.id = 'kommt-spaeter';
      spaet.setAttribute('style', 'position:absolute;left:40px;top:400px;width:100px;height:30px');
      seite.appendChild(spaet);
      tick(200);
      fixture.detectChanges();
      const r = spaet.getBoundingClientRect();
      expect(kegel()!.getBoundingClientRect().top).toBeCloseTo(r.top - 8, 0);
      flush();
    }));

    it('zeigt ohne besseres Ziel auf den Ersatz, statt den Schritt auszulassen', fakeAsync(() => {
      service.aktiv.set({ rundgang: MIT_ERSATZ, index: 0 });
      fixture.detectChanges();
      tick(ERSATZ_NACH_MS + 200);
      fixture.detectChanges();
      const r = (seite.querySelector('#probe-zwei') as HTMLElement).getBoundingClientRect();
      expect(kegel()!.getBoundingClientRect().top).toBeCloseTo(r.top - 8, 0);
      expect(blase()!.querySelector('.stand')!.textContent!.trim()).toBe('1/1');
      flush();
    }));
  });

  describe('mobil', () => {
    beforeEach(() => {
      matchMediaMit({ '(max-width: 599px)': true, '(max-width: 959px)': true, '(prefers-reduced-motion: reduce)': false });
      aufbauen();
    });

    it('stellt die Sprechblase als Karte an den unteren Rand und nimmt den mobilen Text', fakeAsync(() => {
      starten(1);
      const b = blase()!;
      expect(fixture.nativeElement.classList).toContain('schmal');
      // Gemessen am Stil: Die Einblende-Animation verschiebt das Rechteck noch
      const stil = getComputedStyle(b);
      expect(stil.position).toBe('fixed');
      expect(stil.bottom).toBe('12px');
      expect(stil.left).toBe('12px');
      expect(stil.right).toBe('12px');
      expect(b.querySelector('.pfeil')).toBeNull();
      expect(b.textContent).toContain('Text schmal');
      flush();
    }));

    // Navigation 22.11.2026: „Mehr“ steht fest in der unteren Leiste, Scrollen hilft nicht
    it('stellt die Karte nach oben, wenn das Ziel fest am unteren Rand steht', fakeAsync(() => {
      const eins = seite.querySelector('#probe-eins') as HTMLElement;
      eins.style.position = 'fixed';
      eins.style.top = 'auto';
      eins.style.bottom = '0px';
      starten(0);
      const b = blase()!;
      expect(b.classList).toContain('blase--oben');
      expect(getComputedStyle(b).top).toBe('12px');
      // Der Kegel wird nicht von der Karte gekappt: Er reicht vom Polster über dem Ziel bis an den
      // Fensterrand, dessen 4-px-Rand bleibt im Bild (UX 08.12.2026)
      const r = eins.getBoundingClientRect();
      const k = kegel()!.getBoundingClientRect();
      expect(k.top).toBeCloseTo(r.top - 8, 0);
      expect(k.bottom).toBeCloseTo(document.documentElement.clientHeight - 4, 0);
      flush();
    }));

    it('schafft unten Platz, wenn das Ziel am Seitenende unter der Karte laege, und nimmt ihn danach zurueck', fakeAsync(() => {
      const haupt = document.createElement('main');
      haupt.id = 'hauptinhalt';
      haupt.innerHTML = `<div style="height:${window.innerHeight}px"></div><div id="probe-unten" style="height:40px">unten</div>`;
      document.body.appendChild(haupt);
      try {
        service.aktiv.set({
          rundgang: { ...PROBE, schritte: [{ titel: 'Unten', symbol: 'info', text: 'Am Ende', ziel: '#probe-unten' }, PROBE.schritte[0]] },
          index: 0,
        });
        fixture.detectChanges();
        tick();

        expect(parseFloat(haupt.style.paddingBottom)).toBeGreaterThan(0);
        const kartenOben = blase()!.getBoundingClientRect().top;
        expect(haupt.querySelector('#probe-unten')!.getBoundingClientRect().bottom).toBeLessThanOrEqual(kartenOben);

        service.weiter();
        fixture.detectChanges();
        tick();
        expect(haupt.style.paddingBottom).toBe('');
        flush();
      } finally {
        haupt.remove();
        window.scrollTo(0, 0);
      }
    }));
    // Befund Entwurf Wegweiser 17.12.2026: Das Ziel stand im Bild, sein Knopf aber unter der Karte. Schützt insBild
    // beim Schrittwechsel; ueberDieKarte fängt zusätzlich ab, wenn die Karte nach dem Messen noch wächst (nicht nachgestellt)
    it('schiebt ein Ziel, das schon im Bild steht, aber unter die Karte reicht, ganz darüber', fakeAsync(() => {
      const haupt = document.createElement('main');
      haupt.id = 'hauptinhalt';
      const hoch = window.innerHeight;
      haupt.innerHTML = `<div style="height:${hoch - 140}px"></div><div id="probe-ziel" style="height:120px">Ziel mit Knopf</div><div style="height:${hoch}px"></div>`;
      document.body.appendChild(haupt);
      try {
        // Das Ziel steht ganz im Bild, knapp über dem unteren Rand
        const vh = document.documentElement.clientHeight;
        window.scrollBy(0, haupt.querySelector('#probe-ziel')!.getBoundingClientRect().bottom - (vh - 10));
        const vorher = haupt.querySelector('#probe-ziel')!.getBoundingClientRect();
        expect([vorher.top >= 0, vorher.bottom <= vh]).toEqual([true, true]);
        service.aktiv.set({
          rundgang: { ...PROBE, schritte: [{ titel: 'Ziel', symbol: 'info', text: 'Hier', ziel: '#probe-ziel' }, PROBE.schritte[0]] },
          index: 0,
        });
        fixture.detectChanges();
        tick();
        const kartenOben = blase()!.getBoundingClientRect().top;
        const ziel = haupt.querySelector('#probe-ziel')!.getBoundingClientRect();
        expect(ziel.bottom).toBeLessThanOrEqual(kartenOben);
        expect(ziel.top).toBeGreaterThanOrEqual(72);
        flush();
      } finally {
        haupt.remove();
        window.scrollTo(0, 0);
      }
    }));
  });

  describe('weniger Bewegung', () => {
    beforeEach(() => {
      matchMediaMit({ '(max-width: 599px)': false, '(max-width: 959px)': false, '(prefers-reduced-motion: reduce)': true });
      aufbauen();
    });

    it('lässt Kegel und Sprechblase ohne Animation erscheinen', fakeAsync(() => {
      starten();
      expect(fixture.nativeElement.classList).toContain('ruhig');
      expect(getComputedStyle(kegel()!).transitionDuration).toBe('0s');
      expect(getComputedStyle(blase()!).animationName).toBe('none');
      flush();
    }));

    it('zeigt statt Puls und tippender Hand einen festen Ring und eine ruhende Hand', fakeAsync(() => {
      service.aktiv.set({ rundgang: ZUM_TUN, index: 0 });
      fixture.detectChanges();
      tick();
      const puls = fixture.nativeElement.querySelector('.puls') as HTMLElement;
      const hand = fixture.nativeElement.querySelector('.hand') as HTMLElement;
      expect(getComputedStyle(puls).animationName).toBe('none');
      // Fester Zustand: der Ring bleibt sichtbar
      expect(getComputedStyle(puls).boxShadow).not.toBe('none');
      expect(getComputedStyle(hand).animationName).toBe('none');
      flush();
    }));
  });
});

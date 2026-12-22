import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FundKarteComponent } from './fund-karte.component';
import { Thema } from '../../services/dtos/themenDtos';
import { FundArt, Stufe } from './stufen-bild';

@Component({
  standalone: true,
  imports: [FundKarteComponent],
  template: `
    <app-fund-karte [art]="art()" [stufe]="stufe()" [klein]="klein()" [themen]="themen()" [eingebettet]="eingebettet()" [kopf]="kopf()" [blass]="blass()">
      <p fundKopf class="meta">vor 2 Std.</p>
      <blockquote class="text">Ein Fund.</blockquote>
      <footer fundFuss>Knöpfe</footer>
    </app-fund-karte>
  `,
})
class GastgeberComponent {
  readonly art = signal<FundArt>('gold');
  readonly stufe = signal<Stufe>('fund');
  readonly klein = signal(false);
  readonly themen = signal<Thema[]>([]);
  readonly eingebettet = signal(false);
  readonly kopf = signal<string | null>(null);
  readonly blass = signal(false);
}

describe('FundKarteComponent (GLOSSARY.md „Fund-Karte“)', () => {
  let fixture: ComponentFixture<GastgeberComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const karte = (): HTMLElement => el().querySelector('app-fund-karte')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GastgeberComponent] });
    fixture = TestBed.createComponent(GastgeberComponent);
    fixture.detectChanges();
  });

  it('Goldnugget: Kopfzeile und Metazeile im Kopfband, rechts das Nugget mit drei Funken, stumm; der Fund darunter', () => {
    expect(karte().classList).toContain('art-gold');
    expect(el().querySelector('.band .wort')!.textContent).toBe('Gold gefunden');
    expect(el().querySelector('.band .texte .meta')!.textContent).toBe('vor 2 Std.');
    expect(el().querySelector('.koerper .text')!.textContent).toBe('Ein Fund.');
    const icon = el().querySelector('.band app-fund-icon svg')!;
    expect(icon.classList).toContain('icon-gold');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.querySelectorAll('.funke').length).toBe(3);
  });

  it('sagt Art und Stufe an: „Goldnugget. Stufe 1 von 3: Fund. …“', () => {
    expect(el().querySelector('article')!.getAttribute('aria-label')).toBe('Gold. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.');
    fixture.componentInstance.stufe.set('satz');
    fixture.detectChanges();
    expect(el().querySelector('article')!.getAttribute('aria-label')).toBe('Gold. Stufe 2 von 3: Satz. Als Nächstes: die Antwort.');
  });

  it('Themen stehen unter dem Fund, die Knöpfe darunter; ohne Themen keine Liste', () => {
    expect(el().querySelector('.themen')).toBeNull();
    fixture.componentInstance.themen.set([{ schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' }]);
    fixture.detectChanges();
    expect(Array.from(el().querySelector('.koerper')!.children).map((k) => k.tagName)).toEqual(['BLOCKQUOTE', 'UL', 'FOOTER']);
    expect(el().querySelector('.thema')!.textContent!.trim()).toBe('Klima');
    expect(el().querySelector('.thema img')!.getAttribute('alt')).toBe('');
  });

  it('sagt im Kopf, wer was gefunden hat, sonst neutral „Gold gefunden“', () => {
    fixture.componentInstance.kopf.set('Mira hat Gold gefunden');
    fixture.detectChanges();
    expect(el().querySelector('.band .wort')!.textContent).toBe('Mira hat Gold gefunden');
  });

  it('blass (verworfen): Band heller, Nugget ohne Funken und Lichtpunkte', () => {
    const band = () => getComputedStyle(el().querySelector('.band')!).backgroundImage;
    const vorher = band();
    fixture.componentInstance.blass.set(true);
    fixture.detectChanges();
    expect(karte().classList).toContain('fund-karte--blass');
    expect(band()).not.toBe(vorher);
    expect(el().querySelector('.funke')).toBeNull();
    const icon = el().querySelector('app-fund-icon')!;
    expect(getComputedStyle(icon, '::before').display).toBe('none');
    expect(getComputedStyle(icon).filter).toBe('none');
    expect(el().querySelector('.icon-gold')).toBeTruthy();
    // Auch kein Goldschein um das Blatt
    expect(getComputedStyle(karte()).filter).not.toContain('236, 180, 60');
  });

  it('klein: unten so viel Abstand, dass die eingerollte Ecke nichts überlappt', () => {
    fixture.componentInstance.klein.set(true);
    fixture.detectChanges();
    expect(getComputedStyle(el().querySelector('.koerper')!).paddingBottom).toBe('16px');
  });

  it('eingebettet: keine zweite Artikel-Rolle und keine doppelte Ansage', () => {
    const blatt = el().querySelector('article')!;
    expect(blatt.hasAttribute('role')).toBeFalse();
    fixture.componentInstance.eingebettet.set(true);
    fixture.detectChanges();
    expect(blatt.getAttribute('role')).toBe('presentation');
    expect(blatt.hasAttribute('aria-label')).toBeFalse();
  });

  it('braun setzt Klasse, Wort und Icon (vorbereitet für die Fundstück-Feature)', () => {
    fixture.componentInstance.art.set('braun');
    fixture.detectChanges();
    expect(karte().classList).toContain('art-braun');
    expect(karte().classList).not.toContain('art-gold');
    expect(el().querySelector('.band .wort')!.textContent).toBe('Mist gefunden');
    expect(el().querySelector('article')!.getAttribute('aria-label')).toMatch(/^Mist\. Stufe 1 von 3/);
    expect(el().querySelector('app-fund-icon svg')!.classList).toContain('icon-braun');
    expect(el().querySelector('app-fund-icon .icon-gold')).toBeNull();
  });

  describe('Gold mit Glanz, Funken und Goldrand', () => {
    afterEach(() => document.documentElement.removeAttribute('data-theme'));

    const rgb = (farbe: string): number[] => farbe.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    function luminanz([r, g, b]: number[]): number {
      const kanal = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
    }
    function kontrast(a: string, b: string): number {
      const [hell, dunkel] = [luminanz(rgb(a)), luminanz(rgb(b))].sort((x, y) => y - x);
      return (hell + 0.05) / (dunkel + 0.05);
    }
    /** Ein Token aufgeloest als Farbe, wie der Browser sie rechnet. */
    function farbe(token: string): string {
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      document.body.appendChild(probe);
      const wert = getComputedStyle(probe).color;
      probe.remove();
      return wert;
    }

    for (const [schema, rand] of [
      ['hell', 'rgb(176, 124, 18)'],
      ['dunkel', 'rgb(224, 164, 58)'],
    ] as const) {
      it(`${schema}: Band mit Glanzverlauf, Goldschein um den Zettel, Schrift und Linie lesbar`, () => {
        if (schema === 'dunkel') document.documentElement.setAttribute('data-theme', 'dark');
        fixture.detectChanges();
        expect(getComputedStyle(el().querySelector('.band')!).backgroundImage).toContain('linear-gradient');
        // Hell: Goldschein als drop-shadow am ganzen Blatt, folgt dem Riss (19.12.2026). Dunkel: nur der
        // leise Schein der Beitragskarte als box-shadow in Gold (22.12.2026)
        const huelle = getComputedStyle(el().querySelector('.fund-karte-huelle')!);
        if (schema === 'dunkel') {
          expect(getComputedStyle(karte()).filter).toBe('none');
          expect(huelle.boxShadow).toContain('0px 0px 16px');
        } else {
          expect(getComputedStyle(karte()).filter).toContain('drop-shadow');
          expect(huelle.boxShadow).toBe('none');
        }
        expect(getComputedStyle(el().querySelector('.fund-karte-huelle')!, '::after').content).not.toBe('none');

        const band = farbe('--fund-gold-flaeche');
        expect(kontrast(farbe('--fund-gold-kopf-text'), band)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(farbe('--fund-gold-kopf-leise'), band)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(farbe('--fund-gold-linie'), band)).toBeGreaterThanOrEqual(3);
        expect(kontrast(rand, farbe('--ebene-1-grund'))).toBeGreaterThanOrEqual(3);
      });
    }

    it('Nugget: Funken 1,4-fach mit Rand, zwei Lichtpunkte, das Icon bleibt an seinem Platz', () => {
      const icon = el().querySelector('app-fund-icon')!;
      const funke = getComputedStyle(icon.querySelector('.funke')!);
      expect(funke.scale).toBe('1.4');
      expect(funke.strokeWidth).toBe('1px');
      expect(getComputedStyle(icon, '::before').content).not.toBe('none');
      expect(getComputedStyle(icon, '::after').content).not.toBe('none');
      expect(getComputedStyle(icon).filter).toContain('drop-shadow');
      // Die Karte setzt das Icon absolut; der Bezug der Lichtpunkte darf das nicht schlagen
      expect(getComputedStyle(icon).position).toBe('absolute');
    });

    it('braun ohne Goldrand und ohne Lichtpunkte', () => {
      fixture.componentInstance.art.set('braun');
      fixture.detectChanges();
      expect(getComputedStyle(el().querySelector('.fund-karte-huelle')!).boxShadow).not.toContain('rgb(176, 124, 18)');
      expect(getComputedStyle(el().querySelector('app-fund-icon')!, '::before').content).toBe('none');
    });
  });

  it('kompakt ab Stufe 2: Klasse und kleineres Icon (70 statt 84 px), am Handy 56 px', () => {
    const icon = (): HTMLElement => el().querySelector('app-fund-icon')!;
    expect(icon().style.getPropertyValue('--fund-icon-breite')).toBe('84px');
    expect(icon().style.getPropertyValue('--fund-icon-handy')).toBe('56px');
    fixture.componentInstance.klein.set(true);
    fixture.detectChanges();
    expect(karte().classList).toContain('fund-karte--klein');
    expect(icon().style.getPropertyValue('--fund-icon-breite')).toBe('70px');
  });
});

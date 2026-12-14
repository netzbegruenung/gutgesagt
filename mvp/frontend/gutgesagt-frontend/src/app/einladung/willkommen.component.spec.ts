import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { WillkommenComponent } from './willkommen.component';
import { ohneEinwilligungsUmleitung } from '../services/art9-einwilligung.service';
import { ROUTES } from '../shared/constants/app.constants';
import { VERHALTENSREGELN } from '../shared/leitbild';
import { BuehneService } from '../shared/buehne/buehne.service';

describe('WillkommenComponent', () => {
  let fixture: ComponentFixture<WillkommenComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WillkommenComponent],
      providers: [provideNoopAnimations(), provideRouter([])],
    });
    fixture = TestBed.createComponent(WillkommenComponent);
    fixture.detectChanges();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('hat auf der Bühne das Wort: Neu-Punkt und seine Sprechblase schweigen daneben (Bühnenregel #1047)', () => {
    const buehne = TestBed.inject(BuehneService);
    expect(buehne.hatDasWort('willkommen')()).toBeTrue();
    expect(buehne.leise(() => true)()).toBeFalse();
    fixture.destroy();
    expect(buehne.leise(() => true)()).toBeTrue();
  });

  it('begrüßt mit dem Gewinn, ohne Druck und ohne Versprechen zum Beitragen', () => {
    expect(el().querySelector('h2')?.textContent?.trim()).toBe('Schön, dass du dabei bist');
    const text = el().textContent ?? '';
    expect(text).toContain('gute Antworten');
    expect(text).toContain('Was hat dich zuletzt sprachlos gemacht?');
    // Suchen geht auch ohne Einwilligung; Beitragen nicht
    expect(text).not.toMatch(/beitragen|schreiben|verfehlt/i);
  });

  it('hat genau einen Hauptknopf „Erste Antwort suchen“ zur Startseite mit Fokus ins Suchfeld', () => {
    const knoepfe = el().querySelectorAll('a[mat-raised-button], a[mat-stroked-button], button');
    expect(knoepfe.length).toBe(1);
    const knopf = el().querySelector<HTMLAnchorElement>('[data-testid="erster-spruch"]')!;
    expect(knopf.textContent?.trim()).toBe('Erste Antwort suchen');
    expect(knopf.getAttribute('href')).toBe('/search#suchen');
  });

  it('zeigt unter dem Knopf die vier Verhaltensregeln kurz, je eine Zeile mit Emoji (14.12.2026)', () => {
    const block = el().querySelector('[data-testid="verhaltensregeln"]')!;
    expect(block.querySelector('h3')?.textContent?.trim()).toBe('So gehen wir miteinander um');
    const zeilen = Array.from(block.querySelectorAll('li')).map((li) => li.textContent?.trim());
    expect(zeilen).toEqual(VERHALTENSREGELN.map((r) => `${r.emoji}${r.text}`));
    expect(zeilen[0]).toBe('💬Wir antworten auf Aussagen, nie auf Personen oder Gruppen.');
    expect(block.querySelector('li .anker')?.getAttribute('aria-hidden')).toBe('true');
    // Kein Bestätigungsklick: der Knopf zur Suche steht davor und bleibt der einzige
    const knopf = el().querySelector('[data-testid="erster-spruch"]')!;
    expect(knopf.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.querySelectorAll('button, input').length).toBe(0);
  });

  it('liegt nicht unter den Seiten ohne Umleitung: Die Einwilligung kommt vorher, wie bisher', () => {
    expect(ohneEinwilligungsUmleitung(ROUTES.WILLKOMMEN)).toBeFalse();
  });
});

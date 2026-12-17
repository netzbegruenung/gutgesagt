import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FundstueckLinkzeileComponent } from './fundstueck-linkzeile.component';

describe('FundstueckLinkzeileComponent', () => {
  let fixture: ComponentFixture<FundstueckLinkzeileComponent>;

  function zeigen(adresse: string, bild = false): HTMLAnchorElement {
    fixture = TestBed.createComponent(FundstueckLinkzeileComponent);
    fixture.componentRef.setInput('adresse', adresse);
    fixture.componentRef.setInput('bild', bild);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('a');
  }

  /** Der zugängliche Name: alles außer dem, was Screenreader auslassen. */
  function name(link: HTMLElement): string {
    const kopie = link.cloneNode(true) as HTMLElement;
    kopie.querySelectorAll('[aria-hidden=true]').forEach((teil) => teil.remove());
    return kopie.textContent!.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  }

  it('zeigt den Hostnamen statt der Adresse und nennt Screenreadern Plattform und neuen Tab', () => {
    const link = zeigen('https://www.instagram.com/p/AbC/?igsh=1');
    expect(link.getAttribute('href')).toBe('https://www.instagram.com/p/AbC/?igsh=1');
    expect(link.target).toBe('_blank');
    expect(link.querySelector('.linkzeile-host')!.textContent).toBe('instagram.com');
    expect(link.querySelector('.linkzeile-wort')!.textContent).toBe('Original ansehen');
    expect(name(link)).toBe('instagram.com, Original ansehen, Beitrag auf Instagram (öffnet einen neuen Tab)');
  });

  it('zeigt das Symbol der Plattform, die Weltkugel nur im Web', () => {
    const symbol = (adresse: string): string => zeigen(adresse).querySelector('.linkzeile-symbol')!.textContent!;
    expect(symbol('https://www.instagram.com/p/AbC/')).toBe('photo_camera');
    expect(symbol('https://norden.beispiel.invalid/@a/1')).toBe('forum');
    expect(symbol('https://zeitung.beispiel.invalid/a')).toBe('public');
  });

  it('nennt Mastodon sichtbar, wenn der Hostname es nicht verrät', () => {
    const instanz = zeigen('https://norden.beispiel.invalid/@a/1');
    expect(instanz.querySelector('.linkzeile-wort')!.textContent).toBe('Mastodon · Original ansehen');
    expect(name(instanz)).toBe('norden.beispiel.invalid, Mastodon · Original ansehen (öffnet einen neuen Tab)');
    expect(zeigen('https://mastodon.social/@a/1').querySelector('.linkzeile-wort')!.textContent).toBe('Original ansehen');
  });

  it('nennt bei unbekannten Seiten keine Plattform, bei einem Bild „Bild ansehen“', () => {
    expect(name(zeigen('https://zeitung.beispiel.invalid/a'))).toBe('zeitung.beispiel.invalid, Original ansehen (öffnet einen neuen Tab)');
    const bild = zeigen('https://bilder.beispiel.invalid/1.png', true);
    expect(name(bild)).toBe('bilder.beispiel.invalid, Bild ansehen (öffnet einen neuen Tab)');
    expect(bild.querySelector('.linkzeile-symbol')!.textContent).toBe('image');
  });

  it('lädt ein Bild nie, es bleibt ein Link (Jura 18.12.2026, A2)', () => {
    const link = zeigen('https://bilder.beispiel.invalid/1.png', true);
    expect(fixture.nativeElement.querySelector('img, picture, source, iframe, object, embed')).toBeNull();
    expect(link.getAttribute('href')).toBe('https://bilder.beispiel.invalid/1.png');
  });

  it('bleibt bei einer unlesbaren Adresse bedienbar, ohne sie zu zeigen', () => {
    expect(name(zeigen('keine adresse'))).toBe('Original ansehen (öffnet einen neuen Tab)');
  });

  it('ist mindestens 60 Pixel hoch und läuft bei sehr langen Hostnamen nicht über', () => {
    const link = zeigen(`https://${'sehr-lange-adresse-ohne-ende.'.repeat(5)}invalid/x`);
    fixture.nativeElement.style.width = '280px';
    expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(60);
    expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  });
});

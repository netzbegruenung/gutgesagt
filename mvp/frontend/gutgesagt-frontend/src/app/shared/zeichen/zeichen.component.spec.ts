import { TestBed } from '@angular/core/testing';

import { ZeichenComponent } from './zeichen.component';

describe('ZeichenComponent', () => {
  function zeigen(z: string): HTMLElement {
    const fixture = TestBed.createComponent(ZeichenComponent);
    fixture.componentRef.setInput('z', z);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('zeichnet eine Perle als Bild ohne eigenen Namen', () => {
    const el = zeigen('ueben');
    expect(el.querySelector('img')!.getAttribute('src')).toBe('perlen/ueben.svg');
    expect(el.querySelector('img')!.getAttribute('alt')).toBe('');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  it('kennt Typ-Zeichen, Lesezeichen und Daumen', () => {
    expect(zeigen('typ:post').querySelector('app-typ-icon svg')).not.toBeNull();
    expect(zeigen('lesezeichen').querySelector('app-lesezeichen svg')).not.toBeNull();
    expect(zeigen('daumen').querySelector('app-siegel')).not.toBeNull();
  });

  it('laesst stehen, wofuer es noch keine Zeichnung gibt', () => {
    expect(zeigen('🤝').textContent).toBe('🤝');
    expect(zeigen('typ:reference').textContent).toBe('typ:reference');
  });
});

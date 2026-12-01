import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { abschnitt } from '../testing/rechtstext';
import { DatenschutzComponent } from './datenschutz.component';
import { SUCH_RUECKMELDUNG_AUFBEWAHRUNG_TAGE, SUCH_RUECKMELDUNG_FREITEXT_MAX } from '../such-rueckmeldung/such-rueckmeldung.service';

/** Absatz „Rückmeldung zur Suche“ (Wortlaut Jura 30.11.) passt zu dem, was die App tut. */
describe('Datenschutzerklärung: Rückmeldung zur Suche', () => {
  let seite: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    seite = fixture.nativeElement as HTMLElement;
  });

  it('nennt Daten, Frist und Grenzen wie der Code, ohne Bedingung', () => {
    const text = abschnitt(seite, 'Rückmeldung zur Suche');

    expect(text).toContain('auch ohne Konto');
    expect(text).toContain(`höchstens ${SUCH_RUECKMELDUNG_FREITEXT_MAX} Zeichen`);
    expect(text).toContain(`nach ${SUCH_RUECKMELDUNG_AUFBEWAHRUNG_TAGE} Tagen`);
    expect(text).toContain('nach spätestens elf Minuten verworfen');
    expect(text).toContain('Artikel 6 Absatz 1 Buchstabe f DSGVO');
  });

  it('verlinkt die Protokolldateien auf ihren Abschnitt', () => {
    const link = seite.querySelector<HTMLAnchorElement>('[data-testid="dse-such-rueckmeldung"] a');
    expect(link?.getAttribute('href')).toBe('/datenschutz#protokolldateien');
    expect(seite.querySelector('#protokolldateien h2')?.textContent).toContain('Protokolldateien');
  });
});

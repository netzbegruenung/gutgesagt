import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, Input } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';
import type { Anregung } from '../services/anregungen.service';
import { ANREGUNGEN_TEXTE, AnregungenComponent } from './anregungen.component';
import { AnregungKachelComponent } from './anregung-kachel.component';

const URL = `${environment.baseUrl}/api/v1/anregungen`;

@Component({ selector: 'app-anregung-kachel', standalone: true, template: '{{ anregung.title }}' })
class KachelStub {
  @Input() anregung!: Anregung;
}

function anregung(id: string): Partial<Anregung> {
  return { id, title: `Titel ${id}`, kniffe: [], lernpunkte: [] };
}

describe('AnregungenComponent', () => {
  let fixture: ComponentFixture<AnregungenComponent>;
  let http: HttpTestingController;
  let schalter: boolean;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function filter(name: string): HTMLButtonElement {
    // Der Name steht hinter dem Motiv (mat-icon trägt den Ligatur-Namen als Text)
    return Array.from(element().querySelectorAll<HTMLButtonElement>('.filter-knopf')).find((k) =>
      (k.textContent ?? '').trim().endsWith(name),
    )!;
  }

  beforeEach(async () => {
    schalter = true;
    await TestBed.configureTestingModule({
      imports: [AnregungenComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: FunktionenService, useValue: { frisch: () => of(schalter) } },
      ],
    })
      .overrideComponent(AnregungenComponent, {
        remove: { imports: [AnregungKachelComponent] },
        add: { imports: [KachelStub] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(AnregungenComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lädt die neuesten Anregungen und zeigt sie als Raster', () => {
    fixture.detectChanges();
    http.expectOne((r) => r.url === URL && !r.params.has('kniff')).flush({ anregungen: [anregung('a'), anregung('b')] });
    fixture.detectChanges();

    expect(element().querySelectorAll('[data-testid="anregungen-liste"] li').length).toBe(2);
    // Die Überschrift steht im Kopf der Seite (RouteConfigService), nicht noch einmal hier
    expect(element().querySelector('h1')).toBeNull();
  });

  it('Einleitung: den Kniff mitnehmen, ohne „lernen“ (Review 09.12.2026)', () => {
    expect(ANREGUNGEN_TEXTE.einleitung).toContain('Nimm den Kniff mit');
    expect(ANREGUNGEN_TEXTE.einleitung).not.toMatch(/lern/i);
  });

  it('Schalter aus: fragt nichts und sagt es', () => {
    schalter = false;
    fixture.detectChanges();

    http.expectNone(URL);
    expect(element().querySelector('[data-testid="anregungen-aus"]')).not.toBeNull();
  });

  it('filtert nach Kniff, aria-pressed folgt', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ anregungen: [anregung('a')] });
    fixture.detectChanges();

    filter('Humor').click();
    fixture.detectChanges();
    http.expectOne((r) => r.url === URL && r.params.get('kniff') === 'humor').flush({ anregungen: [] });
    fixture.detectChanges();

    expect(filter('Humor').getAttribute('aria-pressed')).toBe('true');
    expect(filter(ANREGUNGEN_TEXTE.alle).getAttribute('aria-pressed')).toBe('false');
    expect(element().querySelector('[data-testid="anregungen-leer"]')?.textContent).toContain(ANREGUNGEN_TEXTE.leerMitKniff);
  });

  it('ohne Filter und ohne Posts: allgemeiner Satz', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ anregungen: [] });
    fixture.detectChanges();
    expect(element().querySelector('[data-testid="anregungen-leer"]')?.textContent?.trim()).toBe(ANREGUNGEN_TEXTE.leer);
  });

  it('Fehler: Satz und „Erneut versuchen“ lädt neu', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush('weg', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element().textContent).toContain(ANREGUNGEN_TEXTE.ladeFehler);
    Array.from(element().querySelectorAll('button'))
      .find((k) => k.textContent?.trim() === ANREGUNGEN_TEXTE.erneutVersuchen)!
      .click();
    http.expectOne(URL).flush({ anregungen: [anregung('a')] });
    fixture.detectChanges();
    expect(element().querySelectorAll('[data-testid="anregungen-liste"] li').length).toBe(1);
  });

  it('aktiv=false vom Server gilt als aus', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ anregungen: [], aktiv: false });
    fixture.detectChanges();

    expect(element().querySelector('[data-testid="anregungen-aus"]')).not.toBeNull();
  });
});

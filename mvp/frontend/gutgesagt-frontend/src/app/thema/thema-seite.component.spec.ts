import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SearchService } from '../services/search.service';
import { ThemaSeiteComponent } from './thema-seite.component';

describe('ThemaSeiteComponent', () => {
  const dienst = jasmine.createSpyObj<SearchService>('SearchService', ['aussagenDesThemas']);

  function zeigen() {
    TestBed.configureTestingModule({
      imports: [ThemaSeiteComponent],
      providers: [
        provideRouter([]),
        { provide: SearchService, useValue: dienst },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ schluessel: 'verkehr' })) } },
      ],
    });
    const fixture = TestBed.createComponent(ThemaSeiteComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('listet alle Aussagen des Themas und verlinkt auf die Aussageseite', () => {
    dienst.aussagenDesThemas.and.returnValue(of({ thema: {
      schluessel: 'verkehr', name: 'Verkehr', motiv: '', anzahl_aussagen: 2,
      aussagen: [
        { statement_id: 'a-1', text: 'Tempo 30 ist Schikane', antworten: 5 },
        { statement_id: 'a-2', text: 'Parkplätze sind wichtig', antworten: 1 },
      ],
    } }));
    const el = zeigen();
    expect(dienst.aussagenDesThemas).toHaveBeenCalledWith('verkehr');
    const karten = Array.from(el.querySelectorAll<HTMLAnchorElement>('.karte'));
    expect(karten.map((k) => k.getAttribute('href'))).toEqual(['/aussage/a-1', '/aussage/a-2']);
    expect(karten[0].textContent).toContain('5 Antworten');
    expect(karten[1].textContent).toContain('1 Antwort');
  });

  it('sagt es, wenn das Thema nicht ladbar ist', () => {
    dienst.aussagenDesThemas.and.returnValue(throwError(() => new Error('weg')));
    expect(zeigen().querySelector('[role="alert"]')).not.toBeNull();
  });
});

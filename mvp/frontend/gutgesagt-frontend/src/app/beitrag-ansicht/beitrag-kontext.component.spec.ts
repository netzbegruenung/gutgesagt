import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../environments/environment';
import { ANTWORT_AUF, BeitragKontextComponent } from './beitrag-kontext.component';
import { AussageKurz } from '../services/content.service';

describe('BeitragKontextComponent (#603)', () => {
  let fixture: ComponentFixture<BeitragKontextComponent>;

  const aussage: AussageKurz = { id: 'a-1', text: 'Wärmepumpen funktionieren nur im Neubau!' };

  async function zeigen(a: AussageKurz | null): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [BeitragKontextComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(BeitragKontextComponent);
    fixture.componentRef.setInput('aussage', a);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt ohne Aussage nichts', async () => {
    const element = await zeigen(null);
    expect(element.querySelector('.beitrag-kontext')).toBeNull();
  });

  it('verlinkt die Aussage auf die Suche nach ihrem Text', async () => {
    const element = await zeigen(aussage);
    expect(element.textContent).toContain(ANTWORT_AUF);
    const link = element.querySelector('a.aussage-link') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe(`„${aussage.text}“`);
    expect(getComputedStyle(link).textDecorationLine).withContext('als Link erkennbar').toBe('underline');
    const ziel = new URL(link.getAttribute('href')!, 'https://gutgesagt.example');
    expect(ziel.pathname).toBe('/result');
    expect(ziel.searchParams.get('searchQuery')).toBe(aussage.text);
  });

  it('zeigt die Themen der Aussage', async () => {
    const element = await zeigen({ ...aussage, themen: [{ schluessel: 'energie-heizen', name: 'Energie und Heizen' }] });
    TestBed.inject(HttpTestingController)
      .match(`${environment.baseUrl}/api/v1/statement/themen`)
      .forEach((r) => r.flush({ themen: [] }));
    fixture.detectChanges();

    const marken = Array.from(element.querySelectorAll('app-aussage-themen .thema-marke')).map((m) => m.textContent?.trim());
    expect(marken).toEqual(['Energie und Heizen']);
  });

  it('bietet ohne bekannte Themen (null oder aelterer Dienst) kein Zuordnen an', async () => {
    const element = await zeigen({ ...aussage, themen: null });
    expect(element.querySelector('app-aussage-themen')).toBeNull();
    fixture.componentRef.setInput('aussage', aussage);
    fixture.detectChanges();
    expect(element.querySelector('app-aussage-themen')).toBeNull();
  });

  it('behaelt geaenderte Themen, solange die Aussage dieselbe bleibt', async () => {
    await zeigen({ ...aussage, themen: [] });
    const vorher = fixture.componentInstance.mitThemen!;
    vorher.themen = [{ schluessel: 'wohnen', name: 'Wohnen' }];

    fixture.componentRef.setInput('aussage', { ...aussage, themen: [] });
    fixture.detectChanges();
    expect(fixture.componentInstance.mitThemen).toBe(vorher);

    fixture.componentRef.setInput('aussage', { id: 'a-2', text: 'Andere Aussage', themen: [] });
    fixture.detectChanges();
    expect(fixture.componentInstance.mitThemen).toEqual({ statement_id: 'a-2', themen: [] });
  });
});

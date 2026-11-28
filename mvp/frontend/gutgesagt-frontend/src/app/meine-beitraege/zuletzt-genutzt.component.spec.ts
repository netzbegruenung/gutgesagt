import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { ContentService } from '../services/content.service';
import { ZULETZT_GENUTZT_MERKER } from '../shared/geraetespeicher-schalter';
import { ZULETZT_GENUTZT_SCHLUESSEL } from '../shared/zuletzt-genutzt-merker';
import { ZuletztGenutztService } from '../shared/zuletzt-genutzt.service';
import { ZuletztGenutztComponent, tagText } from './zuletzt-genutzt.component';

describe('ZuletztGenutztComponent', () => {
  let fixture: ComponentFixture<ZuletztGenutztComponent>;
  let content: jasmine.SpyObj<ContentService>;

  async function zeigen(eintraege: { id: string; tag: string }[]): Promise<HTMLElement> {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify(eintraege));
    content = jasmine.createSpyObj('ContentService', ['beitragLaden']);
    content.beitragLaden.and.callFake((id: string) =>
      id === 'gesperrt'
        ? throwError(() => new HttpErrorResponse({ status: 404 }))
        : of({ id, title: `Titel ${id}`, text: 'Text' } as any),
    );
    await TestBed.configureTestingModule({
      imports: [ZuletztGenutztComponent],
      providers: [
        provideRouter([]),
        { provide: ContentService, useValue: content },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: true }) } },
        { provide: ZULETZT_GENUTZT_MERKER, useValue: true },
      ],
    }).compileComponents();
    TestBed.inject(ZuletztGenutztService).heute = () => new Date('2026-11-28T12:00:00');
    fixture = TestBed.createComponent(ZuletztGenutztComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL));

  it('zeigt die zuletzt genutzten Antworten mit Link und Tag, gesperrte nicht', async () => {
    const seite = await zeigen([
      { id: 'b-1', tag: '2026-11-28' },
      { id: 'gesperrt', tag: '2026-11-27' },
      { id: 'b-2', tag: '2026-11-20' },
    ]);

    const liste = seite.querySelector('[data-testid="zuletzt-genutzt"]')!;
    expect(liste.querySelector('h2')!.textContent).toContain('Zuletzt von dir genutzt');
    const zeilen = Array.from(liste.querySelectorAll('li')).map((li) => [
      li.querySelector('a')!.textContent!.trim(),
      li.querySelector('.zuletzt-wann')!.textContent!.trim(),
    ]);
    expect(zeilen).toEqual([
      ['Titel b-1', 'heute'],
      ['Titel b-2', 'am 20.11.'],
    ]);
    expect(liste.querySelector('a')!.getAttribute('href')).toBe('/beitrag/b-1');
  });

  it('wirft nach einer 404 den Eintrag aus dem Speicher, damit das nächste Öffnen nicht erneut fragt', async () => {
    await zeigen([
      { id: 'b-1', tag: '2026-11-28' },
      { id: 'gesperrt', tag: '2026-11-27' },
    ]);

    expect(JSON.parse(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)!)).toEqual([{ id: 'b-1', tag: '2026-11-28' }]);
  });

  it('behält einen Eintrag bei einem anderen Fehler (Störung), zeigt ihn diesmal aber nicht', async () => {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify([{ id: 'stoerung', tag: '2026-11-28' }]));
    content = jasmine.createSpyObj('ContentService', ['beitragLaden']);
    content.beitragLaden.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await TestBed.configureTestingModule({
      imports: [ZuletztGenutztComponent],
      providers: [
        provideRouter([]),
        { provide: ContentService, useValue: content },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: true }) } },
        { provide: ZULETZT_GENUTZT_MERKER, useValue: true },
      ],
    }).compileComponents();
    TestBed.inject(ZuletztGenutztService).heute = () => new Date('2026-11-28T12:00:00');
    fixture = TestBed.createComponent(ZuletztGenutztComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="zuletzt-genutzt"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)!)).toEqual([{ id: 'stoerung', tag: '2026-11-28' }]);
  });

  it('„Liste leeren“ leert Liste und Speicher', async () => {
    const seite = await zeigen([{ id: 'b-1', tag: '2026-11-28' }]);

    (seite.querySelector('.zuletzt-leeren') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(seite.querySelector('[data-testid="zuletzt-genutzt"]')).toBeNull();
    expect(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)).toBeNull();
    // Fokus bleibt an dieser Stelle, die Meldung sagt es an
    expect(document.activeElement).toBe(seite);
    expect(seite.querySelector('[aria-live="polite"]')!.textContent).toBe('Liste geleert.');
  });

  it('ohne Eintraege leer und ohne Anfrage', async () => {
    const seite = await zeigen([]);

    expect(seite.querySelector('[data-testid="zuletzt-genutzt"]')).toBeNull();
    expect(content.beitragLaden).not.toHaveBeenCalled();
  });

  it('nennt den Tag als heute, gestern oder Datum', () => {
    expect(tagText('2026-11-28', '2026-11-28')).toBe('heute');
    expect(tagText('2026-11-27', '2026-11-28')).toBe('gestern');
    expect(tagText('2026-11-05', '2026-11-28')).toBe('am 5.11.');
  });
});

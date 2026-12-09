import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import type { Anregung } from '../services/anregungen.service';
import { AnregungKachelComponent, machIchAuchText, sichererLink } from './anregung-kachel.component';

function anregung(felder: Partial<Anregung> = {}): Anregung {
  return {
    id: 'p1',
    title: 'Solardach in zwei Bildern',
    text: 'Vorher, nachher, ohne Worte',
    platform: 'Instagram',
    author: '@stadtwerke',
    url: 'https://www.instagram.com/p/abc/',
    kniffe: ['vorher_nachher'],
    lernpunkte: ['Zwei Bilder sagen mehr als ein Absatz', 'Der Ort steht im ersten Satz'],
    kopiervorlage: 'So sah [Hier dein Ort] vorher aus …',
    created: '2026-12-09T10:00:00Z',
    autor_name: 'Anna B.',
    ist_eigener_beitrag: false,
    ...felder,
  };
}

describe('AnregungKachelComponent', () => {
  let fixture: ComponentFixture<AnregungKachelComponent>;
  let nutzer: BehaviorSubject<UserInfo | null>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let usage: jasmine.SpyObj<UsageTrackingService>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function zeigen(daten: Anregung, angemeldet = false): void {
    nutzer.next({ isAuthenticated: angemeldet } as UserInfo);
    fixture = TestBed.createComponent(AnregungKachelComponent);
    fixture.componentInstance.anregung = daten;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    nutzer = new BehaviorSubject<UserInfo | null>({ isAuthenticated: false } as UserInfo);
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.callFake(() => nutzer.value);
    (auth as any).userInfo$ = nutzer;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    usage = jasmine.createSpyObj('UsageTrackingService', [
      'trackContentUsage',
      'gepostetAngeboten',
      'gepostetBekannt',
      'gepostetMelden',
      'dankeSagen',
    ]);
    usage.gepostetBekannt.and.returnValue(false);
    await TestBed.configureTestingModule({
      imports: [AnregungKachelComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: auth },
        { provide: MatDialog, useValue: dialog },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
        { provide: UsageTrackingService, useValue: usage },
        { provide: FunktionenService, useValue: { an: () => signal(false) } },
      ],
    }).compileComponents();
  });

  it('zeigt Titel, Plattform als Wort mit Symbol, Gepostet von, Kniff und Satz, ohne fremdes Bild', () => {
    zeigen(anregung());

    expect(element().querySelector('h3')?.textContent).toContain('Solardach in zwei Bildern');
    expect(element().querySelector('.plattform')?.textContent).toBe('Instagram');
    expect(element().querySelector('.quelle-symbol')?.textContent?.trim()).toBe('photo_camera');
    expect(element().querySelector('.gepostet-von')?.textContent).toContain('Gepostet von @stadtwerke');
    expect(element().querySelector('.kniff-marke')?.textContent).toContain('Vorher – nachher');
    expect(element().querySelector('img')).toBeNull();
    expect(element().querySelector('iframe')).toBeNull();
  });

  it('der Knopf öffnet das Original erst auf Klick, in neuem Tab ohne Referrer', () => {
    zeigen(anregung());
    const link = element().querySelector<HTMLAnchorElement>('a.original-knopf')!;

    expect(link.href).toBe('https://www.instagram.com/p/abc/');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toContain('Auf Instagram ansehen');
  });

  it('ohne http(s)-Link kein Knopf', () => {
    zeigen(anregung({ url: 'javascript:alert(1)' }));
    expect(element().querySelector('a.original-knopf')).toBeNull();
    expect(sichererLink(' https://bsky.app/x ')).toBe('https://bsky.app/x');
  });

  it('wer vorgeschlagen hat, sehen nur Angemeldete; nie „Gepostet von“ als Name', () => {
    zeigen(anregung());
    expect(element().querySelector('.vorgeschlagen')).toBeNull();

    zeigen(anregung(), true);
    expect(element().querySelector('.vorgeschlagen')?.textContent).toContain('Vorgeschlagen von Anna B.');
    expect(fixture.componentInstance.dankeVorname()).toBe('Anna');
  });

  it('ohne Anmeldung kein Danke-Name', () => {
    zeigen(anregung());
    expect(fixture.componentInstance.dankeVorname()).toBeNull();
  });

  it('klappt „Darum wirkt’s“ und Kopiervorlage auf, mit aria-expanded', () => {
    zeigen(anregung());
    const knopf = element().querySelector<HTMLButtonElement>('.lernen-knopf')!;
    const teil = element().querySelector<HTMLElement>('.lernteil')!;

    // Spielen statt Lernen (Review 09.12.2026): „lernen“ steht nirgends auf der Kachel
    expect(knopf.textContent).toContain('✨ Darum wirkt’s');
    expect(knopf.querySelector('.funkeln')?.getAttribute('aria-hidden')).toBe('true');
    expect(element().textContent).not.toMatch(/lern/i);

    expect(knopf.getAttribute('aria-expanded')).toBe('false');
    expect(teil.hidden).toBeTrue();
    knopf.click();
    fixture.detectChanges();

    expect(knopf.getAttribute('aria-expanded')).toBe('true');
    expect(teil.hidden).toBeFalse();
    expect(teil.querySelectorAll('.lernpunkte li').length).toBe(2);
    expect(teil.querySelector('.vorlage')?.textContent).toContain('[Hier dein Ort]');
  });

  it('„Mach ich auch“ heißt der Kopierknopf, Aufklappen zählt nichts', () => {
    zeigen(anregung());
    element().querySelector<HTMLButtonElement>('.lernen-knopf')!.click();
    fixture.detectChanges();

    expect(element().querySelector('.kopieren-knopf')?.textContent).toContain('Mach ich auch');
    expect(usage.trackContentUsage).not.toHaveBeenCalled();
  });

  it('kopiert die Vorlage, sonst „Darum wirkt’s“, sonst den Text', () => {
    expect(machIchAuchText(anregung())).toBe('So sah [Hier dein Ort] vorher aus …');
    expect(machIchAuchText(anregung({ kopiervorlage: null }))).toBe(
      '• Zwei Bilder sagen mehr als ein Absatz\n• Der Ort steht im ersten Satz',
    );
    expect(machIchAuchText(anregung({ kopiervorlage: null, lernpunkte: [] }))).toBe('Vorher, nachher, ohne Worte');
  });

  it('„Melden“ steht immer an der Kachel und öffnet den Meldedialog für den Post', () => {
    zeigen(anregung());
    element().querySelector<HTMLButtonElement>('.melden-knopf')!.click();

    expect(dialog.open).toHaveBeenCalled();
    expect(dialog.open.calls.mostRecent().args[1]?.data).toEqual({ contentId: 'p1', contentType: 'post' });
  });

  it('in der Vorschau kein Melden', () => {
    nutzer.next({ isAuthenticated: false } as UserInfo);
    fixture = TestBed.createComponent(AnregungKachelComponent);
    fixture.componentInstance.anregung = anregung();
    fixture.componentInstance.vorschau = true;
    fixture.detectChanges();

    fixture.componentInstance.melden();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('Altbestand ohne Kniff: neutrale Vorschau, „Worum es geht“', () => {
    zeigen(anregung({ kniffe: [], lernpunkte: [], kopiervorlage: null, author: null }));

    expect(element().querySelector('.kachel')?.getAttribute('data-kniff')).toBe('ohne');
    expect(element().querySelector('.gepostet-von')).toBeNull();
    expect(element().querySelector('.lernen-knopf')?.textContent).toContain('Worum es geht');
  });
});

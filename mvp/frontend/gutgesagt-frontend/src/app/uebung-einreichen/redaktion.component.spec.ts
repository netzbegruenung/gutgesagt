import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { istRedaktion } from '../auth/redaktion.guard';
import { REDAKTION_UEBUNGEN_URL } from '../services/uebung-einreichen.service';
import { RedaktionComponent } from './redaktion.component';
import { leereUebung } from './uebung-einreichen.component';

describe('RedaktionComponent', () => {
  let fixture: ComponentFixture<RedaktionComponent>;
  let http: HttpTestingController;
  const eintrag = (id: string, eigene: boolean) => ({ id, art: 'antworten', inhalt: leereUebung(), eigene, vorgezogen: false });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RedaktionComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(RedaktionComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(REDAKTION_UEBUNGEN_URL).flush({
      offen: [eintrag('fremd', false), eintrag('mein', true)],
      schlange: [],
      erschienen: [],
      gruende: { ton: 'Ton passt nicht' },
    });
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('bietet für die eigene Übung weder Freigeben noch Ablehnen an', () => {
    const karten = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="redaktion-offen"]');
    expect(karten[0].querySelectorAll('button').length).toBe(2);
    expect(karten[1].querySelectorAll('button').length).toBe(0);
  });

  it('lehnt mit dem gewählten Grund ab', () => {
    fixture.componentInstance.tun('fremd', 'ablehnung', 'ton');
    const anfrage = http.expectOne(`${REDAKTION_UEBUNGEN_URL}/fremd/ablehnung`);
    expect(anfrage.request.body).toEqual({ grund: 'ton' });
    anfrage.flush({ offen: [], schlange: [], erschienen: [], gruende: {} });
  });

  it('Grund: Auswahlfeld der App; „Ablehnen“ geht erst mit Grund', async () => {
    await fixture.whenStable();
    const karte = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="redaktion-offen"]')!;
    const auswahl = karte.querySelector('[role="combobox"]') as HTMLElement;
    const ablehnen = karte.querySelector('button[aria-label^="Ablehnen"]') as HTMLButtonElement;
    expect(auswahl.getAttribute('aria-label')).toContain('Grund für');
    expect(ablehnen.disabled).toBeTrue();
    auswahl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 } as KeyboardEventInit));
    fixture.detectChanges();
    expect(fixture.componentInstance.grund['fremd']).toBe('ton');
    expect(ablehnen.disabled).toBeFalse();
  });

  it('lässt nur Rolle Redaktion und Admins auf die Seite', () => {
    expect(istRedaktion({ isAuthenticated: true } as never)).toBeFalse();
    expect(istRedaktion({ isAuthenticated: true, isRedaktion: true } as never)).toBeTrue();
    expect(istRedaktion({ isAuthenticated: true, isAdmin: true } as never)).toBeTrue();
    expect(istRedaktion({ isAuthenticated: false, isAdmin: true } as never)).toBeFalse();
  });
});

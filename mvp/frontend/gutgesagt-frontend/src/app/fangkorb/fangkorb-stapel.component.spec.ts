import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { EMPTY, of, throwError } from 'rxjs';

import { FangkorbStapelComponent } from './fangkorb-stapel.component';
import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { standardFilter } from './fangkorb-filter';
import { STAPEL_TEXTE } from './fangkorb-stapel';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from '../services/logging.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { BuehneService } from '../shared/buehne/buehne.service';
import { CONSENT_HINWEIS } from '../shared/consent-hinweis';

function einwurf(overrides: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'e',
    content: 'Das Tempolimit bringt doch gar nichts.',
    url: 'https://beispiel.invalid/post/1',
    image_url: null,
    submitted_by: null,
    ist_eigener_einwurf: false,
    source_channel: 'web',
    status: 'open',
    created_at: '2026-12-13T10:00:00Z',
    drafts: [],
    links: [],
    ...overrides,
  };
}

describe('FangkorbStapelComponent', () => {
  let fixture: ComponentFixture<FangkorbStapelComponent>;
  let component: FangkorbStapelComponent;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let aktionen: jasmine.SpyObj<EinwurfAktionenService>;
  let nutzer: UserInfo;
  let router: Router;

  beforeEach(async () => {
    nutzer = { isAuthenticated: true, userId: 'u', userName: null, claims: null };
    einwurfService = jasmine.createSpyObj('EinwurfService', ['satzSpeichern', 'updateStatus']);
    einwurfService.satzSpeichern.and.returnValue(of({ raw_input_id: 'e', sentence: 'x', updated_at: null }));
    einwurfService.updateStatus.and.returnValue(of(einwurf()));
    aktionen = jasmine.createSpyObj('EinwurfAktionenService', ['ausfuehren']);
    aktionen.ausfuehren.and.returnValue(EMPTY);
    await TestBed.configureTestingModule({
      imports: [FangkorbStapelComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: EinwurfService, useValue: einwurfService },
        { provide: EinwurfAktionenService, useValue: aktionen },
        { provide: AuthService, useValue: { getUserInfo: () => nutzer, userInfo$: of(nutzer), getCurrentUserId: () => 'u' } },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn', 'error', 'debug']) },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  function erstellen(einwuerfe: Einwurf[]): void {
    fixture = TestBed.createComponent(FangkorbStapelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('einwuerfe', einwuerfe);
    fixture.componentRef.setInput('filter', standardFilter());
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;
  const knopf = (text: string): HTMLButtonElement =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim().startsWith(text))!;
  const klicken = (text: string): void => {
    knopf(text).click();
    fixture.detectChanges();
  };
  const tippen = (satz: string): void => {
    const feld = el().querySelector<HTMLTextAreaElement>('#stapel-satz')!;
    feld.value = satz;
    feld.dispatchEvent(new Event('input'));
  };
  const zitat = (): string => el().querySelector('.stapel-zitat')?.textContent?.trim() ?? '';

  function viele(n: number): Einwurf[] {
    return Array.from({ length: n }, (_, i) => einwurf({ id: `e${i}`, content: `Aussage ${i}`, created_at: new Date(Date.UTC(2026, 11, 13) - i * 3_600_000).toISOString() }));
  }

  it('zeigt eine Karte, den eigenen Einwurf zuerst, mit genau einem gefüllten Knopf', () => {
    erstellen([einwurf({ id: 'fremd', content: 'Fremd' }), einwurf({ id: 'eigen', content: 'Meins', ist_eigener_einwurf: true })]);
    expect(el().querySelectorAll('.stapel-zitat').length).toBe(1);
    expect(zitat()).toBe('Meins');
    expect(el().querySelector('.stapel-grund')!.textContent).toContain('Dein Einwurf');
    expect(el().querySelectorAll('.stapel-knopf').length).toBe(1);
    expect(knopf(STAPEL_TEXTE.satzSpeichern)).toBeTruthy();
    const original = el().querySelector<HTMLAnchorElement>('.stapel-original')!;
    expect(original.href).toBe('https://beispiel.invalid/post/1');
    expect(original.target).toBe('_blank');
  });

  it('nennt keine Gesamtzahl', () => {
    erstellen(viele(89));
    expect(el().textContent).not.toMatch(/\b89\b|\b88\b/);
  });

  it('speichert den Satz mit dem Formular-Wortlaut und meldet die Wirkung, dann die nächste Karte', () => {
    erstellen(viele(2));
    const geaendert = jasmine.createSpy('geaendert');
    component.geaendert.subscribe(geaendert);
    tippen('Tempolimit bringt nichts fürs Klima.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).toHaveBeenCalledWith('e0', 'Tempolimit bringt nichts fürs Klima.', CONSENT_HINWEIS);
    expect(el().querySelector('[role=status] .stapel-moment')!.textContent).toContain(STAPEL_TEXTE.gespeichert);
    expect(zitat()).toBe('Aussage 1');
    expect(geaendert).toHaveBeenCalled();
  });

  it('verlangt erst einen Satz', () => {
    erstellen(viele(1));
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
    expect(el().querySelector('[role=alert]')!.textContent).toContain(STAPEL_TEXTE.satzFehlt);
    expect(el().querySelector('#stapel-satz')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('holt ohne Einwilligung den Hinweis, statt zu speichern', () => {
    erstellen(viele(1));
    const zustand = TestBed.inject(Art9EinwilligungZustand);
    zustand.setzen('fehlt');
    spyOn(zustand, 'hinweisZeigen');
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
    expect(zustand.hinweisZeigen).toHaveBeenCalled();
  });

  it('zeigt einen Fehler, wenn das Speichern scheitert, und bleibt auf der Karte', () => {
    einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 500 })));
    erstellen(viele(2));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(zitat()).toBe('Aussage 0');
    expect(el().querySelector('[role=alert]')!.textContent).toContain(STAPEL_TEXTE.speichernFehler);
  });

  it('fragt nach drei erledigten Karten einmal „Genug für heute?“', () => {
    erstellen(viele(5));
    for (let i = 0; i < 3; i++) {
      tippen(`Satz ${i}.`);
      klicken(STAPEL_TEXTE.satzSpeichern);
    }
    expect(el().querySelector('h2')!.textContent).toContain(STAPEL_TEXTE.genugTitel);
    expect(el().querySelector('.stapel-zitat')).toBeNull();
    expect(document.activeElement).toBe(el().querySelector('h2'));
    klicken(STAPEL_TEXTE.genugWeiter);
    expect(zitat()).toBe('Aussage 3');
    tippen('Satz 3.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(el().querySelector('h2')).toBeNull();
  });

  it('„Fertig“ führt zur Startseite', () => {
    erstellen(viele(4));
    for (let i = 0; i < 3; i++) {
      tippen(`Satz ${i}.`);
      klicken(STAPEL_TEXTE.satzSpeichern);
    }
    klicken(STAPEL_TEXTE.genugFertig);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('überspringt eine Karte und bietet am Ende „von vorn“ an', () => {
    erstellen(viele(2));
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Aussage 1');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(el().textContent).toContain(STAPEL_TEXTE.alleGesehen);
    klicken(STAPEL_TEXTE.vonVorn);
    expect(zitat()).toBe('Aussage 0');
  });

  it('verwirft den eigenen Einwurf bei „Passt nicht“', () => {
    erstellen([einwurf({ id: 'eigen', ist_eigener_einwurf: true }), einwurf({ id: 'fremd', content: 'Fremd' })]);
    klicken(STAPEL_TEXTE.passtNicht);
    expect(einwurfService.updateStatus).toHaveBeenCalledWith('eigen', 'discarded');
    expect(el().querySelector('.stapel-moment')!.textContent).toContain(STAPEL_TEXTE.verworfen);
    expect(zitat()).toBe('Fremd');
  });

  it('legt einen fremden Einwurf bei „Passt nicht“ nur weg, ohne zu verwerfen', () => {
    erstellen([einwurf({ id: 'fremd' }), einwurf({ id: 'fremd2', content: 'Noch einer' })]);
    klicken(STAPEL_TEXTE.passtNicht);
    expect(einwurfService.updateStatus).not.toHaveBeenCalled();
    expect(el().querySelector('.stapel-moment')!.textContent).toContain(STAPEL_TEXTE.weggelegt);
    expect(zitat()).toBe('Noch einer');
  });

  it('bietet bei einem Satz „Ausformulieren“ an und führt in die Destillier-Ansicht', () => {
    erstellen([einwurf({ id: 'satz', status: 'in_progress', drafts: [{ id: 's', user_id: null, sentence: 'Tempo 130 spart Sprit.', updated_at: '' }] })]);
    expect(el().querySelector('.stapel-satz')!.textContent).toContain('Tempo 130 spart Sprit.');
    expect(el().querySelector('#stapel-satz')).toBeNull();
    klicken(STAPEL_TEXTE.ausformulieren);
    expect(aktionen.ausfuehren).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'satz' }), 'ausformulieren');
  });

  it('zeigt ohne Einwürfe den Anstoß zum Einwerfen', () => {
    erstellen([]);
    const einwerfen = jasmine.createSpy('einwerfen');
    component.einwerfen.subscribe(einwerfen);
    expect(el().querySelector('.stapel-leer')).toBeTruthy();
    el().querySelector<HTMLButtonElement>('.stapel-leer .stapel-knopf')!.click();
    expect(einwerfen).toHaveBeenCalled();
  });

  it('hat auf der Bühne den Rang „tun“: „Seit deinem letzten Besuch“ entfällt daneben', () => {
    erstellen(viele(1));
    const buehne = TestBed.inject(BuehneService);
    expect(buehne.frei('seit-letztem-besuch-meldung-1', 'eigenes')).toBeFalse();
    fixture.destroy();
    expect(buehne.frei('seit-letztem-besuch-meldung-1', 'eigenes')).toBeTrue();
  });

  it('meldet „Alle ansehen“', () => {
    erstellen(viele(1));
    const alle = jasmine.createSpy('alle');
    component.alleAnsehen.subscribe(alle);
    klicken(STAPEL_TEXTE.alleAnsehen);
    expect(alle).toHaveBeenCalled();
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HOME_HINWEIS_MERKER } from '../shared/geraetespeicher-schalter';
import { installierenEreignis } from '../testing/installieren-ereignis';
import { AlsAppHinweisComponent } from './als-app-hinweis.component';
import { ALS_APP_GESTARTET, AppInstallierenService } from './app-installieren.service';
import { HOME_BILDSCHIRM_MOEGLICH } from './home-bildschirm';
import { HOME_HINWEIS_SCHLUESSEL } from './rundgang-merker';

/** Hinweis „Gut gesagt als App“ auf „Meine Beiträge“ (App-Stores, 09.12.2026). */
describe('AlsAppHinweisComponent', () => {
  let ios: boolean;
  let alsApp: boolean;
  let merker: boolean;

  beforeEach(() => {
    ios = false;
    alsApp = false;
    merker = false;
    localStorage.removeItem(HOME_HINWEIS_SCHLUESSEL);
  });
  afterEach(() => localStorage.removeItem(HOME_HINWEIS_SCHLUESSEL));

  function erzeugen(): ComponentFixture<AlsAppHinweisComponent> {
    TestBed.configureTestingModule({
      imports: [AlsAppHinweisComponent],
      providers: [
        { provide: HOME_BILDSCHIRM_MOEGLICH, useValue: () => ios },
        { provide: ALS_APP_GESTARTET, useValue: () => alsApp },
        { provide: HOME_HINWEIS_MERKER, useValue: merker },
      ],
    });
    const f = TestBed.createComponent(AlsAppHinweisComponent);
    f.detectChanges();
    return f;
  }

  const hinweis = (f: ComponentFixture<AlsAppHinweisComponent>): HTMLElement | null =>
    f.nativeElement.querySelector('[data-testid="als-app-hinweis"]');

  it('ohne Angebot des Browsers und nicht auf iOS: nichts', () => {
    expect(hinweis(erzeugen())).toBeNull();
  });

  it('Chrome bietet das Installieren an: Zeile mit Knopf „Installieren“, der den Dialog öffnet', async () => {
    const f = erzeugen();
    const e = installierenEreignis('accepted');
    window.dispatchEvent(e);
    f.detectChanges();
    const knopf = hinweis(f)?.querySelector<HTMLButtonElement>('.als-app-installieren');
    expect(knopf?.textContent?.trim()).toBe('Installieren');
    knopf!.click();
    await f.whenStable();
    f.detectChanges();
    expect(e.prompt).toHaveBeenCalledTimes(1);
    // Angenommen: installiert, die Zeile geht
    expect(hinweis(f)).toBeNull();
  });

  it('„Installieren“ abgelehnt: Das Angebot ist verbraucht, die Zeile geht bis zum nächsten Angebot', async () => {
    const f = erzeugen();
    window.dispatchEvent(installierenEreignis('dismissed'));
    f.detectChanges();
    hinweis(f)!.querySelector<HTMLButtonElement>('.als-app-installieren')!.click();
    await f.whenStable();
    f.detectChanges();
    expect(hinweis(f)).toBeNull();
    // Meldet der Browser es neu, steht sie wieder da
    window.dispatchEvent(installierenEreignis('dismissed'));
    f.detectChanges();
    expect(hinweis(f)).not.toBeNull();
  });

  it('iPhone in Safari: zwei Bildchen „Teilen → Zum Home-Bildschirm“, kein Knopf', () => {
    ios = true;
    const f = erzeugen();
    const zeile = hinweis(f)!;
    const schritte = zeile.querySelector('[data-testid="als-app-ios"]')?.textContent ?? '';
    expect(schritte).toContain('Zum Home-Bildschirm');
    // Ab iOS 26 liegt „Teilen“ manchmal im Menü „···“
    expect(schritte).toContain('···');
    expect(zeile.querySelector('.als-app-installieren')).toBeNull();
  });

  it('als App gestartet: nichts, auch auf iOS', () => {
    ios = true;
    alsApp = true;
    expect(hinweis(erzeugen())).toBeNull();
  });

  it('Schalter aus: Kreuz blendet bis zum Neuladen aus und schreibt nichts in den Speicher', () => {
    ios = true;
    const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const getItem = spyOn(Storage.prototype, 'getItem').and.callThrough();
    const f = erzeugen();
    hinweis(f)!.querySelector<HTMLButtonElement>('.als-app-zu')!.click();
    f.detectChanges();
    expect(hinweis(f)).toBeNull();
    expect(TestBed.inject(AppInstallierenService).hinweisAusgeblendet()).toBeTrue();
    expect(setItem).not.toHaveBeenCalledWith(HOME_HINWEIS_SCHLUESSEL, jasmine.anything());
    expect(getItem).not.toHaveBeenCalledWith(HOME_HINWEIS_SCHLUESSEL);
  });

  it('Schalter an: Kreuz merkt es unter dem Schlüssel des Bands, danach bleibt die Zeile weg', () => {
    ios = true;
    merker = true;
    const f = erzeugen();
    hinweis(f)!.querySelector<HTMLButtonElement>('.als-app-zu')!.click();
    expect(localStorage.getItem(HOME_HINWEIS_SCHLUESSEL)).toBe('1');

    TestBed.resetTestingModule();
    expect(hinweis(erzeugen())).toBeNull();
  });

  it('das Kreuz hat einen Namen für Screenreader', () => {
    ios = true;
    const zu = hinweis(erzeugen())!.querySelector('.als-app-zu');
    expect(zu?.getAttribute('aria-label')).toBe('Hinweis ausblenden');
  });
});

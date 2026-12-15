import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { K_GRUSS, KGrussComponent, kGrussPasst } from './k-gruss.component';

describe('kGrussPasst', () => {
  const WOERTER = ['m1', 'm2', 'm9', 'm3-*'];

  it('nimmt Wörter der Liste und Wörter mit einem Präfix der Liste', () => {
    for (const wort of ['m1', 'm2', 'm9', 'm3-schwabing', 'm3-']) {
      expect(kGrussPasst(wort, WOERTER)).withContext(wort).toBeTrue();
    }
  });

  it('lässt andere Wörter, ohne Wort und mit leerer Liste aus', () => {
    for (const wort of [null, '', 'sticker', 'm10', 'm', 'm2-schwabing', 'm3', 'm4']) {
      expect(kGrussPasst(wort, WOERTER)).withContext(String(wort)).toBeFalse();
    }
    expect(kGrussPasst('m1', [])).toBeFalse();
    // Ein bloßes „*“ ist kein Präfix für alles
    expect(kGrussPasst('sticker', ['*'])).toBeFalse();
  });
});

describe('KGrussComponent', () => {
  let schalter: ReturnType<typeof signal<boolean>>;
  let an: jasmine.Spy;
  let liste: jasmine.Spy;
  let woerter: ReturnType<typeof signal<readonly string[]>>;
  let wort: { wort: string | null; grussVorbei: boolean };
  let haupt: HTMLElement;

  beforeEach(() => {
    haupt = document.createElement('main');
    haupt.id = 'hauptinhalt';
    document.body.appendChild(haupt);
  });

  afterEach(() => haupt.remove());

  function aufsetzen(k: string | null, schalterAn = true): ComponentFixture<KGrussComponent> {
    schalter = signal(schalterAn);
    an = jasmine.createSpy('an').and.returnValue(schalter.asReadonly());
    woerter = signal<readonly string[]>(schalterAn ? ['m1', 'm2', 'm9'] : []);
    liste = jasmine.createSpy('liste').and.returnValue(woerter.asReadonly());
    wort = { wort: k, grussVorbei: false };
    TestBed.configureTestingModule({
      imports: [KGrussComponent],
      providers: [
        { provide: KampagnenwortService, useValue: wort },
        { provide: FunktionenService, useValue: { an, liste } },
      ],
    });
    const fixture = TestBed.createComponent(KGrussComponent);
    fixture.detectChanges();
    return fixture;
  }

  function zeile(fixture: ComponentFixture<KGrussComponent>): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="k-gruss"]');
  }

  it('zeigt mit Wort der Aktion und Schalter an die Zeile, ohne Rot und mit Schließen', () => {
    const fixture = aufsetzen('m1');

    const el = zeile(fixture)!;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain(K_GRUSS.satz);
    // Wortlaut entschieden 08.12.2026: zeigt auf das Suchfeld, nicht nur auf die Lage (WCAG 1.3.3)
    expect(K_GRUSS.satz).toBe('Servus! Schön, dass du da bist. Tipp ins Suchfeld die Aussage, die dich zuletzt geärgert hat.');
    expect(an).toHaveBeenCalledOnceWith('k_begruessung');
    const zu = el.querySelector('button')!;
    expect(zu.getAttribute('aria-label')).toBe('Gruß schließen');
  });

  it('zeigt nichts bei Schalter aus und kommt, sobald er an ist, ohne Neuladen', () => {
    const fixture = aufsetzen('m2', false);
    expect(zeile(fixture)).toBeNull();

    schalter.set(true);
    woerter.set(['m2']);
    fixture.detectChanges();
    expect(zeile(fixture)).not.toBeNull();
  });

  it('fragt ohne Wort den Schalter gar nicht', () => {
    const fixture = aufsetzen(null);
    expect(zeile(fixture)).toBeNull();
    expect(an).not.toHaveBeenCalled();
    expect(liste).not.toHaveBeenCalled();
  });

  it('zeigt nichts bei einem Wort, das nicht auf der Liste steht', () => {
    for (const wort of ['sticker', 'm3', 'm9-x']) {
      TestBed.resetTestingModule();
      const fixture = aufsetzen(wort);
      expect(zeile(fixture)).withContext(wort).toBeNull();
    }
  });

  it('Schließen blendet aus, gibt den Fokus an den Hauptinhalt und merkt sich nichts im Browser', () => {
    const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const fixture = aufsetzen('m1');

    zeile(fixture)!.querySelector('button')!.click();
    fixture.detectChanges();

    expect(zeile(fixture)).toBeNull();
    expect(document.activeElement).toBe(haupt);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('einmal je geöffneter Seite: nach Schließen oder Verlassen der Startseite kommt sie nicht wieder', () => {
    const erste = aufsetzen('m1');
    expect(zeile(erste)).not.toBeNull();

    // Startseite verlassen und zurück: dieselbe Seite, derselbe Dienst
    erste.destroy();
    const zweite = TestBed.createComponent(KGrussComponent);
    zweite.detectChanges();

    expect(zeile(zweite)).toBeNull();
    expect(wort.grussVorbei).toBeTrue();
  });

  it('Verlassen, bevor der Schalter da ist, verbraucht den Gruß nicht', () => {
    const erste = aufsetzen('m1', false);
    erste.destroy();

    schalter.set(true);
    woerter.set(['m1']);
    const zweite = TestBed.createComponent(KGrussComponent);
    zweite.detectChanges();

    expect(zeile(zweite)).not.toBeNull();
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, computed, signal } from '@angular/core';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { AuthService } from '../../auth/auth.service';
import { Gemerkt, MerklisteService } from '../../services/merkliste.service';
import { MERKEN_TEXTE, MerkenKnopfComponent } from './merken-knopf.component';

describe('MerkenKnopfComponent (#758)', () => {
  let fixture: ComponentFixture<MerkenKnopfComponent>;
  let an: WritableSignal<boolean>;
  let eingewilligt: WritableSignal<boolean>;
  let eintraege: WritableSignal<Gemerkt[]>;
  let nutzer: BehaviorSubject<{ isAuthenticated: boolean } | null>;
  let merkliste: { bereit: unknown; eintraege: unknown; istGemerkt: jasmine.Spy; sicherstellen: jasmine.Spy; umschalten: jasmine.Spy };
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let aktion: Subject<void>;
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    an = signal(true);
    eingewilligt = signal(true);
    eintraege = signal([]);
    nutzer = new BehaviorSubject<{ isAuthenticated: boolean } | null>({ isAuthenticated: true });
    const ids = computed(() => new Set(eintraege().map((e) => e.content_id)));
    merkliste = {
      bereit: () => an() && eingewilligt(),
      eintraege: eintraege.asReadonly(),
      istGemerkt: jasmine.createSpy('istGemerkt').and.callFake((id: string) => ids().has(id)),
      sicherstellen: jasmine.createSpy('sicherstellen'),
      umschalten: jasmine.createSpy('umschalten'),
    };
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    aktion = new Subject<void>();
    snackBar.open.and.returnValue({ onAction: () => aktion.asObservable() } as unknown as MatSnackBarRef<TextOnlySnackBar>);
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    await TestBed.configureTestingModule({
      imports: [MerkenKnopfComponent],
      providers: [
        { provide: MerklisteService, useValue: merkliste },
        { provide: AuthService, useValue: { userInfo$: nutzer.asObservable(), getUserInfo: () => nutzer.value } },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: Router, useValue: { navigate } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MerkenKnopfComponent);
    fixture.componentRef.setInput('inhaltId', 'a');
    fixture.detectChanges();
  });

  const knopf = () => fixture.nativeElement.querySelector('.merken-knopf') as HTMLButtonElement | null;

  it('zeigt bei eingeschaltetem Schalter „Merken“ mit Symbol und laedt die Liste', () => {
    expect(knopf()?.textContent?.replace(/\s+/g, ' ').trim()).toBe(MERKEN_TEXTE.merken);
    expect(knopf()!.querySelector('app-lesezeichen .umriss')).not.toBeNull();
    expect(merkliste.sicherstellen).toHaveBeenCalled();
    // Umschaltknopf: Screenreader hören „nicht gedrückt“ bzw. „gedrückt“ (WCAG 4.1.2)
    expect(knopf()?.getAttribute('aria-pressed')).toBe('false');
  });

  it('zeigt nichts bei ausgeschaltetem Schalter', () => {
    an.set(false);
    fixture.detectChanges();

    expect(knopf()).toBeNull();
  });

  it('zeigt nichts und laedt nichts ohne Art.-9-Einwilligung', () => {
    merkliste.sicherstellen.calls.reset();
    eingewilligt.set(false);
    fixture.detectChanges();

    expect(knopf()).toBeNull();
    expect(merkliste.sicherstellen).not.toHaveBeenCalled();
  });

  it('zeigt nichts ohne Anmeldung', () => {
    nutzer.next({ isAuthenticated: false });
    fixture.detectChanges();

    expect(knopf()).toBeNull();
  });

  it('heisst nach dem Merken „Gemerkt“ und sagt, wo es steht', () => {
    merkliste.umschalten.and.callFake(() => {
      eintraege.set([{ content_id: 'a', gemerkt_am: '' }]);
      return of(true);
    });

    knopf()!.click();
    fixture.detectChanges();

    expect(knopf()?.textContent).toContain(MERKEN_TEXTE.gemerkt);
    expect(knopf()?.getAttribute('aria-pressed')).toBe('true');
    expect(snackBar.open).toHaveBeenCalledWith('Gemerkt. Steht auf der Startseite unter „Gemerkt“.', 'Ansehen', jasmine.anything());
    expect(navigate).not.toHaveBeenCalled();
    // „Ansehen“ führt zum Abschnitt „Gemerkt“ auf der Startseite
    aktion.next();
    expect(navigate).toHaveBeenCalledWith(['/search'], { fragment: 'gemerkt' });
  });

  it('meldet eine volle Merkliste', () => {
    merkliste.umschalten.and.returnValue(throwError(() => ({ status: 409 })));

    knopf()!.click();

    expect(snackBar.open).toHaveBeenCalledWith(MERKEN_TEXTE.voll, 'OK', jasmine.anything());
  });

  it('ist mindestens 44 px hoch', () => {
    expect(knopf()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  describe('als Symbol in der Aktionsleiste (Variante A, 09.12.)', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('symbol', true);
      fixture.detectChanges();
    });

    it('zeigt nur das Lesezeichen, Name und Tooltip „Merken“, nicht gedrueckt', () => {
      expect(knopf()!.classList).toContain('merken-symbol');
      expect(knopf()!.querySelector('app-lesezeichen .umriss')).not.toBeNull();
      expect(knopf()!.getAttribute('aria-label')).toBe(MERKEN_TEXTE.merken);
      expect(knopf()!.getAttribute('aria-pressed')).toBe('false');
      expect(fixture.debugElement.query(By.css('.merken-symbol')).injector.get(MatTooltip).message).toBe(MERKEN_TEXTE.merken);
    });

    it('ist nach dem Merken ausgefuellt und heisst „Gemerkt“', () => {
      merkliste.umschalten.and.callFake(() => {
        eintraege.set([{ content_id: 'a', gemerkt_am: '' }]);
        return of(true);
      });

      knopf()!.click();
      fixture.detectChanges();

      expect(knopf()!.querySelector('app-lesezeichen path[fill^="url"]')).not.toBeNull();
      expect(knopf()!.getAttribute('aria-label')).toBe(MERKEN_TEXTE.gemerkt);
      expect(knopf()!.getAttribute('aria-pressed')).toBe('true');
    });

    it('loest mit dem Klick nichts an der Karte aus', () => {
      merkliste.umschalten.and.returnValue(of(true));
      const weiter = jasmine.createSpy('weiter');
      fixture.nativeElement.addEventListener('click', weiter);

      knopf()!.click();

      expect(merkliste.umschalten).toHaveBeenCalled();
      expect(weiter).not.toHaveBeenCalled();
    });

    it('ist mindestens 40 px gross, wie Teilen und ⋮ daneben', () => {
      const r = knopf()!.getBoundingClientRect();
      expect(r.width).toBeGreaterThanOrEqual(40);
      expect(r.height).toBeGreaterThanOrEqual(40);
    });
  });
});

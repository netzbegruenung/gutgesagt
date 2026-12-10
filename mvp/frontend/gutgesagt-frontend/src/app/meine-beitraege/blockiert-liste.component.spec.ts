import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { BlockierenService } from '../services/blockieren.service';
import { FunktionenService } from '../services/funktionen.service';
import { BlockiertListeComponent } from './blockiert-liste.component';

/** „Blockiert“ in „Meine Beiträge“ (Schalter blockieren, Glossar „Blockieren“). */
describe('BlockiertListeComponent', () => {
  let an: ReturnType<typeof signal<boolean>>;
  let dienst: { liste: jasmine.Spy; aufheben: jasmine.Spy; geaendert: ReturnType<typeof signal<number>> };
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(() => {
    an = signal(true);
    dienst = {
      liste: jasmine.createSpy('liste').and.returnValue(
        of({
          blockiert: [
            { id: 'b1', name: 'Anna B.', angelegt_am: '2026-12-10T09:00:00Z' },
            { id: 'b2', name: null, angelegt_am: '2026-12-09T09:00:00Z' },
          ],
        }),
      ),
      aufheben: jasmine.createSpy('aufheben').and.returnValue(of(undefined)),
      geaendert: signal(0),
    };
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      imports: [BlockiertListeComponent],
      providers: [
        { provide: BlockierenService, useValue: dienst },
        { provide: FunktionenService, useValue: { an: () => an } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
  });

  function erzeugen() {
    const f = TestBed.createComponent(BlockiertListeComponent);
    f.detectChanges();
    return f;
  }

  const eintraege = (f: ReturnType<typeof erzeugen>) =>
    Array.from(f.nativeElement.querySelectorAll('[data-testid="blockiert-eintrag"]')) as HTMLElement[];

  it('zeigt Namen, Datum und „Aufheben“; ohne Namen „Mitglied“', () => {
    const f = erzeugen();

    const zeilen = eintraege(f);
    expect(zeilen.length).toBe(2);
    expect(zeilen[0].textContent).toContain('Anna B.');
    expect(zeilen[0].textContent).toContain('10.12.2026');
    expect(zeilen[1].textContent).toContain('Mitglied');
    expect(zeilen[0].querySelector('button')?.getAttribute('aria-label')).toBe('Blockierung von Anna B. aufheben');
  });

  it('Aufheben nimmt die Zeile weg', () => {
    const f = erzeugen();

    (eintraege(f)[0].querySelector('button') as HTMLButtonElement).click();
    f.detectChanges();

    expect(dienst.aufheben).toHaveBeenCalledOnceWith('b1');
    expect(eintraege(f).map((z) => z.textContent)).not.toContain(jasmine.stringContaining('Anna B.'));
  });

  it('Fehler beim Aufheben: Hinweis, Zeile bleibt', () => {
    dienst.aufheben.and.returnValue(throwError(() => new Error('weg')));
    const f = erzeugen();

    (eintraege(f)[0].querySelector('button') as HTMLButtonElement).click();
    f.detectChanges();

    expect(snackBar.open).toHaveBeenCalled();
    expect(eintraege(f).length).toBe(2);
  });

  it('ohne Schalter: nichts und keine Abfrage', () => {
    an.set(false);
    const f = erzeugen();

    expect(f.nativeElement.querySelector('[data-testid="blockiert-liste"]')).toBeNull();
    expect(dienst.liste).not.toHaveBeenCalled();
  });

  it('Liste nicht lesbar: kurzer Hinweis statt leer', () => {
    dienst.liste.and.returnValue(throwError(() => new Error('weg')));
    const f = erzeugen();

    expect(f.nativeElement.querySelector('[data-testid="blockiert-fehler"]')).not.toBeNull();
  });

  it('leere Liste: nichts', () => {
    dienst.liste.and.returnValue(of({ blockiert: [] }));
    expect(erzeugen().nativeElement.querySelector('[data-testid="blockiert-liste"]')).toBeNull();
  });

  it('lädt nach dem Blockieren an einer Karte selbst nach', () => {
    const f = erzeugen();
    dienst.geaendert.set(1);
    f.detectChanges();

    expect(dienst.liste).toHaveBeenCalledTimes(2);
  });
});

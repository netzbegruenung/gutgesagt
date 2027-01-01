import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { Router, provideRouter } from '@angular/router';
import { BestaetigungsDialogComponent } from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { KONTO_LOESCHEN_FRAGE, KontoLoeschenComponent } from './konto-loeschen.component';
import { KontoLoeschenService, LoeschantragStand } from './konto-loeschen.service';

/** Konto löschen in der App (App-Stores 09.12.2026, Glossar „Löschantrag“). */
describe('KontoLoeschenComponent', () => {
  let konto: jasmine.SpyObj<KontoLoeschenService>;
  let dialog: { open: jasmine.Spy };
  let antwort: boolean | undefined;

  const offen: LoeschantragStand = { beantragt: false, beantragt_am: null, frist: null };
  const beantragt: LoeschantragStand = {
    beantragt: true,
    beantragt_am: '2026-12-10T09:00:00Z',
    frist: '2027-01-09T09:00:00Z',
  };

  beforeEach(() => {
    konto = jasmine.createSpyObj<KontoLoeschenService>('KontoLoeschenService', ['stand', 'beantragen']);
    konto.stand.and.returnValue(of(offen));
    antwort = true;
    dialog = { open: jasmine.createSpy('open').and.callFake(() => ({ afterClosed: () => of(antwort) })) };
    TestBed.configureTestingModule({
      imports: [KontoLoeschenComponent],
      providers: [
        { provide: KontoLoeschenService, useValue: konto },
        provideRouter([]),
      ],
    }).overrideProvider(MatDialog, { useValue: dialog });
  });

  function erzeugen(): ComponentFixture<KontoLoeschenComponent> {
    const f = TestBed.createComponent(KontoLoeschenComponent);
    f.detectChanges();
    return f;
  }

  const knopf = (f: ComponentFixture<KontoLoeschenComponent>): HTMLButtonElement | null =>
    f.nativeElement.querySelector('.konto-loeschen-knopf');

  it('zeigt den Knopf mit Anker fürs Profilmenü', () => {
    const f = erzeugen();
    expect(knopf(f)?.textContent?.trim()).toBe('Konto löschen');
    expect(f.nativeElement.querySelector('#konto-loeschen')).not.toBeNull();
  });

  it('fragt nach und führt erst zu den eigenen Texten; beantragt wird dort', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const f = erzeugen();
    knopf(f)!.click();

    expect(dialog.open).toHaveBeenCalledWith(BestaetigungsDialogComponent, jasmine.objectContaining({ data: KONTO_LOESCHEN_FRAGE }));
    expect(KONTO_LOESCHEN_FRAGE.warnung).toBeTrue();
    // Jura 10.12.2026: nach der Abmeldung findet die Person ihre Beiträge nicht mehr selbst
    expect(KONTO_LOESCHEN_FRAGE.text).toContain('Macht dich ein Beitrag erkennbar, schreib uns, dann löschen wir ihn ganz.');
    expect(KONTO_LOESCHEN_FRAGE.text).toContain('Vorher zeigen wir dir deine Texte, und du wählst, was ganz gelöscht wird.');
    expect(KONTO_LOESCHEN_FRAGE.link).toEqual({ text: 'Deine Rechte', pfad: '/datenschutz', fragment: 'deine-rechte' });
    expect(navigate).toHaveBeenCalledWith(['/einwilligung/texte'], { queryParams: { anlass: 'konto' } });
    expect(konto.beantragen).not.toHaveBeenCalled();
  });

  it('Abbrechen: kein nächster Schritt', () => {
    antwort = false;
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    knopf(erzeugen())!.click();

    expect(navigate).not.toHaveBeenCalled();
    expect(konto.beantragen).not.toHaveBeenCalled();
  });

  it('schon beantragt: Datum und Frist statt Knopf', () => {
    konto.stand.and.returnValue(of(beantragt));
    const f = erzeugen();

    expect(knopf(f)).toBeNull();
    const text = f.nativeElement.querySelector('[data-testid="konto-loeschen-beantragt"]')?.textContent ?? '';
    expect(text).toContain('10.12.2026');
    expect(text).toContain('09.01.2027');
    expect(text).toContain('Wenn wir eine bestätigte Adresse von dir haben, schreiben wir dir eine kurze Mail, sobald es erledigt ist.');
  });

  it('schon beantragt: sagt, wie man es zurücknimmt (Mail)', () => {
    konto.stand.and.returnValue(of(beantragt));
    const link = erzeugen().nativeElement.querySelector('.konto-loeschen-zurueck a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toMatch(/^mailto:/);
  });

  it('aus dem Profilmenü (#konto-loeschen): scrollt hin und setzt den Fokus', fakeAsync(() => {
    const vorher = location.hash;
    history.replaceState(null, '', '#konto-loeschen');
    try {
      const f = erzeugen();
      document.body.appendChild(f.nativeElement);
      const section = f.nativeElement.querySelector('#konto-loeschen') as HTMLElement;
      const scroll = spyOn(section, 'scrollIntoView');
      tick();
      expect(scroll).toHaveBeenCalled();
      expect(document.activeElement).toBe(section);
      f.nativeElement.remove();
    } finally {
      history.replaceState(null, '', vorher || location.pathname + location.search);
    }
  }));

  it('ohne Anker kein Sprung', fakeAsync(() => {
    const f = erzeugen();
    const section = f.nativeElement.querySelector('#konto-loeschen') as HTMLElement;
    const scroll = spyOn(section, 'scrollIntoView');
    tick();
    expect(scroll).not.toHaveBeenCalled();
  }));

  it('Stand nicht lesbar: Knopf bleibt (Beantragen ist wiederholbar)', () => {
    konto.stand.and.returnValue(throwError(() => new Error('weg')));
    expect(knopf(erzeugen())).not.toBeNull();
  });

  it('ein Doppelklick öffnet nur eine Rückfrage', () => {
    dialog.open.and.returnValue({ afterClosed: () => of() });
    const f = erzeugen();
    knopf(f)!.click();
    knopf(f)!.click();

    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
});

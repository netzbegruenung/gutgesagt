import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { FeedSaetzeComponent } from './feed-saetze.component';
import { AusDemFeedDialogComponent } from './aus-dem-feed-dialog.component';
import { FreigegebenerFeedSatz, ModerationService } from '../../services/moderation.service';

function satz(id: string, text: string, erscheintInStunden: number): FreigegebenerFeedSatz {
  const jetzt = Date.now();
  return {
    satz_id: id,
    satz: text,
    freigegeben_am: new Date(jetzt - 3_600_000).toISOString(),
    erscheint_am: new Date(jetzt + erscheintInStunden * 3_600_000).toISOString(),
  };
}

describe('FeedSaetzeComponent', () => {
  let fixture: ComponentFixture<FeedSaetzeComponent>;
  let service: jasmine.SpyObj<ModerationService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let antwort: string | undefined;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function erzeugen(aktiv = true) {
    fixture = TestBed.createComponent(FeedSaetzeComponent);
    fixture.componentRef.setInput('aktiv', aktiv);
    fixture.detectChanges();
  }

  beforeEach(() => {
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue('visible');
    service = jasmine.createSpyObj('ModerationService', ['feedSaetze', 'satzAusDemFeed']);
    service.feedSaetze.and.returnValue(of([satz('a', 'Wartet noch', 5), satz('b', 'Steht schon da', -2)]));
    service.satzAusDemFeed.and.returnValue(of({}));
    antwort = 'personendaten_dritter';
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.callFake(() => ({ afterClosed: () => of(antwort) }) as any);
    TestBed.configureTestingModule({
      imports: [FeedSaetzeComponent, NoopAnimationsModule],
      providers: [provideRouter([]), { provide: ModerationService, useValue: service }],
    });
    TestBed.overrideProvider(MatSnackBar, { useValue: jasmine.createSpyObj('MatSnackBar', ['open']) });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
  });

  afterEach(() => fixture?.destroy());

  it('lädt nicht, solange der Umschalter nicht gewählt ist', () => {
    erzeugen(false);

    expect(service.feedSaetze).not.toHaveBeenCalled();
  });

  it('zeigt wartende und sichtbare Sätze ohne Namen', () => {
    erzeugen();

    const zeilen = element().querySelectorAll('[data-testid="feed-satz-admin"]');
    expect(zeilen.length).toBe(2);
    expect(zeilen[0].textContent).toContain('Wartet noch');
    expect(zeilen[0].textContent).toContain('wartet, erscheint ab');
    expect(zeilen[1].textContent).toContain('auf der Startseite seit');
  });

  it('nimmt mit dem gewählten Grund heraus, auch ohne Meldung', () => {
    erzeugen();

    (element().querySelector('[data-testid="feed-satz-admin"] button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(dialog.open.calls.mostRecent().args[0]).toBe(AusDemFeedDialogComponent);
    expect(dialog.open.calls.mostRecent().args[1]?.data).toEqual({ satz: 'Wartet noch' });
    expect(service.satzAusDemFeed).toHaveBeenCalledOnceWith('a', 'personendaten_dritter');
    expect(element().querySelectorAll('[data-testid="feed-satz-admin"]').length).toBe(1);
  });

  it('ohne Grund (abgebrochen) passiert nichts', () => {
    antwort = undefined;
    erzeugen();

    (element().querySelector('[data-testid="feed-satz-admin"] button') as HTMLButtonElement).click();

    expect(service.satzAusDemFeed).not.toHaveBeenCalled();
  });
});

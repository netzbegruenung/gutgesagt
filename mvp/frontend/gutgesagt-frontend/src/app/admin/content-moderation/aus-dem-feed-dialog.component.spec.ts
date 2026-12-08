import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AusDemFeedDialogComponent } from './aus-dem-feed-dialog.component';

describe('AusDemFeedDialogComponent', () => {
  let ref: jasmine.SpyObj<MatDialogRef<AusDemFeedDialogComponent>>;

  function erzeugen() {
    ref = jasmine.createSpyObj('MatDialogRef', ['close']);
    TestBed.configureTestingModule({
      imports: [AusDemFeedDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: { satz: 'Ein Satz' } },
      ],
    });
    const fixture = TestBed.createComponent(AusDemFeedDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('nimmt ohne Grund nichts heraus', () => {
    const fixture = erzeugen();
    const knopf = fixture.nativeElement.querySelector('[data-testid="aus-dem-feed-bestaetigen"]') as HTMLButtonElement;

    expect(knopf.disabled).toBeTrue();
    fixture.componentInstance.bestaetigen();
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('gibt den gewählten Grund zurück', () => {
    const fixture = erzeugen();
    fixture.componentInstance.grund = 'personendaten_dritter';
    fixture.detectChanges();

    fixture.componentInstance.bestaetigen();

    expect(ref.close).toHaveBeenCalledOnceWith('personendaten_dritter');
    expect(fixture.nativeElement.textContent).toContain('„Ein Satz“');
  });
});

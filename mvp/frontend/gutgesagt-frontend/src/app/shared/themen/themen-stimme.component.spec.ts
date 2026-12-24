import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Thema, ThemenStimme } from '../../services/dtos/themenDtos';
import { ThemenService } from '../../services/themen.service';
import { ThemenStimmeComponent } from './themen-stimme.component';

const KLIMA: Thema = { schluessel: 'klima', name: 'Klima' };
const VERKEHR: Thema = { schluessel: 'verkehr', name: 'Verkehr' };

describe('ThemenStimmeComponent', () => {
  let fixture: ComponentFixture<ThemenStimmeComponent>;
  let dienst: jasmine.SpyObj<ThemenService>;

  function starten(stimme: ThemenStimme): HTMLElement {
    dienst = jasmine.createSpyObj<ThemenService>('ThemenService', ['stimme', 'abstimmen']);
    dienst.stimme.and.returnValue(of({ aktiv: true, themen: [], stimme }));
    TestBed.configureTestingModule({
      imports: [ThemenStimmeComponent],
      providers: [{ provide: ThemenService, useValue: dienst }, provideRouter([])],
    });
    fixture = TestBed.createComponent(ThemenStimmeComponent);
    fixture.componentRef.setInput('statementId', 'a1');
    fixture.componentRef.setInput('liste', [KLIMA, VERKEHR]);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt die Wahl anderer erst nach der eigenen', () => {
    const el = starten({ meine: [], andere: [], eigene: false });
    expect(el.querySelector('[data-testid="themen-andere"]')).toBeNull();
    expect(el.textContent).toContain('Andere sehen sie nicht mit deinem Namen.');
    // Der Umschalter davor hat schon aufgeklappt: kein zweiter Knopf „Thema“
    expect(el.querySelector('.themen-auswahl-knopf')).toBeNull();
    expect((el.querySelector('.stimme-speichern') as HTMLButtonElement).disabled).toBeTrue();

    dienst.abstimmen.and.returnValue(
      of({
        statement_id: 'a1',
        themen: [],
        stimme: { meine: ['klima'], andere: [{ ...VERKEHR, anzahl: 2 }], eigene: false },
      }),
    );
    (el.querySelector('.thema-chip') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('.stimme-speichern') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(dienst.abstimmen).toHaveBeenCalledOnceWith('a1', ['klima']);
    expect(el.querySelector('[data-testid="themen-andere"]')?.textContent).toContain('Verkehr (2)');
  });

  it('sagt Startkonten, dass nichts gespeichert wird', () => {
    const el = starten({ meine: [], andere: [], eigene: false, startkonto: true });
    expect(el.querySelector('.thema-chip')).toBeNull();
    expect(el.querySelector('[data-testid="themen-startkonto"]')).not.toBeNull();
  });

  it('bietet an der eigenen Aussage keine Wahl', () => {
    const el = starten({ meine: [], andere: [], eigene: true });
    expect(el.querySelector('.thema-chip')).toBeNull();
    expect(el.querySelector('[data-testid="themen-eigene"]')).not.toBeNull();
  });
});

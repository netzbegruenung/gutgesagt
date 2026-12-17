import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AUSSAGE_INHALTSTYP, AussagekarteComponent, jeAussage } from './aussagekarte.component';
import { HinweisDialogComponent } from '../hinweis/hinweis-dialog.component';

const LANG = 'Windräder töten die Vögel, ' + 'und überhaupt ist alles viel zu teuer und zu laut und zu hoch, '.repeat(8);

@Component({
  standalone: true,
  imports: [AussagekarteComponent],
  template: `
    <div [style.width.px]="breite">
      <app-aussagekarte [text]="text" titelId="aussage-a-1" [ebene]="ebene"
                        [gesucht]="gesucht" antwortenPfad="/workflow/add-commentary"
                        [antwortenParams]="{ aussage: 'a-1' }"
                        [aussageId]="aussageId" [entfernbar]="entfernbar"
                        (entfernen)="entfernt = entfernt + 1">
        <span class="projiziert">Themen</span>
      </app-aussagekarte>
    </div>
  `,
})
class GastgeberComponent {
  text = 'Wärmepumpen sind zu teuer';
  ebene: 2 | 3 = 2;
  gesucht = '';
  breite = 260;
  aussageId = 'a-1';
  entfernbar = false;
  entfernt = 0;
}

/** Ein Frame warten, damit ResizeObserver und requestAnimationFrame durchlaufen. */
function frame(): Promise<void> {
  return new Promise((fertig) => requestAnimationFrame(() => setTimeout(fertig, 0)));
}

describe('AussagekarteComponent', () => {
  let fixture: ComponentFixture<GastgeberComponent>;

  function erstellen(werte: Partial<GastgeberComponent> = {}): HTMLElement {
    TestBed.configureTestingModule({ imports: [GastgeberComponent], providers: [provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(GastgeberComponent);
    Object.assign(fixture.componentInstance, werte);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt die Aussage als Überschrift im Kopfband, die Karte trägt sie als Namen', () => {
    const el = erstellen();
    const titel = el.querySelector('.aussagekarte-kopf h2.aussagekarte-titel') as HTMLElement;
    expect(titel.textContent?.trim()).toBe('Wärmepumpen sind zu teuer');
    expect(titel.id).toBe('aussage-a-1');
    expect(el.querySelector('article')?.getAttribute('aria-labelledby')).toBe('aussage-a-1');
    // Kein Etikett „Unbeantwortete Aussage“: Seite und Abschnitt sagen es schon (Geschwaetzigkeit 09.12.)
    expect(el.querySelector('.aussagekarte-art')).toBeNull();
    expect(el.textContent).not.toMatch(/unbeantwortete aussage/i);
  });

  it('setzt den Titel mit ebene 3 unter eine Abschnittsüberschrift', () => {
    const el = erstellen({ ebene: 3 });
    expect(el.querySelector('h3.aussagekarte-titel')).not.toBeNull();
    expect(el.querySelector('h2')).toBeNull();
  });

  it('zeigt die Aussage als Sprechblase mit Person, ohne Zitatzeichen-Deko', () => {
    const el = erstellen();
    expect(el.querySelector('.aussagekarte-zitat')).toBeNull();
    const blase = el.querySelector('.aussagekarte-kopf .aussagekarte-blase') as HTMLElement;
    expect(blase.querySelector('.aussagekarte-titel')).not.toBeNull();
    const person = el.querySelector('.aussagekarte-kopf > .wer') as HTMLElement;
    expect(person.getAttribute('aria-hidden')).toBe('true');
    // Wie in den Blasen der Startseite: 18 px normal, auf Sand
    const titel = getComputedStyle(blase.querySelector('.aussagekarte-titel')!);
    expect(titel.fontSize).toBe('18px');
    expect(titel.fontWeight).toBe('400');
    // Die Gänsefüßchen sind Zeichensetzung, im Text steht nur die Aussage
    expect(getComputedStyle(blase.querySelector('.aussagekarte-titel')!, '::before').content).toBe('"„"');
  });

  it('führt mit der leeren Antwort-Blase „Antworten ›“ ins Formular und verweist für Screenreader auf die Aussage', () => {
    const el = erstellen();
    const tuer = el.querySelector('.aussagekarte-antwort a.antworten.tuer') as HTMLAnchorElement;
    expect((tuer.querySelector('span') as HTMLElement).textContent?.trim()).toBe('Antworten');
    expect(tuer.querySelector('.pfeil')!.getAttribute('aria-hidden')).toBe('true');
    expect(tuer.getAttribute('href')).toBe('/workflow/add-commentary?aussage=a-1');
    expect(tuer.getAttribute('aria-describedby')).toBe('aussage-a-1');
    // Das Logo steht als Absender daneben, nur Bild
    const logo = el.querySelector('.aussagekarte-antwort .wer') as HTMLElement;
    expect(logo.getAttribute('aria-hidden')).toBe('true');
    expect(logo.querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('füllt „Antworten“ nie: gestrichelt, ohne Knopf-Klasse, mindestens 44 px hoch', () => {
    const tuer = erstellen().querySelector('a.antworten') as HTMLAnchorElement;
    expect(tuer.classList).not.toContain('dark-green-button');
    expect(tuer.hasAttribute('mat-raised-button')).toBeFalse();
    const stil = getComputedStyle(tuer);
    expect(stil.borderTopStyle).toBe('dashed');
    expect(stil.backgroundColor).not.toBe(stil.borderTopColor);
    expect(tuer.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it('ohne „Hinweis geben“ und Menü kein leerer Fuß', () => {
    expect(erstellen({ aussageId: '' }).querySelector('.aussagekarte-fuss')).toBeNull();
  });

  it('zeigt die Nachfrage nur, wenn es sie gibt', () => {
    expect(erstellen().querySelector('.gesucht')).toBeNull();
    TestBed.resetTestingModule();
    expect(erstellen({ gesucht: '2 Personen suchten das ohne Treffer' }).querySelector('.gesucht-text')?.textContent?.trim()).toBe(
      '2 Personen suchten das ohne Treffer',
    );
  });

  it('nimmt Zusätzliches in den Körper der Karte', () => {
    expect(erstellen().querySelector('.aussagekarte-inhalt .projiziert')?.textContent).toBe('Themen');
  });

  it('bietet "Ganz lesen" nur bei gekürzten Aussagen an', () => {
    expect(erstellen().querySelector('.ganz-lesen')).toBeNull();
  });

  it('klappt eine lange Aussage per Knopf auf und wieder zu, mit aria-expanded', () => {
    const el = erstellen({ text: LANG });
    fixture.detectChanges();
    const titel = el.querySelector('.aussagekarte-titel') as HTMLElement;
    const knopf = el.querySelector('button.ganz-lesen') as HTMLButtonElement;
    expect(titel.classList).toContain('aussagekarte-titel--zu');
    expect(knopf.textContent?.trim()).toBe('Ganz lesen');
    expect(knopf.getAttribute('aria-expanded')).toBe('false');
    expect(knopf.getAttribute('aria-controls')).toBe('aussage-a-1');

    knopf.click();
    fixture.detectChanges();
    expect(titel.classList).not.toContain('aussagekarte-titel--zu');
    expect(knopf.getAttribute('aria-expanded')).toBe('true');
    expect(knopf.textContent?.trim()).toBe('Weniger zeigen');

    knopf.click();
    fixture.detectChanges();
    expect(titel.classList).toContain('aussagekarte-titel--zu');
    // Gekürzt wird nur sichtbar: der volle Text steht weiter im Titel
    expect(titel.textContent).toContain('zu hoch, und überhaupt');
  });

  it('nimmt "Ganz lesen" zurück, wenn die Karte breiter wird und nichts mehr fehlt', async () => {
    const el = erstellen({ text: LANG });
    await frame();
    fixture.detectChanges();
    expect(el.querySelector('.ganz-lesen')).not.toBeNull();

    fixture.componentInstance.breite = 4000;
    fixture.detectChanges();
    await frame();
    await frame();
    fixture.detectChanges();
    expect(el.querySelector('.ganz-lesen')).toBeNull();
  });

  it('misst nach dem Zuklappen neu: breiter gewordene Karte ohne "Ganz lesen"', async () => {
    const el = erstellen({ text: LANG });
    await frame();
    fixture.detectChanges();
    (el.querySelector('.ganz-lesen') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.componentInstance.breite = 4000;
    fixture.detectChanges();
    await frame();
    (el.querySelector('.ganz-lesen') as HTMLButtonElement).click();
    fixture.detectChanges();
    await frame();
    await frame();
    fixture.detectChanges();
    expect(el.querySelector('.ganz-lesen')).toBeNull();
  });

  it('beschreibt "Ganz lesen" mit der Aussage', () => {
    const el = erstellen({ text: LANG });
    fixture.detectChanges();
    const knopf = el.querySelector('button.ganz-lesen') as HTMLButtonElement;
    expect(knopf.getAttribute('aria-describedby')).toBe('aussage-a-1');
  });

  it('zeigt ohne Entfernen kein Menü', () => {
    expect(erstellen().querySelector('.menue-knopf')).toBeNull();
  });

  // DSA Art. 16: Melden steht sichtbar im Fuß jeder Aussagekarte, nicht im Menü, und braucht keine
  // Anmeldung (die Karte weiß nichts von der Anmeldung; das Backend nimmt Meldungen auch anonym)
  it('zeigt „Hinweis geben“ sichtbar im Fuß, mit passendem Namen und Tippziel 24 × 24 px', () => {
    const el = erstellen();
    const knopf = el.querySelector('.aussagekarte-fuss button.melden-knopf') as HTMLButtonElement;

    expect(knopf).not.toBeNull();
    expect(knopf.getAttribute('aria-label')).toBe('Hinweis geben zu dieser Aussage');
    expect(knopf.getAttribute('aria-describedby')).toBe('aussage-a-1');
    expect(knopf.querySelector('.melden-wort')!.textContent!.trim()).toBe('Hinweis geben');
    expect(knopf.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(knopf).display).not.toBe('none');
    expect(getComputedStyle(knopf).visibility).toBe('visible');
    const rahmen = knopf.getBoundingClientRect();
    expect(rahmen.width).toBeGreaterThanOrEqual(24);
    expect(rahmen.height).toBeGreaterThanOrEqual(24);
    // Auch bei schmaler Karte im Fuß, ohne Überlauf
    const fuss = el.querySelector('.aussagekarte-fuss') as HTMLElement;
    expect(fuss.scrollWidth).toBeLessThanOrEqual(fuss.clientWidth);
  });

  it('zeigt „Melden“ auch neben dem Admin-Menü, und das Menü hat keinen Melde-Eintrag', async () => {
    const el = erstellen({ entfernbar: true });
    expect(el.querySelector('.aussagekarte-fuss button.melden-knopf')).not.toBeNull();
    // Der breiteste Fuß: „Hinweis geben“ und ⋮ ohne Überlauf
    const fuss = el.querySelector('.aussagekarte-fuss') as HTMLElement;
    expect(fuss.scrollWidth).toBeLessThanOrEqual(fuss.clientWidth);
    (el.querySelector('button.menue-knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const eintraege = Array.from(document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')).map((e) => e.textContent!.trim());
    expect(eintraege.length).toBeGreaterThan(0);
    expect(eintraege.filter((e) => /meld/i.test(e))).toEqual([]);
    TestBed.inject(MatDialog).closeAll();
  });

  it('ohne Kennung der Aussage kein „Melden“', () => {
    expect(erstellen({ aussageId: '' }).querySelector('.melden-knopf')).toBeNull();
  });

  it('öffnet „Hinweis geben“ mit der Aussage als content_type "statement", ohne „Passt nicht“', () => {
    const el = erstellen();
    const oeffnen = spyOn(TestBed.inject(MatDialog), 'open').and.callThrough();
    (el.querySelector('.aussagekarte-fuss button.melden-knopf') as HTMLButtonElement).click();

    const [dialog, konfig] = oeffnen.calls.mostRecent().args;
    expect(dialog).toBe(HinweisDialogComponent);
    expect(konfig?.data).toEqual({ inhaltId: 'a-1', inhaltTyp: AUSSAGE_INHALTSTYP });
    expect(AUSSAGE_INHALTSTYP).toBe('statement');
    TestBed.inject(MatDialog).closeAll();
  });

  it('meldet "Aussage entfernen" an die Seite, nur wenn entfernbar', async () => {
    const el = erstellen({ entfernbar: true });
    (el.querySelector('button.menue-knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const entfernen = document.querySelector('.mat-mdc-menu-panel button.entfernen') as HTMLButtonElement;
    expect(entfernen.textContent).toContain('Aussage entfernen');
    entfernen.click();
    expect(fixture.componentInstance.entfernt).toBe(1);
  });

  it('meldet den ResizeObserver beim Zerstören ab', () => {
    const abmelden = spyOn(ResizeObserver.prototype, 'disconnect').and.callThrough();
    erstellen();
    fixture.destroy();
    expect(abmelden).toHaveBeenCalled();
  });
});

describe('jeAussage', () => {
  it('bildet das Ergebnis je statement_id nur einmal', () => {
    const bilden = jasmine.createSpy('bilden').and.callFake((a: { statement_id: string }) => ({ aussage: a.statement_id }));
    const params = jeAussage(bilden);
    const erstes = params({ statement_id: 'a-1' });
    expect(params({ statement_id: 'a-1' })).toBe(erstes);
    expect(params({ statement_id: 'a-2' })).toEqual({ aussage: 'a-2' });
    expect(bilden).toHaveBeenCalledTimes(2);
  });
});

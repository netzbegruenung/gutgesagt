import { Component, ElementRef, OnInit, Signal, ViewChild, computed, inject, signal } from '@angular/core';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { anmeldegrund, rueckkehrzielLesen, rueckkehrzielMerken } from './rueckkehrziel';
import { keycloakAnmelden } from './keycloak-anmeldung';
import { LoginComponent } from './login.component';
import { NichtGruenesNetzComponent } from './nicht-gruenes-netz';
import { ANMELDUNG_ABGEBROCHEN, ANMELDUNG_FEHLER, ANMELDUNG_PARAMETER, EINLADUNGSKONTO_HINWEIS } from './einladungskonto-hinweis';
import { MatDialog } from '@angular/material/dialog';
import { einladungDialogOeffnen } from '../shared/feedback/feedback-dialog.component';
import { ORGANISATION } from '../shared/organisation';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { PROBE_TEXTE } from '../probieren/probe-texte';

/** Steht beim Senden vor der Antwort, damit die Warteliste von anderem Feedback zu trennen ist. */
export const WARTELISTE_TEXT = 'Bitte setzt mich auf die Warteliste für eine Einladung.';

/**
 * Vertrauenszeile über den Anmeldewegen (Jura vorläufig 26.11.2026, ergänzt 09.12.2026 für
 * teams_oeffentlich): nennt Team-Summe, Rangliste und die Teams am Namen als die Wege, auf
 * denen andere etwas von deiner Mitwirkung sehen. Stimmt mit und ohne den Schalter, deshalb
 * fragt sie keinen. Dahinter „ · Datenschutz“ als Link. Nur hier ändern.
 */
export const VERTRAUENSZEILE = {
  /** Immer sichtbar; der Rest steht hinter „Mehr“ (Maintainer 22.12.2026), der Wortlaut ist derselbe. */
  kurz: 'Was du beiträgst, erscheint unter deinem Anzeigenamen.',
  mehr:
    'Wie viel du sonst mitmachst, sehen andere nicht, ' +
    'außer als Teil der Summe deiner Teams und, wenn du es selbst wählst, in der Rangliste oder mit deinen Teams an deinem Namen.',
} as const;

/**
 * Hinweis unter „Noch kein Konto?“, nur mit Kampagnenwort ``bdk`` (UX-Review 26.11.2026,
 * Befund 4): Am Stand gibt es den Teamlink, die Seite nannte ihn nicht. Ort wie in der Hilfe
 * „Mitmachen“ (Rundgang 28.11.). Wie die Begrüßung nach
 * dem Kampagnenwort nur Anzeige und nur mit Schalter `k_begruessung`.
 */
export const BDK_KONTO_HINWEIS = {
  titel: 'Auf der BDK?',
  satz: 'Am Stand der Netzbegrünung im CityCube bekommst du einen Teamlink, damit legst du dein Konto in einer Minute an.',
} as const;

interface AuthModes {
  keycloakEnabled: boolean;
  managedAuthEnabled: boolean;
}

@Component({
  selector: 'app-login-selector',
  standalone: true,
  imports: [...SHARED_IMPORTS, RouterLink, LoginComponent, NichtGruenesNetzComponent],
  templateUrl: './login-selector.component.html',
  styleUrls: ['./login-selector.component.css']
})
export class LoginSelectorComponent implements OnInit {
  authModes: AuthModes = {
    keycloakEnabled: false,
    managedAuthEnabled: false
  };
  isLoading = true;
  returnUrl: string = '/';
  /** Wozu die Anmeldung nötig ist, aus dem Ziel; null zeigt keinen Satz (#600). */
  anmeldegrund: string | null = null;
  readonly organisation = ORGANISATION;
  readonly vertrauenszeile = VERTRAUENSZEILE;
  readonly einladungskontoHinweis = EINLADUNGSKONTO_HINWEIS;
  /** Die Anmeldung über den Realm kam mit Fehler zurück (BFF schickt `?anmeldung=abgebrochen`). */
  readonly anmeldungAbgebrochen: boolean;
  /** Die Anmeldung über den Realm scheiterte aus einem anderen Grund (`?anmeldung=fehler`). */
  readonly anmeldungFehler: boolean;
  readonly bdkHinweis = BDK_KONTO_HINWEIS;
  /** Den Schalter nur fragen, wenn das Wort passt: sonst kein Abruf nur dafür. */
  private readonly bdkWort = inject(KampagnenwortService).wort === 'bdk';
  private readonly kBegruessungAn: Signal<boolean> = this.bdkWort
    ? inject(FunktionenService).an('k_begruessung')
    : signal(false);
  readonly bdkHinweisAn = computed(() => this.bdkWort && this.kBegruessungAn());
  /** „Ausprobieren“ unter „Noch kein Konto?“, nur mit Schalter `probiermodus` (Sebastian 09.12.). */
  readonly probiermodusAn = inject(FunktionenService).an('probiermodus');
  readonly probeTexte = PROBE_TEXTE;

  constructor(
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private http: HttpClient,
    private dialog: MatDialog
  ) {
    // Get return URL from route parameters or sessionStorage or default to '/'
    const queryReturnUrl = this.route.snapshot.queryParams['returnUrl'];
    if (queryReturnUrl && !queryReturnUrl.startsWith('/login')) {
      // Store in sessionStorage to preserve through navigation ('/' is not stored)
      rueckkehrzielMerken(queryReturnUrl);
      this.returnUrl = queryReturnUrl;
    } else {
      // No query parameter, or a login URL to ignore: fall back to the stored target
      this.returnUrl = rueckkehrzielLesen() || '/';
    }
    this.anmeldegrund = anmeldegrund(this.returnUrl);
    this.anmeldungAbgebrochen = this.route.snapshot.queryParams[ANMELDUNG_PARAMETER] === ANMELDUNG_ABGEBROCHEN;
    this.anmeldungFehler = this.route.snapshot.queryParams[ANMELDUNG_PARAMETER] === ANMELDUNG_FEHLER;
  }

  ngOnInit(): void {
    this.checkAuthModes();
  }

  checkAuthModes(): void {
    this.http.get<AuthModes>(`${environment.baseUrl}/api/auth/modes`)
      .subscribe({
        next: (modes) => {
          this.authModes = modes;
          this.isLoading = false;

          // No auto-redirect; only the enabled login options are shown (#600)
          // This ensures users always see the registration information
        },
        error: (err) => {
          console.error('Failed to fetch auth modes:', err);
          // Unknown modes: offer both ways instead of hiding the one this environment uses (#600)
          this.authModes = { keycloakEnabled: true, managedAuthEnabled: true };
          this.isLoading = false;
        }
      });
  }

  /** Fenster, über das die Anmeldung über den Realm die Seite verlässt; Tests ersetzen es. */
  fenster: Pick<Window, 'location'> = window;

  /** Zweiter Weg: gleich zur Netzbegrünung, ohne die Anmeldeseite des Realms (20.11.). */
  loginWithKeycloak(): void {
    keycloakAnmelden(this.returnUrl, this.fenster, 'netzbegruenung');
  }

  /** Hauptweg: die Anmeldeseite des Realms mit E-Mail und Passwort. */
  mitEinladungskontoAnmelden(): void {
    keycloakAnmelden(this.returnUrl, this.fenster);
  }

  mehrOffen = false;
  @ViewChild('mehrText') private mehrText?: ElementRef<HTMLElement>;

  /** „Mehr“ verschwindet; der Fokus geht auf den Text, der an seine Stelle tritt. */
  mehrZeigen(): void {
    this.mehrOffen = true;
    setTimeout(() => this.mehrText?.nativeElement.focus());
  }

  navigateToStart(): void {
    this.router.navigate(['/']);
  }

  /** Zur Seite, auf der man den Link einer Einladung einfügt (#429). */
  einladungEinloesen(): void {
    this.router.navigate(['/einladung']);
  }

  /** „Ich hätte gern eine Einladung“: der Feedback-Dialog mit Mail-Adresse als Pflicht und „Woher kennst du uns?“ (Designrunde 17.11., Warteliste). */
  aufWarteliste(): void {
    einladungDialogOeffnen(this.dialog, WARTELISTE_TEXT);
  }
}

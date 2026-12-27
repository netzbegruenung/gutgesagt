import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { merkerEntfernen } from '../meine-beitraege/meilenstein-merker';
import { zuletztGenutztEntfernen } from '../shared/zuletzt-genutzt-merker';
import { wegmarkenGeraetEntfernen } from '../shared/wegmarken-geraet/wegmarken-geraet';
import { haeppchenGeraetEntfernen } from '../haeppchen/haeppchen-geraet';
import { kommentarEntwurfSperren } from '../beitragsformular/kommentar-entwurf';
import { weggeklicktEntfernen } from '../naechster-schritt/naechster-schritt';
import { probeLoeschen } from '../probieren/probe-speicher';
import { BehaviorSubject, Observable, map, tap } from 'rxjs';
import { ANLASS_PARAM, Anmeldeanlass } from './anmeldeanlass';
import { meldetAnmeldung } from './sitzung';
import { cacheVerwerfen } from './cache.interceptor';
import { teamMerkerLoeschen } from '../einladung/team-merker';
import { FunktionenService } from '../services/funktionen.service';

export interface UserInfo {
  isAuthenticated: boolean;
  userId: string | null;
  userName: string | null;
  isAdmin?: boolean;
  /** Rolle „Redaktion“ (GLOSSARY). */
  isRedaktion?: boolean;
  claims: { [key: string]: string } | null;
}

/** Abmelde-Formular des Realms aus AuthController.Logout: POST an action mit den Feldern. */
export interface AbmeldeFormular {
  action: string;
  felder: { [name: string]: string };
}

/** Das Abmelden kam nicht durch: Die Sitzung gilt weiter, wichtig an geteilten Geräten. */
export const ABMELDEN_GESCHEITERT = 'Das Abmelden hat nicht geklappt. Du bist noch angemeldet.';

const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private userInfoSubject = new BehaviorSubject<UserInfo | null>(null);
  private readonly funktionen = inject(FunktionenService);
  userInfo$ = this.userInfoSubject.asObservable()

  /** Wer abgemeldet werden will, solange der Server es nicht bestätigt hat; sonst null. */
  private abmeldenOffen: { kennung: string | null } | null = null;
  private abmeldenHinweis: MatSnackBarRef<TextOnlySnackBar> | null = null;

  constructor(
    private http: HttpClient,
    private router: Router,
    private snackBar: MatSnackBar
  ) { }

  /**
   * Zur Login-Auswahl, mit der jetzigen Seite samt Suche (Query) als Rueckkehrziel; vorher
   * ging es danach immer auf die Startseite. Ein Anlass kommt als Parameter ins Ziel,
   * nach der Rueckkehr sagt die App dazu einen Satz (hinweisNachAnmeldung). Auf der
   * Login-Seite selbst bleibt deren Rueckkehrziel, wie bei AppComponent.loginWithReturnUrl.
   */
  login(anlass?: Anmeldeanlass) {
    if (this.router.url.startsWith('/login')) {
      return;
    }
    const hier = this.router.parseUrl(this.router.url);
    if (anlass) {
      hier.queryParams = { ...hier.queryParams, [ANLASS_PARAM]: anlass };
    }
    this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.serializeUrl(hier) } });
  }

  // Gut gesagt managed login with email and password
  loginWithManagedAuth(email: string, password: string): Observable<any> {
    // Beim Anmelden: Die Wegmarken auf dem Gerät erbt kein anderes Konto (Jura 28.11.).
    wegmarkenGeraetEntfernen();
    return this.http.post<any>(`${environment.baseUrl}/api/auth/login/managed`, { email, password }, {
      withCredentials: true // Ensure cookies are sent/received
    }).pipe(
      tap((response) => {
        // Neue Anmeldung: „Zuletzt von dir genutzt“ einer früheren gilt nicht (Jura 28.11.).
        zuletztGenutztEntfernen();
        // Use the response data if available, then fetch full user info
        if (response?.userId) {
          // Set temporary user info from login response
          const tempUserInfo: UserInfo = {
            isAuthenticated: true,
            userId: response.userId,
            userName: response.userName || response.displayName,
            claims: null
          };
          this.setUserInfo(tempUserInfo);
        }
        // Fetch complete user info after a short delay to ensure cookie is set
        setTimeout(() => {
          this.fetchUserInfo().subscribe();
        }, 100);
      })
    );
  }

  // Check available authentication modes
  getAuthModes(): Observable<any> {
    return this.http.get<any>(`${environment.baseUrl}/api/auth/modes`);
  }

  /**
   * Abmelden. Was im Browser zu dieser Anmeldung gehört, geht erst mit der Bestätigung des
   * Servers, aber vor dem Wechsel der Seite: Wer angemeldet bleibt, behält seinen Text. Ging nur
   * die Antwort verloren, meldet „Noch einmal“ sauber ab (das BFF antwortet auch ohne Sitzung 200).
   * Nach einer Keycloak-Anmeldung schickt das BFF ein Abmelde-Formular für den Realm mit
   * (AuthController.Logout); es geht als POST hinaus, damit das ID-Token nicht in Adresse und
   * Verlauf steht, und Keycloak führt danach zur App zurück. Erst damit endet die Sitzung dort.
   */
  logout() {
    this.abmeldenOffen = { kennung: this.getCurrentUserId() };
    // Use the API logout endpoint which properly handles both Keycloak and managed users
    this.http.post(`${environment.baseUrl}/api/auth/logout`, {}, {
      withCredentials: true
    }).subscribe({
      next: (response: any) => this.abgemeldet(response?.redirectUrl, response?.abmeldeFormular),
      error: (err) => {
        // Die Sitzung ist schon zu Ende (401, auch auf eine andere Anfrage): abgemeldet.
        if (err?.status === 401 || this.getUserInfo()?.isAuthenticated === false) {
          this.abgemeldet();
          return;
        }
        console.error('Logout failed:', err);
        // Nicht als abgemeldet zeigen: Das Cookie gilt weiter, nach dem Neuladen wäre die Person
        // wieder angemeldet. Der Hinweis bleibt stehen, bis jemand reagiert.
        this.abmeldenHinweis = this.snackBar.open(ABMELDEN_GESCHEITERT, 'Noch einmal');
        this.abmeldenHinweis.onAction().subscribe(() => this.logout());
      }
    });
  }

  private abgemeldet(ziel?: string, formular?: AbmeldeFormular | null): void {
    this.lokalesEntfernen();
    this.setUserInfo(BESUCHER);
    if (formular?.action && formular.felder) {
      this.formularAbschicken(formular);
    } else {
      this.wechseln(ziel || '/');
    }
  }

  /** Alles, was im Browser zu dieser Anmeldung gehört. */
  private lokalesEntfernen(): void {
    this.abmeldenOffen = null;
    this.abmeldenHinweis?.dismiss();
    this.abmeldenHinweis = null;
    // Der Merker der angezeigten Meilensteine gilt nur für diese Anmeldung (#351).
    merkerEntfernen();
    // Die Wegmarken auf dem Gerät gelten wie der Merker nur für diese Anmeldung (Jura 28.11.).
    wegmarkenGeraetEntfernen();
    // Der Häppchen-Stand im Browser (Spickzettel, geübte Arten, „Später“), Jura 08.12.
    haeppchenGeraetEntfernen();
    // Der Kommentar-Entwurf im Tab gehört zu dieser Anmeldung (E1); ein noch offenes Formular
    // sichert ihn nicht neu.
    kommentarEntwurfSperren();
    // Proben aus dem Probiermodus, die nach der Anmeldung noch nicht entschieden sind (Jura 09.12.).
    probeLoeschen();
    // Was auf der Karte „Dein nächster Schritt“ weggeklickt ist, gehört zu dieser Anmeldung (#789).
    weggeklicktEntfernen();
    // „Zuletzt von dir genutzt“ gehört zu dieser Anmeldung (Jura 28.11.).
    zuletztGenutztEntfernen();
    // Der Merker einer Einladung mit Team trägt einen bis zu drei Tage gültigen Code: Auf einem
    // geteilten Gerät soll ihn die nächste Person nicht vorfinden.
    teamMerkerLoeschen();
    // Antworten des vorigen Kontos (meine Teams, eigene Beiträge) liegen bis zu fünf Minuten im
    // Zwischenspeicher der Abfragen; ein anderer Reiter lädt beim Kontowechsel nicht neu.
    cacheVerwerfen();
  }

  /** Verstecktes Formular als POST abschicken (verlässt die App); eigene Methode für Tests. */
  private formularAbschicken(formular: AbmeldeFormular): void {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = formular.action;
    form.style.display = 'none';
    for (const [name, wert] of Object.entries(formular.felder)) {
      const feld = document.createElement('input');
      feld.type = 'hidden';
      feld.name = name;
      feld.value = wert;
      form.appendChild(feld);
    }
    document.body.appendChild(form);
    form.submit();
  }

  /** Seite neu laden, ganz ohne den Zustand der App; eigene Methode, damit Tests sie ersetzen. */
  private wechseln(ziel: string): void {
    window.location.href = ziel.startsWith('http') ? ziel : `${window.location.origin}${ziel}`;
  }

  /**
   * Fragt das BFF nach der Person. Besucher bekommen 200 mit isAuthenticated = false statt
   * 401 (sitzung.ts); dann liefert und setzt das hier den Besucher, ohne Kennung und Rechte.
   */
  fetchUserInfo(): Observable<UserInfo> {
    return this.http.get<UserInfo>(`${environment.baseUrl}/api/user-info`, {
      withCredentials: true // Ensure cookies are sent
    }).pipe(
      map((userInfo): UserInfo => meldetAnmeldung(userInfo)
        ? userInfo
        : BESUCHER),
      tap((userInfo) => this.setUserInfo(userInfo)) // Update user info
    );
  }

  setUserInfo(userInfo: UserInfo) {
    // Abmelden war gewünscht, und die Sitzung ist inzwischen vorbei oder gehört einem anderen
    // Konto: Das Lokale der vorigen Person geht, bevor die App das neue Konto kennt.
    const offen = this.abmeldenOffen;
    if (offen && (!userInfo?.isAuthenticated || userInfo.userId !== offen.kennung)) {
      this.lokalesEntfernen();
    } else if (!offen && this.kontoGewechselt(userInfo)) {
      // Ein anderer Reiter hat auf diesem Gerät ein anderes Konto angemeldet: Das Lokale des
      // vorigen Kontos geht, sobald dieser Reiter es merkt. Eine abgelaufene Sitzung (ohne
      // neues Konto) löscht dagegen nichts: Entwürfe bleiben für die Rückkehr.
      this.lokalesEntfernen();
    }
    const bisher = this.userInfoSubject.value;
    this.userInfoSubject.next(userInfo);
    // Werte der Schalter je Person (Stufen intern und 50/50): Wechselt die Anmeldung zwischen
    // zwei bekannten Ständen, gilt der geladene Stand nicht mehr. Der erste bekannte Stand
    // (vorher null) braucht das nicht: Die erste Abfrage hatte schon das Cookie dabei.
    if (bisher && (bisher.userId ?? null) !== (userInfo?.userId ?? null)) {
      // Teil-Attrappen in Komponenten-Specs kennen die Methode nicht
      this.funktionen.anmeldungGewechselt?.();
    }
  }

  private kontoGewechselt(neu: UserInfo): boolean {
    const bisher = this.userInfoSubject.value;
    // neu kann null sein: der noch unbekannte Anmeldestand (wie der Startwert des Subjects)
    return !!bisher?.isAuthenticated && !!bisher.userId && !!neu?.isAuthenticated && !!neu.userId && neu.userId !== bisher.userId;
  }

  getUserInfo(): UserInfo | null {
    return this.userInfoSubject.value;
  }

  getCurrentUserId(): string | null {
    const userInfo = this.getUserInfo();
    return userInfo?.userId || null;
  }
}

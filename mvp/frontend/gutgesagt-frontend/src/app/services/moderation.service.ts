import { EigeneTexte, TextSchluessel } from '../eigene-texte/eigene-texte.service';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { MeldegrundWert } from '../shared/meldegruende';
import { SperrgrundWert } from '../shared/sperrgruende';
import { stillerKontext } from '../shared/selbst-nachladen';

/** Ein Schalter (#708, Glossar „Schalter“): wirksam nur mit Obergrenze und Admin-Wert. */
export interface Schalter {
  name: string;
  erklaerung: string;
  umgebungsvariable: string;
  /** Server erlaubt (Umgebungsvariable). */
  obergrenze: boolean;
  admin_wert: boolean;
  wirksam: boolean;
  dsfa_hinweis: string | null;
  /** Abschnitt der Admin-Seite (Backend schalter_service.GRUPPEN). */
  gruppe: string;
  /** Hinweis steht und der Schalter ist nicht rechtlich freigegeben. */
  wartet_auf_recht: boolean;
  /** Name auf der Admin-Seite (ältere Dienste: fehlt). */
  titel?: string;
  /** Eigener Schalter, den der Bereichsschalter nicht mitsetzt. */
  einzeln?: boolean;
  /** Paket, von dem andere Schalter im Bereich abhängen. */
  paket?: boolean;
  /** Schalter, ohne den dieser nicht wirkt. */
  voraussetzung?: string | null;
  /**
   * Stufe (Glossar „Stufe“, Anteils-Schalter): aus, intern, haelfte (50/50), an. admin_wert und
   * wirksam meinen „an“, also für alle. Ältere Server: fehlt, dann gilt admin_wert.
   */
  stufe?: Stufe;
  /** Ob intern und 50/50 gehen; false: nur aus und an. Ältere Server: fehlt (nur aus und an). */
  gestaffelt?: boolean;
  /** Release-Schalter oder Instanz-Option (Glossar). Ältere Server: fehlt, dann Option. */
  zweck?: 'release' | 'option';
}

export type Stufe = 'aus' | 'intern' | 'haelfte' | 'an';

/** Ein Konto der intern-Liste (Glossar „intern“): nur die Kennung, dazu der Anzeigename, falls bekannt. */
export interface InternEintrag {
  kennung: string;
  anzeigename?: string | null;
  eingetragen_am: string;
}

/** Ein Konto der Widerspruchsliste (Art. 21, Glossar „Widerspruchsliste“): Kennung und Tag des Eingangs. */
export interface WiderspruchEintrag {
  kennung: string;
  anzeigename?: string | null;
  /** JJJJ-MM-TT */
  eingegangen_am: string;
}

/** Eine Admin-Einstellung mit Textwert, etwa ``aktuelle_saison`` (Teams). */
export interface Einstellung {
  name: string;
  erklaerung: string;
  wert: string;
  standard: string;
  max_laenge: number;
  /** Warum der Wert gerade nicht gilt, etwa weil eine Saison läuft (#782); fehlt sonst. */
  hinweis?: string | null;
  /** Eine laufende Saison ersetzt den Wert gerade; die Seite klappt ihn zu. Fehlt bei älteren Servern. */
  ersetzt?: boolean;
}

export interface SchalterListe {
  schalter: Schalter[];
  /** Admin-Einstellungen mit Textwert; fehlt bei älteren Servern. */
  einstellungen?: Einstellung[];
  /** intern-Liste; Admins sind ohne Eintrag intern. Fehlt bei älteren Servern. */
  intern?: InternEintrag[];
  /** Widerspruchsliste (Art. 21); fehlt bei älteren Servern. */
  widerspruch?: WiderspruchEintrag[];
}

export interface ReportContentRequest {
  content_id: string;
  content_type: string;
  reason: MeldegrundWert;
  description?: string;
  melder_name: string | null;
  melder_email: string | null;
  guter_glaube: true;
  /** Angemeldet: Bestaetigung und Entscheidung an die Adresse des Kontos (UX-Review B17). */
  bestaetigung_an_konto?: boolean;
}

/**
 * Eine neue Meldung, wie der Meldedialog sie abschickt. Name und E-Mail-Adresse
 * sind freiwillig, die Erklaerung guten Glaubens Pflicht (Art. 16 Abs. 2 DSA, #438).
 */
export interface NeueMeldung {
  contentId: string;
  contentType: string;
  reason: MeldegrundWert;
  description?: string;
  melderName: string | null;
  melderEmail: string | null;
  guterGlaube: true;
  /** Angemeldet: Die Adresse nimmt der Suchdienst aus dem Konto, nie aus dem Dialog. */
  bestaetigungAnKonto?: boolean;
}

export interface ReportContentResponse {
  success: boolean;
  message: string;
  /** Ob an der Meldung eine Adresse fuer Bestaetigung und Entscheidung steht (fehlt bei aelterem Backend). */
  mit_email?: boolean;
  /** Doppelmeldung derselben Person: nichts neu angelegt (Review zu #670). */
  schon_gemeldet?: boolean;
}

export interface ContentReport {
  id: string;
  content_id: string;
  content_type: string;
  reason: string;
  description: string | null;
  reported_by_user_id: string | null;
  reported_by_session_id: string | null;
  /** Anzeigename der meldenden bzw. bearbeitenden Person, wenn bekannt (nur Admin-Listen). */
  reported_by_name?: string | null;
  reviewed_by_name?: string | null;
  created: string;
  status: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  resolution_notes?: string | null;
  /** Angaben der meldenden Person (#438); null, wenn keine oder vor #438. */
  melder_name?: string | null;
  melder_email?: string | null;
  /** Eigene Nachricht eines Admins an die meldende Person, beim Abweisen oder Sperren (16.12.2026). */
  nachricht_an_melder?: string | null;
  guter_glaube?: boolean | null;
  // Der gemeldete Beitrag, wie die Moderation ihn liest -- auch gesperrt.
  // null, wenn er nicht mehr existiert.
  content?: GemeldeterBeitrag | null;
  /** Satz-Feed (content_type feed_satz): der gemeldete Satz; null, wenn es ihn nicht mehr gibt. */
  satz?: string | null;
  /**
   * Nur an Posts (Anregungen #804): sichtbare Posts mit demselben Link oder demselben
   * „Gepostet von“. Die Meldung erfasst sie mit; Sperren nimmt sie auf Wunsch mit.
   */
  verwandte_posts?: VerwandterPost[];
}

export interface VerwandterPost {
  id: string;
  title: string | null;
  /** 'link' und/oder 'gepostet_von' */
  gruende: string[];
}

export interface GemeldeterBeitrag {
  status?: string;
  /** Nur in GET /moderation/gesperrt: die aktive Sperre; null bei Sperren vor #448. */
  sperre?: SperreFuerAdmins | null;
  [feld: string]: any;
}

/** Ergebnis der erneuten Prüfung nach einem Widerspruch. */
export type Pruefergebnis = 'sperre_bleibt' | 'entsperrt';

/** Eine Sperre, wie die Moderation sie sieht (#448). */
export interface SperreFuerAdmins {
  id: string;
  sperrgrund: string;
  begruendung: string;
  gesperrt_am: string | null;
  /** Ohne Autor sieht niemand die Sperrnachricht. */
  ohne_kontaktdaten: boolean;
  widerspruch: string | null;
  widerspruch_am: string | null;
  widerspruch_offen: boolean;
  pruefergebnis: Pruefergebnis | null;
  pruefung_begruendung: string | null;
  geprueft_am: string | null;
}

export interface PendingReportsResponse {
  total: number;
  reports: ContentReport[];
}

export interface SperreResponse {
  success: boolean;
  message: string;
  /** Anregungen (#804): wie viele verwandte Posts mitgesperrt wurden. */
  verwandte_gesperrt?: number;
}

/** Gesperrte Beiträge, auch ohne Meldung (GET /moderation/gesperrt). */
export interface GesperrteResponse {
  total: number;
  beitraege: GemeldeterBeitrag[];
}

/**
 * Name und/oder E-Mail-Adresse der meldenden Person (#494). Gesucht wird die ganze
 * Angabe ohne Rücksicht auf Groß- und Kleinschreibung; sind beide angegeben, müssen
 * beide passen.
 */
export interface MelderSuche {
  email: string | null;
  name: string | null;
}

/** Bearbeitete und abgewiesene Meldungen sind gelöscht, offene ohne Name und E-Mail-Adresse. */
export interface AngabenGeloescht {
  geloescht: number;
  angaben_entfernt: number;
}

/** Ein offener Löschauftrag nach dem Widerruf der Art.-9-Einwilligung (Glossar „Löschauftrag“). */
export interface Loeschauftrag {
  id: string;
  /** Kennung der Person; Admins sehen sie (Glossar „Kennung“). */
  user_id: string;
  anzeigename: string | null;
  /** Jüngster Widerruf; widerruft die Person nach einer neuen Einwilligung erneut, bleibt es ein Auftrag. */
  widerrufen_am: string;
  angelegt_am: string;
  frist: string;
  ueberfaellig: boolean;
  /** Neue Einwilligung nach dem jüngsten Widerruf; was ab da kam, bleibt. Sonst null. */
  neu_eingewilligt_am: string | null;
  /** Die Person hat ihre Texte selbst durchgesehen und den Rest bestätigt; null: von Hand. */
  bestaetigt_am?: string | null;
  /** Texte, die seither neu oder geändert sind. */
  neu_seit_bestaetigung?: number;
  /** Ganz gelöschte Texte, von der Person und von Admins. */
  geloescht?: number;
}

/** Konto löschen in der App (Glossar „Löschantrag“): ein Admin löscht von Hand nach dem Löschkonzept. */
export interface Loeschantrag {
  id: string;
  user_id: string;
  anzeigename: string | null;
  beantragt_am: string;
  frist: string;
  ueberfaellig: boolean;
  /** Die Person hat ihre Texte selbst durchgesehen und den Rest bestätigt; null: von Hand. */
  bestaetigt_am?: string | null;
  /** Texte, die seither neu oder geändert sind. */
  neu_seit_bestaetigung?: number;
  /** Ganz gelöschte Texte, von der Person und von Admins. */
  geloescht?: number;
}

/** Löschauftrag (nach dem Widerruf) oder Löschantrag (Konto löschen). */
export type LoeschVorgang = 'auftrag' | 'antrag';

export interface LoeschauftraegeResponse {
  frist_tage: number;
  auftraege: Loeschauftrag[];
  /** Fehlt bei einem älteren Dienst. */
  antrag_frist_tage?: number;
  loeschantraege?: Loeschantrag[];
  /** Die Anträge ließen sich nicht lesen; die Aufträge stehen trotzdem da. */
  antraege_fehler?: boolean;
}

/** Was der Löschablauf geändert hat. */
export interface LoeschauftragAusgefuehrt {
  beitraege: number;
  einwuerfe: number;
  saetze: number;
}

/** Satz-Feed: ein freigegebener Satz für die Moderation, ohne Kennung der Autorin. */
export interface FreigegebenerFeedSatz {
  satz_id: string;
  satz: string;
  freigegeben_am: string;
  /** Ab wann er auf der Startseite steht (Freigabe plus Wartezeit). */
  erscheint_am: string;
}

@Injectable({
  providedIn: 'root'
})
export class ModerationService {
  private baseUrl = `${environment.baseUrl}/api/v1/moderation`;

  constructor(
    private http: HttpClient
  ) {}

  reportContent(meldung: NeueMeldung): Observable<ReportContentResponse> {
    const request: ReportContentRequest = {
      content_id: meldung.contentId,
      content_type: meldung.contentType,
      reason: meldung.reason,
      description: meldung.description,
      melder_name: meldung.melderName,
      melder_email: meldung.melderEmail,
      guter_glaube: meldung.guterGlaube,
      ...(meldung.bestaetigungAnKonto ? { bestaetigung_an_konto: true } : {}),
    };

    return this.http.post<ReportContentResponse>(`${this.baseUrl}/report`, request);
  }

  getPendingReports(limit: number = 50, offset: number = 0): Observable<PendingReportsResponse> {
    // Backwards compatibility - calls getReports with 'pending' status
    return this.getReports('pending', limit, offset);
  }

  getReports(
    status: 'pending' | 'reviewed' | 'dismissed' | 'all' = 'pending',
    limit: number = 50,
    offset: number = 0,
    still = false
  ): Observable<PendingReportsResponse> {
    // Add cache-busting timestamp to prevent browser caching
    const timestamp = new Date().getTime();

    return this.http.get<PendingReportsResponse>(
      `${this.baseUrl}/reports?status=${status}&limit=${limit}&offset=${offset}&_t=${timestamp}`,
      {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        },
        context: still ? stillerKontext() : undefined
      }
    );
  }

  /** Sperren verlangt Sperrgrund und Begründung; beides erfährt der Autor (#448). */
  sperren(
    contentId: string,
    sperrgrund: SperrgrundWert,
    begruendung: string,
    verwandte: readonly string[] = [],
    nachrichtAnMelder?: string,
  ): Observable<SperreResponse> {
    return this.http.put<SperreResponse>(`${this.baseUrl}/content/${contentId}/sperren`, {
      sperrgrund,
      begruendung,
      // Verwandte Posts mit demselben Grund (#804); der Suchdienst nimmt nur wirklich verwandte
      ...(verwandte.length ? { verwandte } : {}),
      // Eigene Nachricht an die meldenden Personen mit Adresse (16.12.2026), getrennt von der Begründung
      ...(nachrichtAnMelder ? { nachricht_an_melder: nachrichtAnMelder } : {}),
    });
  }

  /** Nach einem Widerspruch erneut geprüft: Die Sperre bleibt. */
  sperreBestaetigen(sperreId: string, begruendung: string): Observable<SperreResponse> {
    return this.http.put<SperreResponse>(`${this.baseUrl}/sperren/${sperreId}/bestaetigen`, {
      begruendung,
    });
  }

  /**
   * Eine Aussage endgueltig entfernen (nur Admins): samt Verweisen, Stimmen und Varianten,
   * offene Meldungen zu ihr gelten danach als bearbeitet (moderation_service.delete_content).
   */
  aussageEntfernen(aussageId: string): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.baseUrl}/content/statement/${encodeURIComponent(aussageId)}`,
    );
  }

  entsperren(contentId: string): Observable<SperreResponse> {
    return this.http.put<SperreResponse>(`${this.baseUrl}/content/${contentId}/entsperren`, {});
  }

  /** ``still``: Hintergrund-Abfrage, frisch statt aus dem Cache, ohne Umleitung bei 401 (STILLE_ABFRAGE). */
  getGesperrte(still = false): Observable<GesperrteResponse> {
    return this.http.get<GesperrteResponse>(`${this.baseUrl}/gesperrt`, { context: still ? stillerKontext() : undefined });
  }

  /** Offene Löschaufträge, die mit der frühesten Frist zuerst. */
  getLoeschauftraege(still = false): Observable<LoeschauftraegeResponse> {
    return this.http.get<LoeschauftraegeResponse>(`${this.baseUrl}/loeschauftraege`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /**
   * Den Löschablauf für einen Auftrag ausführen: Beiträge anonymisieren, eigene Einwürfe
   * löschen, Sätze an fremden Einwürfen mit Platzhalter. Danach ist der Auftrag erledigt.
   */
  loeschauftragAusfuehren(id: string, durchgesehen = false): Observable<LoeschauftragAusgefuehrt> {
    return this.http.post<LoeschauftragAusgefuehrt>(`${this.baseUrl}/loeschauftraege/${encodeURIComponent(id)}/ausfuehren`, { durchgesehen });
  }

  /** Nach der Löschung von Hand: den Löschantrag entfernen. */
  loeschantragErledigt(id: string, durchgesehen = false): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/loeschauftraege/antraege/${encodeURIComponent(id)}/erledigt`, { durchgesehen });
  }

  /** Die Person hat per Mail zurückgezogen: Es bleibt nur der Tag, ohne Kennung. */
  loeschTexte(vorgang: LoeschVorgang, id: string): Observable<EigeneTexte> {
    return this.http.get<EigeneTexte>(this.loeschTexteUrl(vorgang, id));
  }

  loeschTextLoeschen(vorgang: LoeschVorgang, id: string, text: TextSchluessel): Observable<void> {
    return this.http.post<void>(`${this.loeschTexteUrl(vorgang, id)}/loeschen`, text);
  }

  private loeschTexteUrl(vorgang: LoeschVorgang, id: string): string {
    const antrag = vorgang === 'antrag' ? '/antraege' : '';
    return `${this.baseUrl}/loeschauftraege${antrag}/${encodeURIComponent(id)}/inhalte`;
  }

  loeschantragZurueckgezogen(id: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/loeschauftraege/antraege/${encodeURIComponent(id)}/zurueckgezogen`, {});
  }

  /** Stand aller Schalter (#708): Obergrenze, Admin-Wert, wirksam. */
  getSchalter(still = false): Observable<SchalterListe> {
    return this.http.get<SchalterListe>(`${this.baseUrl}/schalter`, { context: still ? stillerKontext() : undefined });
  }

  /** Admin-Wert setzen; Einschalten über die Obergrenze hinaus lehnt der Server mit 409 ab. */
  schalterSetzen(name: string, an: boolean): Observable<SchalterListe> {
    return this.http.put<SchalterListe>(`${this.baseUrl}/schalter/${encodeURIComponent(name)}`, { an });
  }

  /** Stufe setzen (Anteils-Schalter); 409: Server erlaubt nicht, 422: Stufe hier nicht möglich. */
  stufeSetzen(name: string, stufe: Stufe): Observable<SchalterListe> {
    return this.http.put<SchalterListe>(`${this.baseUrl}/schalter/${encodeURIComponent(name)}/stufe`, { stufe });
  }

  /** Eine Kennung auf die intern-Liste setzen; 422: keine Kennung. */
  internEintragen(kennung: string): Observable<SchalterListe> {
    return this.http.post<SchalterListe>(`${this.baseUrl}/schalter/intern`, { kennung });
  }

  /** Eine Kennung von der intern-Liste nehmen. */
  internAustragen(kennung: string): Observable<SchalterListe> {
    return this.http.delete<SchalterListe>(`${this.baseUrl}/schalter/intern/${encodeURIComponent(kennung)}`);
  }

  /** Eine Kennung auf die Widerspruchsliste setzen; ohne Tag gilt heute. 422: keine Kennung oder Tag in der Zukunft. */
  widerspruchEintragen(kennung: string, eingegangenAm: string | null): Observable<SchalterListe> {
    return this.http.post<SchalterListe>(`${this.baseUrl}/schalter/widerspruch`, {
      kennung,
      ...(eingegangenAm ? { eingegangen_am: eingegangenAm } : {}),
    });
  }

  /** Eine Kennung von der Widerspruchsliste nehmen. */
  widerspruchAustragen(kennung: string): Observable<SchalterListe> {
    return this.http.delete<SchalterListe>(`${this.baseUrl}/schalter/widerspruch/${encodeURIComponent(kennung)}`);
  }

  /** Bereichsschalter: alle Schalter des Bereichs außer den einzelnen an oder aus; 404: unbekannt. */
  bereichSetzen(bereich: string, an: boolean): Observable<SchalterListe> {
    return this.http.put<SchalterListe>(`${this.baseUrl}/schalter/bereich/${encodeURIComponent(bereich)}`, { an });
  }

  /** Textwert einer Einstellung setzen (etwa aktuelle_saison); 422: ungültig, 404: unbekannt. */
  einstellungSetzen(name: string, wert: string): Observable<SchalterListe> {
    return this.http.put<SchalterListe>(`${this.baseUrl}/schalter/einstellungen/${encodeURIComponent(name)}`, { wert });
  }

  /**
   * Alle Meldungen mit diesen Angaben der meldenden Person (Auskunft, #494). POST, damit
   * Name und E-Mail-Adresse nicht in der Adresse und damit nicht in Logs stehen.
   */
  meldungenEinerPerson(suche: MelderSuche): Observable<PendingReportsResponse> {
    return this.http.post<PendingReportsResponse>(`${this.baseUrl}/melder/meldungen`, suche);
  }

  /**
   * Die Angaben der Person an ihren Meldungen löschen (#494): nur die gezeigten
   * Meldungen (`meldungIds`), die noch zu den Angaben passen. Nach einer Suche nur mit
   * dem Namen verlangt das Backend `dieselbePerson`: Der Admin hat bestätigt, dass alle
   * Treffer zu einer Person gehören.
   */
  angabenLoeschen(suche: MelderSuche, meldungIds: string[], dieselbePerson = false): Observable<AngabenGeloescht> {
    return this.http.post<AngabenGeloescht>(`${this.baseUrl}/melder/angaben-loeschen`, {
      ...suche,
      meldung_ids: meldungIds,
      dieselbe_person: dieselbePerson,
    });
  }

  /**
   * Eine offene Meldung zu einem schon gesperrten Beitrag schließen: Sie steht danach auf
   * bearbeitet, die meldende Person bekommt die Mail „gesperrt“; keine neue Sperre.
   */
  /** Satz-Feed: freigegebene Sätze, die warten oder auf der Startseite stehen (ohne Namen). */
  feedSaetze(): Observable<FreigegebenerFeedSatz[]> {
    return this.http.get<FreigegebenerFeedSatz[]>(`${this.baseUrl}/feed-saetze`);
  }

  /** Satz-Feed: einen Satz dauerhaft von der Startseite nehmen, mit oder ohne Meldung; der Grund geht an die Autorin. */
  satzAusDemFeed(satzId: string, grund: SperrgrundWert): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/feed-satz/${encodeURIComponent(satzId)}/aus-dem-feed`, { grund });
  }

  meldungSchliessen(reportId: string): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/reports/${encodeURIComponent(reportId)}/schliessen`, {});
  }

  /**
   * Meldung abweisen. Der Suchdienst liest ``notes`` als Query-Parameter (``notes: Optional[str]``
   * ohne Body in api/v1/moderation.py); im Body ging die Begründung bisher verloren.
   */
  /** ``nachrichtAnMelder`` steht im Rumpf, nicht in der Adresse wie notes (Zugriffsprotokolle). */
  dismissReport(reportId: string, notes?: string, nachrichtAnMelder?: string): Observable<any> {
    return this.http.put(
      `${this.baseUrl}/reports/${reportId}/dismiss`,
      nachrichtAnMelder ? { nachricht_an_melder: nachrichtAnMelder } : {},
      { params: notes ? { notes } : {} }
    );
  }
}

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PunkteflugMeldungService } from '../shared/punkteflug/punkteflug-meldung.service';
import type { PunkteflugAntwort } from '../shared/punkteflug/punkteflug';
import { mitCc0Wortlaut } from '../shared/consent-hinweis';
import { environment } from '../../environments/environment';
import { LoggingService } from './logging.service';
import type { AussageInAnfrage, AussageInAntwort } from '../beitragsformular/aussage-fuer-anfrage';
import { PostResult } from './dtos/searchDtos';

/** Worauf der Post antwortet (statement_id, statement_text, themen) ist optional (#619). */
export interface AddPostRequest extends AussageInAnfrage {
  post: {
    title: string;
    text: string;
    /** Der Name der Plattform, wie die Karte ihn zeigt (etwa "Instagram"). */
    platform: string;
    /** Wer den Post auf der Plattform veroeffentlicht hat - nicht der Autor in Gut gesagt. */
    author?: string | null;
    url: string;
    /** Anregungen (#804): nur mit dem Schalter `anregungen`, alles in eigenen Worten. */
    kniffe?: string[];
    lernpunkte?: string[];
    kopiervorlage?: string | null;
  };
}

/** Die ID und woran der Post jetzt haengt (#619). */
export interface AddPostResponse extends AussageInAntwort {
  id: string;
  /** Flug und Level (Schalter punkteflug, #564); null oder fehlend ohne */
  punkteflug?: PunkteflugAntwort | null;
}

@Injectable({
  providedIn: 'root',
})
export class PostService {
  private baseApiUrl = `${environment.baseUrl}/api/v1/post`;
  private readonly punkteflug = inject(PunkteflugMeldungService);

  constructor(
    private http: HttpClient,
    private logger: LoggingService,
  ) {}

  addPost(request: AddPostRequest): Observable<AddPostResponse> {
    this.logger.debug('Adding new post:', request.post.title);
    return this.http
      .post<AddPostResponse>(`${this.baseApiUrl}/addPost`, mitCc0Wortlaut(request))
      .pipe(tap((antwort) => this.punkteflug.melden(antwort?.punkteflug)));
  }

  /** Ein Post per ID, flach wie bei /commentary/getById - kein Suchergebnis. */
  getPostById(id: string): Observable<PostResult> {
    return this.http.get<PostResult>(`${this.baseApiUrl}/getById`, { params: { post_id: id } });
  }
}

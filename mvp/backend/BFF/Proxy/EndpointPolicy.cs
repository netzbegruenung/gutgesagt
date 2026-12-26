namespace BFF.Proxy;

/// <summary>
/// Eine Quelle fuer die Frage, wie das BFF einen Pfad behandelt.
///
/// Vorher lagen dieselben Listen in vier Dateien mit drei Bedeutungen und
/// unterschiedlichen Eintraegen: IdentityHeaderTransform (setzt X-User: anonymous),
/// Program.cs (der eigentliche Auth-Gate), mvp/shared/PublicEndpoints.cs (toter Code,
/// in keiner .csproj) und public-endpoints.ts (Frontend, unterdrueckt nur den Redirect
/// auf /login). Die Divergenzen fielen nicht auf, weil keine Liste die andere prueft.
///
/// Hier stehen jetzt die beiden Mengen, die serverseitig etwas entscheiden. Das
/// Frontend behaelt seine eigene Liste -- sie beantwortet eine andere Frage
/// (Redirect ja/nein) und enthaelt deshalb bewusst auch Pfade, die nicht oeffentlich
/// sind; siehe den Kommentar dort.
/// </summary>
public static class EndpointPolicy
{
    /// <summary>
    /// Endpunkte, die ohne Anmeldung erreichbar sind und einen anonymen Nutzer bekommen.
    /// Speist sowohl den Auth-Gate in Program.cs als auch die Anonymous-Zuweisung im
    /// IdentityHeaderTransform -- beide sahen das vorher unterschiedlich.
    /// </summary>
    public static readonly string[] AllowAnonymous =
    {
        "/api/v1/search/",
        // anonymer Zugriff auf neue Inhalte; deckt auch /recent/fangkorb ab (Fangkorb
        // diese Woche: nur grobe Zahlen, ohne Einwurf und ohne Person)
        "/api/v1/content/recent",
        // Ein Beitrag unter seiner eigenen Adresse (/beitrag/:id, #300), lesbar wie in
        // der Suche. Nur dieses Praefix: Loeschen (DELETE /api/v1/content/{id}) bleibt
        // hinter dem Gate.
        "/api/v1/content/beitrag",
        "/api/v1/usage/content/",        // anonyme Nutzungserfassung
        "/api/v1/usage/trending",        // anonymer Zugriff auf Trending
        // Ob die Punkte eingeschaltet sind (UX-Review B20): ein Schalter, keine Person.
        // Nur dieser Pfad; /api/v1/usage/users/me/* bleibt hinter dem Gate.
        "/api/v1/usage/punkte/status",
        // Welche Funktionen hinter einem Schalter an sind (#756): nur lesend, ohne Person.
        // Die Admin-Seite der Schalter liegt unter /api/v1/moderation/schalter.
        "/api/v1/funktionen",
        // Balken der laufenden Saison (#782): nur Summen, ohne Person. Nur dieser Pfad;
        // die Pflege unter /api/v1/moderation/saisons bleibt hinter dem Gate.
        "/api/v1/saisons/aktuell",
        // Konter-Probe (#786): Proben fuer das Spiel ohne Konto, nur lesend; der Tipp
        // bleibt im Browser. Hinter dem Schalter konter_probe, aus antwortet sie mit 404.
        "/api/v1/konter-probe",
        // Anregungen (#804): sichtbare Posts mit Kniff und Lernpunkten, nur lesend und
        // wie die Suche ohne Namen fuer Besucher. Hinter dem Schalter anregungen; aus: 200 mit aktiv=false.
        "/api/v1/anregungen",
        // Saal-Spruch: nur der oeffentliche Text, ohne Person. Nur dieser Pfad;
        // die Pflege unter /api/v1/moderation/saal-sprueche bleibt hinter dem Gate.
        "/api/v1/saal-spruch/heute",
        // Kontern-Haeppchen der Woche: nur oeffentlicher Uebungstext, ohne Person. Nur
        // dieser Pfad; die Pflege unter /api/v1/moderation/haeppchen bleibt hinter dem Gate.
        "/api/v1/haeppchen/woche",
        // Geuebte Haeppchen (#935): +1 je Woche und Art, ohne Kennung und Tipp, auch ohne
        // Konto. Aus oder unpassend antwortet er 200 mit gezaehlt: false, nie 404.
        "/api/v1/haeppchen/gezaehlt",
        // Neutraler Sammelpfad (#799): Meldungen ohne Konto, die Art steht nur im Body,
        // damit Zugriffsprotokolle keinen Rueckschluss zulassen. "Ja, gepostet" hinter dem
        // Not-Aus gepostet_ohne_konto; "danke" (Beitrag nur im Body, Variante B) hinter
        // wirkungs_echo und danke_ohne_konto. Aus antwortet er mit 404.
        "/api/v1/ereignis",
        // Ankuenfte je Kampagnenwort und Tag: das Wort steht nur im Body, gezaehlt wird
        // ohne Kennung. Hinter dem Schalter k_ankuenfte, aus antwortet er 200 mit
        // gezaehlt: false. Die Zahlen unter /api/v1/ankuenfte sind admin-only.
        "/api/v1/ankunft",
        // Erster Weg je Kampagnenwort und Tag: Wort und Schritt nur im Body, ohne Kennung.
        // Erster Weg (k_erster_weg); nicht Gezaehltes antwortet 200 mit gezaehlt: false. Die Summen unter
        // /api/v1/erste-wege sind admin-only.
        "/api/v1/erster-weg",
        "/api/v1/moderation/report",     // anonyme Meldung (DSA Art. 16)
        // Feedback an das Team, auch von Besuchern. Nur das Senden: die Liste unter
        // /api/v1/feedback ist admin-only und bleibt hinter dem Gate.
        "/api/v1/feedback/senden",
        // Suchrueckmeldung ("Passt nicht zu meiner Suche"), auch von Besuchern. Nur das
        // Senden: Liste, erledigt und Loeschen unter /api/v1/suchrueckmeldung sind admin-only.
        "/api/v1/suchrueckmeldung/senden",
        // Update-Mail abbestellen (Schalter update_mail; wirkt auch ohne ihn): Wer den
        // Link in der Mail oeffnet oder der Mailanbieter (List-Unsubscribe-Post, RFC 8058)
        // ist nicht angemeldet. Nur dieser Pfad, abgemeldet wird nur per POST mit signiertem Token
        // (GET leitet nur zur Seite weiter); Einwilligung
        // unter /api/v1/update-mail/einwilligung und die Admin-Seite bleiben hinter dem Gate.
        "/api/v1/update-mail/abbestellen",
        // Ob der Absatz "Neuigkeiten per Mail" in der Datenschutzerklaerung steht (Schalter an
        // oder Antworten gespeichert); nur zwei Wahrheitswerte, nur lesend.
        "/api/v1/update-mail/datenschutz",
        // Ob der Absatz zur Merkliste in der Datenschutzerklaerung steht (Schalter an oder
        // Eintraege gespeichert); nur zwei Wahrheitswerte, nur lesend. Die Merkliste selbst
        // unter /api/v1/merkliste bleibt hinter dem Gate.
        "/api/v1/merkliste/datenschutz",
        // Ebenso fuer den Spickzettel im Konto (spickzettel_konto); der Spickzettel selbst
        // unter /api/v1/spickzettel bleibt hinter dem Gate.
        "/api/v1/spickzettel/datenschutz",
        // Ob der Absatz zum Blockieren in der Datenschutzerklaerung steht (Schalter an oder
        // Eintraege gespeichert); nur zwei Wahrheitswerte, nur lesend. Liste, Blockieren
        // und Aufheben unter /api/v1/blockieren bleiben hinter dem Gate.
        "/api/v1/blockieren/datenschutz",
        // Ebenso fuer die Themenwahlen (themen_gemeinsam): nur ein Wahrheitswert, nur lesend.
        // Waehlen und die eigene Wahl unter /api/v1/statement/themen bleiben hinter dem Gate.
        "/api/v1/statement/themen/datenschutz",
        // "Das will ich" (Schalter uebung_wunsch): Stand samt Zahl ab 5 auf der leeren
        // Uebungs-Seite, von selbst gefragt, also auch ohne Anmeldung. Nur dieser Pfad;
        // Stimme setzen und zuruecknehmen unter /api/v1/uebung-wunsch bleiben hinter dem Gate.
        "/api/v1/uebung-wunsch/stand",
        // Uebungen einreichen (Schalter uebung_einreichen): nur der Stand fuer die
        // Datenschutzerklaerung; Einreichen und Redaktion bleiben hinter dem Gate.
        "/api/v1/uebung-einreichen/stand",
        // Einladungen (#429): Wer den Link oeffnet, hat noch kein Konto. Nur Pruefen und
        // Einloesen; Liste, Anlegen und Abschalten unter /api/v1/einladungen sind admin-only.
        "/api/v1/einladungen/pruefen",
        "/api/v1/einladungen/einloesen",
        // Die Varianten eines Beitrags (#356): Ziel von "N Varianten" an der Karte,
        // die auch Besucher in der Suche sehen. Nur lesen; Speichern laeuft ueber die
        // Formulare und bleibt hinter dem Gate.
        "/api/v1/varianten/",
        // Aehnliche Aussagen unter "Nicht dabei?" auf der Ergebnisseite (#642), auch fuer
        // Besucher. Nur dieser Pfad, nur lesend; /searchStatements und Anlegen bleiben
        // hinter dem Gate.
        "/api/v1/statement/aehnliche",
        // Netz auf Aussage- und Beitragsseite (Schalter detail_netz): nur lesend, ohne
        // Person; aus antwortet es 200 mit aktiv: false.
        "/api/v1/nachbarn/",
        // Nur dieser eine Metrics-Endpunkt, nicht das ganze Praefix: /getMetrics
        // liefert Bestandszaehler fuer die Startseite, die uebrigen sechs sind
        // Kennzahlen fuer Admins und im Backend admin-only. Der frueher hier stehende
        // Eintrag "/api/v1/metrics/" haette alle sieben durchgelassen.
        "/api/v1/metrics/getMetrics",
        // Die eigenen Stimmen zu den Karten einer Liste (EigeneStimmenService): ohne Zutun
        // der Person gefragt, also nie 401 (fail2ban). Ohne Anmeldung antwortet der
        // Suchdienst {}; Abstimmen selbst unter /api/v1/voting/content bleibt hinter dem Gate.
        "/api/v1/voting/votes/batch"
    };
    // Nicht uebernommen: "/api/metrics" stand in allen vier Listen, existiert aber
    // nicht -- der Pfad antwortet 404. Ebenso "/api/user-info" und
    // "/api/check-session": das sind Minimal-APIs, die vor dem Proxy gemappt werden
    // und diesen Gate nie durchlaufen.

    /// <summary>
    /// Endpunkte, die am Rand gar nicht erreichbar sind -- unabhaengig von Anmeldung
    /// und Rechten.
    ///
    /// /api/v1/seeding kann Inhalte neu einspielen, den Seeding-Zustand zuruecksetzen
    /// und laufende Laeufe stoppen, und zwar ohne jede Auth-Dependency. Geloescht wird
    /// der Router trotzdem nicht: mvp/scripts/dev/run-local.sh braucht ihn zum
    /// Aufsetzen von Seed-Content und spricht ihn ueber $SEMANTIC_URL direkt auf Port
    /// 8000 an, also am BFF vorbei. Dev funktioniert damit unveraendert, waehrend der
    /// Weg von aussen zu ist.
    ///
    /// /api/v1/test steht hier als Riegel fuer den Fall, dass der Debug-Router
    /// zurueckkehrt; entfernt ist er bereits.
    ///
    /// /metrics sind die Betriebskennzahlen des Suchdienstes (#420), fuer den Scraper im
    /// internen Netz. Der Proxy leitet jeden Pfad weiter, ohne diesen Eintrag laege der
    /// Endpunkt also auch hinter dem BFF -- und weil er nicht unter /api/v1 liegt und
    /// nicht anonym erlaubt ist, nur fuer Angemeldete. Gemeint sind auch sie nicht.
    /// </summary>
    public static readonly string[] Blocked =
    {
        "/api/v1/seeding",
        "/api/v1/test",
        "/metrics",
        // Linkvorschau (#360): nur fuer den Frontend-nginx, der den Suchdienst im internen
        // Netz direkt aufruft. Von aussen gebraucht wird sie nicht.
        "/api/v1/linkvorschau",
        // Betriebsdaten des Suchdienstes (Qdrant, Platte, Speicher, letztes Backup). Der
        // Endpunkt im HealthController ist entfernt, niemand rief ihn auf; ohne diesen
        // Eintrag leitete YARP den Pfad fuer Angemeldete an den Suchdienst weiter, dessen
        // /stats keine Anmeldung prueft.
        "/api/v1/stats",
        // Schnittstellenbeschreibung des Suchdienstes (FastAPI: Swagger, ReDoc, OpenAPI). Der
        // Proxy leitet jeden Pfad weiter; ohne diese Eintraege bekaeme jedes angemeldete Konto
        // die ganze Schnittstelle samt Admin- und Seeding-Routen beschrieben. Gebraucht wird
        // sie nur beim Entwickeln, direkt am Suchdienst.
        "/docs",
        "/redoc",
        "/openapi.json"
    };

    /// <summary>
    /// Prueft einen Pfad gegen eine der Mengen.
    ///
    /// Zwei Eigenschaften, die beide vorher fehlten:
    ///
    /// 1. Praefix statt Contains. Mit Contains matcht "/api/v1/search/" auch mitten im
    ///    Pfad, etwa in "/api/v1/moderation/reports/api/v1/search/". Der Pfad kommt
    ///    ohne Query-String herein (HttpRequest.Path liefert genau das), sonst wuerde
    ///    "?next=/api/v1/search/" den Gate oeffnen.
    ///
    /// 2. Das Praefix muss an einer Segmentgrenze enden. Sonst deckt der oeffentliche
    ///    Eintrag "/api/v1/moderation/report" auch "/api/v1/moderation/reports" ab --
    ///    die Admin-Liste der Meldungen. Mit dem alten Contains war das ebenso der
    ///    Fall; aufgefallen ist es erst, als ein Test es geprueft hat.
    /// </summary>
    public static bool Matches(string[] endpoints, string? path)
    {
        if (string.IsNullOrEmpty(path))
        {
            return false;
        }

        // Case-insensitiv vergleichen, statt den Pfad vorab kleinzuschreiben: sonst
        // muessten alle Eintraege oben lowercase sein, und ein Eintrag mit Grossbuchstabe
        // (etwa "/api/v1/metrics/getMetrics") wuerde still nie matchen.
        return endpoints.Any(endpoint => IsPrefixAtSegmentBoundary(path, endpoint));
    }

    private static bool IsPrefixAtSegmentBoundary(string path, string endpoint)
    {
        if (!path.StartsWith(endpoint, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        // Eintraege, die selbst auf "/" enden, sind bereits an einer Segmentgrenze.
        if (endpoint.EndsWith('/') || path.Length == endpoint.Length)
        {
            return true;
        }

        return path[endpoint.Length] == '/';
    }

    public static bool IsAnonymousAllowed(string? path) => Matches(AllowAnonymous, path);

    /// <summary>
    /// Prueft den Pfad roh und dekodiert. Kestrel laesst %2F im Request.Path kodiert stehen,
    /// uvicorn dekodiert es vor dem Routing: "/api/v1%2Fstats" ginge sonst als nicht gesperrt
    /// durch und traefe im Suchdienst /api/v1/stats. Nur hier dekodiert, nicht bei
    /// IsAnonymousAllowed: eine Sperre darf strenger greifen, eine Freigabe nicht weiter.
    /// </summary>
    public static bool IsBlocked(string? path)
    {
        if (Matches(Blocked, path))
        {
            return true;
        }

        return path is not null && path.Contains('%') && Matches(Blocked, Uri.UnescapeDataString(path));
    }
}

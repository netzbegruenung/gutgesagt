namespace BFF.Services;

/// <summary>
/// Kommt eine Anfrage, die etwas aendert, aus der eigenen App? Gefragt wird an zwei Stellen:
/// bei <c>POST /api/auth/logout</c>, das das BFF selbst beantwortet, und in der Proxy-Strecke
/// (Program.cs) fuer alles, was an den Suchdienst weitergeht und nicht nur liest
/// (<see cref="ErlaubtOderNurLesend"/>).
///
/// Anlass: Das Anmelde-Cookie geht im Keycloak-Betrieb mit SameSite=None raus. Ein Formular auf
/// einer fremden Seite konnte also per POST abmelden; CORS haelt nur das Lesen der Antwort auf,
/// nicht die Anfrage. Der JSON-Content-Type des Suchdienstes schuetzt die weitergeleiteten
/// Routen nicht: FastAPI liest einen Koerper ohne Content-Type als JSON, und ein Browser
/// schickt so einen Koerper fremd ohne Preflight (api/v1/konten_zusammenfuehren.py im
/// Suchdienst beschreibt den Weg). Routen ohne Koerper erreicht schon ein Formular.
///
/// Erlaubt sind:
/// - die Origins der CORS-Liste (FRONTEND_URL, CORS_ALLOWED_ORIGINS, in Development
///   localhost) -- der Weg, wenn das Frontend das BFF unter eigener Adresse aufruft;
/// - ein Origin mit demselben Hostnamen wie die Anfrage -- der Weg ueber den nginx des
///   Frontends (gleiche Adresse). Der Port zaehlt dabei nicht, weil nginx.docker.conf den
///   Host ohne Port weitergibt; ein anderer Port desselben Hosts ist keine fremde Seite;
/// - kein Origin, solange der Browser nicht "cross-site" meldet (Sec-Fetch-Site): Browser
///   schicken bei einem POST immer einen Origin, ohne kommt die Anfrage von einem Werkzeug,
///   das das Cookie ohnehin selbst in der Hand hat.
/// "null" (Sandbox, Weiterleitung ueber fremde Seiten) gilt als fremd.
/// </summary>
public sealed class EigeneHerkunft
{
    private readonly HashSet<string> _origins;

    public EigeneHerkunft(IEnumerable<string> origins)
    {
        _origins = new HashSet<string>(
            origins.Where(o => !string.IsNullOrWhiteSpace(o)).Select(o => o.Trim().TrimEnd('/')),
            StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Fuer die Proxy-Strecke: GET, HEAD und OPTIONS aendern nichts und gehen immer durch (das
    /// Lesen der Antwort haelt CORS auf, OPTIONS ist der Preflight selbst). Jede andere Methode
    /// muss aus der eigenen App kommen, mit und ohne Anmeldung: auch ohne Konto soll keine
    /// fremde Seite im Namen ihrer Besucher suchen, melden oder abstimmen.
    /// </summary>
    public bool ErlaubtOderNurLesend(HttpRequest request)
    {
        return HttpMethods.IsGet(request.Method)
            || HttpMethods.IsHead(request.Method)
            || HttpMethods.IsOptions(request.Method)
            || Erlaubt(request);
    }

    public bool Erlaubt(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        if (string.IsNullOrEmpty(origin))
        {
            return !string.Equals(request.Headers["Sec-Fetch-Site"].ToString(), "cross-site", StringComparison.OrdinalIgnoreCase);
        }

        if (_origins.Contains(origin.TrimEnd('/')))
        {
            return true;
        }

        return Uri.TryCreate(origin, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
            && request.Host.HasValue
            && string.Equals(uri.Host, request.Host.Host, StringComparison.OrdinalIgnoreCase);
    }
}

namespace BFF.Services;

/// <summary>
/// Kommt eine Anfrage, die etwas aendert, aus der eigenen App? Fuer Endpunkte, die das BFF
/// selbst beantwortet und die deshalb nicht hinter dem JSON-Content-Type des Suchdienstes
/// stehen, etwa <c>POST /api/auth/logout</c>.
///
/// Anlass: Das Anmelde-Cookie geht im Keycloak-Betrieb mit SameSite=None raus. Ein Formular auf
/// einer fremden Seite konnte also per POST abmelden; CORS haelt nur das Lesen der Antwort auf,
/// nicht die Anfrage.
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

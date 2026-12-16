using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace BFF.Services;

/// <summary>
/// Das Formular, mit dem der Browser die Sitzung im Realm beendet (RP-initiiertes Abmelden):
/// POST an den <c>end_session_endpoint</c> aus der Discovery, Felder <c>id_token_hint</c> und
/// <c>post_logout_redirect_uri</c>. POST statt GET, damit das ID-Token (Kennung, Name, Mail) nicht
/// in Adresse, Verlauf des Geraets und Zugriffslog vor Keycloak steht; Keycloak 26.8.2 nimmt das
/// Formular an (<c>LogoutEndpoint.logout()</c>, <c>@POST</c>, form-urlencoded).
///
/// Anlass: Das Abmelden loeschte nur das Anmelde-Cookie des BFF. Die Sitzung im Realm lief
/// weiter, und "Mit Netzbegruenung anmelden" meldete auf einem geteilten Geraet die naechste
/// Person still als die vorige an. Mit dem Formular geht der Browser nach dem Abmelden zu
/// Keycloak, und der Realm beendet seine Sitzung. Die Sitzung beim Netzbegruenung-Login bleibt;
/// dort fragt prompt=login am Identity Provider beim naechsten Anmelden nach dem Passwort
/// (docs/KEYCLOAK_REALM.md, "Abmelden").
///
/// Gebaut von Hand statt mit SignOutAsync des OIDC-Handlers: Der Handler schickt den Browser
/// ueber /signout-callback-oidc des BFF zurueck, das der Realm als Logout-Adresse nicht
/// erlaubt; die Adresse der App (<c>FRONTEND_URL</c> + "/") erlaubt er schon. Ohne
/// <c>id_token_hint</c> zeigte Keycloak vorher eine Rueckfrage.
///
/// Fehlt das ID-Token (Sitzung von vor diesem Stand) oder der Endpunkt, bleibt es beim lokalen
/// Abmelden: null, mit Logzeile, ohne Fehler fuer die Person.
/// </summary>
public sealed class KeycloakAbmeldung
{
    /// <summary>Name, unter dem das ID-Token im Ticket liegt (Program.cs, OnTokenValidated).</summary>
    public const string IdTokenName = OpenIdConnectParameterNames.IdToken;

    private readonly IOptionsMonitor<OpenIdConnectOptions> _oidc;
    private readonly ILogger<KeycloakAbmeldung> _logger;

    public KeycloakAbmeldung(IOptionsMonitor<OpenIdConnectOptions> oidc, ILogger<KeycloakAbmeldung> logger)
    {
        _oidc = oidc;
        _logger = logger;
    }

    /// <summary>
    /// Das Abmelde-Formular fuer die Anmeldung in <paramref name="context"/>, oder null fuer
    /// lokales Abmelden. Vor dem Loeschen des Cookies aufrufen: das ID-Token steht darin.
    /// </summary>
    public async Task<AbmeldeFormular?> FormularAsync(HttpContext context, string frontendUrl)
    {
        var idToken = await context.GetTokenAsync(CookieAuthenticationDefaults.AuthenticationScheme, IdTokenName);
        if (string.IsNullOrEmpty(idToken))
        {
            _logger.LogWarning("Keycloak logout: no id_token in the session, the realm session stays (local logout only)");
            return null;
        }

        var options = _oidc.Get(OpenIdConnectDefaults.AuthenticationScheme);
        if (options.ConfigurationManager is null)
        {
            _logger.LogWarning("Keycloak logout: OIDC is not configured, local logout only");
            return null;
        }

        string? endSession;
        try
        {
            var configuration = await options.ConfigurationManager.GetConfigurationAsync(context.RequestAborted);
            endSession = configuration.EndSessionEndpoint;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Keycloak logout: discovery failed, local logout only");
            return null;
        }

        if (string.IsNullOrWhiteSpace(endSession))
        {
            _logger.LogWarning("Keycloak logout: discovery names no end_session_endpoint, local logout only");
            return null;
        }

        return Formular(endSession, idToken, Rueckkehr(frontendUrl));
    }

    /// <summary>
    /// Wohin Keycloak nach dem Abmelden zurueckschickt: die Startseite der App, mit "/" am Ende.
    /// Der Realm erlaubt <c>https://&lt;app&gt;/*</c> (post.logout.redirect.uris); das passt nur
    /// auf Adressen mit Schraegstrich nach dem Host.
    /// </summary>
    public static string Rueckkehr(string frontendUrl) => frontendUrl.Trim().TrimEnd('/') + "/";

    public static AbmeldeFormular Formular(string endSessionEndpoint, string idToken, string postLogoutRedirectUri) =>
        new(endSessionEndpoint, new Dictionary<string, string>
        {
            [OpenIdConnectParameterNames.IdTokenHint] = idToken,
            [OpenIdConnectParameterNames.PostLogoutRedirectUri] = postLogoutRedirectUri
        });
}

/// <summary>Ziel und Felder des Abmelde-Formulars; das Frontend schickt es als POST ab.</summary>
public sealed record AbmeldeFormular(string Action, IReadOnlyDictionary<string, string> Felder);

using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;

namespace BFF.Services;

/// <summary>
/// Kommt die Keycloak-Anmeldung ohne Erfolg auf /signin-oidc zurueck (OnRemoteFailure in
/// Program.cs), unterscheidet das BFF zwei Faelle:
///
/// - Abbruch: Keycloak meldet <c>error=access_denied</c> (die Person brach ab oder lehnte ab), oder
///   state bzw. Correlation-Cookie fehlen oder passen nicht (Anmeldung zu lange offen, Link in
///   einem anderen Browser, zurueck-Taste). Das ist Alltag: Information im Log, auf /login die
///   Meldung „Anmeldung abgebrochen“ mit dem Weg fuer Einladungskonten.
/// - Alles andere (etwa <c>server_error</c>, <c>temporarily_unavailable</c>, ein gescheiterter
///   Token-Abruf): Warnung im Log, auf /login ein eigener kurzer Text.
///
/// Ins Log geht der OAuth-Fehlercode (nur Kleinbuchstaben, Ziffern und Unterstrich, sonst
/// „unbekannt“) und der Typ der Ausnahme, nie ein Fehlertext oder die Beschreibung von Keycloak.
/// </summary>
public static class AnmeldeRueckkehr
{
    public const string AccessDenied = "access_denied";

    private static readonly Regex Fehlercodeform = new("^[a-z0-9_]{1,64}$", RegexOptions.CultureInvariant);

    /// <summary>
    /// Der OAuth-Fehlercode der Antwort von Keycloak (<c>error</c>), oder null, wenn keiner da
    /// ist. Der OIDC-Handler legt ihn in <c>Failure.Data["error"]</c> ab; sonst steht er im
    /// Formular (response_mode form_post) oder in der Query.
    /// </summary>
    public static string? Fehlercode(Exception? failure, HttpRequest request)
    {
        var roh = failure?.Data["error"] as string;
        if (string.IsNullOrEmpty(roh) && request.HasFormContentType)
        {
            // Der Handler hat das Formular schon gelesen; Request.Form liefert es aus dem Puffer.
            roh = request.Form["error"].ToString();
        }
        if (string.IsNullOrEmpty(roh))
        {
            roh = request.Query["error"].ToString();
        }
        if (string.IsNullOrEmpty(roh))
        {
            return null;
        }
        return Fehlercodeform.IsMatch(roh) ? roh : "unbekannt";
    }

    /// <summary>Ob die Rueckkehr ein Abbruch ist (siehe Klasse), sonst ein Fehler.</summary>
    public static bool IstAbbruch(string? fehlercode, Exception? failure)
    {
        if (fehlercode == AccessDenied)
        {
            return true;
        }
        // Ohne Fehlercode von Keycloak: Correlation- oder state-Fehler des Handlers
        // (RemoteAuthenticationHandler "Correlation failed.", OpenIdConnectHandler
        // "message.State is null or empty." / "Unable to unprotect the message.State.").
        if (fehlercode is null && failure is not null)
        {
            var text = failure.Message;
            return text.Contains("Correlation failed", StringComparison.Ordinal)
                || text.Contains("message.State", StringComparison.Ordinal);
        }
        return false;
    }
}

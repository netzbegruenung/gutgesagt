using System.Security.Claims;

namespace BFF.Proxy;

/// <summary>
/// Ob jemand die Rolle "Redaktion" hat (GLOSSARY.md "Redaktion"): Inhalte freigeben, derzeit
/// eingereichte Uebungen. Wie bei <see cref="AdminPolicy"/> zwei Wege: die Rolle "redaktion"
/// als Claim (Keycloak: Protocol-Mapper auf den Claim "role") oder die Allowlist
/// REDAKTION_USER_IDS. Admins duerfen auch; das entscheidet der Suchdienst an X-Is-Admin.
/// </summary>
public static class RedaktionPolicy
{
    public const string Rolle = "redaktion";

    public static bool IsRedaktion(ClaimsPrincipal user, IReadOnlyCollection<string> allowlist)
    {
        if (user.HasClaim("role", Rolle) || user.HasClaim(ClaimTypes.Role, Rolle))
        {
            return true;
        }

        var userId = ClaimUtilities.GetUserId(user);

        return !string.IsNullOrEmpty(userId) && allowlist.Contains(userId, StringComparer.Ordinal);
    }
}

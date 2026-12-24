using System.Security.Claims;
using BFF.Proxy;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace BFF.Tests.Proxy;

public class RedaktionPolicyTests
{
    private static ClaimsPrincipal Person(params Claim[] claims) =>
        new(new ClaimsIdentity(claims.Append(new Claim("sub", "kim")), "test"));

    [Fact]
    public void Rolle_oder_Allowlist()
    {
        Assert.True(RedaktionPolicy.IsRedaktion(Person(new Claim("role", "redaktion")), Array.Empty<string>()));
        Assert.True(RedaktionPolicy.IsRedaktion(Person(new Claim(ClaimTypes.Role, "redaktion")), Array.Empty<string>()));
        Assert.True(RedaktionPolicy.IsRedaktion(Person(), new[] { "kim" }));
        Assert.False(RedaktionPolicy.IsRedaktion(Person(), Array.Empty<string>()));
    }

    [Fact]
    public void Header_vom_Client_wird_entfernt()
    {
        var anfrage = new HttpRequestMessage();
        anfrage.Headers.Add(IdentityHeaderTransform.RedaktionHeader, "true");

        IdentityHeaderTransform.Apply(anfrage, Person(), "/api/v1/redaktion/uebungen", Array.Empty<string>(), NullLogger.Instance);

        Assert.False(anfrage.Headers.Contains(IdentityHeaderTransform.RedaktionHeader));
    }
}

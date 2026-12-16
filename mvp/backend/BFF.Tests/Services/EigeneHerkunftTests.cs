using Xunit;
using Microsoft.AspNetCore.Http;
using BFF.Services;

namespace BFF.Tests.Services;

public class EigeneHerkunftTests
{
    private static readonly EigeneHerkunft Herkunft =
        new(["https://gutgesagt.example", "https://zweite.example/"]);

    private static HttpRequest Anfrage(string host, string? origin, string? fetchSite = null)
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString(host);
        if (origin is not null) context.Request.Headers.Origin = origin;
        if (fetchSite is not null) context.Request.Headers["Sec-Fetch-Site"] = fetchSite;
        return context.Request;
    }

    [Theory]
    // Frontend ruft das BFF unter eigener Adresse auf (CORS-Liste)
    [InlineData("bff.gutgesagt.example", "https://gutgesagt.example", null, true)]
    [InlineData("bff.gutgesagt.example", "https://ZWEITE.example", null, true)]
    // Ueber den nginx des Frontends: gleicher Host, nginx gibt ihn ohne Port weiter
    [InlineData("localhost", "http://localhost:8080", "same-origin", true)]
    [InlineData("127.0.0.1:48080", "http://127.0.0.1:48080", null, true)]
    // Werkzeug ohne Origin
    [InlineData("bff.gutgesagt.example", null, null, true)]
    [InlineData("bff.gutgesagt.example", null, "none", true)]
    // Fremd
    [InlineData("bff.gutgesagt.example", "https://evil.example", null, false)]
    [InlineData("bff.gutgesagt.example", "https://gutgesagt.example.evil.example", null, false)]
    [InlineData("bff.gutgesagt.example", "null", null, false)]
    [InlineData("bff.gutgesagt.example", null, "cross-site", false)]
    [InlineData("localhost", "file://localhost", null, false)]
    public void Erlaubt(string host, string? origin, string? fetchSite, bool erwartet)
    {
        Assert.Equal(erwartet, Herkunft.Erlaubt(Anfrage(host, origin, fetchSite)));
    }
}

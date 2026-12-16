using Xunit;
using Microsoft.AspNetCore.WebUtilities;
using System;
using BFF.Services;

namespace BFF.Tests.Services;

public class KeycloakAbmeldungTests
{
    [Theory]
    [InlineData("https://gutgesagt.example", "https://gutgesagt.example/")]
    [InlineData("https://gutgesagt.example/", "https://gutgesagt.example/")]
    [InlineData(" http://localhost:8080// ", "http://localhost:8080/")]
    public void Rueckkehr_IsTheAppWithTrailingSlash(string frontendUrl, string expected)
    {
        // Der Realm erlaubt https://<app>/* -- ohne Schraegstrich nach dem Host passt das nicht.
        Assert.Equal(expected, KeycloakAbmeldung.Rueckkehr(frontendUrl));
    }

    [Fact]
    public void Adresse_CarriesHintAndReturn_Encoded()
    {
        var adresse = new Uri(KeycloakAbmeldung.Adresse(
            "https://kc.example/realms/gutgesagt/protocol/openid-connect/logout",
            "a.b.c",
            "https://gutgesagt.example/"));

        var query = QueryHelpers.ParseQuery(adresse.Query);
        Assert.Equal("https://kc.example/realms/gutgesagt/protocol/openid-connect/logout", adresse.GetLeftPart(UriPartial.Path));
        Assert.Equal("a.b.c", query["id_token_hint"].ToString());
        Assert.Equal("https://gutgesagt.example/", query["post_logout_redirect_uri"].ToString());
        Assert.Equal(2, query.Count);
    }
}

<#ftl output_format="plainText">
<#-- Gut gesagt: eigene Fassung von base/email/text/identity-provider-link.ftl (Keycloak 26.8.3), Anrede wie html/template.ftl (gruss). -->
<#if user.firstName?has_content>${msg("gutgesagtHallo", user.firstName)}<#else>${msg("gutgesagtHalloOhneName")}</#if>

${msg("identityProviderLinkBody", identityProviderDisplayName, realmName, identityProviderContext.username, link, linkExpiration, linkExpirationFormatter(linkExpiration))}

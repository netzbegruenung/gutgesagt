<#ftl output_format="plainText">
<#-- Gut gesagt: eigene Fassung von base/email/text/password-reset.ftl (Keycloak 26.8.2), Anrede wie html/template.ftl (gruss). -->
<#if user.firstName?has_content>${msg("gutgesagtHallo", user.firstName)}<#else>${msg("gutgesagtHalloOhneName")}</#if>

${msg("passwordResetBody", link, linkExpiration, realmName, linkExpirationFormatter(linkExpiration))}

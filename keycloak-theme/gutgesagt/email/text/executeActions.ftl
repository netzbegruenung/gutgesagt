<#ftl output_format="plainText">
<#-- Gut gesagt: eigene Fassung von base/email/text/executeActions.ftl (Keycloak 26.8.2), Anrede wie html/template.ftl (gruss). -->
<#assign requiredActionsText><#if requiredActions??><#list requiredActions><#items as reqActionItem>${msg("requiredAction.${reqActionItem}")}<#sep>, </#items></#list></#if></#assign>
<#if user.firstName?has_content>${msg("gutgesagtHallo", user.firstName)}<#else>${msg("gutgesagtHalloOhneName")}</#if>

${msg("executeActionsBody", link, linkExpiration, realmName, requiredActionsText, linkExpirationFormatter(linkExpiration))}

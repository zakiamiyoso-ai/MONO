# MONO Home Screen icon

The original MONO `m.` mark uses forest ink on a solid lime background. The master and all exports are square, opaque RGB PNGs with an embedded sRGB profile. The mark is inset by at least 20% on the master. iOS can apply its own corner mask.

| Asset | Use |
| --- | --- |
| [1024 px](assets/icons/mono-icon-1-1024.png) | High-resolution master and a source image for Shortcuts |
| [512 px](assets/icons/mono-icon-1-512.png) | High-resolution export and Shortcuts image |
| [192 px](assets/icons/mono-icon-1-192.png) | Export for other launch surfaces |
| [180 px](assets/icons/mono-icon-1-180.png) | iPhone Apple Touch Icon and optional Apps Script favicon |
| [32 px](assets/icons/mono-icon-1-32.png) | Browser tab favicon |

## Apps Script integration and limits

- `Index.html` embeds the 180 px Apple Touch Icon and 32 px favicon. The app's HTML can use them without fetching from GitHub or passing another sign-in step.
- In Apps Script HTML Service, the returned app document runs in Google's sandboxed iframe. The outer /exec document is managed by Google. The HTML Service documentation says favicon links in the HTML file are ignored as Apps Script page favicons. `HtmlOutput.setFaviconUrl()` is the supported hook for Google's page favicon. Google does not expose a matching Apple Touch Icon setter or a way to add a custom top-level `<link rel="apple-touch-icon">` through `addMetaTag()`. Safari can resolve the Home Screen icon from the top-level document, where the iframe touch icon may have no effect. A working tab favicon is not evidence of a working Home Screen icon.
- To request the supported Apps Script favicon, host the versioned icon PNGs in a public, **asset-only** HTTPS folder, and set optional script property `MONO_ICON_BASE_URL` to that folder. For example, use `https://assets.example.com/mono` for files such as `https://assets.example.com/mono/mono-icon-1-180.png`. The configured folder also supplies the iframe links. If the property is absent or invalid, the iframe uses the embedded icons and no external request is configured.
- Verify each hosted URL while signed out. It should give HTTP 200 and `Content-Type: image/png` without a sign-in, session cookie or expiring download URL. Publish only the PNGs. Keep the MONO app, repository, workbooks and /exec URL out of the asset folder. The repository is private and its raw links are suitable for an authorized download, not for Safari's public metadata fetch. No public asset host is registered by this change.

[Google HTML Service restrictions](https://developers.google.com/apps-script/guides/html/restrictions) · [Google HtmlOutput reference](https://developers.google.com/apps-script/reference/html/html-output) · [Apple's web clip icon guidance](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)

## Isolated iPhone acceptance

1. Update the matched `Index.html` and `WebApp.gs` in the existing **isolated DEV** project. If testing a public favicon, configure `MONO_ICON_BASE_URL` there first. Update the existing DEV deployment to a new version. Leave the production project and Home Screen entry alone.
2. On a physical iPhone, open the DEV /exec URL in Safari and sign in to the DEV app if needed. From **Share → Add to Home Screen**, give it a new identifier such as **MONO Icon Test**. Record the iOS version, Add to Home Screen preview, installed icon and the URL actually opened. If Safari substitutes a generated thumbnail or generic icon, record that result even if a desktop browser shows the favicon.
3. Verify the launched page is the expected DEV web app. Web app and browser contexts may have separate storage and may be affected by reinstalling. Repeat with a clean DEV icon only after any pending DEV writes are resolved. Do not delete the existing production icon or clear website data to troubleshoot the icon.
4. For a new image variant, publish new filenames, such as `mono-icon-2-180.png`, and update the HTML links and server favicon reference together. Cache immutable filenames if the host supports it. Safari may keep the icon installed with an existing web clip. A new file URL does not prove the existing Home Screen entry will refresh.

Local verification checked the dimensions, opacity, sRGB profile and safe area. In Chromium, exactly one link of each kind decoded to the intended PNG in a simulated sandboxed iframe. An HtmlService mock verified the optional HTTPS favicon hook and unchanged storage scope. No real-device Home Screen installation has been verified for this change.

## Practical fallback

If Safari uses Google's generated icon, create an iPhone **Shortcut** with **URL** set to the existing MONO /exec address followed by **Open URLs**. In the shortcut's **Add to Home Screen** settings, choose the 512 px or master PNG as its image. This gives you a custom Home Screen launcher while preserving the deployment URL and access controls. It may open Safari rather than the existing standalone web app, so use the existing MONO icon for any work that depends on that standalone session's pending queue. A genuinely reliable top-level touch icon would require a top-level origin whose HTML you control, which would be a separate deployment decision.

[Apple Shortcuts Home Screen instructions](https://support.apple.com/guide/shortcuts/add-a-shortcut-to-the-home-screen-apd735880972/ios)

Once DEV is accepted and the upgrade is approved, replace the matched files in the existing Apps Script deployment and select a new version of that deployment to retain its /exec URL. No production deployment, audience change, database initialization or browser storage migration is required for review.

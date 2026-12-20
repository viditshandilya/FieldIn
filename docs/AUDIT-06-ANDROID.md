# AUDIT 06: Android app (static review of the built APK)

Scope: `frontend/downloads/fieldin.apk` (package `in.fieldin.app`, v1.0, minSdk 24, targetSdk 34). The app source is not in this project, so this is a review of the compiled APK (manifest and disassembled `MainActivity`), done with androguard on 12 Dec 2026. Not run on a device or emulator. The signing key was not touched; only the public APK was read.

## What is sound (read from the manifest and bytecode)
- Not debuggable; `allowBackup="false"`; no cleartext flag (defaults to blocked at targetSdk 34); no network security override.
- One activity, the launcher, exported as required. No services, receivers or providers.
- No `addJavascriptInterface`, so no JavaScript bridge into the page.
- `setAllowFileAccess(false)`. No SSL-error override. No mixed-content override.
- `intent:` links are parsed with the browsable category added and component and selector cleared, the standard guard against intent redirection.
- Back button goes back in WebView history before leaving the app.
- Signed with v1, v2 and v3 schemes.

## Findings
| ID | Severity | Finding | Recommended fix |
|---|---|---|---|
| A-1 | Medium | The geolocation prompt handler grants the permission when the origin `startsWith("https://fieldin.onrender.com")`. That is a prefix test, so a host like `fieldin.onrender.com.example.tld` also matches. The WebView loads any other http(s) host inside itself (only `wa.me` and `maps.google.com` go to external apps), so a link to such a host could request location without a prompt once the user has granted it. | Compare the parsed host exactly (`Uri.parse(origin).host.equals("fieldin.onrender.com")` and scheme `https`). Open all other hosts in the system browser. |
| A-2 | Low | `http://` pages are loaded inside the WebView. | Treat only `https` on the app host as in-app. |
| A-3 | Low | Asks for precise location (`ACCESS_FINE_LOCATION`) although venue search needs only approximate. | Drop fine location, keep coarse, unless a feature needs it. |
| A-4 | Low | The site address is hard-coded. A domain change needs a new APK. | Keep the host in one build constant; plan the release for the real domain. |

## Not checked
Behaviour on real devices (keyboard overlap, pull-to-refresh, safe areas). Download listener behaviour. The app source (A-1 to A-3 need a code change and a new signed build, which is outside this repo).

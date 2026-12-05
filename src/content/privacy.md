# Privacy policy

Effective December 5, 2026

This policy covers the Slackwater apps for iOS and Android and slackwater.xyz. Slackwater is operated by Open Water Software, LLC, doing business as Open Waters (“Open Waters,” “we,” or “us”).

## The short version

- Slackwater has no user accounts or advertising.
- Your precise location stays on your device.
- The Slackwater app does not send us crash reports or usage data. The website counts visits without cookies.
- Opening a Canadian station page makes your own browser ask the Canadian Hydrographic Service for that station's predictions and, at a tide port with a gauge, its recent water levels. The page offers a Cancel button, and the requests never pass through us.
- Opening the page of a tide station that has a gauge our own water levels service carries makes your browser ask that service for the station's recent water levels.
- We do not sell personal information or track you across apps or websites.
- Our hosting provider keeps short-lived technical request logs for security and reliability.

## Location

If you grant location permission, Slackwater uses your location on your device to find nearby tide and current stations and show your position on the map. Open Waters does not receive or store your device’s GPS coordinates. Android map requests can reveal the general area around your location to the map provider, as described below. You can decline or revoke permission in your device’s Settings. Search and browsing remain available.

## Information on your device

Preferences, recent and selected stations, downloaded prediction data, and purchase entitlement status are stored on your device. They remain there until you change them or remove the app, subject to Apple’s device backup settings on Apple devices. On Android, if you grant calendar access and add a station calendar, Slackwater writes the predictions to a local calendar on your device.

## iCloud favourites

When iCloud is available, Slackwater stores the identifiers and save times of your favourite stations in Apple’s iCloud key-value storage so they can appear on your other devices. This does not create an Open Waters account. You can remove favourites in Slackwater or manage Slackwater’s access to iCloud in your device settings.

## Purchases and TestFlight

Apple processes TestFlight participation and App Store purchases under Apple’s privacy policy. Slackwater asks StoreKit only whether Apple has verified a qualifying purchase and keeps that entitlement status on your device. Open Waters does not receive your payment-card details.

## Android testing

The Slackwater Android testers group is a Google Group. Google processes joining it and installing test builds through Google Play under Google's privacy policy. As the group's owner, Open Waters can see the email addresses of its members and uses them only to give those members access to Android test builds. Other members cannot see them. Leave the group at any time to remove your address.

In Android builds that offer purchases, Google Play processes transactions under [Google’s privacy policy](https://policies.google.com/privacy). Slackwater checks purchase status through Google Play and stores Premium access on your device. Open Waters does not receive your payment-card details.

## Online requests from the app

Most predictions are bundled with Slackwater. Both apps request Canadian tide or current predictions directly from the Canadian Hydrographic Service when online data is needed. That service receives the requested station and date range along with ordinary connection information, such as your IP address. The iOS app requests map resources from Open Waters.

On Android, Slackwater requests map tiles directly from [OpenFreeMap](https://openfreemap.org/privacy/), which uses Cloudflare to deliver them. These requests include tile addresses and ordinary connection information. Tile addresses identify the areas you view or download. With location permission, they can include the area around your device because Slackwater can save nearby charts for offline use. The app does not send your GPS coordinates in those requests.

## The website

When you choose “Use my location,” your browser asks for permission to find nearby stations. Your device compares its coordinates with the station index; Open Waters does not receive the coordinates. You can decline or revoke permission in your browser settings, and search by station name remains available. The station index is fetched from this website when you use the finder.

slackwater.xyz counts visits using Plausible Analytics, a privacy-focused analytics service operated by Plausible Insights OÜ on servers in the European Union. Plausible acts as our processor and does not use the data for its own purposes.

- **No cookies or similar storage.** Plausible stores nothing on your device and assigns you no persistent identifier, so there is no profile of you across visits, sites, or apps.
- **What is collected**: the page address, the site that referred you, the outbound links you click, and your browser, operating system, device type, and country. Your IP address and browser user-agent are used only to derive a rotating, non-reversible hash that keeps a repeat view within the same day from being counted twice, and are discarded rather than stored.
- **Purpose**: aggregate measurement of how many people read which pages and follow which links, so we can tell whether the site is doing its job.
- **Retention**: the aggregate counts are kept indefinitely. No personal information is retained.
- **Choices**: the analytics script is served from slackwater.xyz itself rather than a third-party domain, so blocking `slackwater.xyz/js/script.js` in your browser or content blocker stops it. Because it sets no cookies or similar storage and retains no personal information, we do not present a consent banner.

When the map of nearby stations at the foot of a station page scrolls into view, your browser requests map tiles directly from `openstreetmap.org`, which receives the information normally sent with an internet request, such as an IP address, and nothing about you from us.

### Canadian predictions on station pages

The page we serve for a Canadian tidal current gate carries no predictions at all. The page we serve for a Canadian tide port carries only predictions computed from harmonic constituents, none from the Canadian Hydrographic Service. When you open either, your browser requests the Canadian Hydrographic Service's predictions directly from `api-iwls.dfo-mpo.gc.ca` and draws the chart from what comes back. On a tide port page they replace the computed chart and the tide table's rows for the hours of the station's day that come back, and the computed chart either side is eased onto them over twelve hours, except at an end with no computed height to meet. A computed high or low within 75 minutes of either end of those hours stays when the Canadian Hydrographic Service lists none beside it. Where the two differ by more than three and a half feet at either end of the day, or the computed tide beside the day runs too fast to be eased onto them without showing faster water than either predicts, the page keeps its computed chart and tide table for that day and shows none of the Canadian Hydrographic Service's predictions; the request is made all the same.

- **The request starts when the page loads**, without waiting for you to ask. While it is in flight the page shows a Cancel button that stops it, and stopping it sends nothing further: once you press Cancel, the page asks the Canadian Hydrographic Service for nothing else during that visit, water levels included, unless you ask it to load the predictions again.
- **Water levels at a tide port with a gauge.** Once the predictions are on the chart, your browser also requests the gauge's recent measured water levels from the same service: the last twelve hours, then back to two days, and the newest hour again about every ten minutes while the page stays open and visible, or the hours since it last asked when the page has been hidden for longer. A request that fails is asked again a minute later, up to three times, and after that only at the ten-minute pace. These requests show no Cancel button of their own; leaving the page ends them. On a tide port page with a computed chart they are made only when the Canadian Hydrographic Service's day has replaced the computed chart at the present time.
- **The request does not pass through us.** It goes from your browser to the Canadian Hydrographic Service. Open Waters does not proxy it, does not receive the predictions, and does not store them.
- **What DFO receives**: the information normally sent with an internet request, such as an IP address and technical request details, together with the station and the time period asked for, for predictions and for water levels alike. On a gate page or a tide port page with no computed chart, the browser requests the period around the moment the page opens, then additional periods in the background and when you move toward the chart's edge. On a tide port page with a computed chart, it requests the current day at the station. The Canadian Hydrographic Service handles that under its own terms and privacy policy.
- **If you would rather it never happened**, blocking `api-iwls.dfo-mpo.gc.ca` in your browser or content blocker stops it. The page still names the station and still works; a gate page simply draws no chart, and a tide port page keeps its computed one.

Cloudflare hosts the site and processes technical request information such as IP address, request URL, browser information, timestamps, and errors to deliver, secure, and diagnose the site. Worker logs are retained for no more than seven days. We do not use them to build profiles or track people across services.

Links to the App Store and other websites take you to services governed by their own privacy policies.

### Water levels on station pages with a gauge

The page we serve for a tide station carries predictions only. When you open the page of a station that has a tide gauge Open Waters' own water levels service carries, your browser asks that service at `api.openwaters.io` for the gauge's recent measured water levels, and the chart draws them behind the present time as live readings. Which stations those are changes as the service adds and checks gauges; today most are in the United States and its territories, and some are in Norway. A station with no such gauge is not asked about, and its page makes no request to the service.

- **When it asks.** When the page loads, for the last twelve hours, then back to two days, and the newest hour again about every ten minutes while the page stays open and visible. Readings can reach the service late, so each of those later requests also covers the hour before the last one, and the hours since it when the page has been hidden for longer. A request that fails is asked again a minute later, up to three times, and after that only at the ten-minute pace. A gauge that has since stopped reporting, or that the service no longer carries, is asked about once.
- **Who receives it.** Open Waters, not a third party. The service receives the information normally sent with an internet request, such as an IP address and technical request details, together with the station and the time period asked for, and runs on Cloudflare. The [Open Waters privacy policy](https://openwaters.io/privacy) covers its APIs.
- **No Cancel button.** These requests show no control of their own; leaving the page ends them.
- **If you would rather it never happened**, blocking `api.openwaters.io` in your browser or content blocker stops it. The page keeps its predictions and simply draws no live readings.

## Sharing and service providers

We do not sell personal information or share it for advertising. Providers processing data on our behalf must protect it consistently with this policy. Independent services such as Apple, Google, OpenFreeMap, and the Canadian Hydrographic Service process your requests under their own terms and privacy policies. Information may be processed outside your province, state, or country where these providers operate.

## Retention, deletion, and choices

- Revoke location permission in your device or browser settings.
- Remove favourite stations in Slackwater or disable its iCloud access.
- Delete the app to remove its locally stored data from your device.
- Website request logs expire automatically within seven days.

Because Open Waters does not maintain Slackwater user accounts, we generally have no account record to access, correct, or delete. Contact us if you have a privacy question or request.

## Children

Slackwater is not directed to children under 13. We do not create age profiles or knowingly collect personal information from children.

## Changes to this policy

We will post updates here and change the effective date above. If a material change affects how data is handled, we will provide notice in the app or on the website before it takes effect and request consent where required.

## Contact

Questions, concerns, or privacy requests: [privacy@openwaters.io](mailto:privacy@openwaters.io)

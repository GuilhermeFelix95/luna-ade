# Notifications

Luna Desktop displays daemon-generated notifications through the operating system and in-app surfaces. Notification generation and connected-client presence remain daemon concerns.

Use `notification-open` for OS notification taps. It owns delivery, parsing, process-local deduplication, startup readiness, and acknowledgement. Keep agent and workspace navigation in their existing navigation modules. Import the pure API from `@/notification-open` and the app-shell component from `@/notification-open/react`; senders must not load the React routing runtime.

Agent payloads name a host and agent. Ignore their workspace hint when opening: the agent can move after a notification is sent. Use `navigateToAgent`, which resolves the current workspace from the host's agent record or the agent route. Terminal payloads name their workspace and use `navigateToWorkspace`.

Plugin payloads carry `kind: "plugin"`, `serverId`, `pluginId`, `notificationId`, and optional `open` and `data`. `openPluginNotification` in `apps/ui/src/plugins/notification-open.ts` waits up to 8 seconds for the target host's plugin catalog to settle on cold launch, runs registered `client.onNotificationOpen` handlers with caught error isolation, and falls back to declarative `open` (`agent`, `workspace`, `screen`) or the host root route.

Desktop presence comes from the renderer's activity events. The app filters in-app OS notifications locally before calling `sendOsNotification`.

## Startup and verification

Wait for the root navigator, host registry, remembered selection, and startup redirects before handing off a tap. A compact agent route must demand the host's directory itself; its sidebar can be closed for the entire cold launch.

Verify warm and cold notification taps, stale and missing workspace hints, two distinct taps, and app restart followed by a different notification tap. Check the focused tab and every workspace's saved layout, since a foreign pinned tab survives navigation.

Existing foreign pins belong to the reconciliation fix in [#6900](https://github.com/getluna/luna/issues/6900). Desktop main-process window selection is tracked separately in [#6875](https://github.com/getluna/luna/issues/6875).

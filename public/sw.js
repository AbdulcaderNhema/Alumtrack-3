/* AlumTrack service worker: yearly profile reminders and safe notification navigation. */
const PROFILE_URL = "/alumni/profile";

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || PROFILE_URL;
  const destination = new URL(requestedUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windowClients) {
        if (!client.url || new URL(client.url).origin !== self.location.origin) continue;
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) {
            try {
              await client.navigate(destination);
              return;
            } catch {
              // Fall back to opening a window when navigation is blocked.
            }
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(destination);
    })(),
  );
});

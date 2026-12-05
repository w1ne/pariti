// Pariti's service worker: shows the browser notifications the agent server sends (Web Push), and opens the chat.
self.addEventListener("push", (e) => {
  const m = e.data ? e.data.json() : { title: "Pariti", body: "", url: "/app" };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, data: { url: m.url }, icon: "/favicon.ico" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data?.url || "/app"));
});

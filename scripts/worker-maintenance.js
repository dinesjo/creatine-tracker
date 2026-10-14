/* The build inserts the app's cache ID. Only activated releases count toward retention. */
const CORE_APP_CACHE_ID = "__CORE_CACHE_ID__";
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const current = `${CORE_APP_CACHE_ID}-precache-v2-${scope}`;
      const belongsToApp = (name) =>
        (/^core-[a-f0-9]{16}-precache-/.test(name) && name.endsWith(scope)) ||
        name === `workbox-precache-v2-${scope}`;
      const names = await caches.keys();
      const currentIndex = names.indexOf(current);
      if (currentIndex < 0) return;
      const records = await caches.open(`core-releases-${scope}`);
      const recordUrl = (name) =>
        new URL(`.core-cache-releases/${encodeURIComponent(name)}`, scope).href;
      if ((await records.keys()).length === 0) {
        // Preserve existing releases during the transition to versioned caches.
        for (const name of names.slice(0, currentIndex).filter(belongsToApp))
          await records.put(recordUrl(name), new Response(name));
      }
      await records.delete(recordUrl(current));
      await records.put(recordUrl(current), new Response(current));
      const releases = [];
      for (const request of await records.keys()) {
        const response = await records.match(request);
        const name = response ? await response.text() : "";
        if (belongsToApp(name) && names.includes(name)) releases.push(name);
        else await records.delete(request);
      }
      const kept = new Set(releases.slice(-3));
      // Caches created after this release may belong to a newer worker still installing.
      for (const name of names.slice(0, currentIndex).filter(belongsToApp)) {
        if (!kept.has(name)) {
          await caches.delete(name);
          await records.delete(recordUrl(name));
        }
      }
    })().catch(() => {
      // Cleanup failure must not prevent the installed app from activating.
    }),
  );
});

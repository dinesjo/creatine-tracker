# Creatine Core

Creatine Core is a local-first React and Three.js tracker for logging creatine in grams and exploring educational protocol progress over time.

The interactive fascicle shows schematic muscle anatomy independently of intake. A separate educational estimate uses logged supplementation protocols and population references; it cannot determine a person’s actual muscle stores.

## What the app does

- Logs gram-only doses against local calendar dates, including backdated entries.
- Provides a mobile daily routine, monthly journal, evidence guide, and preferences.
- Offers direct month/year selection, calendar backdating, amount and date corrections, and keyboard navigation without treating unrecorded dates as measured intake. Moving a record explicitly combines it with any existing destination total; undo restores both dates together when neither has changed.
- Shows an interactive muscle bundle, single-fiber cutaway and sarcomere with procedural striations, connective tissue, myofibrils, peripheral nuclei and filament detail.
- Supports quick logging, custom amounts, backdating, and reversible log changes.
- Previews the modeled effect before saving a dose.
- Separates the normal unsupplemented reference from the supplement-associated top-up.
- Recomputes maintenance and washout from the dated history when the app is reopened.
- Stores the profile and logs only in the current browser.
- Offers optional protein logging with a manually chosen goal and separate journal.

On first use, the journal is empty. The starting routine goal is `5 g/day` and the example body weight is `75 kg`; change these in Settings. No dose history is invented. Existing saved histories remain unchanged, including entries created by earlier prototype versions.

## Run locally

Requirements:

- Node.js `20.19+` or `22.12+`
- npm (the committed `package-lock.json` is the reproducible dependency source)
- A modern browser with WebGL enabled

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite.

Available scripts:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run typecheck` | Type-check the application and Vite config. |
| `npm test` | Run the Vitest suite once. |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run build` | Type-check and create the production build in `dist/`. |
| `npm run preview` | Preview `dist/` locally; this is not a production server. |

Before deployment, run the quality checks separately so a failure is easy to identify:

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

## Checking the mobile experience

With the production preview running, use `python scripts/check_mobile.py` from a Python environment with Playwright and Chromium. It defaults to `http://127.0.0.1:4173/`. Set `CORE_PREVIEW` to use another local preview. The script runs in a fresh browser context with sample entries. It checks portrait and landscape, logging and undo, Journal state across tabs and browser history, touch scrolling and sheet dismissal, field validation with a simulated keyboard including a panned 155 px landscape viewport, and offline persistence. For another browser engine, install Playwright WebKit with `python -m playwright install webkit` and run `CORE_BROWSER=webkit python scripts/check_mobile.py`. This run serves the production build in `dist` on a temporary loopback port and shuts down that server before testing offline reload. It uses Done to hide the keyboard and skips Chromium-only swipe injection. For release testing, also check Safari and the installed app on an iPhone with the real keyboard, safe areas, back swipe and system haptics.

## What the estimator means

The model tracks a normalized **supplement-associated top-up**, from `0` to `100%`. The central concentration reference is `120 → 160 mmol/kg dry muscle`:

- `120 mmol/kg` represents a typical unsupplemented population reference.
- Up to `40 mmol/kg` represents a modeled increase toward the upper reference.
- Returning to baseline does not mean the body contains no creatine.
- A new empty journal shows no estimate yet: actual starting stores are unknown.

The 3D anatomy is independent of the progress calculation. Tissue size and color do not change with intake, and there are no symbolic binding sites or animated absorption claims. Geometry is illustrative, with exaggerated spacing, visible structures, and reduced counts; it is not a microscopic reconstruction. A cross-section control reveals the internal packing directly. Rotation is available by drag or keyboard-accessible buttons, with demand-based rendering and a static fallback when WebGL fails. Canvas creation is deferred until the illustration nears the viewport; unsupported observer APIs load it immediately. Capillaries occupy the gaps between fibers, peripheral nuclei sit outside the myofibrils, and the schematic reticular network surrounds individual myofibrils. The camera fits the full specimen through rotation. The structural relationships follow the [NCBI skeletal muscle circulation overview](https://www.ncbi.nlm.nih.gov/books/NBK57140/) and the [review of the sarcoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC9026860/).

The implementation converts date-level dose logs into progress with these deliberately simple rules. Maintenance loss is finalized only after a date has ended, so an untouched current day is not treated as missed at midnight; qualifying logged doses can raise or maintain the estimate immediately.

| Daily total | Model behavior |
| --- | --- |
| Below `2 g` | Applies part or all of one linear washout step after the date is complete. |
| `2 g` to below `3 g` | Holds the current estimate. |
| `3–5 g` | Adds one routine step, calibrated to 28 days. |
| Above `5 g` | Interpolates toward a weight-based loading step, capped at one sixth of the top-up per day. |

The loading reference is `0.3 g/kg/day` for six days. The center washout estimate is 35 completed days, with 28–42 days shown as the evidence-bounded range. Values are clamped between the unsupplemented and upper references.

Profile fields have intentionally limited effects:

- Body weight changes the loading-style reference; it does not change the `3–5 g/day` routine step.
- Sex context can be male, female or unspecified; it is not a dose multiplier. New profiles start unspecified, since the app does not collect it.
- Age is stored as context and does not change the equation.
- Optional skeletal muscle mass enables a rough gram-scale pool display. It uses `4.3 g/kg` wet muscle as a population assumption, not a personal measurement.

Diet, training, starting stores, muscle-fiber composition, timing within a day, absorption, kidney function, and individual response are not modeled.

## Evidence and uncertainty

The protocol anchors are supported; the daily interpolation between those anchors is not a validated pharmacokinetic model.

- The [NIH Office of Dietary Supplements](https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/) describes a typical adult protocol of `20 g/day` for 5–7 days followed by `3–5 g/day`, or about `3–6 g/day` for 3–4 weeks without loading.
- The [Australian Institute of Sport](https://www.ausport.gov.au/ais/nutrition/supplements/group_a/performance-supplements2/creatine/how-and-when-do-i-use-it) similarly describes `0.3 g/kg/day` loading and `3–5 g/day` maintenance, with routine-only saturation taking about four weeks.
- In the small male trial by [Hultman et al.](https://pubmed.ncbi.nlm.nih.gov/8828669/), `20 g/day` for six days raised muscle total creatine by about 20%; `2 g/day` then maintained that elevation for 30 days, while `3 g/day` produced a similar increase over 28 days.
- The Hultman washout group was biopsied at days 0, 7, 21, and 35—not every day. Its stores returned to the presupplementation level roughly 30 days after loading stopped. The [ISSN position stand](https://doi.org/10.1186/s12970-017-0173-z) summarizes return to baseline as generally taking 4–6 weeks.

Consequently, the app's exact `2 g` maintenance floor is a modeling anchor from one small study, not a general dosing recommendation. Public guidance more commonly uses `3–5 g/day`. Likewise, the straight-line 35-day washout is an interpolation: the cited evidence does **not** establish a precise loss after one, two, or three missed days.

The rough gram-scale muscle view also has meaningful uncertainty. A review of the [D3-creatine dilution method](https://pmc.ncbi.nlm.nih.gov/articles/PMC9745476/) reports that muscle creatine varies by muscle, fiber type, age, activity, and diet, so `4.3 g/kg` should only be treated as a population-scale assumption.

Creatine monohydrate is the most studied form. This app is educational and is not medical advice. People who are under 18, pregnant, managing a medical condition, taking medication, or interpreting creatinine-based laboratory results should discuss supplementation with a qualified clinician.

## Data and privacy

There is no account, API, analytics integration, or cloud database in this version. Profile and dated creatine/protein history are saved as a versioned object under `creatine-tracker:state` in browser `localStorage`.

Current app versions serialize writes from tabs with the same origin using an exclusive Web Lock when the browser permits it. Each change reads the latest saved snapshot before validating and writing; stale edits are rejected. Browsers without this API use a fresh-read fallback, which is best effort rather than an atomic guarantee. Older open app versions do not participate in the lock. A stalled lock request ends after three seconds without applying the change.

That means:

- Data stays on the current browser origin and is not synchronized between browsers or devices.
- Clearing site data, using a private window, or changing to a different domain can make the history unavailable.
- If browser storage is blocked or full, the app continues in memory for that tab and warns that changes will not survive a reload.
- If saved data is corrupt or invalid, the app preserves its exact raw value and pauses persistence. Recovery requires an explicit action and a copy of the original before replacement. Data from an unsupported future version cannot be replaced through recovery: update to a compatible app version to read it.
- Settings provides a portable JSON backup and a chronological CSV export. JSON import validates the entire file before applying it, defaults to adding missing dates without double-counting overlaps, and lets you explicitly replace the profile and history. A backup of the previous state downloads before an import.
- A hosting provider can still receive ordinary web-request metadata when serving the static files; it does not receive the tracker state from this application code.

## Optional protein tracking

Enable protein in Settings to add a compact daily card and protein categories in the rolling week and journal. Settings also shows the chosen goal relative to the current weight profile; it does not choose a target for you. Enter grams of protein content from a known portion or label, not the total food or powder weight. The initial 120 g goal is an example, and can be changed. Protein entries do not affect the creatine estimate. Disabling the daily card keeps all history and backups.

The guide links NIH athlete protein guidance and shows its population range for the current weight profile. It does not diagnose individual needs or provide a food database. Storage and JSON backups use version 2 to preserve nutrition data; existing version-one creatine histories and backups are still accepted.

## Install and use offline

On phones, Today shows the routine and seven-day journal first. **Explore in 3D** opens the anatomy model. Tap the active tab to return to the top. Switching tabs keeps the scroll position, journal month and Guide sections during that session. Back closes the current sheet without stepping through tabs. Changed entries ask before discarding.

On Today, **Log** records the amount left in your routine. Use **Other amount or date** for a different entry. Once you reach your goal, a checkmark and your recorded total replace the Log button. The pencil corrects that total. **Log additional intake** adds to it. For example, with 5 g recorded, entering 3 g with the pencil changes the record to 3 g. Adding 3 g brings it to 8 g. Only Settings changes your daily goal.

Sheets open with presets ready. Tap the amount to type, using either a comma or a point for decimals. Save and Close stay in reach above the keyboard. Scroll inside the form to read more. Pull down from the top of the form or drag the header to hide the keyboard first, then pull again to close. In Settings, use the arrows above the keyboard to move between fields, Done to hide the keyboard, or Save to apply changes. A dot on Settings indicates an unsaved draft.

With protein tracking enabled, **+20 g** and **+30 g** log directly and offer Undo. To change a shortcut, use **Add**, enter a whole number of grams, then choose the preset replacement action. The newest choice goes first and the previous first preset moves to second. Presets save immediately as a separate device preference, even if the entry is discarded. Like appearance, they are outside the journal backup.

Core is an installable PWA. After a successful online visit, its app assets, including the 3D module, are cached for offline use. Logging still uses browser-local storage. Use your browser's Install App or Add to Home Screen action; Settings shows whether offline preparation succeeded.

App updates can run automatically on a quiet Today screen. Updates wait while a profile or dose draft is open, and an update in another tab does not automatically reload a draft. Routine and protein preference drafts stay in Settings while you move between pages, with explicit save/discard controls and a return link from other pages. Unsaved drafts are held only while the app remains open. Browser storage is kept across app updates. Offline availability requires HTTPS or a localhost origin, and can be affected by browser cache eviction or private-browsing restrictions.

The committed icon exports use the same source mark as the app header, in `src/assets/core-mark.json`. Regenerate them with `python3 scripts/generate_icons.py` (requires Pillow). Separate regular and maskable PNGs are provided; the exporter validates the maskable mark's safe area. Python is not required to build or run the app.

## Static deployment

This is a client-only Vite application and needs no runtime server, secrets, or environment variables. Build it with `npm run build` and publish the generated `dist/` directory to a static host. The official [Vite static-deployment guide](https://vite.dev/guide/static-deploy.html) covers GitHub Pages, Cloudflare Pages, Netlify, Vercel, and other hosts.

Deployment notes:

- The current Vite base path is `/`, which is correct for a domain root or custom domain.
- For a repository subpath such as `https://name.github.io/creatine-tracker/`, set Vite's `base` to `/creatine-tracker/` before building.
- Do not use `vite preview` as the production server.
- Serve over HTTPS so browser storage and application delivery share a stable secure origin.
- Cache Vite's hashed assets as immutable, but let `index.html` revalidate so new deployments become visible.
- Verify the production URL on both desktop and a real mobile device; WebGL and reduced graphics capability can differ from local development.

## Container image and GHCR

The production container builds the Vite application with Node 22, then serves only `dist/` from an unprivileged Nginx runtime on port `8080`. It includes:

- `/healthz` for container and deployment health checks;
- SPA fallback for application routes;
- immutable one-year caching for hashed `/assets/` files;
- revalidation for `index.html` and other non-hashed paths;
- an image-level health check; and
- no Node.js runtime, source tree, or application secrets in the final image.

Build and exercise the same image locally:

```bash
docker build --pull -t creatine-core:local .
docker run --detach --rm \
  --name creatine-core \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  -p 127.0.0.1:8080:8080 \
  creatine-core:local
curl --fail http://127.0.0.1:8080/healthz
docker stop creatine-core
```

The `Publish container` GitHub Actions workflow runs the tests and production build before publishing the Linux AMD64 image to:

```text
ghcr.io/dinesjo/creatine-tracker
```

Every successful `main` build publishes three tags:

- `latest`
- `main`
- `sha-<full 40-character commit SHA>`

The full SHA tag is intentional: the deployment webhook resolves `workflow_run.head_sha` to that exact tag before pinning the image digest. For a manual deployment, prefer the immutable digest printed in the workflow summary over a mutable tag.

The workflow authenticates with its repository-scoped `GITHUB_TOKEN` and requires no custom publishing secret. If the GHCR package is private, the runtime server still needs its own registry credential with package read access; the workflow token is not a server credential.

## Current non-goals

- Measuring a person's actual muscle-creatine concentration or diagnosing saturation.
- Recommending an individualized medical dose.
- Modeling hour-by-hour absorption or guaranteeing a precise missed-day decline.
- Cloud sync, notifications, accounts, social features, or clinician dashboards.
- Supporting arbitrary supplements, non-gram units, or multi-ingredient products.
- Treating the procedural anatomy or site count as microscopic anatomy.

## Technology

React 19, TypeScript, Three.js, React Three Fiber, Vite, and Vitest.

No license has been selected yet.

## Appearance, typography and app updates

Settings offers light, dark and system appearance. The choice is saved separately from journal data and applied before the first paint. System appearance follows device changes, and explicit choices synchronize across open tabs.

Instrument Sans and Newsreader are served locally from pinned Fontsource packages. Latin variable-font files and their OFL licenses are included in the offline cache; the app makes no third-party font requests. License copies are in `public/font-licenses/`.

Installed apps check for new versions when returning to the foreground, after five minutes away or at most once per 30 minutes for shorter visits, and when connectivity returns. Settings also provides an explicit update check. On launch or after at least five minutes away, a waiting version may take over during the first ten seconds on Today. Interaction, scrolling away from the top, an open dialog, a pending write, a temporary journal or an unfinished edit prevents automatic reload. Activity and draft state are checked again at activation. A brief notice offers manual activation and Settings keeps the update action available. Failed or stalled updates leave the current app usable.

Temporary tracker changes are retained when saved data changes in another tab. The app offers a backup download before explicitly loading the saved history and blocks app-update reloads while temporary entries are unsaved. Unreadable original storage can be downloaded directly. Recovery preserves that exact raw value before attempting replacement and never deletes it before the new write succeeds. Storage recovery requires an explicit user action.

The update worker claims open pages after a guarded activation. The page handles native controller changes as well as Workbox events, including updates during a first-ever visit, and rechecks unfinished inputs before reloading. Manual update checks have a 15-second deadline; a stalled network request does not leave the button stuck. The lifecycle behavior follows the [Workbox clientsClaim documentation](https://developer.chrome.com/docs/workbox/modules/workbox-core/#clients-claim).

App sources determine a stable precache ID. Three activated releases are retained, with exact hashed asset URLs available to older open tabs, including when the server no longer hosts those files. Cleanup leaves a newer installation cache alone and does not touch journal storage. Cache eviction or remaining open across more than three releases can still make an older asset unavailable; the anatomy fallback remains usable. Identical source inputs produce the same cache ID.

The sarcomere view illustrates how overlap changes as the end discs move closer, while actin and myosin keep their lengths. Its heads and mesh planes are simplified structural markers, with reduced counts and exaggerated spacing. The comparison is independent of intake and does not simulate force or molecular cycling. The explanation follows [OpenStax anatomy](https://openstax.org/books/anatomy-and-physiology-2e/pages/10-3-muscle-fiber-contraction-and-relaxation), and the lattice uses the six-thin-filament relationship described in the [skeletal muscle X-ray simulation study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10218096/).

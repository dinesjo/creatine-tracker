# Core UI and reliability iterations — 13–14 October 2026

Work is local and committed in stages. No push or deployment has been performed.

## Completed iterations

- `11047ae`: Replace the dense simulator dashboard with a focused Today view, mobile navigation, a journal, guide, and preferences. Add quick logging and reversible changes.
- `d8d64b7`: Build an anatomy explorer with packed muscle fibers, striated myofibrils, peripheral nuclei, connective tissue and cross-sections. Provide bundle/fiber views, keyboard-accessible rotation and demand-based rendering.
- `c45083a`: Remove invented first-use dose history. Keep existing data. Harden native date-picker submission, midnight handling, fractional amounts and the journal size limit.
- `f347042`: Improve supporting-text readability and contrast, align the app icon and browser theme, add validated JSON backup/import and CSV export, and patch audited build dependencies.
- `b1016a1`: Add editable daily totals, browser back/reload support, bounded long-history rendering, field-specific profile validation, and storage synchronization that preserves unfinished inputs.

## Verification so far

- Production builds and TypeScript checks pass.
- 128 unit tests pass, including protocol anchors, washout, date handling, storage recovery, backup merges, geometry, profile validation, protein arithmetic, storage migrations and nutrition backups.
- Both full and production-only dependency audits reported zero vulnerabilities after compatible fixes.
- Browser checks cover 320 px and 390 px mobile views, desktop composition, logging, undo, invalid inputs, backdating, exact fractional display, editing, browser back/reload, and cross-tab updates.
- A disposable backup merge preserved overlapping totals, added a missing day, and downloaded a valid copy of the prior state.
- The production PWA was loaded, its isolated preview server was stopped and confirmed unreachable, and Browser successfully reloaded, logged a dose, retained it on another reload, and loaded the lazy 3D fiber view.
- Icon exports have distinct regular and maskable variants. The maskable mark stays within a 31.6% radius, safely inside the central 40% radius.

Screenshots are kept in the ignored `output/overnight/` directory. Browser tests use disposable localhost origins, separate from any deployed app.

## Evidence boundaries

The calculation remains a protocol-calibrated interpolation, not a validated personal pharmacokinetic model. Initial stores are unknown. The 3D illustration is independent of supplementation progress; size, color, and structures are not presented as measured tissue or binding sites. The NIH adult routine guidance, AIS loading reference, Hultman protocol comparison, ISSN washout summary, and muscle-creatine concentration review are linked in the app and README.

## Continuing work

The offline iteration has passed production Browser checks, including update-blocking for a draft and updating one tab while preserving a second tab's unsaved 82 kg profile input. Continue reviewing responsiveness, accessibility, progress-history presentation, and optional protein tracking without crowding the core daily routine. Keep making tested commits until the authorized usage limit is reached.

No real iOS or Android device test has been performed yet. Responsive Browser testing is useful evidence but does not establish device GPU performance or platform-specific installation behavior.

The host is running Node 22.23.1, matching the supported build/CI engine. The Docker daemon is unavailable, so a container smoke test has not been run.

Optional protein tracking now records known gram amounts in a separate journal, with editable daily totals, undo, a manually chosen goal and version-two backups. Browser checks confirmed that protein survives reload, does not move the creatine estimate, and is retained when a creatine log is undone. New profiles use unspecified sex context rather than assuming male.

Anatomy refinement moves capillaries into packing gaps, keeps nuclei beneath the single-fiber membrane, wraps the reticular mesh around myofibrils, and fits the specimen throughout rotation. Browser checks covered drag followed by button rotation, both cutaway views and expanding the anatomical explanation without clipping. Geometry tests check clearance and rotated camera bounds.

Settings now shares one aligned content column and gives narrow screens full-width field descriptions. Two-tab Browser checks confirmed that an unfinished 80 kg body-weight input and 140 g protein goal survive external saves of 85 kg and 150 g, with explicit controls to load the saved values. Installation instructions appear in production builds only.

Calculation hardening treats floating-point sums near the 2 g and 3 g anchors consistently, accepts exact cap totals despite addition noise, and keeps projections read-only at the 5,000-day limit. Tiny positive quantities display as less than 0.001 g instead of zero. Browser verified field-specific dose errors and a held Enter submission producing exactly one tiny entry, then undo.

The journal now includes a Monday-first monthly calendar with recorded-only sums, direct editing/backdating, and arrow/Home/End keyboard navigation. Browser checked an October-to-September keyboard boundary, focus restoration after a dialog, a 3.5 g backdated entry and undo, independent protein totals, and 320 px/mobile plus desktop layouts.

Storage mutations now await a shared exclusive Web Lock where available, read the latest saved snapshot inside the operation, and retain the previous snapshot for an import recovery download. Tests cover stale snapshots, conflicting totals, cleared/unreadable data, write failures and stalled locks. Browser confirmed asynchronous creatine/protein logs and undo, profile saves, protein visibility, a stale edit rejection after a second tab changed the total, and a clean production origin starting empty and retaining its first 5 g entry through reload. The lazy anatomy panel now reserves its measured space to prevent loading layout shifts.

Typography now uses locally served Instrument Sans and Newsreader with bundled OFL license copies. Browser checks at 320 px found no horizontal overflow in Today, Journal, Guide or Settings. The latest production build retained its 5 g journal through updates; with its preview server stopped and confirmed unreachable, Browser reloaded successfully, used both loaded fonts, opened the lazy single-fiber view, and showed a recoverable manual-update check failure. Both dependency audit scopes remain at zero vulnerabilities.

A completed creatine day now opens editing from its main action. Browser observed the real midnight transition to 14 October, then checked editing, undo and reload persistence. Recovery tests verify exact preservation of unreadable data, failed writes and blocked downloads; temporary entries are retained when another tab saves, with an explicit backup-before-load path. These failure modes were verified with controlled storage tests, not by forcing browser storage failures.

The anatomy bands now share an axial coordinate across myofibrils. Rotation uses an actual damped transform instead of resetting the group through props, with the camera fitted to the displayed orientation on each requested frame. Browser inspected successive rotation frames with no clipping. Renderer settings and context-failure callbacks stay stable during interaction.

Weekly dates remain visible after recording, and both weekly/monthly surfaces open recorded days for editing. Blank dates are announced as unrecorded rather than measured zero intake. Browser verified a 25 g recorded date opening its existing total and an unrecorded date opening a new entry. Pending saves disable editable fields and import-mode controls so an in-flight result cannot overwrite newly typed input.

Light, dark and system appearance now use shared color roles, including browser chrome and native controls. Browser checked all four primary views at 320 px in dark appearance, 390 px text contrast in both palettes, desktop anatomy, persisted dark selection and the system choice. Actual OS theme switching and physical device appearance remain untested. Protocol progress replaces the stronger buildup heading; the tissue remains independent of intake. Connective and membrane surfaces have no sarcomere bands, and opaque bundle fibers no longer display external nuclei. Week and Guide are separate components, with a bounded calendar formatter cache.

Unsupported future storage versions now have a distinct notice and cannot be replaced by the recovery path. Controlled storage tests confirm that their raw content remains unchanged. Corrupt data can still be recovered after making an exact original copy.

The anatomy explorer now has a direct cross-section view for both bundle and single fiber. The control uses the existing toolbar and fits at 320 px with 44 px rotation buttons. Browser inspected both cut faces and verified that manual rotation clears the preset state and reset returns to the cutaway. Rotation selects the nearest equivalent turn, verified by angle tests, so returning from several turns cannot trigger a long reset spin.

The journal list is now a dedicated component. Removing a focused record moves focus to the next record, or Add entry when empty. Loading the final page focuses the first revealed record. Undo focuses the remaining notification control; dismissal restores the previous control, and focused notifications do not expire. Browser created 31 disposable production records through the normal log form, verified the 30-row boundary, final-page focus, removal and undo, and observed the focused notification beyond its 12-second timeout. A 499.999 g protein total also fit at 320 px and was undone. Future-dated list rows explicitly say Future date.

Daily total editing now permits date corrections, including correcting retained future records. The form explicitly previews a combination with any existing destination total. The source and destination are checked against saved values in the same mutation, and undo restores both only if neither result has changed. Domain tests cover creatine and protein independence, caps, concurrent edits, future corrections and full-capacity journals. Browser verified moves to recorded and empty dates, two-date undo, protein correction and rejected over-limit merges. A sticky action footer keeps Save visible at 320 x 740 and 320 x 500. Field errors sit beside their controls, while transaction errors receive focus above the footer. Short-viewport checks do not replace a real software-keyboard test.

Manual update checks now stop waiting after 15 seconds, installation failures have a useful fallback, CSV download errors are reported, and failed download attempts clean up their temporary URLs. Backups serialize only the journal schema. The future-version status mapping also covers the initialization race. Notifications distinguish success, information and errors, and unrelated notices cannot expose an older undo action. Deadline and download-failure tests pass.

Production Browser testing caught an update that activated without reloading: the generated worker did not claim clients, and Workbox's first-visit isUpdate flag missed later controller changes in the same page. Both paths now use guarded native controller handling. A fresh origin updated from index-BpkG-6hb to index-eK_sVXie, retained its 5 g entry, and preserved an 82 kg draft in another tab.

A retained older tab then exposed a missing lazy anatomy bundle after activation. Versioned precaches now keep three activated releases, with a fallback for exact hashed asset URLs. Cleanup ignores a newer installing worker and caches from other app scopes, verified against the actual emitted helper template. An ignored compatibility fixture loaded an earlier release, then opened its muscle bundle and single fiber with the preview server stopped and curl confirming connection refusal. The asset cache is separate from localStorage. A stable source fingerprint and pinned Node 22 types support reproducible generation. The full dependency audit remains at zero vulnerabilities.

The journal month heading now opens a native-select month/year form. It validates four-digit years and prevents future months, while preserving leap-year dates and restoring focus on confirm or cancel. Browser checked the 320 px September header, February 2024's 29 dates, field errors and the production update guard: a pending 2024 choice survived another tab's update, and Reload app stayed disabled until the chooser closed. Select focus styling matches the other controls. Manifest/page descriptions include optional protein, the worker helper has an explicit Nginx 404 route, and script tests are excluded from the container context.

The single-fiber explorer now opens a sarcomere with a hexagonal myosin/actin lattice, paired projecting heads, Z-disc planes and a central M-line. Extended/shortened views keep filament lengths fixed and change overlap; tests check these invariants, six thin neighbors per thick filament, finite heads and camera bounds. Browser reviewed mobile and desktop poses, cross-section and reset, with unchanged protocol progress and no shader errors. Striation shading now distinguishes light I regions, darker A bands, central H/M features and Z lines, with antialiasing and smooth cut faces. Geometry remains a reduced, schematic illustration. The OpenStax explanation and the skeletal-filament lattice research are linked as references.

Today places the rolling week with the daily controls: beside anatomy on desktop and ahead of it on mobile/tablet. Browser confirmed existing-day editing in the new location, no horizontal overflow at 320/390/820/1440 px, and a fresh mobile load with zero canvases until scrolling revealed the anatomy. The preview reserves the measured layout space and uses IntersectionObserver with an immediate fallback when unsupported. Dialog focus restoration now preserves scroll position.

Protein tracking now has its own category in the rolling seven-day strip. Existing protein dates open protein editing; turning the feature off hides both Today surfaces while retaining journal records. Large weekly totals round with an explicit approximation marker, and accessible labels/dialogs retain exact amounts. Browser checked 499.999 g displayed as ~500 g at 320 px, undo, independent category editing and off/on persistence. Settings shows the manually chosen goal per kilogram of the current weight profile, with 150 g at 84 kg correctly described as about 1.8 g/kg.

Routine and protein preference drafts now survive navigation. Settings stays mounted after its first visit, while import dialogs remain scoped to the visible page. Other pages provide a meaningful return notice, and explicit discard actions restore current saved values with focus on the relevant input. Browser verified two simultaneous drafts at 320 px, saving one without losing the other, and a hidden production draft retaining 82 kg when another tab saved 77 kg. Discard then loaded the newer saved value. Reload blocking continues to include retained drafts; drafts are deliberately in memory until explicitly saved. The existing 128 tests and production build pass.

The cache-maintenance helper now has a release-specific hashed asset filename. The generated worker imports that exact file, its precache includes it, and both use the same cache ID, checked against the build output. This prevents a static helper URL from mixing deployment versions. The five retention tests still pass. Browser activated the new release in one production tab while another had an 82 kg draft hidden on Today: the draft survived, Reload app stayed disabled, and discarding restored the latest 77 kg saved value before permitting reload. The new release loaded without console errors.

Preference discard now lets the browser reveal the restored input when returning focus, rather than potentially focusing an offscreen control. Browser confirmed the focused routine field lies within the narrow viewport after discarding an 88 kg draft. The production build passes.

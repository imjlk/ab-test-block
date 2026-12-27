# ab-test-block

## Unreleased

- Scope private experiment totals to editable posts and public analytics to the consenting block. Load available translations through WordPress.org language packs.

- Build a two- or three-button test with a shared link, edit the resulting WordPress buttons and undo the setup in one step.
- Prefill a test from a single existing button, edit labels and the shared link together, and undo a starter layout and its goal in a single step.
- Replace template links together without overwriting previously edited destinations. Reopen the setup guide from Experiment checks.

## 1.0.0 — 2026-12-21

- Check new random impressions for sample ratio mismatch before automatically selecting a winner. Plan per-variant sample sizes and a UTC end date.
- Retry transient conversion failures with a stable receipt. Recover initialization when the front-end bundle arrives late.
- Preview audience filters locally, start a demo booking or guide download test, and restore a paused experiment from the applied winner.
- Create variants from existing blocks. Apply the winner as ordinary editable blocks and keep the saved experiment in history.
- Schedule, pause and end tests in UTC. Search current and archived tests and export filtered results to CSV inside Gutenberg.
- Filter visitors by device, sign-in state, campaign source and referring domain. Preserve the old audience in history when targeting changes.
- Choose click-through rate or conversion rate for automatic selection. Review daily trends, lift and uncertainty intervals with keyboard-accessible controls.
- Connect a WooCommerce product to optional paid order and net sales reports. Account for item refunds, retries and currencies.
- Support shared page caches with fresh assignments. Keep one insertable block and no new admin menus.
- Include 20 editor locales and seven directory screenshots per language. Keep developer tools outside the install ZIP.

## 0.7.0 — 2026-12-21

- Added daily CTR, clicks and impressions with a keyboard-operated chart and data table. Compare relative lift and adjusted Wilson intervals for A/B and A/B/C.
- Require active days and interval separation for a new automatic winner. Unlocked candidates continue the configured split. Preserve earlier locks and manual choices.
- Measure tall content against the viewport. Combine an early CTA click and impression in one write. Exclude inconsistent historical rates from decisions.
- Added editor checks for tracking, inactive variants and incomplete links. Refreshed the 20-language catalogs and directory screenshots.

## 0.6.0 — 2026-12-21

- Use Unicode code points for the experiment label limit and keep IME input intact until commit.
- Repair duplicate and missing instance IDs across nested editor trees. Unique placements can still share a report.
- Require the public token in the event request contract. Validate visitor responses before emitting analytics events.
- Localize report validation errors in all 20 supported languages.
- Move to wp-typia block-runtime and TypeScript 7. Verify generated metadata, REST contracts, the OpenAPI document and posts saved with 0.5.1 in CI.

## 0.5.1 — 2026-12-21

- Added translations for 19 locales alongside the English UI. Prefer community language packs.
- Localized the inserter, templates, diagnostics, reports and runtime notices. Kept stored block names and authored text stable.
- Moved the parent code out of the test directory so WordPress can extract strings.
- Added localized directory banners and real editor screenshots for 20 languages.

## 0.5.0 — 2026-12-21

- Tested on WordPress 7.2 and 6.9. Kept the block names, serialized content and database schema compatible with 0.4.1.
- Added a newsletter starter, percentage balancing, direct preview links, in-block results and confirmation before removing populated Variant C.
- Fixed omitted default A attributes, nested lists, duplicate run IDs, multiple experiments on one page and winner precedence.
- Moved automatic evaluation to the server. Every variant must have impressions and meet both thresholds. Ties remain open.
- Restricted re-evaluation and reports to post editors. Aggregate responses and stats events now require explicit opt-in. Clear full-page caches on upgrade.
- Refreshed the directory artwork, screenshots, Playground demo and installation guide.

## 0.4.1 — 2026-05-10

### Patch changes

- [3fd9da0](https://github.com/imjlk/ab-test-block/commit/3fd9da03ed8e7198e5002a5549839906fd2fd257) Changed: added a staged submission `Plugin Check` workflow so contributor validation now runs against the actual WordPress.org payload instead of the repo root.
  
  Changed: reorganized preview query parsing, packaging metadata, and render internals to better match WordPress plugin submission expectations without changing runtime experiment behavior.
  
  Fixed: reduced submission-facing packaging and database query issues so the shipped plugin payload now passes `Plugin Check` without errors. — Thanks @imjlk!

## 0.4.0 — 2026-04-16

### Minor changes

- [46ff085](https://github.com/imjlk/ab-test-block/commit/46ff085c6969e932d28c10ac85f498e4cf703c80) Added: a manual `Sync structure from active variant` authoring action so editors can align the block tree across Variants without overwriting matching copy.
  
  Changed: structure sync now preserves matching target content where block type and sibling order still line up, while filling missing blocks from the active Variant and removing extra blocks from target Variants.
  
  Added: editor smoke coverage for A/B and A/B/C structure sync, including add, reorder, and no-op sync flows. — Thanks @imjlk!
- [d3ac240](https://github.com/imjlk/ab-test-block/commit/d3ac2407b4507b9cc40d325518f695f435c8cc42) Changed: `Compare variants` now keeps the active Variant as a decision-oriented baseline with changed-only cards, compact review badges, and direct `Edit Variant X` / `Sync structure now` actions.
  
  Changed: structure differences in `Compare variants` are now summarized as changed blocks only, including added, extra, reordered, and nested structure hints instead of repeating the full block tree.
  
  Changed: compare CTA and winner-state summaries now use the same explicit / fallback / no-CTA and manual / candidate / locked / winner-preview vocabulary shown elsewhere in the editor.
  
  Added: stronger editor smoke coverage for compare no-diff states, changed-block summaries, CTA transitions, decision badges, and compare-driven edit / sync flows. — Thanks @imjlk!

## 0.3.4 — 2026-04-07

### Patch changes

- [74df8a6](https://github.com/imjlk/ab-test-block/commit/74df8a6ed2ce7bf46fd2e0a6181ca3f074024449) Changed: made the Assignment label copy more readable so editor and front-end previews explain why a variant is showing instead of exposing raw internal source names.
  
  Added: the editor Diagnostics panel now explains when malformed saved content would make `Only render chosen variant` fall back to the first available variant until the post is saved again.
  
  Fixed: stabilized the legacy sticky migration smoke for CI and promoted a stable front-end visual parity baseline into the CI workflow. — Thanks @imjlk!
- [2fe0551](https://github.com/imjlk/ab-test-block/commit/2fe0551a3d332a9007d06c563583dd2516b7b4d6) Changed: unified the editor and toolbar wording around Assignment label, Quick summary, Diagnostics, and Front-end output so the block settings are easier to understand.
  
  Fixed: hardened `dom-prune` rendering so the front end never falls back to rendering every variant when the requested variant cannot be found.
  
  Added: malformed `dom-prune` smoke coverage to verify that only one variant is emitted into front-end HTML and that fallback rendering stays safe. — Thanks @imjlk!

## 0.3.3 — 2026-04-07

### Patch changes

- [206fdd0](https://github.com/imjlk/ab-test-block/commit/206fdd0bcd7b934d44d45b6efba7c98c6390bec9) Changed: the front end now defaults to `dom-prune`, so only the active variant is rendered into the live HTML unless a block is explicitly switched to `CSS hide` mode for compatibility.
  
  Changed: sticky assignment is now cookie-first, with a one-release migration path that promotes existing browser `localStorage` assignments into first-party cookies.
  
  Added: a shared runtime label toggle for both the editor and front end, plus new front-end rendering controls in the inspector and block toolbar. — Thanks @imjlk!
- [b8efa72](https://github.com/imjlk/ab-test-block/commit/b8efa729e1b4db911221e650de5b404c3918a9f0) Changed: finalized the Block Directory submission polish by unifying the canonical A/B demo fixture across block examples, Playground content, and WordPress.org screenshots.
  
  Added: local visual parity baselines and screenshot sync tooling so editor and front-end presentation can stay aligned as the block evolves.
  
  Changed: polished editor copy and toolbar accessibility cues without changing tracking semantics or public APIs. — Thanks @imjlk!

## 0.3.2 — 2026-04-03

### Patch changes

- [7213848](https://github.com/imjlk/ab-test-block/commit/721384829fff0732f8bd22131106626f45e8ff1b) Polish the plugin for WordPress Block Directory submission by tightening the
  plugin metadata, preserving curated inserter examples during type sync, and
  adding WordPress.org-facing screenshots and assets. — Thanks @imjlk!

## 0.3.1 — 2026-04-02

### Patch changes

- [d83acac](https://github.com/imjlk/ab-test-block/commit/d83acac129b7347ca17c30d113b0c3dc078925a8) Improves the editor-side operating experience for A/B test experiments.
  
  - refines the Debug panel into clearer current-state and stats sections
  - documents the split core/editor/full smoke test modes for contributors
  - adds a Copy ID action for the advanced Experiment ID field without unlocking editing — Thanks @imjlk!

## 0.3.0 — 2026-04-02

### Minor changes

- [299e920](https://github.com/imjlk/ab-test-block/commit/299e92035e8f7574963b2b4e98ddc641afc87bf2) Added editor-visible stats, browser stats events, and a documented sticky scope model for instance- and experiment-level assignment behavior. — Thanks @imjlk!

## 0.2.1 — 2026-04-01

### Added

- [a14d1a2](https://github.com/imjlk/ab-test-block/commit/a14d1a2930bf487846dd4d474dcebefe1c03e47f) Add GitHub Actions release automation, a Sampo-based release PR workflow, and version syncing for WordPress plugin metadata files. — Thanks @imjlk!


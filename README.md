# WPTypia A/B Test Block

![WPTypia A/B Test Block. Which button gets more clicks?](.wordpress-org/banner-1544x500.png)

Would your readers choose **Subscribe free** or **Send me the recipes**? Put both invitations on one page, show one to each reader and compare their clicks in the WordPress editor.

[한국어 시작 가이드](docs/guide.ko.html) · [Directory description and FAQ](readme.txt) · [Release history](CHANGELOG.md)

**[Try the live experiment in WordPress Playground ↗](https://playground.wordpress.net/?blueprint-url=https://raw.githubusercontent.com/imjlk/ab-test-block/playground-build/demo.json)**

Switch between A and B, or choose **Edit buttons together** to try your own labels. Save any changes, click the button on the published post and open **View results** back in the editor. The Playground example picks a version on each page load. New tests on your site use sticky assignment by default. No signup or hosting is required.

## Run your first test

1. Insert **A/B Test** in a post. Under **Quick button test**, enter two different labels or select **Use example text**.
2. Enter your **Shared link**, such as `/signup/`, and choose **Create buttons**. The new buttons share that destination and are already marked for click tracking. A fresh block splits traffic 50/50 and leaves winner selection off.
3. Check **Experiment checks**. If the page uses a shared cache, enable **Shared page cache** for every experiment on that page or exclude it from the cache.
4. Save or publish. Use the variant **Preview** links to check each design without affecting the totals. To test measurement, visit the regular published post and click the visible button.
5. In the editor, choose **View results** and **Refresh results**. A test click should appear only under the version that was shown. A signup requires a separate conversion goal.

| Starting point | What to do |
| --- | --- |
| A button with two labels | Fill in **Quick button test**. For a third label, set **General → Variant count** to A/B/C first. |
| An existing button or section | Choose **Create A/B Test**. For one plain button, change B in the prefilled form and choose **Update buttons**. For a section, edit B directly. |
| An entire layout | Expand **Quick-start templates**, choose a starter and enter the shared destination. **Apply link** updates untouched sample buttons only. |
| Custom content | Add blocks in the empty variant and switch to B. Edit the content of each version directly. |

**Edit buttons together** reopens the form after saving. It works when each version consists of a single plain button with the same link. You can cancel drafts or undo an applied change in one step. Formatted labels, data bindings and different destinations stay in the native block editor. Existing results stay with the test. Use **Start new experiment** for a fresh comparison.

![Sample experiment with 250 impressions per version, comparing 15 clicks with 24.](.wordpress-org/screenshot-3.png)

A gets 15 clicks in 250 impressions and B gets 24. The change from 6% to 9.6% is **+3.6 percentage points**, or **+60% relative to A**. Their estimated ranges still overlap. Open **Daily results** to see whether a few busy days drove the change. In this example 6 and 7 visitors reach the confirmation page. The difference in signups is just one.

## From an existing block to a finished test

1. Select a heading, paragraph, group, column layout, cover, image, list, buttons block or its sole button. **Create A/B Test** wraps two independent copies in the current position. The editor respects insertion and removal restrictions.
2. In **Schedule and goals**, set optional UTC dates. Start is inclusive and end exclusive. Paused and future tests serve A. Ended tests serve the saved manual or locked winner or default to A. Dates are evaluated on delivery and writes, so no background scheduling is needed.
3. To compare signups, set a goal such as `signup`. Changing the key creates a fresh experiment and resets its winner. Put `abtest-goal-signup` in the Additional CSS class(es) of a block on the same site's separate confirmation page. The first eligible visit after exposure in the same tab consumes the pending record. A same-page form can instead dispatch `window.dispatchEvent(new CustomEvent('abtest:convert', {detail: {goal: 'signup'}}))` on success after an impression. Keep impressions enabled. The one-hour token bounds attribution. For automatic decisions, choose CTR or conversion rate under **Winning Rules → Winner metric**. Conversion-based decisions require a goal and impressions. They use their own minimum per variant.
4. In the editor’s **General** panel open **A/B experiments**, or use Options → Panels → **A/B experiments**. Older editors may place the item directly in Options. The list shows lifetime results for posts you can edit. Export all matching rows as UTF-8 CSV with fractional rates. Filter by **History** for removed tests.
5. **Experiment lifecycle → Apply winner** replaces the wrapper with normal editable blocks. Verify the selection before saving. An undo before saving preserves the test. History starts when a previously saved experiment disappears from the post. Applying a version records your choice with the archived result. Ordinary removal retains the last saved winner, if any.

![Experiment history and conversion report in Gutenberg](.wordpress-org/screenshot-5.png)

## Audience and purchase reports

Open **Audience** to restrict a test by device, sign-in state, `utm_source` and referring host. A visitor must match every configured condition. Other visitors see A without measurement. WordPress uses `wp_is_mobile()`. Browser referrer restrictions can exclude visits. A preview remains available, so use only public content. Changing the audience or product starts a new run on save. The editor dashboard retains the old conditions in history and CSV.

![An experiment for signed-out mobile visitors from a newsletter](.wordpress-org/screenshot-6.png)

If WooCommerce is active and you can view its reports, select a product by ID in **Schedule and goals**. A first-party HttpOnly cookie links the most recent qualifying exposure per product to a checkout within an hour. The optional integration reads WooCommerce orders and line refunds. It sums positive net line totals by payment date and currency, excluding taxes and shipping. A refund assigned only to the overall order cannot be apportioned to a product. Only users who can edit the post and view WooCommerce reports see these sales. See [storage and attribution details](readme.txt). Purchase metrics are separate from the conversion goal.

## Plan and check an experiment

- **Sample size planner** uses a [two-proportion normal approximation](https://www.statsmodels.org/stable/generated/statsmodels.stats.proportion.power_proportions_2indep.html), 80% power and two-sided alpha 0.05 split across comparisons against A. It estimates a fresh run with the current weights and minimums. It does not predict when the stricter automatic lock will trigger.
- **Traffic check (SRM)** measures new random impressions, excluding sticky visits and forced delivery. The [sample ratio mismatch diagnostic](https://www.microsoft.com/en-us/research/articles/diagnosing-sample-ratio-mismatch-in-a-b-testing/) uses [Pearson critical values](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm) at alpha .001, with one or two degrees of freedom. It waits for five expected observations per arm. Treat it as an exposure-quality signal. Changing weights selects a separate daily series, and returning to a previous split includes earlier observations under that split in the window.
- **Test audience** checks simulated values locally. **Book a demo** and **Download the guide** seed conversion goals when the current test has none. Replace the CTA link and connect the actual success signal.
- **Restore experiment** is available on the original post for newly applied winners with a saved backup. Only an unchanged, unique match in its saved position is replaced. Otherwise you can append an independent copy. Review dates before resuming the paused experiment.
- Both same-page completions and confirmation markers retry transient failures with the same exposure ID. The server pairs a unique receipt with the daily increment in a database transaction. Retry delays start at 1, 3 and 9 seconds and respect Retry-After. The original one-hour attribution limit still applies. See the privacy section of [readme.txt](readme.txt).

![Sample size planner in Gutenberg](.wordpress-org/screenshot-7.png)

## How it works

- WordPress 6.9 or newer, PHP 7.4 or newer. The parent is a dynamic block with a static Variant child. Keep the names `abtest-block/test` and `abtest-block/variant` and their saved markup stable.
- PHP decides which version to show. A scoped preview takes precedence. Manual mode applies the saved choice. Automatic mode serves the locked version when locking is enabled. An unlocked candidate keeps the traffic split running. Otherwise the plugin uses a sticky assignment if available and then weighted random selection.
- The default renders only the chosen child. Compatibility mode renders all versions with inactive ones hidden. Use regular post or page content for counted tests. The event handler verifies the saved block in that post. Synced patterns and template parts are outside that lookup.
- With the default or CSS visibility mode, bypass full-page caches and CDN HTML caching for experiment pages. The server sends no-cache headers on singular posts containing the block. Caches that intercept before WordPress runs can ignore these headers. Purge old pages when upgrading.
- **Shared page cache** is opt-in per experiment. Configure every experiment on a page and purge HTML on updates. All variants must be safe to publish together. The cacheable shell displays A unless a fresh request succeeds. POST `/abtest-block/v1/assign` returns a decision and, where allowed, a fresh event token. Stale revisions, private or password-protected posts, previews and disabled tracking never receive a live token. Bypass caching for all REST calls.
- A first-party cookie remembers the letter for 30 days by default. The key is scoped to the post and block or the shared experiment ID. An existing local storage assignment can migrate to the cookie. Use the `ab_test_block_sticky_cookie_ttl_days` filter to change its lifetime.
- With JavaScript enabled, a view qualifies after half the area that can fit in the viewport is visible in a foreground tab for one continuous second. A first CTA click before that timer fires counts both events in a single write if both tracking options are enabled. Without a marker, links, buttons and submit controls qualify. Custom HTML may use `data-abtest-cta`.
- Counters use UTC calendar days. A block run is identified by post and block instance. A common experiment ID groups reports across pages you can edit. Automatic selection uses the individual block's counters. Changing an experiment ID in the inspector starts a new block run.
- The defaults require 100 impressions, one click (one completion for the conversion metric) and three UTC dates with impressions **for each variant** in the last 14 UTC days. The active-day minimum is capped at the reporting window. A zero-share variant may prevent a decision. Disable locking, save and reevaluate to revisit a previous choice.
- Database tables and winner metadata persist on deactivation and deletion so reinstalling preserves results. For privacy settings and analytics consent, see [the privacy section](readme.txt).

## Reading the report

The editor shows per-variant counts, rates, lift relative to A and approximate 95% simultaneous intervals for the selected metric for one snapshot. We calculate [Wilson score intervals](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) with a [Bonferroni adjustment](https://www.itl.nist.gov/div898/handbook/prc/section4/prc473.htm) across the two or three variants. A unique leader qualifies only when its lower bound exceeds every other upper bound after the configured minimums are met. This conservative decision rule assumes independent observations. Visitors can return, and repeated checks on a rolling window do not have a guaranteed 5% false positive rate. Treat recommendations as guidance.

Switch the trend between impressions, clicks, CTR, conversions and conversion rate. Move the pointer across the plot or use the arrow keys on its slider. **Daily data** opens a table with the same values. Days with no views are gaps in the rate series. A zero baseline has no relative lift. Inconsistent counts (more measured actions than impressions) retain their raw values, omit the rate and prevent a new automatic decision. Start a fresh run if older data used different tracking rules.

The editor-only `report` field includes daily totals, intervals, active dates and a reason code. Public opt-in aggregate events omit this history. An early click sends `includeImpression` and the server can confirm `impressionIncluded`. Cache exclusions still require site configuration.

## Integration

`GET /abtest-block/v1/stats` and `POST /abtest-block/v1/reevaluate` use WordPress REST authentication and check the current user's permission to edit the post. Save rule changes before reevaluating. Visitors send `POST /abtest-block/v1/event` with a short-lived token scoped to the post, experiment, block and variant. No browser-supplied threshold or timestamp controls automatic decisions. A public token limits where an event can be counted. It does not identify people or prevent repeated requests from automated traffic.

Enable optional browser integrations in **Tracking**. Events include `abtest:assigned`, `abtest:impression`, `abtest:click`, `abtest:winner_applied` and `abtest:winner_changed`. The data layer uses underscores. The plugin can write to an existing `kexpLayer`, `dataLayer` or Clarity hook. It does not install external scripts. Since 0.5.0, `abtest:stats` and `abtest_stats` require **Share aggregate stats with visitors**. Public event responses include totals only for the opted-in block. For compatibility, both `instance` and `experiment` describe that placement. The private stats and reevaluation endpoints check edit access to every contributing post, including for post counts, block counts and last activity.

Use `define( 'AB_TEST_BLOCK_DISABLE_TRACKING', true );` in wp-config.php to suspend measurement, analytics emissions and assignment cookies. The `ab_test_block_tracking_enabled` filter can implement a site-specific consent check. Apply the same check on page and REST requests. Existing reports remain readable.

`GET /abtest-block/v1/experiments?before=0` lists editable runs for authenticated users. Use `before` from the response for subsequent batches until zero. A report loads only when opened. Conversions are private to the editor. Page-confirmation tracking stores a short-lived assignment in session storage and does not verify transactions.

### Read-only WP-CLI commands

Use the optional helper in the source checkout or release kit. The install ZIP excludes developer tooling. When using the kit, replace `tools/wp-cli.php` with the path to `wp-cli.php`.

```sh
wp --require=tools/wp-cli.php abtest-block experiments --format=json --limit=20
wp --require=tools/wp-cli.php abtest-block stats --post=1001 --block-instance=playdemo01
wp --require=tools/wp-cli.php abtest-block stats --experiment=newsletter_cta
wp --require=tools/wp-cli.php abtest-block winner-state --post=1001 --block-instance=playdemo01 --format=json
```

The experiment list can be cached for a minute. The stats commands read current counters.

## Local development and tests

Use Node 24, Bun 1.4.5, Docker and the system zip and unzip tools. Use disposable local WordPress installs for tests and screenshots. The commands create and remove sample posts.

```sh
bun install --frozen-lockfile
bun run lint
bun run check:generated
bun run typecheck
bun run test
bun run build
bunx playwright install chromium
bun run env:start
bun run test:wordpress
bun run smoke:e2e
bun run smoke:e2e:quick
bun run smoke:e2e:roundtrip
bun run smoke:e2e:migration
bun run smoke:e2e:release
bun run smoke:e2e:growth
bun run visual:e2e:check
bun run env:stop
```

On an isolated localhost install with WooCommerce, set `AB_TEST_BLOCK_WC_TEST_FILE` to the WP-CLI path of `tests/woocommerce.php` for `bun run smoke:e2e:growth`. It creates test products, orders and refunds, and checks net sales in the editor. It skips payment gateways and suppresses mail in the fixture. Discard this test database after the run.

`bun run start` watches source changes. The default wp-env URL is http://localhost:8890. Set `WP_ENV_PORT`, `WP_ENV_TESTS_PORT` and `AB_TEST_BLOCK_SITE_URL` together if the ports are busy. `AB_TEST_BLOCK_WP_CONTAINER` optionally selects an existing disposable Docker CLI container. CI covers WordPress 6.9 and 7.2. Use `visual:e2e:update` after reviewing intentional layout changes.

The metadata and REST schemas are generated from TypeScript. Edit `src/types.ts` or `src/api-types.ts` and run `bun run build`. The [OpenAPI 3.1 document](src/api-schemas/routes.openapi.json) describes all five routes and their authentication. The PHP handlers read the separate request schemas. `bun run check:generated` checks the final files including the newsletter examples without writing to the checkout. The WordPress integration test checks successful responses against both schema sets.

The build uses TypeScript 7 and the wp-typia runtime with typia 15.6 and ttsc 0.40. The WordPress ESLint preset uses the TypeScript 5 compiler API through a lint-only package alias. Keep these versions and the CI Bun version aligned when upgrading.

The migration smoke test opens a [post serialized by 0.5.1](tests/fixtures/0.5.1.html) with two placements of one experiment, duplicates a nested block, saves and reloads the post. Keep this fixture unchanged. When a saved attribute or markup changes, add a new fixture and explicitly test the conversion before shipping.

Regenerate demo posts with `bun run playground:sync`. The GitHub preview blueprint uses the published playground-build branch, so it reflects that branch only. The WordPress.org blueprint expects the directory to supply the plugin.

## Packaging

The submission version is pinned to `1.0.0` in `scripts/wordpress-org-utils.ts`. Keep new notes under that heading while preparing the submission. Run `bun run release:prepare` to sync the plugin, blocks, REST metadata and catalogs. The release workflow preserves pending Sampo changesets and leaves the version fixed. Use `bun run release:check` for a read-only check. Compare checksums to distinguish test builds with the same version.

```sh
bun run wordpress-org:brand
bun run wordpress-org:sync-screenshots
bun run playground:sync
bun run plugin-zip
bun run wordpress-org:preflight
bun run wordpress-org:stage
bun run wordpress-org:kit
bun run plugin-check:submission
```

Regenerating screenshots needs a running local site. The kit command creates a self-contained Korean walkthrough, the plugin ZIP, directory artwork and a clean SVN tree under `dist/wptypia-ab-test-block-<version>/`. The SVN layout under `.wordpress-org-dist/wptypia-ab-test-block/` separates trunk, version tags and assets. The new-plugin form takes only `wptypia-ab-test-block.zip`. Keep GitHub releases, SVN deployment and public Playground previews separate from local preparation. See [the submission checklist](docs/submission.md).

## License

GPL-2.0-or-later. See [LICENSE](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.txt).

## Localization

The requested WordPress.org slug and text domain are `wptypia-ab-test-block`. Existing post markup still uses `abtest-block/test` and `abtest-block/variant`. The parent bundle lives in `build/blocks/experiment` because the standard WP-CLI extractor skips directories named `test`.

The English source is accompanied by 19 AI-assisted translations awaiting fluent human review. See [the Polyglots guide](https://make.wordpress.org/polyglots/handbook/plugin-theme-authors-guide/) before contributing to translate.wordpress.org. Keep draft PO files in `translations/`. The install ZIP and SVN payload exclude translation files. WordPress uses the shared text domain in the plugin header and block metadata to load community language packs. The source language is English.

1. Run `bun run build` then `bun run i18n:extract` with WP-CLI installed. Merge changed keys into the PO files and review plurals and placeholders. Use the locale codes and plural rules of the corresponding WordPress core packages.
2. Run `bun run i18n:build` and `bun run i18n:check`. Run `bun run i18n:test-packs` to stage local MO and JSON fixtures under `dist/test-language-packs/plugins/`. The release preflight rejects packaged catalogs.
3. Use a disposable wp-env site. Install the desired WordPress core languages via `wp language core install`. Copy the generated test packs to `wp-content/languages/plugins/` on that disposable site and run `wp eval-file wp-content/plugins/wptypia-ab-test-block/tests/localization.php`. The screenshot tool temporarily changes the site language, creates sample pages and counters, and restores the language on exit. Use a test administrator with the site default as the profile language.
4. Run `bun run wordpress-org:brand` and `bun run wordpress-org:sync-screenshots`. To capture a subset, set `AB_TEST_BLOCK_LOCALE=ko_KR,ja`. Run `bun run wordpress-org:kit` to rebuild the standalone multilingual review, Korean guide, separate translation sources, directory assets and SVN layout. Only the installation ZIP belongs in the initial submission.

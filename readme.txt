=== WPTypia A/B Test Block ===
Contributors: imjlk
Tags: ab testing, split testing, block editor, call to action, click tracking
Requires at least: 6.9
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Test buttons or sections in the block editor. Compare clicks and signups, then keep the winning version as ordinary blocks.

== Description ==

**Would more readers click “Subscribe free” or “Send me the recipes”?**

Insert **A/B Test** and enter the two button labels in **Quick button test**. Give them the same destination and choose **Create buttons**. Each reader sees one version. Open **View results** to compare clicks in the editor.

**Is a 60% lift enough to switch?** If 15 out of 250 views lead to clicks on A and 24 out of 250 on B, the rates are 6% and 9.6%. That is a 60% relative lift, but the estimated intervals overlap. The report shows why it may be worth waiting. Check daily trends in the chart or open the date-by-date table.

**Which button earns more signups?** Set a conversion goal and mark the confirmation page. In this example, the 15 clicks on A lead to 6 signups and the 24 clicks on B lead to 7. The gap narrows from nine clicks to one signup. Compare both before you change the page.

**How many visits do you need?** Open the sample size planner before publishing. For a 50/50 split, a change from 6% to 8% takes an estimated 5,108 impressions. At 1,000 a day, allow about six days. Try your own numbers. The planner uses your traffic split and flags a short test window.

No separate account, tracking snippet or duplicate landing page is required. WordPress serves the content and stores the totals on your site.

= What would you like to learn? =

* **Newsletter authors** — Does a specific benefit earn more clicks than a general invitation?
* **Store owners** — Which message brings more visitors to a product page, delivery speed or free shipping?
* **Designers** — Does a short introduction outperform a longer section with a list of benefits?

Already have a button? Select it and choose **Create A/B Test**. For a single plain button, the editor fills in the original text and link. Change the text for B and choose **Update buttons**. Both versions keep your button style. You can also compare headings or groups, add a third version and adjust traffic shares in the editor.

= From draft to decision =

1. **Build** two or three versions. For a complete section, expand **Quick-start templates** and pick a layout. Enter the destination in **Shared link** and choose **Apply link** for the sample buttons.
2. **Choose a goal.** Select the button in each version and use **Primary CTA** to count that action. The starter buttons are already marked.
3. **Check your work.** Open **Experiment checks** for missing actions, sample links and traffic gaps. After publishing, open **Preview** in the block settings to check each version without adding to its totals.
4. **Compare** viewable impressions, clicks and click-through rate (CTR) with **View results**. In **Diagnostics**, shared totals include only posts you can edit.
5. **Keep the winner.** In **Winning Rules**, choose Manual, select a version and save. Automatic mode recommends a version when its interval clears all the others and every minimum is met. Only a locked or manual choice takes over delivery.
6. **Finish** with **Experiment lifecycle → Apply winner**. Confirm which version to keep, then save. Your post keeps ordinary blocks, and the saved test moves into History.
7. **Review the site** with **A/B experiments** in the block settings or the editor’s Options menu. Search the posts you can edit, filter by status and export all matching variants to CSV.

Want to test the next idea? **Use current winner as new baseline** copies the winner into every version and starts a fresh run. **Start new experiment** keeps the different versions. Both preserve earlier totals.

== Installation ==

1. In Plugins, choose Add Plugin. Search for WPTypia A/B Test Block or upload the plugin ZIP.
2. Activate WPTypia A/B Test Block and edit a post or page in the block editor.
3. Use the block inserter to find **A/B Test**. The Variant blocks are created inside it automatically.
4. Enter different labels for A and B, add a **Shared link** and choose **Create buttons**. For a third button, choose A/B/C in **General** before entering the labels.
5. Exclude experiment pages from shared caches or enable **Shared page cache** for every experiment. Publish, check each preview, then visit the normal URL to collect results.

== Frequently Asked Questions ==

= What can I leave at the defaults? =

A new block splits traffic equally between A and B. Both buttons are primary actions. Click and impression tracking are enabled. Winner selection is off. **Create buttons** fills the empty variants and suggests a name based on the labels if you have not named the experiment. It does not publish the post or change your traffic settings.

Use a full web address, a site path like `/signup/` or a section link like `#join` that exists on the page. **Use example text** gives you sample labels. Choose a real destination before creating the buttons. You can edit the resulting WordPress buttons as usual.

= How do I test an existing design or change one link? =

Use **Create A/B Test** on an existing button, heading, paragraph or group. Change one thing in B. To start with a complete layout, use **Quick-start templates** in an empty test. **Apply link** updates only the marked sample buttons that still point to `#starter-cta`. It preserves links you have already edited. For a different destination in each version, switch between the versions and edit their buttons directly.

= Can I edit all the buttons after saving? =

Choose **Edit buttons together** to see the labels and shared link. **Update buttons** applies the changes in one undo step. **Cancel** discards the edits. Each version must contain just one plain button with the same destination. For different links, formatted labels, bound fields or larger layouts, edit each block directly.

Changing button text or links keeps the existing counts. To measure a new idea separately, choose **Start new experiment** before saving the changes.

= How can I verify the first click? =

Check **Experiment checks → How to run this test**. Save or publish the post, open its normal public URL as an eligible visitor, then click the visible button once. Return to the editor and open **View results** or select **Refresh results**. Only the displayed version should gain a click. A preview link deliberately leaves the counters unchanged. A click measures interest. To count a completed signup, configure a goal on the confirmation page.

= What counts as an impression or click? =

In a visible tab, half of the version must stay in view for one continuous second. For a tall or wide block we measure half the area that fits on screen. The first click on a primary action counts. Without a marker, links and buttons are eligible. With both tracking options on, an earlier click also records its impression. Each block counts at most one of each event per page load.

CTR divides clicks by impressions. A dash appears for missing impressions or inconsistent totals. The plugin counts page events. Unique people, paid orders and successful submissions are separate from this measure.

= How can I count a signup or a confirmation page visit? =

Open **Schedule and goals**. Enter a goal key such as `signup` and keep impressions enabled. Changing a goal starts a fresh experiment. On a separate confirmation page on the same site, add `abtest-goal-signup` to the **Additional CSS class(es)** of a regular block. Use a page shown after successful completion. No shortcode or second plugin is needed.

A qualifying exposure, including a quick tracked click, makes this test eligible in the same tab for up to one hour. Visiting the confirmation page consumes the pending event. A refresh alone does not count it twice. For a form that stays on the same page, dispatch `window.dispatchEvent(new CustomEvent('abtest:convert', {detail: {goal: 'signup'}}))` after success and after exposure. Choose a distinct goal key for unrelated actions.

Conversion rate divides completions by impressions. The count represents a confirmation visit or a reported action. To optimize for signups, open **Winning Rules**, select **Automatic**, then choose **Conversion rate** under **Winner metric**. Set the minimum conversions per version and save. CTR remains the default. For paid product sales, use the optional WooCommerce setting below.

**Book a demo** and **Download the guide** offer three CTA labels each. When no goal is set, these starters use `book_demo` or `guide_download` and choose conversion rate for evaluation. Replace the placeholder link and mark the successful confirmation with `abtest-goal-book_demo` or `abtest-goal-guide_download`. For an immediate download, report the actual success event via the same-page method above.

= Can I limit who enters the test? =

In **Audience**, choose device type, sign-in status, a campaign source (`utm_source`), a referring domain or a combination. For example, choose **Mobile and tablet**, **Signed out** and `newsletter` to compare two signup forms on an emailed link ending in `?utm_source=newsletter`. All filters must match. Other visitors see A without adding impressions or clicks. Saving a changed filter starts a new run.

Open **Test audience** to simulate the visitor and see exactly which filters would exclude them. These inputs stay in the editor and never affect the experiment. Scheduling and consent still apply on the live page.

WordPress estimates mobile devices from browser headers. Sources match the whole parameter and domains match the exact hostname, ignoring ASCII case. If a required referrer is missing, the visit is excluded. Use filters only for public material. A preview can show any variant and browser signals can be inaccurate.

= How can I compare paid sales with WooCommerce? =

WooCommerce is optional. With permission to view its reports, enter one product or variation ID under **Schedule and goals** and enable impression tracking. Changing the ID starts a fresh run. Use an actual product ID, not a SKU. A parent ID covers its variations.

The last qualifying impression for that product can be linked to a checkout in the same browser for one hour while the test is running. Each matching order counts once per product, even if it contains several units. We use WooCommerce payment status, payment date in UTC and positive net line totals after discounts and item refunds. Tax and shipping are excluded. Cancellations and full refunds remove the result. A partial refund without a matching line item cannot be allocated to a product.

Editors with WooCommerce report access see paid orders, orders per impression and net product sales by currency. Amounts in different currencies stay separate in the report and CSV. These are attribution estimates. Sales do not affect automatic selection. The block runs independently if WooCommerce is missing.

= Can I schedule or pause a test? =

Use UTC start and end times in **Schedule and goals**. Leave either blank for an open boundary. The start is inclusive and the end is exclusive. Before starting or while paused, visitors see A. Ended tests display the saved manual or locked winner, falling back to A. These states stop new measurement. Save changes to make them effective. Existing totals remain available.

= Where are the reports? =

In the post editor, open **A/B experiments** in the block settings or the Options menu (under Panels on some versions). The dashboard shows lifetime totals. The inline report uses the selected window. CSV rates are fractions, so 0.096 represents 9.6%. Saving a post after replacing or removing a test preserves its history with the post. A permanently deleted post will no longer be listed.

= Can I restore the test after applying a winner? =

Open the same saved post. In the editor Options menu, open **A/B experiments**, then **History** and **Restore experiment**. When the winner is still unique, unchanged and in the same position, restoration replaces it with the original test and its variants. If it has moved, been edited or is ambiguous, the editor offers to append a fresh copy without overwriting your work. A restored test is paused, with its end time cleared. Review dates before resuming. Save to commit the restoration.

This works for new applications of a saved test on post types with editable post meta. Past tests removed without a backup have their historical counts only. WordPress revisions and normal site backups remain useful.

= How do I plan a test? =

In **Sample size planner**, enter the baseline and target as percentages plus the total expected eligible impressions per day. The estimate is for a fresh run starting now or at the scheduled start. It accounts for unequal shares, impression and action minimums and the active-day requirement. Each alternative is compared to A, using a two-sided normal approximation with 80% power and a 5% family error allowance. It assumes independent impressions and stable traffic. The end date is an estimate. The automatic rule below can require more data and the planner does not stop a test.

= What does Traffic check (SRM) mean? =

The sample ratio mismatch check compares expected and observed counts of newly randomized, viewable impressions at the current split. Repeat assignments from a cookie, previews and forced winners do not enter this check. It starts when each expected count reaches five. A large deviation holds new automatic decisions but leaves a saved lock in place. Check page caches, visibility and tracking before acting. Differences in how much visitors scroll can also affect this diagnostic. Earlier builds have no separate sample counts.

= How does automatic selection work? =

The default window is 14 UTC calendar days. Each version needs 100 impressions, one click and impressions on at least three separate UTC dates. You can adjust these minimums. The minimum number of active days cannot exceed the window. Enable impressions and the relevant action. With a conversion goal, the conversion minimum replaces the click minimum. It defaults to one conversion per version. A lock for one metric cannot decide the other.

The report shows approximate 95% Wilson intervals with a Bonferroni adjustment for two or three versions. The leading version's lower bound must exceed every other upper bound. Equal rates, overlapping ranges or more measured actions than impressions prevent a new automatic decision. The intervals describe a single snapshot. Repeat visitors and repeated checks can affect reliability. They do not guarantee that a version will perform better in the future.

With locking off, a recommendation keeps your traffic split in place. With locking on, an automatic winner takes over. To revisit a lock, disable locking, save and reevaluate. Switch to Manual to choose a version yourself. Off resumes the split.

= Will returning visitors see the same version? =

Sticky assignment is on by default. A first-party cookie stores a letter for the current block. Switch the scope to Experiment ID for consistency across pages using the same ID and versions. Use **Experiment Identity** to change the ID. A new ID starts fresh block counters. Shared totals appear in Diagnostics. Winner decisions are local to each block.

= How do I preview a specific version? =

Open Preview in the block settings, or append a query such as `?abtest=newsletter_cta:b` for an experiment with ID `newsletter_cta`. A custom preview key such as `?ab_newsletter=b` also works. Use `&` if the URL already has a query. A preview overrides winners and cookies for the targeted test. Other tests on the page can still count events.

= Does it work with page caches and without JavaScript? =

WordPress selects the version on the server. The default sends only that version. **Keep all variants in HTML** sends all versions with inactive ones hidden. Neither mode makes shared HTML caching safe. Bypass shared caches on experiment pages and purge them after updates. Cached HTML can repeat one assignment or contain an expired event token.

For a page that must be cached, set every experiment on it to **Front-end Output → Shared page cache**. Each variant is present in public HTML. Use public content only. JavaScript requests a fresh assignment from WordPress. Keep REST requests uncached and purge page caches after saving changes. If the assignment fails or JavaScript is unavailable, A remains readable without tracking. Use the default mode for blocks that have side effects when rendered.

Without JavaScript, visitors can still read the selected content. New assignments will not be remembered and events will not be recorded. Use ordinary posts and pages for experiments. Tests embedded in synced patterns or theme templates may display without recording results.

= Can I use my analytics tools? =

Local browser events are available. Optional integrations can push events to existing `window.dataLayer`, `window.kexpLayer` or a Clarity hook. **Share aggregate stats with visitors** is off by default. Turning it on shares totals for this block alone in public event responses and configured analytics layers. Other blocks and posts stay separate, even when they use the same experiment ID. The plugin loads no third-party analytics scripts.

= How do I change languages? =

Choose your language in your WordPress profile. The editor uses your profile language and the public page uses the site language. WordPress downloads available language packs from WordPress.org. Strings without an installed translation use English. New starter text follows the editor language. Changing languages leaves your existing post content intact.

= What happens to existing experiments? =

Existing block names, saved content, daily counters and winner metadata are retained. Recheck automatic rules and clear page caches after upgrading. If you used `abtest:stats` or `abtest_stats`, explicitly enable aggregate sharing only if those totals may be public.

== Privacy ==

The plugin records daily counts by post, block, experiment, version and event type, with update times, in your site's database. It does not store visitor IP addresses, user IDs or browser fingerprints in its stats table. Reports and winner metadata are retained when you deactivate or delete the plugin.

Opting into a conversion goal uses session storage in the current tab. It stores the post and experiment keys, assigned variant, event details and a temporary token. Attribution expires within one hour. Each exposure gets a random conversion ID. On a network error, timeout, HTTP 408, 429 or server failure the tab can retry, up to four attempts in total. A matching page in that tab can resume a queued conversion while the token is valid. Successful acknowledgement, a permanent rejection, the retry limit or a later expiry check clears the pending record. Delivery is not guaranteed when the tab closes or storage is blocked. A site-local receipt table holds a keyed reference and token expiry to prevent duplicate increments. Expired receipts are removed in batches on subsequent conversion requests. Repeated page visits can qualify again. Use a generic goal key without personal information.

Applying a winner saves a private copy of the original experiment, the resulting blocks and their location in the post metadata for editors. This backup can include unpublished variant content and remains with the post. Randomized exposure counts are stored as daily aggregates by allocation.

Audience filters use device and sign-in signals only when configured. For shared caches the browser sends matching campaign and domain values to WordPress. The plugin does not keep visitor URLs, referring URLs or account IDs in the results. Use generic campaign values.

A configured WooCommerce product uses a separate first-party HttpOnly cookie (`abtb_product_<id>`) for up to an hour. It contains the experiment, post, variant, expiry and a signature. Checkout clears it after a match. The site retains a keyed order reference, product ID, post, block instance, variant, paid date, currency and net amount to handle status changes and line-item refunds. This table is created on the first qualifying checkout. Results persist after deactivation and deletion. No names, addresses or payment credentials are copied into this table. Review consent before enabling this feature.

Sticky assignment uses a first-party cookie for 30 days by default, renewed on return. Older assignments may be read from local storage for migration. Disable sticky assignment to avoid writing the cookie. Review your consent settings and privacy notice before enabling measurement or connecting analytics. Any analytics tools you enable may process events under their own terms.

Set `AB_TEST_BLOCK_DISABLE_TRACKING` to true in wp-config.php to stop new counters, assignment cookies and analytics events. The `ab_test_block_tracking_enabled` filter can also control measurement. Existing reports remain readable.

== Screenshots ==

1. Set up a 50/50 newsletter button test and switch between versions in the editor.
2. Mark the “Send me the recipes” button as the primary action for B.
3. Compare daily CTR, lift and intervals for two newsletter buttons. The counts are illustrative.
4. A reader sees one invitation styled by the active theme.
5. Filter all-time results and export clicks and conversions from the editor. The signup totals are examples.
6. Limit the experiment to signed-out mobile visitors from a newsletter.
7. Estimate the sample and end date for a change from 6% to 8%.

== Source Code ==

Editable TypeScript, styles, metadata and build configuration are included in the ZIP. With Node.js 24 and Bun 1.4.5, run `bun install --frozen-lockfile` and `bun run build` from the plugin directory. Development history and tests are maintained at https://github.com/imjlk/ab-test-block.

== Changelog ==

= 1.0.0 =

* Limit shared editor reports to posts the reader can edit. Public analytics include only the block that opted in. Use WordPress.org language packs.
* Create a button test with one destination and different labels. Replace untouched template links together and follow the setup guide in the editor.
* Reuse an existing button's design and link, edit two or three buttons together and undo a template with its goal in one step.
* Recover an experiment after applying the winner. Preview audience filters without generating events.
* Plan sample size and duration, check the traffic split and pause new automatic decisions on a mismatch.
* Retry temporary conversion failures with one receipt per exposure. Add demo and guide templates.
* Create a test from existing content, schedule it, pause it or keep the winning blocks.
* Choose a visitor group by device, login status, campaign source and referring domain.
* Measure completed goals and choose a winner by conversion rate or CTR.
* Connect a product to optional WooCommerce reports for paid orders, purchase rate and net sales by currency.
* Search active and archived tests and export CSV in the editor.
* Add shared page cache delivery, keyboard-accessible reports and seven directory screenshots in each of 20 languages.

= 0.7.0 =

* Compare daily trends, relative lift and uncertainty intervals inside the block editor.
* Check traffic, tracking and links before launching an experiment. Set a minimum number of active days.
* Fixed impression counting for tall sections and quick clicks. Unlocked candidates keep the traffic split running.

= 0.6.0 =

* Keep the full 120-character limit for experiment names containing Korean text, emoji and other scripts.
* Give copied experiments their own results, including copies inside a Group block.
* Show translated guidance when a report is invalid and check event responses before sending analytics events.
* Preserve existing experiments, shared IDs, counters and winner settings.

= 0.5.1 =

* Added editor translations, localized starter content and reporting in 20 languages including English.
* Improved right-to-left layout and made editor strings discoverable by WordPress translation tools.

= 0.5.0 =

* Tested the block editor and visitor flow on WordPress 7.2 and 6.9.
* Added a newsletter starter, automatic percentage balancing, preview links and a results table in the block.
* Fixed default A rendering, duplicated block IDs, independent click counting and premature winner selection.
* Restricted reports and rule changes to post editors. Public aggregate events now require opt-in.

= 0.4.1 =

* Improved package validation and preview handling.

= 0.4.0 =

* Added starter layouts, version comparison, structure sync and experiment lifecycle actions.

== Upgrade Notice ==

= 1.0.0 =

Clear shared caches. Saved blocks, counts and CTR rules stay in place. Audience filters, conversion goals, product reports and shared cache delivery are optional.

= 0.7.0 =

Purge shared caches. Existing locks and counts are retained. Unlocked candidates now keep splitting traffic. Review automatic settings and start a new run for a clean comparison under the new measurement rules.

= 0.6.0 =

Clear cached HTML and JavaScript after upgrading. Existing posts and results do not require conversion.

= 0.5.0 =

Purge page caches. Public stats events now require explicit opt-in under Tracking. Saved experiments and counters remain available.

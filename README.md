# Whole Card Burners

Dusty Deen’s sports card graffiti shop. This studio preview starts from [Dust Wave Store v1.4.0](https://github.com/aindaco1/store/tree/1b38e41), with the existing Dust Wave Platform and Jekyll template submodules. The six photos come from [@dustydeensdraws](https://www.instagram.com/dustydeensdraws/). Each card links back to its original post.

**Sample data only.** The $50 prices, four available cards, two sold examples, shipping settings, tax settings and policies are provisional. All six files ship with zero inventory. The local Worker holds demo overrides. The static Pages build shows a sample copy of each active card. Checkout and indexing are disabled. Email is dry-run locally. Only staging admin sign-in uses Resend.

## Share the staging preview

[Whole Card Burners on GitHub Pages](https://burners.dustwave.xyz/) is a public design review. Visitors can switch views, filter the six cards, inspect individual works and try the cart. It cannot take payments or collect orders. The source repository is public too, including draft files. Keep unpublished images, personal information and credentials out of Git.

Use the [staging workflow](https://github.com/aindaco1/burners/actions/workflows/preview.yml) on main to update Pages after reviewing changes. Pull requests run checks only. The workflow uses Store’s pinned deployment actions, Jekyll, media checks and minifier. Only the files in `dist/pages/` go to Pages. The storefront has no live API or Stripe connection.

The binder and each public card have a share panel. Its compact bar offers device sharing when available, Mastodon, Bluesky, X, Threads, LinkedIn, Facebook, Reddit, email and copy link. Burners passes the localized public URL and selected binder filters to Site Shell’s responsive share bar. Site Shell supplies the controls, local icons and Mastodon form. Burners keeps the binder filters, ink and marker treatment, poster and story downloads. Unrelated query parameters and fragments stay out of the link. The Mastodon button asks for your server. The icons are local and opening the panel does not contact social networks.

Filtered links use the binder artwork because Pages serves the same HTML for every query. **Save poster** downloads the wide preview (1200 × 630). **Instagram** opens the prepared Story (1080 × 1920) or a Post (1080 × 1350) with one download action. If the enhancement is unavailable, **Save story** still links directly to the original file. The Pages build checks the labels, filenames and JPEG dimensions.

The card share panel uses the same title and description as Open Graph and X. Staging keeps sample prices and availability out of these fields and JSON-LD. In a sales build, in-stock cards with a fixed price show the USD amount. Cards marked `sold_out` show “Sold” or “Vendida”. An active card with zero tracked stock shows “Out of stock” or “Agotada”. Republish after changing prices or stock. Social apps may cache older previews. The artwork stays price-free.

`npm run build:preview` generates the artwork in both languages with the existing Playwright Chromium install. Run `npx playwright install chromium --only-shell` once before building. Inspect `dist/pages/assets/share/` for the results. The development server uses the original photos. The build uses the public card order, the wordmark, local fonts and the same cut lines as the binder. Keep the generated images out of Git.

### Search visibility

Staging uses `noindex` and serves no sitemap. Filtered views point to the unfiltered binder in the same language. Card search titles describe the artwork and include the sport when known. Share titles follow the pricing rules above.

`npm run test:premerge` checks the Pages package and builds an isolated, indexable copy for the [bilingual SEO audit](./docs/SEO.md).

## Publish from staging

Open [Admin](https://burners.dustwave.xyz/admin/) or [Administración](https://burners.dustwave.xyz/es/admin/) and request a single-use email link. Store’s managed Turnstile check runs before the Worker requests email delivery. Use the link within 15 minutes.

GitHub Pages serves the shop and both dashboard pages from the same build. Only the dashboard connects to the [staging API](./worker/wrangler.staging.toml) on `burners-api.dustwave.xyz`. The Worker checks the exact storefront origin, Turnstile, Store’s session cookie and CSRF token. Sign-in links open on the storefront. Checkout, Stripe webhooks, customer email and adding administrators remain disabled on staging.

In **Products**, preview a change, then **Publish changes**. This writes to public GitHub immediately. The dashboard tracks the saved revision through Store’s media preparation, checks and Pages deployment. After a successful release the workflow refreshes the generated catalog in the staging Worker’s isolated KV. Allow time for caches to refresh. The public design preview still shows one sample copy of each active card, independent of the dashboard’s private inventory controls. Publish a sold-out status to show a sale.

Choose a **Sport** before adding **Teams**. Changing the sport clears the editor’s team selection. Pick existing teams or type a new one. A custom team becomes available under its sport once the card is published. Use **Collections** for themes and **Tags** for other details. Enter or a comma adds another item. The first collection is primary.

Use **Season** for a single year (`1974`) or a range (`1986-87`). The editor shortens pasted ranges like `1986-1987` and accepts century changes like `1999-00`. Leave unverified details empty. Buggin Out matches [2022 Donruss #212](https://www.ebay.com/b/2022-Panini-Donruss-Myles-Garrett-212/212/bn_7122643610).

Home and detail pages link each value to a filtered gallery. Team links include the sport so a shared name like New York Giants stays unambiguous. Choose any of several collections or teams, all selected tags, and one sport, season and availability. Share the URL to keep the combination. Old `?year=2022` links open the matching season. The team picker lists teams in the gallery first, then the rest of the directory. Some teams have no cards yet. An 18+ tag is a public label and does not restrict viewing.

### Maintaining the team directory

Edit `storefront.categories` in [the site configuration](./_config.yml), then run `npm run sync:worker-config`. Each sport has a league, current `teams` and `former_teams`. The latter includes defunct clubs and former names after a move or rebrand from 1945 onward. A name used by several franchises within a sport appears once. The directory suggests names without assigning seasons to cards.

- Check current rosters against the [NBA](https://www.nba.com/teams), [NFL](https://www.nfl.com/teams/), [MLS](https://www.mlssoccer.com/clubs/), [NHL](https://www.nhl.com/info/teams) and [MLB](https://www.mlb.com/team) directories.
- Historical references include the [original NBA teams](https://www.nba.com/news/what-were-the-original-nba-teams), [NBA franchise moves](https://hoopsjourney.com/history/nba/franchise-moves/), [Pro Football Hall of Fame](https://www.profootballhof.com/football-history/national-footbal-league-franchise-histories), [MLS rebrands](https://www.mlssoccer.com/news/mls-club-rebrands-recent-history-teams-changed-their-identities), [NHL relocations](https://en.wikipedia.org/wiki/List_of_defunct_and_relocated_National_Hockey_League_teams) and [MLB name changes](https://www.mlb.com/news/mlb-teams-that-have-changed-their-name). Baseball includes [MLB-recognized Negro Leagues](https://www.mlb.com/news/faq-negro-leagues-stats-major-league-record) during 1945–48.

### Deploying the dashboard and API

Dashboard changes ship with the Pages workflow. For Worker changes, run `npm run check:preview` then `(cd worker && ./node_modules/.bin/wrangler deploy --config wrangler.staging.toml)`. Keep `ADMIN_BOOTSTRAP_EMAILS`, `ADMIN_SESSION_SECRET`, `ADMIN_TURNSTILE_SECRET_KEY`, `RESEND_API_KEY` and `GITHUB_TOKEN` in Worker secrets. Restrict the GitHub token to this repository with Contents and Actions read/write. Set a matching random `STAGING_CATALOG_SECRET` on the Worker and in Actions. Never copy local login flags, Store infrastructure credentials or Stripe keys into staging.

### Moving to the permanent domain

1. Prepare the new Pages host and a dedicated API host on the same domain. Allow the new Pages host in the Whole Card Burners Turnstile widget. Keep the current host available until cutover.
2. Change the two URLs in [pages.yml](./scripts/pages.yml), the route, zone and origins in [wrangler.staging.toml](./worker/wrangler.staging.toml) and the catalog upload destination in [preview.yml](./.github/workflows/preview.yml). Tests check that these agree. Update these links and the GitHub Pages custom domain. Point its CNAME at `aindaco1.github.io` and set up the proxied API record and Worker route.
3. Verify HTTPS, both languages, email sign-in, publication and removal of a temporary card, and disabled checkout on the new hosts.
4. **Retire both temporary records.** Delete the Cloudflare `burners.dustwave.xyz` CNAME and `burners-api.dustwave.xyz` AAAA (`100::`). Remove the old Worker route and Turnstile hostname. Confirm neither old hostname still resolves or points to an unclaimed Pages site.

## Open the local preview

[Shop](http://127.0.0.1:4096/) · [Español](http://127.0.0.1:4096/es/) · [Admin](http://127.0.0.1:4096/admin/)

In Admin, enter `studio@example.com`, click **Send magic link**, then **Open admin** on the same page. No inbox is needed. Use the exact loopback address above so cookies, redirects and allowed origins match.

The **Products** tab opens first. Edit a card, then use **Publish changes** to write the local product file and refresh the Worker catalog. Refresh the shop after the rebuild. **Set baseline** changes stock in local Worker storage. Allow 15 seconds for the public cache. For a unique original use 0 or 1. The site rejects a second copy even across separate cart lines.

## Run locally

The prepared checkout already has dependencies. To restart, run `npm run preview` here. Stop with Ctrl+C. It starts Jekyll on 4096, Wrangler on 8996 and the local repository service on 8796. The inspector uses 9296. It leaves other running servers alone.

For a fresh copy, use Node 24+, Ruby with Bundler, OpenSSL and Bash. A Git clone needs both pinned submodules. The source ZIP already contains them.

```sh
# Git clones only
git submodule update --init --recursive

# First setup
bundle install
npm ci
npm ci --prefix worker
npm run preview
```

After the first startup, run `npm run preview:stock` in a second terminal to simulate one available copy of each active sample. This uses Store’s local admin endpoints and leaves existing adjustments alone. A rate-limit retry can take a minute.

The preview creates ignored files `_config.local.yml` and `worker/.dev.vars` on first use. Keep them and Wrangler state private. Use the preview commands here for this fork. The historical Store operations guides and scripts refer to the upstream shop and its environment.

## Add a card

1. In **Products → Create product**, give the draft a unique name and SKU. Keep **Physical**, **Card** and inventory tracking. New drafts start at zero.
2. Add a front photo, a short description, the confirmed price and alt text. Save the draft and review the local change. Use the product file for Spanish overrides and the optional Instagram post code. See [Buggin Out](_products/buggin-out.md).
3. Run `node scripts/optimize-media.mjs --write --publish` to prepare local WebP variants and the manifest. This command only writes repository files. The binder shows new images in full. Optional crop outlines for the original six are in [the framing stylesheet](assets/partials/_card-edges.scss).
4. If editing source directly, run `npm run sync:worker-config`. Product markdown and repository media are canonical. Store generates the Worker catalog, bilingual pages, social metadata and structured data from those inputs.

## Storefront and email styling

Edit `design` in [the site configuration](_config.yml). The binder, cart, checkout, order pages and policies use the same ink, paper, display type and pink marker (`color_primary_soft`). The checkout passes those settings to Stripe Elements. The card photos in the cart reuse the binder’s [cut lines](assets/partials/_card-edges.scss).

Run `npm run sync:worker-config` after theme changes. It also updates the marked email design block in the staging Worker configuration. The [email layout](docs/EMAIL.md#whole-card-burners) uses live text for the shop name. A Pages update alone does not update the Worker that renders sign-in emails.

## Verify

Run `npx playwright install chromium --only-shell` once, then `npm run test:e2e`. Pull requests run this full browser suite. Playwright builds the card shop locally at port 4002 with checkout disabled. Inherited Store scenarios use temporary local fixtures and mock external services. Dashboard publications run the preview checks below without depending on specific sample cards.

The browser suite uses Dust Wave Platform’s text scaling and layout checks alongside axe with contrast enabled. It covers keyboard navigation, the landscape share panel, the preview cart subtotal, sign-in and the narrow card editor. The mobile product list keeps bulk selection available and draws its row labels from the same translated headings as the desktop table.

`npm run test:premerge` runs the secret audit and `npm run check:preview`. The preview checks cover the template pin, the full unit suite, product content and translation checks, media verification, static packaging, asset budgets, the Pages link and privacy checks and local dry runs of both Worker bundles. Store-specific products used in tests are fixtures and never enter the card catalog. It tests indexable metadata in an isolated temporary build that is never served. The Pages package in `dist/pages/` stays noindex. [The GitHub workflow](.github/workflows/preview.yml) runs the same checks. It requires read access to both submodules.

The Worker still owns checkout validation, inventory holds, payment reconciliation and order emails. The storefront reuses Store’s cart and the dashboard uses Store’s existing role and session checks. The preview uses local storage and no external payment or mail keys.

## Before selling

- Confirm the venture name, domain, image permissions and original scans with Dusty. Verify what is for sale, prices, packing dimensions, shipping destinations, returns and tax settings.
- Provision separate bindings, routes and admin identities for [Store’s API Worker](worker/wrangler.toml). Keep the GitHub Pages link for design review under [GitHub’s hosting limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Choose compliant production hosting before processing orders.
- Verify production admin publishing separately and configure a Stripe test account, webhook and verified transactional sender. Test two buyers competing for one card, payment retries, cancellation, refunds, shipping, receipts and recovery. Run `npm run test:premerge:store` and the Store release checks in an isolated environment. Those checks require an indexable storefront and Podman.
- Replace placeholder origins, configure a separate production build, enable indexing and verify canonical URLs and stock metadata on staging before opening checkout.

Store code retains its [license](LICENSE). The photos and artwork belong to their respective rights holders. This preview makes no grant to redistribute them.

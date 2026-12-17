# Whole Card Burners

Dusty Deen’s sports card graffiti shop. This studio preview starts from [Dust Wave Store v1.4.0](https://github.com/aindaco1/store/tree/1b38e41), with the existing Dust Wave Platform and Jekyll template submodules. The six photos come from [@dustydeensdraws](https://www.instagram.com/dustydeensdraws/). Each card links back to its original post.

**Sample data only.** The $50 prices, four available cards, two sold examples, shipping settings, tax settings and policies are provisional. All six files ship with zero inventory. The local Worker holds demo overrides. The static Pages build shows a sample copy of each active card. Checkout is disabled, email is dry-run and public indexing is off.

## Share the staging preview

[Whole Card Burners on GitHub Pages](https://aindaco1.github.io/whole-card-burners/) is a public design review. Visitors can switch views, filter the six cards, inspect individual works and try the cart. It cannot take payments or collect orders. Admin access stays local. The source repository is public too, including draft files. Keep unpublished images, personal information and credentials out of Git.

Use the [staging workflow](https://github.com/aindaco1/whole-card-burners/actions/workflows/preview.yml) on main to update Pages after reviewing changes. Pull requests run checks only. The workflow uses Store’s pinned deployment actions, Jekyll, media checks and minifier. Only the files in `dist/pages/` go to Pages. The static preview has no live API, external email service or Cloudflare deployment.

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

## Verify

`npm run check:preview` runs the focused storefront, checkout, inventory and admin tests, product content and translation checks, media verification, static packaging, asset budgets, the Pages link and privacy checks and a local Worker bundle dry run. It tests indexable metadata in an isolated temporary build that is never served. The Pages package in `dist/pages/` stays noindex. [The GitHub workflow](.github/workflows/preview.yml) runs the same checks. It requires read access to both submodules.

The Worker still owns checkout validation, inventory holds, payment reconciliation and order emails. The storefront reuses Store’s cart and the dashboard uses Store’s existing role and session checks. The preview uses local storage and no external payment or mail keys.

## Before selling

- Confirm the venture name, domain, image permissions and original scans with Dusty. Verify what is for sale, prices, packing dimensions, shipping destinations, returns and tax settings.
- Provision separate bindings, routes and admin identities for [Store’s API Worker](worker/wrangler.toml). Keep the GitHub Pages link for design review under [GitHub’s hosting limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Choose compliant production hosting before processing orders.
- Configure remote admin publishing, the Stripe test account and webhook, and a verified Resend sender. Test two buyers competing for one card, payment retries, cancellation, refunds, shipping, receipts and recovery. Run the full Store pre-merge and release checks in an isolated environment.
- Replace placeholder origins, configure a separate production build, enable indexing and verify canonical URLs and stock metadata on staging before opening checkout.

Store code retains its [license](LICENSE). The photos and artwork belong to their respective rights holders. This preview makes no grant to redistribute them.

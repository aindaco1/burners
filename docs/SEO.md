# Whole Card Burners search visibility

## Studio preview

[Staging](https://burners.dustwave.xyz/) serves shareable English and Spanish pages with `noindex,nofollow,noarchive`. The Pages package includes the generated `robots.txt` with admin and API exclusions. Neither sitemap is published. The public gallery and card pages still have canonical links, alternate languages, social previews and artwork metadata. Sample prices, availability and return terms stay out of the public offer markup. Payments stay disabled.

Run `npm run test:premerge` for both the packaged preview and an isolated sales build. The latter sets `preview_only: false` in a temporary configuration. Keep the deployed preview settings intact.

## Catalog and translations

- Each gallery and card has one canonical URL per language. Filtered views canonicalize to the gallery in that language. The default language is English. A translated slug can differ from the source permalink.
- The gallery, structured card list and both sitemap formats use the storefront visibility check. Published sold cards keep their URLs. Draft, archive, private and test products stay out. Never put sensitive information in the public repository.
- Write individual descriptions and image alternatives in both languages. Search titles use the card name and verified sport when available. Use original artwork for the product image. The generated poster and Story are separate downloads.
- Set `last_modified_at` only for a real change. The XML sitemap uses explicit dates. The plain text sitemap lists the same URLs in the same order.
- Admin, order lookup, order success, preview terms and error pages stay out of the sitemaps. Leave order URLs crawlable so crawlers can read `noindex`.

## Before opening sales

1. Use the final HTTPS origin for both `url` and `platform.site_url`. Inspect the packaged output and redirects, including the old domain. Limit the sitemap directive in `robots.txt` to the canonical XML feed.
2. Confirm inventory and prices for every card. Replace the studio policy copy in both languages and check it against `seo.merchant_return_policy`. Sales offers reference the organization’s [return policy](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing#offer). Only publish verified shipping rates, delivery times and genuine product reviews. The checkout fallback rate is unsuitable for a public shipping promise.
3. Run these checks with `SITE_URL` set to the final HTTPS origin without a trailing slash. Use the first command on the production build directory and the second after deployment.

   ```bash
   SEO_SITE_DIR=dist SEO_SITE_BASE="$SITE_URL" npm run test:seo
   npm run test:crawl-endpoints -- --base="$SITE_URL"
   ```

4. Verify representative cards in both languages with the [Rich Results Test](https://search.google.com/test/rich-results). Check the actual HTML, canonical URLs, pricing and stock. Inspect the final domain in Search Console and submit `/sitemap.xml` only after launch approval.

## Search Console product warnings

For a missing return policy, check every language and variant against the organization’s policy ID. For shipping and review warnings, verify the underlying business data before adding markup. Confirm fixes after Google has recrawled the live URLs.

#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
vitest run \
  tests/unit/{platform-pin,staging-admin,whole-card-burners,store-catalog,store-product-options,store-order-draft,checkout-holds}.test.ts \
  tests/unit/{public-store-inventory-endpoint,tier-inventory-do,store-inventory-projection}.test.ts \
  tests/unit/{cart-bootstrap,cart-icon,cart-pending-item,cart-runtime-loader}.test.ts \
  tests/unit/{product-content-security,validation-security,local-admin-publish,local-catalog-sync}.test.ts \
  tests/unit/admin-{auth,isolation,media-target,turnstile,user-invitation,export-client}.test.ts \
  tests/unit/admin-{event-registration,rsvp-product,store-analytics,store-read-model}.test.ts \
  tests/unit/admin-product-{preview,rate-limits,status}.test.ts

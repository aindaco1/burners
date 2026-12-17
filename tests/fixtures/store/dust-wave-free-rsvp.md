---
identifier: rsvp-1
sku: rsvp-1
name: DUST WAVE Free RSVP
type: rsvp
fulfillment_type: rsvp
price: 0
status: active
public: false
shipping_preset: ticket
tax_category: admission
inventory_tracking: true
inventory: 0
event_details:
  starts_at: '2099-12-18T19:00:00-07:00'
  ends_at: '2099-12-18T21:00:00-07:00'
  venue: DUST WAVE
  ticket_delivery: qr
  ics: true
  registration:
    opens_at: '2026-08-01T00:00:00-06:00'
    closes_at: '2099-12-17T23:59:00-07:00'
    max_party_size: 4
    require_contact_name: true
    require_attendee_names: true
    questions:
    - id: accessibility_needs
      label: Accessibility needs or accommodations
      type: textarea
      scope: party
      required: false
      max_length: 500
    - id: age_group
      label: Age group
      type: single_select
      scope: attendee
      required: true
      options:
      - value: under_18
        label: Under 18
      - value: 18_plus
        label: 18 or older
image: "/assets/images/buggin-out.jpg"
order: 4
description: Browser test product
---

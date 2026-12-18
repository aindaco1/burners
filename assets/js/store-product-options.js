(function() {
  'use strict';

  var productImageRecoveryReady = false;
  var productImageRefreshQueued = false;
  var maxProductImageRetries = 2;
  var publicInventoryRequest = null;
  var productOptionsScript = document.currentScript || document.querySelector('script[data-store-product-options-script]');

  function formatMoney(value) {
    var amount = Number(value || 0);
    return '$' + amount.toLocaleString(undefined, {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function getControls(element) {
    return element?.closest?.('[data-store-product-controls]') || null;
  }

  function getButton(controls) {
    return controls?.querySelector?.('.store-add-item') || null;
  }

  function getProductCard(controls) {
    return controls?.closest?.('[data-store-product-card]') || null;
  }

  function isProductCardImage(image) {
    return image instanceof HTMLImageElement && image.classList.contains('store-product-card__image');
  }

  function isBrokenImage(image) {
    return isProductCardImage(image) && image.complete && image.naturalWidth === 0;
  }

  function retryUrl(src, retryCount) {
    if (!src || /^data:/i.test(src) || /^blob:/i.test(src)) return src;

    try {
      var url = new URL(src, window.location.href);
      if (url.origin === window.location.origin) {
        url.searchParams.set('_store_image_retry', String(Date.now()) + '-' + String(retryCount));
        return src.charAt(0) === '/' ? url.pathname + url.search + url.hash : url.href;
      }
    } catch (_error) {
      return src;
    }

    return src;
  }

  function retryProductCardImage(image) {
    if (!isBrokenImage(image)) return false;

    var currentRetries = Number(image.dataset.storeImageRetries || 0);
    if (!Number.isFinite(currentRetries) || currentRetries < 0) currentRetries = 0;
    if (currentRetries >= maxProductImageRetries) return false;

    var src = image.getAttribute('src') || '';
    if (!src) return false;

    var nextRetry = currentRetries + 1;
    image.dataset.storeImageRetries = String(nextRetry);
    image.removeAttribute('src');
    window.requestAnimationFrame(function() {
      image.setAttribute('src', retryUrl(src, nextRetry));
    });
    return true;
  }

  function refreshProductCardImages() {
    productImageRefreshQueued = false;
    var retried = 0;
    document.querySelectorAll('.store-product-card__image').forEach(function(image) {
      if (retryProductCardImage(image)) retried += 1;
    });
    return retried;
  }

  function scheduleProductCardImageRefresh(delay) {
    if (productImageRefreshQueued) return;
    productImageRefreshQueued = true;
    window.setTimeout(refreshProductCardImages, Math.max(0, Number(delay || 0)));
  }

  function navigationWasRestored() {
    try {
      var entries = performance.getEntriesByType?.('navigation') || [];
      return entries.some(function(entry) {
        return entry && entry.type === 'back_forward';
      });
    } catch (_error) {
      return false;
    }
  }

  function initProductImageRecovery() {
    if (productImageRecoveryReady) return;
    productImageRecoveryReady = true;

    document.addEventListener('error', function(event) {
      var image = event.target;
      if (!isProductCardImage(image)) return;
      scheduleProductCardImageRefresh(80);
    }, true);

    document.addEventListener('load', function(event) {
      var image = event.target;
      if (isProductCardImage(image) && image.naturalWidth > 0) {
        delete image.dataset.storeImageRetries;
      }
    }, true);

    window.addEventListener('pageshow', function(event) {
      if (event.persisted || navigationWasRestored()) {
        scheduleProductCardImageRefresh(0);
        window.setTimeout(refreshProductCardImages, 160);
      }
    });
  }

  function initShareLinks(dialog) {
    if (!window.DustWaveShareLinks) return;
    const template = dialog.querySelector('template');
    template.replaceWith(template.content);
    const toggle = dialog.querySelector('[data-mastodon]');
    const server = dialog.querySelector('#share-server');
    const host = server.querySelector('input');
    let links;

    function showServer(show) {
      server.hidden = !show;
      toggle.setAttribute('aria-expanded', String(show));
      if (show) host.focus();
    }
    toggle.addEventListener('click', () => showServer(server.hidden));
    host.addEventListener('input', () => host.setCustomValidity(''));
    server.addEventListener('submit', event => {
      event.preventDefault();
      const destination = links.mastodon(host.value);
      if (!destination) {
        host.setCustomValidity(host.dataset.invalid);
        host.reportValidity();
        return;
      }
      window.open(destination, '_blank', 'noopener,noreferrer');
      showServer(false);
      toggle.focus();
    });

    return (title, url) => {
      showServer(false);
      links = window.DustWaveShareLinks.createShareLinks({ title, url });
      for (const anchor of dialog.querySelectorAll('[data-destination]')) {
        anchor.href = links[anchor.dataset.destination];
      }
    };
  }

  function initShare() {
    const dialog = document.querySelector('#share');
    if (!dialog?.showModal) return;
    const open = document.querySelector('.share-open');
    const native = dialog.querySelector('[data-native]');
    const status = dialog.querySelector('[role=status]');
    const input = dialog.querySelector('input[readonly]');
    const updateLinks = initShareLinks(dialog);
    const image = dialog.querySelector('img');
    const meta = name => document.querySelector('meta[property="og:' + name + '"]').content;
    const url = new URL(meta('url'));
    const title = meta('title');
    const heading = dialog.querySelector('[data-share-title]');
    if (heading) {
      heading.textContent = title;
      dialog.querySelector('[data-share-description]').textContent = meta('description');
    }
    open.hidden = false;
    open.addEventListener('click', () => {
      // Only share selections actually present in the binder. Never forward arbitrary query parameters.
      url.search = '';
      const selected = document.querySelectorAll('[data-store-product-filters] button[aria-pressed=true]');
      for (const { dataset, value } of selected) {
        if (dataset.stock && dataset.stock !== 'all') url.searchParams.set('stock', dataset.stock);
        if (dataset.storeFilterGroup) url.searchParams.append(dataset.storeFilterGroup, value);
      }
      updateLinks?.(title, url.href);
      status.textContent = '';
      input.hidden = true;
      image.alt = meta('image:alt');
      image.src = meta('image');
      native.hidden = !navigator.share;
      dialog.showModal();
    });
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    function manualCopy() {
      status.textContent = status.dataset.manual;
      input.value = url.href;
      input.hidden = false;
      input.focus();
      input.select();
    }
    dialog.querySelector('[data-copy]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url.href);
        input.hidden = true;
        status.textContent = status.dataset.copied;
      } catch {
        manualCopy();
      }
    });
    native.addEventListener('click', async () => {
      try {
        await navigator.share({ title, url: url.href });
        dialog.close();
      } catch (error) {
        if (error.name !== 'AbortError') manualCopy();
      }
    });
  }

  function initStorefrontFilters() {
    const root = document.querySelector('[data-store-product-filters]');
    if (!root) return;

    const binder = root.closest('.binder');
    const panel = root.querySelector('#album-filters');
    const toggle = root.querySelector('.album-toggle');
    const status = root.querySelector('[data-store-filter-status]');
    const clear = root.querySelector('[data-store-filter-clear]');
    const empty = root.querySelector('[data-binder-empty]');
    // Rendered links are also the filter index, with locale-independent query values.
    const groups = Array.from(panel.querySelectorAll('[data-filter-options]'));
    const cards = Array.from(binder.querySelectorAll('[data-store-product-card]'), element => {
      const values = new Map();
      element.querySelectorAll('a[data-card-filter]').forEach(link => {
        const key = link.dataset.cardFilter;
        if (!values.has(key)) values.set(key, new Map());
        values.get(key).set(new URL(link.href).searchParams.get(key), link.textContent.trim());
      });
      return { element, values, availability: element.querySelector('[data-store-availability]') };
    });
    const many = new Set(['collection', 'team', 'tag']);
    const sports = JSON.parse(root.dataset.sports || '[]');
    const sportNames = new Map(sports.map(item => [item.id, item.localized?.[document.documentElement.lang]?.label || item.label]));
    const teamPicker = panel.querySelector('[data-team-picker]');
    const teamRow = panel.querySelector('[data-filter-options="team"]');
    const teams = new Map();
    // A shared name like New York Giants belongs to both baseball and football.
    function addTeam(id, name, sport, group) {
      if (!teams.has(id)) teams.set(id, { name, groups: new Map() });
      const entries = teams.get(id).groups;
      if (!entries.has(sport)) entries.set(sport, group);
    }
    for (const { values } of cards) {
      const sport = values.get('sport')?.keys().next().value;
      for (const [id, name] of values.get('team') || []) addTeam(id, name, sport, teamPicker.dataset.listed);
    }
    for (const { id, league, teams: roster, former_teams: former } of sports) {
      for (const name of roster || []) addTeam(name.toLowerCase(), name, id, league);
      for (const name of former || []) addTeam(name.toLowerCase(), name, id, league + ' · ' + teamPicker.dataset.former);
    }

    function addChoice(row, value, label, pressed = false) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.storeFilterGroup = row.dataset.filterOptions;
      button.value = value;
      button.textContent = label;
      button.setAttribute('aria-pressed', pressed);
      row.appendChild(button);
    }
    groups.forEach(row => {
      const key = row.dataset.filterOptions;
      if (key === 'team') {
        row.hidden = !teams.size;
        return;
      }
      const choices = new Map(cards.flatMap(card => Array.from(card.values.get(key) || [])));
      if (key === 'sport') sportNames.forEach((name, id) => choices.set(id, name));
      row.hidden = !choices.size;
      Array.from(choices).sort((a, b) => a[1].localeCompare(b[1])).forEach(([id, name]) => addChoice(row, id, name));
    });

    // The roster only changes with the sport. Leave the closed, unfiltered picker empty.
    let renderedSport;
    function renderRoster(sport) {
      const sections = new Map();
      for (const [id, team] of teams) {
        if (sport && !team.groups.has(sport)) continue;
        const label = sport ? team.groups.get(sport) :
          team.groups.size > 1 ? teamPicker.dataset.shared : team.groups.values().next().value;
        if (!sections.has(label)) {
          const group = document.createElement('optgroup');
          group.label = label;
          sections.set(label, group);
        }
        sections.get(label).appendChild(new Option(team.name, id));
      }
      teamPicker.replaceChildren(teamPicker.options[0], ...sections.values());
      teamRow.hidden = !sections.size;
      renderedSport = sport;
    }
    function updateTeams(selected) {
      const sport = panel.querySelector('[data-filter-options="sport"] button[aria-pressed=true]')?.value || '';
      if (renderedSport !== sport) renderRoster(sport);
      teamPicker.value = '';
      teamRow.querySelectorAll('button').forEach(button => button.remove());
      for (const option of teamPicker.options) {
        option.disabled = !!option.value && selected.includes(option.value);
        if (option.disabled) addChoice(teamRow, option.value, option.text, true);
      }
    }
    const selectedTeams = () => Array.from(teamRow.querySelectorAll('button[aria-pressed=true]'), button => button.value);
    teamPicker.addEventListener('change', () => {
      updateTeams([...selectedTeams(), teamPicker.value]);
      applyStorefrontFilter(true);
    });

    function applyStorefrontFilter(save = false) {
      const url = new URL(location.href);
      const stock = root.querySelector('[data-stock][aria-pressed=true]');
      const labels = [];
      const matches = [];
      url.searchParams.delete('year');
      url.searchParams.delete('stock');
      if (stock.dataset.stock !== 'all') {
        labels.push(stock.textContent.trim());
        url.searchParams.set('stock', stock.dataset.stock);
      }
      groups.forEach(row => {
        const key = row.dataset.filterOptions;
        url.searchParams.delete(key);
        const selected = Array.from(row.querySelectorAll('button[aria-pressed=true]'));
        if (!selected.length) return;
        selected.forEach(option => url.searchParams.append(key, option.value));
        labels.push(selected.map(option => option.textContent).join(key === 'tag' ? ' + ' : ' / '));
        matches.push(card => selected[key === 'tag' ? 'every' : 'some'](option =>
          card.values.get(key)?.has(option.value)));
      });
      if (save && location.href !== url.href) history.pushState(null, '', url);
      document.querySelectorAll('[data-lang-switcher-link]').forEach(link => {
        const target = new URL(link.href);
        target.search = url.search;
        link.href = target.href;
      });
      let shown = 0;
      cards.forEach(card => {
        const state = card.availability?.dataset.storeInventoryState;
        const available = state !== 'unavailable' && state !== 'pending';
        const inStock = stock.dataset.stock === 'all' ||
          (stock.dataset.stock === 'sold' ? state === 'unavailable' : available);
        card.element.hidden = !inStock || !matches.every(match => match(card));
        if (!card.element.hidden) shown++;
      });
      status.textContent = labels.length
        ? status.dataset.label + ' ' + shown + '/' + cards.length + ' · ' + labels.join(' + ') : '';
      clear.hidden = !labels.length;
      empty.hidden = shown > 0;
      return url;
    }

    function restore(params) {
      const stock = params.get('stock');
      root.querySelectorAll('[data-stock]').forEach(option =>
        option.setAttribute('aria-pressed', option.dataset.stock === (['available', 'sold'].includes(stock) ? stock : 'all')));
      groups.forEach(row => {
        const key = row.dataset.filterOptions;
        const selected = params.getAll(key).map(value => value.toLowerCase());
        row.querySelectorAll('button').forEach(button =>
          button.setAttribute('aria-pressed', many.has(key) ? selected.includes(button.value) : selected[0] === button.value));
      });
      if (renderedSport !== undefined || params.has('sport') || params.has('team')) {
        updateTeams(params.getAll('team').map(value => value.toLowerCase()));
      }
    }
    function readUrl() {
      const params = new URLSearchParams(location.search);
      // Bookmarked year filters and full year ranges predate the single Season field.
      const season = params.get('season') || params.get('year');
      if (season) params.set('season', season.replace(/^(\d{4})-\d{2}(\d{2})$/, '$1-$2'));
      restore(params);
      const url = applyStorefrontFilter();
      if (params.has('year') || season !== params.get('season') || params.getAll('team').length !== selectedTeams().length) {
        history.replaceState(null, '', url);
      }
    }
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button === toggle) {
        if (renderedSport === undefined) updateTeams([]);
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', !panel.hidden);
        return;
      }
      if (button === clear) {
        restore(new URLSearchParams());
        toggle.focus();
      } else {
        const group = button.dataset.storeFilterGroup;
        const chosen = button.getAttribute('aria-pressed') === 'true';
        if (!many.has(group)) {
          button.parentElement.querySelectorAll('button').forEach(option => option.setAttribute('aria-pressed', 'false'));
        }
        button.setAttribute('aria-pressed', !group || !chosen);
        if (group === 'sport' || group === 'team') updateTeams(selectedTeams());
        if (group === 'team') teamPicker.focus();
        if (button.dataset.view) binder.classList.toggle('work-mat', button.dataset.view === 'mat');
      }
      applyStorefrontFilter(true);
    });
    window.addEventListener('popstate', readUrl);
    new MutationObserver(() => applyStorefrontFilter()).observe(binder, {
      attributes: true, subtree: true, attributeFilter: ['data-store-inventory-state']
    });
    readUrl();
    root.hidden = false;
  }

  function getPriceElement(controls) {
    return getProductCard(controls)?.querySelector?.('[data-store-price]') || null;
  }

  function getAvailabilityElement(controls) {
    return getProductCard(controls)?.querySelector?.('[data-store-availability]') || null;
  }

  function interpolateCount(template, count) {
    return String(template || '').replace(/%\{count\}/g, String(count));
  }

  function getSelectedVariant(controls) {
    var select = controls?.querySelector?.('[data-store-variant-select]');
    if (!select) return null;
    var option = select.options[select.selectedIndex];
    if (!option) return null;
    return {
      id: option.value || '',
      label: option.getAttribute('data-label') || option.textContent.trim() || '',
      sku: option.getAttribute('data-sku') || '',
      price: Number(option.getAttribute('data-price') || 0),
      inventory: Number(option.getAttribute('data-inventory') || 0),
      inventoryConfigured: option.getAttribute('data-inventory-configured') === 'true',
      status: option.getAttribute('data-status') || ''
    };
  }

  function availabilityState(tracksInventory, inventory, lowStockThreshold, status, messages, inventoryConfigured) {
    var normalizedStatus = String(status || '').trim().toLowerCase();
    if (inventoryStatusIsUnavailable(normalizedStatus)) {
      return { state: 'unavailable', text: messages.soldOut || 'Sold out' };
    }
    if (!tracksInventory) return { state: 'none', text: '' };
    if (inventoryConfigured && Number.isFinite(inventory) && inventory <= 0) {
      return { state: 'unavailable', text: messages.soldOut || 'Sold out' };
    }
    if (!Number.isFinite(inventory) || inventory <= 0) {
      return { state: 'pending', text: messages.pending || 'Inventory pending' };
    }
    if (inventory <= lowStockThreshold) {
      return { state: 'low', text: interpolateCount(messages.lowStock || 'Only %{count} left', inventory) };
    }
    return { state: 'in-stock', text: messages.inStock || 'In stock' };
  }

  function syncAvailability(controls, variant, button) {
    var availability = getAvailabilityElement(controls);
    if (!availability || !button) return { state: 'none', text: '' };
    var tracksInventory = availability.getAttribute('data-store-tracks-inventory') === 'true' ||
      button.getAttribute('data-product-inventory-tracking') === 'true';
    var inventory = variant
      ? Number(variant.inventory)
      : Number(button.getAttribute('data-product-inventory') || 0);
    var inventoryConfigured = variant
      ? variant.inventoryConfigured
      : button.getAttribute('data-product-inventory-configured') === 'true';
    var threshold = Math.max(0, Number(availability.getAttribute('data-store-low-stock-threshold') || button.getAttribute('data-product-low-stock-threshold') || 5) || 0);
    var status = variant?.status || button.getAttribute('data-product-status') || '';
    var messages = {
      soldOut: availability.getAttribute('data-store-sold-out-label') || button.getAttribute('data-store-sold-out-label') || 'Sold out',
      pending: availability.getAttribute('data-store-inventory-pending-label') || 'Inventory pending',
      inStock: availability.getAttribute('data-store-in-stock-label') || 'In stock',
      lowStock: availability.getAttribute('data-store-low-stock-template') || 'Only %{count} left'
    };
    var next = availabilityState(tracksInventory, inventory, threshold, status, messages, inventoryConfigured);
    availability.textContent = next.text;
    availability.dataset.storeInventoryState = next.state;
    return next;
  }

  function getQuantity(controls) {
    var input = controls?.querySelector?.('[data-store-quantity]');
    var quantity = parseInt(input?.value || '1', 10);
    if (!Number.isFinite(quantity) || quantity < 1) quantity = 1;
    if (input && String(input.value) !== String(quantity)) input.value = String(quantity);
    return quantity;
  }

  function setQuantity(controls, quantity) {
    var input = controls?.querySelector?.('[data-store-quantity]');
    var nextQuantity = Math.max(1, parseInt(quantity || '1', 10) || 1);
    if (input) input.value = String(nextQuantity);
    return nextQuantity;
  }

  function stepQuantity(trigger) {
    var controls = getControls(trigger);
    if (!controls) return;
    var step = parseInt(trigger.getAttribute('data-store-quantity-step') || '0', 10) || 0;
    var current = getQuantity(controls);
    setQuantity(controls, current + step);
    syncControls(controls);
  }

  function syncControls(controls) {
    var button = getButton(controls);
    if (!button) return;

    var variant = getSelectedVariant(controls);
    var quantity = getQuantity(controls);
    var basePrice = Number(button.getAttribute('data-store-base-price') || button.getAttribute('data-item-price') || 0);
    var unitPrice = variant && Number.isFinite(variant.price) && variant.price >= 0
      ? variant.price
      : basePrice;
    var amountInput = controls.querySelector('[data-store-contribution-amount]');
    var amountValid = true;
    if (amountInput) {
      quantity = 1;
      amountValid = /^\d+(?:\.\d{1,2})?$/.test(amountInput.value) && amountInput.validity.valid;
      unitPrice = amountValid ? Number(amountInput.value) : 0;
      button.setAttribute('data-custom-amount-cents', amountValid ? String(Math.round(unitPrice * 100)) : '');
      amountInput.setAttribute('aria-invalid', amountValid ? 'false' : 'true');
      var error = controls.querySelector('[data-store-amount-error]');
      if (error) error.hidden = amountValid;
      controls.querySelectorAll('[data-store-suggested-amount]').forEach(function(preset) {
        preset.setAttribute('aria-pressed', amountValid && Number(preset.dataset.storeSuggestedAmount) === unitPrice ? 'true' : 'false');
      });
    }
    var labelBase = button.getAttribute('data-store-button-label') || 'Add to Cart';
    var priceElement = getPriceElement(controls);

    button.setAttribute('data-item-price', String(unitPrice));
    button.setAttribute('data-item-quantity', String(quantity));
    if (priceElement) {
      priceElement.textContent = unitPrice > 0 ? formatMoney(unitPrice) : 'Free';
    }

    if (variant) {
      var baseId = button.getAttribute('data-product-sku') || button.getAttribute('data-item-id') || '';
      var baseStatus = button.getAttribute('data-product-base-status') || '';
      button.setAttribute('data-item-id', variant.id ? baseId + '__' + variant.id : baseId);
      button.setAttribute('data-item-custom3-value', variant.label || variant.id || '');
      button.setAttribute('data-item-custom5-value', variant.id || '');
      button.setAttribute('data-product-inventory', String(variant.inventory || 0));
      button.setAttribute('data-product-inventory-configured', variant.inventoryConfigured ? 'true' : 'false');
      button.setAttribute('data-product-status', variant.status || baseStatus);
    }
    var currentAvailability = syncAvailability(controls, variant, button);
    var isUnavailable = currentAvailability.state === 'unavailable';
    button.disabled = isUnavailable || !amountValid;
    button.setAttribute('aria-disabled', button.disabled ? 'true' : 'false');

    var total = unitPrice * quantity;
    var soldOutLabel = button.getAttribute('data-store-sold-out-label') || 'Sold out';
    button.textContent = isUnavailable
      ? soldOutLabel
      : (total > 0 ? labelBase + ' - ' + formatMoney(total) : labelBase);
    if (button.hasAttribute('aria-label') && button.dataset.itemName) {
      button.setAttribute('aria-label', button.textContent + ' · ' + button.dataset.itemName);
    }
  }

  function getWorkerBase() {
    return String(
      productOptionsScript?.dataset?.workerBase ||
      window.StoreConfig?.workerBase ||
      window.STORE_CONFIG?.workerBase ||
      ''
    ).replace(/\/+$/, '');
  }

  function normalizePublicAvailability(entry) {
    if (!entry || typeof entry !== 'object') return null;
    var available = Number(entry.available);
    if (!Number.isFinite(available) || available < 0) return null;
    return Math.floor(available);
  }

  function inventoryStatusIsUnavailable(value) {
    var status = String(value || '').trim().toLowerCase();
    return ['archived', 'archive', 'draft', 'sold_out', 'sold-out', 'unavailable'].indexOf(status) >= 0;
  }

  function applyPublicInventorySnapshot(snapshot) {
    if (snapshot?.ok !== true || snapshot?.status !== 'ready' || !snapshot.inventory || typeof snapshot.inventory !== 'object') {
      return false;
    }

    document.querySelectorAll('[data-store-product-controls]').forEach(function(controls) {
      var button = getButton(controls);
      if (!button || button.getAttribute('data-product-inventory-tracking') !== 'true') return;

      var select = controls.querySelector('[data-store-variant-select]');
      if (select) {
        Array.prototype.forEach.call(select.options || [], function(option) {
          var sku = option.getAttribute('data-sku') || '';
          var available = normalizePublicAvailability(snapshot.inventory[sku]);
          if (available === null) return;
          option.setAttribute('data-inventory', String(available));
          option.setAttribute('data-inventory-configured', 'true');
          option.disabled = available <= 0 || inventoryStatusIsUnavailable(option.getAttribute('data-status'));
        });
      } else {
        var sku = button.getAttribute('data-product-sku') || '';
        var available = normalizePublicAvailability(snapshot.inventory[sku]);
        if (available !== null) {
          button.setAttribute('data-product-inventory', String(available));
          button.setAttribute('data-product-inventory-configured', 'true');
        }
      }

      syncControls(controls);
    });

    return true;
  }

  function refreshPublicInventory() {
    if (publicInventoryRequest) return publicInventoryRequest;
    var workerBase = getWorkerBase();
    if (!workerBase || !document.querySelector('[data-product-inventory-tracking="true"]')) {
      return Promise.resolve(false);
    }

    publicInventoryRequest = fetch(workerBase + '/api/store/inventory', {
      headers: { Accept: 'application/json' }
    }).then(function(response) {
      if (!response.ok) throw new Error('Public inventory unavailable');
      return response.json();
    }).then(applyPublicInventorySnapshot).catch(function() {
      return false;
    }).finally(function() {
      publicInventoryRequest = null;
    });
    return publicInventoryRequest;
  }

  function initProductOptions() {
    document.querySelectorAll('[data-store-product-controls]').forEach(syncControls);
    initProductImageRecovery();
    initStorefrontFilters();
    initShare();
    refreshPublicInventory();

    document.addEventListener('change', function(event) {
      var controls = getControls(event.target);
      if (controls) syncControls(controls);
    });

    document.addEventListener('input', function(event) {
      var controls = getControls(event.target);
      if (controls) syncControls(controls);
    });

    document.addEventListener('click', function(event) {
      var preset = event.target?.closest?.('[data-store-suggested-amount]');
      if (preset) {
        event.preventDefault();
        var amount = getControls(preset)?.querySelector('[data-store-contribution-amount]');
        if (amount) amount.value = preset.dataset.storeSuggestedAmount;
      }
      var stepTrigger = event.target?.closest?.('[data-store-quantity-step]');
      if (stepTrigger) {
        event.preventDefault();
        stepQuantity(stepTrigger);
        return;
      }

      var controls = getControls(event.target);
      if (controls) syncControls(controls);
    }, true);

    document.documentElement.dataset.storeProductOptionsReady = 'true';
    window.StoreProductOptions = Object.assign({}, window.StoreProductOptions, {
      applyPublicInventorySnapshot: applyPublicInventorySnapshot,
      refreshPublicInventory: refreshPublicInventory,
      refreshProductCardImages: refreshProductCardImages,
      retryProductCardImage: retryProductCardImage
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProductOptions, { once: true });
  } else {
    initProductOptions();
  }
})();

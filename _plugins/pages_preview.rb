Jekyll::Hooks.register :site, :post_read do |site|
  next unless site.config['pages_preview'] && site.config['preview_only']

  # Keep login and session cookies on the Worker. Pages only links there.
  if site.config['staging_admin_origin']
    site.pages.each do |page|
      page.data['layout'] = 'admin-entry' if page.data['layout'] == 'admin'
    end
  end

  # Use the same sample stock on cards, localized pages and in the cart.
  site.collections.fetch('products').docs.each do |product|
    next unless product.data['shipping_preset'] == 'card' && product.data['status'] == 'active'
    product.data['inventory'] = 1
  end
end

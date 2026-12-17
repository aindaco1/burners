Jekyll::Hooks.register :site, :post_read do |site|
  next unless site.config['pages_preview'] && site.config['preview_only']

  # Use the same sample stock on cards, localized pages and in the cart.
  site.collections.fetch('products').docs.each do |product|
    next unless product.data['shipping_preset'] == 'card' && product.data['status'] == 'active'
    product.data['inventory'] = 1
  end
end

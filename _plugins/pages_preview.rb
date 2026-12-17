# Use the same sample stock for product cards, localized pages and Store's
# embedded cart catalog. Only this in-memory Pages build receives demo stock.
Jekyll::Hooks.register :site, :post_read do |site|
  next unless site.config['pages_preview'] && site.config['preview_only']

  site.collections.fetch('products').docs.each do |product|
    next unless product.data['shipping_preset'] == 'card' && product.data['status'] == 'active'
    product.data['inventory'] = 1
  end
end

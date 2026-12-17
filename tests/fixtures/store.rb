ENV['JEKYLL_ENV'] = 'production'
# Render the optional Store modules against the current layouts and scripts.
# These files are only read by Playwright route mocks, never by the HTTP server.
require 'jekyll'
require 'uri'
dest, site_url, worker_url = ARGV
[site_url, worker_url].each do |url|
  abort 'Store fixtures need local origins' unless %w[127.0.0.1 localhost].include?(URI.parse(url).host)
end

Jekyll::Hooks.register :site, :post_read do |site|
  collection = site.collections.fetch('products')
  collection.docs.replace(Dir[File.join(__dir__, 'store/*.md')].sort.map do |path|
    doc = Jekyll::Document.new(path, site: site, collection: collection)
    doc.read
    doc.data['layout'] = 'product-preview'
    doc.data['permalink'] = "/products/#{File.basename(path, '.md')}/"
    doc
  end)
  # Only the standalone Store module tests need download and licensing controls.
  layout = site.layouts.fetch('admin')
  tabs = { 'downloads' => 'admin.store_downloads_short_title', 'licenses' => 'software.admin_tab' }
  markup = tabs.map do |key, translation|
    %(<button id="admin-tab-store-#{key}" class="admin-tabs__tab" type="button" role="tab" aria-selected="false" aria-controls="admin-panel-store-#{key}" data-admin-tab="store-#{key}" tabindex="-1">{% include t.html key="#{translation}" lang=current_lang %}</button>)
  end
  layout.content.sub!('<button id="admin-tab-settings"', markup.join + '<button id="admin-tab-settings"')
end

config = Jekyll.configuration('destination' => dest, 'quiet' => true, 'disable_disk_cache' => true)
config['url'] = config['platform']['site_url'] = site_url
config['platform']['worker_url'] = worker_url
config['preview_only'] = false
config['checkout'] = { 'stripe_publishable_key' => '' }
config['pricing'].merge!('default_tip_percent' => 5, 'max_tip_percent' => 15)
config['add_ons'].merge!('enabled' => true, 'low_stock_threshold' => 5)
config['admin']['turnstile_site_key'] = ''
Jekyll::Site.new(config).process

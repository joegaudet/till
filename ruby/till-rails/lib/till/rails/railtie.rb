# frozen_string_literal: true

require "rails/railtie"

module Till
  module Rails
    # Loads config/till.rb before the app's environment config and initializers, so that they can
    # use Till.env. After the initializers, it runs the boot check: a missing or invalid key stops
    # the boot. `config.till.path` in config/application.rb sets another file.
    class Railtie < ::Rails::Railtie
      config.till = ActiveSupport::OrderedOptions.new
      config.till.path = Boot::DEFAULT_PATH

      initializer "till.load_manifest", before: :load_environment_config, group: :all do |app|
        Boot.load_manifest(app.root, app.config.till.path)
      end

      initializer "till.helper" do
        ActiveSupport.on_load(:action_view) { include Till::Rails::Helper }
      end

      config.after_initialize do |app|
        Boot.check(logger: ::Rails.logger, environment: ::Rails.env.to_s, path: app.config.till.path)
      end
    end
  end
end

# frozen_string_literal: true

require "logger"
require "stringio"
require "rails"
require "action_controller/railtie"
require "action_view/railtie"
require "till/rails"

# The output of Rails.logger, for the boot line.
TILL_LOG = StringIO.new

# The smallest Rails app. Its root, spec/fixtures/app, has config/till.rb, an environment file and
# an initializer that use Till.env.
class TestApp < Rails::Application
  config.root = File.expand_path("../fixtures/app", __dir__)
  config.load_defaults 7.1
  config.eager_load = false
  config.secret_key_base = "test"
  config.hosts.clear
  config.logger = Logger.new(TILL_LOG)
end

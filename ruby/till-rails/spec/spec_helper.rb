# frozen_string_literal: true

# The env of the test app: each key that is not optional has a value.
ENV["RAILS_ENV"] = "test"
ENV.update("TILL_ENV" => "production", "STRIPE_SECRET_KEY" => "sk_test_1", "MAILGUN_API_KEY" => "key-1",
           "WEB_CONCURRENCY" => "4")
%w[CHECKOUT_MODE MOTD TILL_SKIP_CHECK].each { |name| ENV.delete(name) }

require_relative "support/app"
TestApp.initialize!

RSpec.configure do |config|
  config.disable_monkey_patching!
  config.expect_with(:rspec) { |c| c.syntax = :expect }

  # Each example can change ENV. The next example starts from the same env.
  config.around do |example|
    saved = ENV.to_h
    begin
      example.run
    ensure
      ENV.replace(saved)
    end
  end
end

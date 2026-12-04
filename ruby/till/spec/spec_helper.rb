# frozen_string_literal: true

require "till"
require_relative "support/vectors"

RSpec.configure do |config|
  config.disable_monkey_patching!
  config.expect_with(:rspec) { |c| c.syntax = :expect }

  # Each example can change ENV and the keys. The next example starts from the same state.
  config.around do |example|
    saved = ENV.to_h
    begin
      example.run
    ensure
      ENV.replace(saved)
      Till.reset!
    end
  end
end

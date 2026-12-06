# frozen_string_literal: true

# config/till.rb loads before this file, so the environment config can use Till.env.
Rails.application.configure do
  config.x.checkout_mode = Till.env.checkout_mode
end

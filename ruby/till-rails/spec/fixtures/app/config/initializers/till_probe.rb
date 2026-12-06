# frozen_string_literal: true

# config/till.rb loads before the initializers, so they can use Till.env.
Rails.application.config.x.web_concurrency = Till.env.web_concurrency

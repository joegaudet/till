# frozen_string_literal: true

# Do not edit. Source: till.yml. Written by `till gen`.
Till.define do
  key :database_url, :url, kind: :secret, description: "The primary PostgreSQL database."
  key :stripe_secret_key, :string, kind: :secret
  key :stripe_publishable_key, :string, kind: :public
  key :checkout_mode, :enum, kind: :public, values: %w[hosted embedded], default: "hosted"
  key :web_concurrency, :int, kind: :server, default: 2
  key :sample_rate, :number, kind: :public, default: 0.25
  key :maintenance, :bool, kind: :server, default: false
  key :feature_limits, :json, kind: :server, default: { "uploads" => 10 }
  key :sentry_dsn, :url, kind: :public, optional: true
end

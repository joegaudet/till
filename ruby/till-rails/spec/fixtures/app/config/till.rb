# frozen_string_literal: true

# Do not edit. Source: till.yml. Written by `till gen`.
Till.define do
  key :stripe_secret_key, :string, kind: :secret
  key :mailgun_api_key, :string, kind: :secret
  key :checkout_mode, :enum, kind: :public, values: %w[hosted embedded], default: "hosted"
  key :web_concurrency, :int, kind: :server, default: 2
  key :motd, :string, kind: :public, optional: true
  key :maintenance, :bool, kind: :server, default: false
end

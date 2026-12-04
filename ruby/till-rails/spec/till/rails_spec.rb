# frozen_string_literal: true

require "open3"
require "rbconfig"

RSpec.describe Till::Rails do
  # Boots the test app in a child process with this env, and gives the output and the status.
  def boot(env)
    base = { "RAILS_ENV" => "test", "TILL_ENV" => "production", "STRIPE_SECRET_KEY" => "sk_test_1",
             "MAILGUN_API_KEY" => "key-1", "WEB_CONCURRENCY" => nil, "CHECKOUT_MODE" => nil, "MOTD" => nil,
             "MAINTENANCE" => nil, "TILL_SKIP_CHECK" => nil }
    Open3.capture3(base.merge(env), RbConfig.ruby, File.expand_path("../support/boot.rb", __dir__))
  end

  it "loads config/till.rb before the environment config and the initializers of the app" do
    names = %w[STRIPE_SECRET_KEY MAILGUN_API_KEY CHECKOUT_MODE WEB_CONCURRENCY MOTD MAINTENANCE]
    expect(Till.keys.map(&:env_name)).to eq(names)
    expect([TestApp.config.x.checkout_mode, TestApp.config.x.web_concurrency]).to eq(["hosted", 4])
  end

  it "logs one line when the boot check passes" do
    lines = TILL_LOG.string.lines.grep(/Till:/)
    expect(lines.size).to eq(1)
    expect(lines.first).to include("INFO -- : Till: 5 keys present, types valid (production)")
  end

  it "stops the boot with all missing and invalid keys, and no value" do
    out, err, status = boot("STRIPE_SECRET_KEY" => nil, "MAILGUN_API_KEY" => nil, "MAINTENANCE" => "sk_live_9")
    expect([out, status.exitstatus]).to eq(["", 1])
    expect(err).to eq(<<~TEXT)
      Till::MissingKeys: Till: 2 keys are missing and 1 key is invalid for production
        STRIPE_SECRET_KEY  secret  string
        MAILGUN_API_KEY    secret  string
        MAINTENANCE        server  bool    the value is not a boolean (true, false, 1, 0, yes, no, on, off)
      Run `till check -e production` for the reason.
    TEXT
  end

  it "stops the boot with InvalidKeys when a value is invalid and no key is missing" do
    _, err, status = boot("MAINTENANCE" => "maybe")
    expect(status.exitstatus).to eq(1)
    expect(err).to start_with("Till::InvalidKeys: Till: 1 key is invalid for production\n")
  end

  it "stops the boot at once, with all the problems, when an initializer reads a bad value" do
    _, err, status = boot("STRIPE_SECRET_KEY" => nil, "WEB_CONCURRENCY" => "eight")
    expect(status.exitstatus).to eq(1)
    expect(err).to start_with("Till::InvalidKeys: Till: 1 key is missing and 1 key is invalid for production\n")
  end

  it "skips the boot check when TILL_SKIP_CHECK=1, for assets:precompile in a Docker build" do
    out, _, status = boot("STRIPE_SECRET_KEY" => nil, "TILL_SKIP_CHECK" => "1")
    expect(status.exitstatus).to eq(0)
    expect(out).to include("Till: the boot check is skipped (TILL_SKIP_CHECK=1)")
    expect(out).not_to include("keys present")
  end

  it "runs the boot check when TILL_SKIP_CHECK is not a true word" do
    _, err, status = boot("STRIPE_SECRET_KEY" => nil, "TILL_SKIP_CHECK" => "0")
    expect(status.exitstatus).to eq(1)
    expect(err).to start_with("Till::MissingKeys: Till: 1 key is missing for production\n")
  end

  it "uses Rails.env in the boot line when TILL_ENV is not set" do
    out, _, status = boot("TILL_ENV" => nil)
    expect(status.exitstatus).to eq(0)
    expect(out).to include("Till: 5 keys present, types valid (test)")
  end
end

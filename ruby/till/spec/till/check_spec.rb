# frozen_string_literal: true

RSpec.describe "Till.check! and Till.report" do
  before do
    Till.define do
      key :database_url, :url, kind: :secret
      key :mailgun_api_key, :string, kind: :secret
      key :stripe_secret_key, :string, kind: :secret
      key :web_concurrency, :int, kind: :server, default: 2
      key :maintenance, :bool, kind: :server, default: false
      key :sentry_dsn, :url, kind: :public, optional: true
    end
    ENV.update("TILL_ENV" => "production", "DATABASE_URL" => "postgres://db/acme",
               "MAILGUN_API_KEY" => "key-mailgun-1", "STRIPE_SECRET_KEY" => "sk_live_hidden")
    %w[WEB_CONCURRENCY MAINTENANCE SENTRY_DSN].each { |name| ENV.delete(name) }
  end

  it "returns the report when each key has a valid value" do
    report = Till.check!
    expect([report.ok?, report.present, report.missing, report.invalid]).to eq([true, 5, [], []])
    expect(report.environment).to eq("production")
    expect(report.summary).to eq("Till: 5 keys present, types valid (production)")
  end

  it "counts only the keys that have a value" do
    ENV["SENTRY_DSN"] = "https://k@o1.ingest.sentry.io/2"
    expect(Till.report.summary).to eq("Till: 6 keys present, types valid (production)")
    Till.define { key :name, :string, kind: :server }
    ENV["NAME"] = "acme"
    expect(Till.report.summary).to eq("Till: 1 key present, types valid (production)")
  end

  it "raises MissingKeys with one line for each key: the name, the kind and the type" do
    ENV.delete("MAILGUN_API_KEY")
    expect { Till.check! }.to raise_error(Till::MissingKeys, <<~TEXT.chomp)
      Till: 1 key is missing for production
        MAILGUN_API_KEY  secret  string
      Run `till check -e production` for the reason.
    TEXT
  end

  it "lists all missing keys, then all invalid keys with the error, at one time" do
    %w[DATABASE_URL MAILGUN_API_KEY].each { |name| ENV.delete(name) }
    ENV["WEB_CONCURRENCY"] = "eight"
    expect { Till.check! }.to raise_error(Till::MissingKeys, <<~TEXT.chomp)
      Till: 2 keys are missing and 1 key is invalid for production
        DATABASE_URL     secret  url
        MAILGUN_API_KEY  secret  string
        WEB_CONCURRENCY  server  int     the value is not an integer
      Run `till check -e production` for the reason.
    TEXT
  end

  it "raises InvalidKeys when no key is missing, and never shows a value" do
    ENV.update("DATABASE_URL" => "sk_live_hidden", "MAINTENANCE" => "sk_live_hidden")
    expect { Till.check! }.to raise_error(Till::InvalidKeys) { |error|
      expect(error.message).to start_with("Till: 2 keys are invalid for production\n")
      expect(error.message).to include("MAINTENANCE   server  bool  the value is not a boolean")
      expect(error.message).not_to include("sk_live_hidden")
      expect(error.report.invalid.map { |i| i.key.name }).to eq(%i[database_url maintenance])
    }
  end

  it "leaves out the environment when TILL_ENV is not set" do
    ENV.delete("TILL_ENV")
    ENV.delete("STRIPE_SECRET_KEY")
    expect { Till.check! }.to raise_error(Till::MissingKeys, /\ATill: 1 key is missing\n.*\nRun `till check` for/)
    ENV["STRIPE_SECRET_KEY"] = "sk"
    expect(Till.report.summary).to eq("Till: 5 keys present, types valid")
  end

  it "takes the environment name as an argument" do
    expect(Till.check!(environment: "staging").summary).to end_with("(staging)")
  end

  it "reads another env, such as a Hash" do
    report = Till.report(env: { "DATABASE_URL" => "x" }, environment: "test")
    expect(report.missing.map(&:env_name)).to eq(%w[MAILGUN_API_KEY STRIPE_SECRET_KEY])
    expect(report.invalid.map(&:error)).to eq(["the value is not an absolute URL"])
  end

  it "gives the data without values in to_h" do
    ENV.delete("MAILGUN_API_KEY")
    ENV["WEB_CONCURRENCY"] = "x"
    expect(Till.report.to_h).to eq(
      environment: "production", present: 3, missing: ["MAILGUN_API_KEY"],
      invalid: [{ key: "WEB_CONCURRENCY", error: "the value is not an integer" }]
    )
  end
end

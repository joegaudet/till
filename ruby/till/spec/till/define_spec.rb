# frozen_string_literal: true

RSpec.describe "Till.define and Till.env" do
  before do
    Till.define do
      key :database_url, :url, kind: :secret, description: "The primary database."
      key :web_concurrency, :int, kind: :server, default: 2
      key :checkout_mode, :enum, kind: :public, values: %w[hosted embedded], default: "hosted"
      key :feature_limits, :json, kind: :server, default: { "uploads" => 10 }
      key :sentry_dsn, :url, kind: :public, optional: true
    end
    ENV["DATABASE_URL"] = "postgres://db.internal/acme"
    %w[WEB_CONCURRENCY CHECKOUT_MODE FEATURE_LIMITS SENTRY_DSN TILL_ENV].each { |name| ENV.delete(name) }
  end

  it "keeps the keys in manifest order, with the env var name in capitals" do
    expect(Till.keys.map(&:env_name)).to eq(%w[DATABASE_URL WEB_CONCURRENCY CHECKOUT_MODE FEATURE_LIMITS SENTRY_DSN])
    key = Till.keys.first
    expect([key.name, key.type, key.kind]).to eq(%i[database_url url secret])
    expect(key.description).to eq("The primary database.")
  end

  it "gives the typed value of the env var, or the default" do
    expect(Till.env.database_url).to eq("postgres://db.internal/acme")
    expect(Till.env.web_concurrency).to eq(2)
    ENV["WEB_CONCURRENCY"] = " 16 "
    expect(Till.env.web_concurrency).to eq(16)
    expect(Till.env.feature_limits).to eq("uploads" => 10)
  end

  it "reads ENV at each access" do
    ENV["CHECKOUT_MODE"] = "embedded"
    expect(Till.env.checkout_mode).to eq("embedded")
    ENV.delete("CHECKOUT_MODE")
    expect(Till.env.checkout_mode).to eq("hosted")
  end

  it "gives nil for an optional key with no value" do
    expect(Till.env.sentry_dsn).to be_nil
  end

  it "gives the value by name or by env var name with []" do
    expect(Till.env[:web_concurrency]).to eq(2)
    expect(Till.env["WEB_CONCURRENCY"]).to eq(2)
    expect { Till.env[:nope] }.to raise_error(KeyError, /NOPE/)
  end

  it "has a method for each key, and no other" do
    expect(Till.env).to respond_to(:web_concurrency)
    expect { Till.env.nope }.to raise_error(NoMethodError)
  end

  it "gives a key that has the name of a Ruby method, such as HASH, FREEZE, RAISE or READ" do
    Till.define do
      %i[hash freeze raise read display].each { |name| key name, :int, kind: :server, default: 1 }
      key :class, :string, kind: :server
    end
    ENV.update("HASH" => "2", "READ" => "3")
    # The host can set these. XQuartz on macOS sets DISPLAY, for example.
    %w[FREEZE RAISE DISPLAY CLASS].each { |name| ENV.delete(name) }
    expect([Till.env.hash, Till.env.freeze, Till.env.raise, Till.env.read, Till.env.display]).to eq([2, 1, 1, 3, 1])
    expect { Till.env.class }.to raise_error(Till::MissingKeys, /CLASS +server +string/)
    expect { Till.env[:nope] }.to raise_error(KeyError)
  end

  it "freezes a default, so that one caller cannot change it for the others" do
    expect(Till.env.feature_limits).to be_frozen
    expect { Till.env.feature_limits["uploads"] = 99 }.to raise_error(FrozenError)
  end

  it "raises MissingKeys with all the problems when the key has no value" do
    ENV.delete("DATABASE_URL")
    ENV["WEB_CONCURRENCY"] = "eight"
    expect { Till.env.database_url }.to raise_error(Till::MissingKeys) { |error|
      expect(error.message).to include("1 key is missing and 1 key is invalid")
      expect(error.report.missing.map(&:env_name)).to eq(["DATABASE_URL"])
    }
  end

  it "raises InvalidKeys when the value does not have the type" do
    ENV["WEB_CONCURRENCY"] = "eight"
    expect { Till.env.web_concurrency }.to raise_error(Till::InvalidKeys, /WEB_CONCURRENCY .*not an integer/)
    expect(Till::InvalidKeys.ancestors).to include(Till::ConfigError, Till::Error)
  end

  it "does not show values in inspect" do
    expect(Till.env.inspect).to eq("#<Till::Env 5 keys>")
    expect(Till.report.inspect).not_to include("postgres")
  end

  it "replaces the keys of an earlier define, and reset! removes them" do
    Till.define { key :other, :string, kind: :server }
    expect(Till.keys.map(&:name)).to eq([:other])
    expect(Till.env).not_to respond_to(:web_concurrency)
    Till.reset!
    expect(Till.keys).to be_empty
  end

  describe "a bad definition" do
    {
      "a bad name" => [["Bad-Name", :string, { kind: :server }], /name "Bad-Name"/],
      "an unknown type" => [[:a, :date, { kind: :server }], /unknown type :date/],
      "an unknown kind" => [[:a, :string, { kind: :private }], /unknown kind :private/],
      "an enum with no values" => [[:a, :enum, { kind: :server }], /needs values/],
      "an enum with values that repeat" => [[:a, :enum, { kind: :server, values: %w[x x] }], /needs values/],
      "values on a key that is not an enum" => [[:a, :string, { kind: :server, values: %w[x] }], /only an enum/],
      "a default on a secret" => [[:a, :string, { kind: :secret, default: "x" }], /secret key cannot have a default/],
      "an int default that is a string" => [[:a, :int, { kind: :server, default: "2" }], /agree with the type int/],
      "an enum default that is not a value" => [[:a, :enum, { kind: :server, values: %w[x], default: "y" }], /enum/],
      "a url default that is not a URL" => [[:a, :url, { kind: :server, default: "example.com" }], /type url/],
      "a json default that is not JSON data" => [[:a, :json, { kind: :server, default: Object.new }], /type json/]
    }.each do |name, (args, message)|
      it "raises DefinitionError for #{name}" do
        expect { Till.define { key(*args[0, 2], **args[2]) } }.to raise_error(Till::DefinitionError, message)
      end
    end

    it "raises DefinitionError for a key that is defined two times" do
      definition = proc do
        key :a, :string, kind: :server
        key :a, :int, kind: :server
      end
      expect { Till.define(&definition) }.to raise_error(Till::DefinitionError, /:a .*two times/)
    end

    it "keeps the earlier keys when a define fails" do
      expect { Till.define { key :a, :date, kind: :server } }.to raise_error(Till::DefinitionError)
      expect(Till.keys.size).to eq(5)
    end
  end

  it "accepts an Integer default for a number key, as a Float" do
    Till.define { key :rate, :number, kind: :public, default: 1 }
    expect(Till.env.rate).to be_a(Float).and eq(1)
  end

  it "uses string as the default type" do
    Till.define { key :name, kind: :server, default: "acme" }
    expect(Till.keys.first.type).to eq(:string)
  end
end

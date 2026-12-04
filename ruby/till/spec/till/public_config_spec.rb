# frozen_string_literal: true

RSpec.describe "the browser config" do
  describe "the vectors (spec/vectors/inject.json)" do
    Vectors.read("vectors/inject.json").fetch("cases").each do |c|
      it "writes the JSON and the HTML for #{c.fetch('name')}" do
        expect(Till.public_config_json(c.fetch("values"))).to eq(c.fetch("json"))
        expect(Till.public_config_tag(c.fetch("values"))).to eq(c.fetch("html"))
      end
    end
  end

  describe "Till.public_config" do
    before do
      Till.define do
        key :stripe_secret_key, :string, kind: :secret
        key :stripe_publishable_key, :string, kind: :public
        key :web_concurrency, :int, kind: :server, default: 2
        key :checkout_mode, :enum, kind: :public, values: %w[hosted embedded], default: "hosted"
        key :sample_rate, :number, kind: :public, default: 0.25
        key :flags, :json, kind: :public
        key :sentry_dsn, :url, kind: :public, optional: true
        key :max_uploads, :int, kind: :public
      end
      ENV.update("STRIPE_SECRET_KEY" => "sk_live_hidden", "STRIPE_PUBLISHABLE_KEY" => "pk_live_1",
                 "SAMPLE_RATE" => "1", "FLAGS" => "null", "MAX_UPLOADS" => "many")
      %w[WEB_CONCURRENCY CHECKOUT_MODE SENTRY_DSN].each { |name| ENV.delete(name) }
    end

    it "has the typed public values in manifest order, and skips the keys with no value" do
      expect(Till.public_config.to_a).to eq([%w[STRIPE_PUBLISHABLE_KEY pk_live_1], %w[CHECKOUT_MODE hosted],
                                             ["SAMPLE_RATE", 1.0], ["FLAGS", nil]])
    end

    it "writes the public config as JSON and as a script tag" do
      json = '{"STRIPE_PUBLISHABLE_KEY":"pk_live_1","CHECKOUT_MODE":"hosted","SAMPLE_RATE":1,"FLAGS":null}'
      expect(Till.public_config_json).to eq(json)
      expect(Till.public_config_tag).to eq(%(<script type="application/json" id="till-public">#{json}</script>))
    end
  end

  # JSON.stringify of TypeScript writes each number in its shortest form. The Ruby JSON does not
  # (2.0, 1.0e+21), so Till writes floats the TypeScript way.
  it "writes a number as JSON.stringify does" do
    {
      2.0 => "2", -1.5 => "-1.5", 0.1 => "0.1", -0.0 => "0", 123.456 => "123.456", 1e20 => "100000000000000000000",
      1e21 => "1e+21", 6.02e23 => "6.02e+23", 1.5e-7 => "1.5e-7", 1e-7 => "1e-7", 0.000001 => "0.000001",
      12_345_678.9 => "12345678.9", 9_007_199_254_740_991 => "9007199254740991", Float::INFINITY => "null"
    }.each do |number, json|
      expect(Till.public_config_json("N" => number)).to eq(%({"N":#{json}})), number.inspect
    end
  end

  it "writes control characters as JSON.stringify does" do
    json = "{\"S\":\"\\u0001\\b\\f\\n\\r\\t\\\"\\\\/\u007f\"}"
    expect(Till.public_config_json("S" => "\u0001\b\f\n\r\t\"\\/\u007f")).to eq(json)
  end

  it "does not accept a value that is not JSON data" do
    expect { Till.public_config_json("X" => Object.new) }.to raise_error(TypeError, /JSON/)
  end
end

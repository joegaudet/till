# frozen_string_literal: true

# Section 9.4 of SPEC.md. The manifest is the file that `till gen` writes for
# spec/vectors/codegen/till.yml, byte for byte.
RSpec.describe "the env contract (spec/vectors/codegen/env.json)" do
  before do
    Till.reset!
    load Vectors.path("vectors/codegen/expected/till.rb")
    Till.keys.each { |key| ENV.delete(key.env_name) }
  end

  it "loads the expected till.rb of the codegen vectors" do
    expect(Till.keys.map(&:env_name)).to eq(%w[DATABASE_URL STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY CHECKOUT_MODE
                                               WEB_CONCURRENCY SAMPLE_RATE MAINTENANCE FEATURE_LIMITS SENTRY_DSN])
  end

  Vectors.read("vectors/codegen/env.json").fetch("cases").each do |c|
    describe c.fetch("name") do
      before { c.fetch("env").each { |name, value| ENV[name] = value } }

      it "gives the values, the missing keys and the invalid keys in manifest order" do
        report = Till.report
        expect(report.values.to_a).to eq(c.fetch("values").to_a)
        expect(report.missing.map(&:env_name)).to eq(c.fetch("missing"))
        expect(report.invalid.map { |i| { "key" => i.key.env_name, "error" => i.error } }).to eq(c.fetch("invalid"))
        expect(report.ok?).to eq(c.fetch("missing").empty? && c.fetch("invalid").empty?)
      end

      it "gives the same values, or the same error, through Till.env" do
        missing = c.fetch("missing")
        invalid = c.fetch("invalid").map { |i| i.fetch("key") }
        Till.keys.each do |key|
          read = -> { Till.env.public_send(key.name) }
          if missing.include?(key.env_name) then expect(&read).to raise_error(Till::MissingKeys)
          elsif invalid.include?(key.env_name) then expect(&read).to raise_error(Till::InvalidKeys)
          else expect(read.call).to eq(c.fetch("values").fetch(key.env_name))
          end
        end
      end
    end
  end
end

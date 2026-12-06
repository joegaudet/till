# frozen_string_literal: true

require "fileutils"
require "tmpdir"

RSpec.describe Till::Rails::Boot do
  let(:log) { StringIO.new }
  let(:logger) { Logger.new(log) }

  # These examples change the keys. The other specs use the keys of the test app.
  after { load File.join(TestApp.root, "config/till.rb") }

  it "loads nothing when the app has no config/till.rb" do
    Dir.mktmpdir do |dir|
      expect(described_class.load_manifest(dir)).to be_nil
    end
  end

  it "loads another file, such as config/till.gen.rb" do
    Dir.mktmpdir do |dir|
      FileUtils.mkdir_p(File.join(dir, "config"))
      File.write(File.join(dir, "config/till.gen.rb"), "Till.define { key :other, :int, kind: :server, default: 1 }\n")
      expect(described_class.load_manifest(dir, "config/till.gen.rb")).to eq(File.join(dir, "config/till.gen.rb"))
      expect(Till.env.other).to eq(1)
    end
  end

  it "does not check, and tells how to write the file, when there are no keys" do
    Till.reset!
    expect(described_class.check(logger: logger, environment: "test")).to be_nil
    expect(log.string).to include("WARN -- : Till: no keys. Run `till gen` to write config/till.rb.")
    described_class.check(logger: logger, environment: "test", path: "config/till.gen.rb")
    expect(log.string).to include("Run `till gen` to write config/till.gen.rb.")
  end

  it "takes the true words of the bool type for TILL_SKIP_CHECK" do
    expect(%w[1 true YES on].map { |value| described_class.skip?("TILL_SKIP_CHECK" => value) }).to all(be(true))
    expect(["0", "no", "", "maybe", nil].map { |value| described_class.skip?("TILL_SKIP_CHECK" => value) })
      .to all(be(false))
  end
end

# frozen_string_literal: true

RSpec.describe Till::Coercion do
  describe "the vectors (spec/vectors/coercion.json)" do
    def coerce(vector_case)
      Till.coerce(vector_case.fetch("type").to_sym, vector_case.fetch("input"), values: vector_case["values"])
    end

    Vectors.read("vectors/coercion.json").fetch("cases").each do |c|
      if c.key?("error")
        it "gives the error for #{c.fetch('type')} #{c.fetch('input').inspect}" do
          expect { coerce(c) }.to raise_error(Till::CoercionError) { |error| expect(error.message).to eq(c["error"]) }
        end
      else
        it "gives #{c.fetch('value').inspect} for #{c.fetch('type')} #{c.fetch('input').inspect}" do
          expect(coerce(c)).to eq(c.fetch("value"))
        end
      end
    end
  end

  it "gives an Integer for int and a Float for number" do
    expect(Till.coerce(:int, "8")).to be_a(Integer)
    expect(Till.coerce(:number, "3")).to be_a(Float).and eq(3)
  end

  it "removes all white space of JavaScript trim, also U+00A0, U+2028 and U+FEFF" do
    expect(Till.coerce(:int, "\u00a0\ufeff 8\u2028\t")).to eq(8)
    expect(Till.coerce(:url, "\u3000https://example.com\u00a0")).to eq("https://example.com")
  end

  it "does not accept white space in a URL, also U+00A0" do
    expect { Till.coerce(:url, "https://exa\u00a0mple.com") }.to raise_error(Till::CoercionError)
  end

  it "does not accept JSON with comments or with a bad escape, as RFC 8259 says" do
    ["/* c */ 1", "[1] // c", "[\"\\x\"]", "{\"a\":\"\\u12\"}"].each do |text|
      expect(described_class.strict_json?(text)).to be(false), text
      expect { Till.coerce(:json, text) }.to raise_error(Till::CoercionError, "the value is not valid JSON")
    end
    expect(described_class.strict_json?("{\"a/b\":\"\\/\\u00e9\\n\"}")).to be(true)
  end

  it "reads a value that has the wrong encoding tag as UTF-8" do
    binary = "Grüße".b
    expect(Till.coerce(:string, binary)).to eq("Grüße")
    expect(Till.coerce(:enum, "Grüße".b, values: ["Grüße"])).to eq("Grüße")
  end

  it "gives the error of the type for bytes that are not UTF-8, and keeps them for a string" do
    expect { Till.coerce(:int, "\xff8".b) }.to raise_error(Till::CoercionError, "the value is not an integer")
    expect(Till.coerce(:string, "\xff".b).bytes).to eq([255])
  end

  it "does not accept an unknown type" do
    expect { Till.coerce(:date, "2026-12-04") }.to raise_error(ArgumentError, /date/)
  end
end

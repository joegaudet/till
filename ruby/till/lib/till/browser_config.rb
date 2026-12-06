# frozen_string_literal: true

require "json"

module Till
  # The browser config of SPEC.md section 10: the JSON of the public values, with no white space,
  # that a page can hold in a script element.
  module BrowserConfig
    # These characters could end the script element or the line in a page.
    UNSAFE = /[<>&\u2028\u2029]/
    TAG_START = '<script type="application/json" id="till-public">'
    TAG_END = "</script>"

    module_function

    def json(values)
      dump(values).gsub(UNSAFE) { |char| format("\\u%04x", char.ord) }
    end

    def tag(values)
      "#{TAG_START}#{json(values)}#{TAG_END}"
    end

    # JSON as JSON.stringify of TypeScript writes it, so that the three languages agree byte for byte.
    def dump(value)
      case value
      when Hash then "{#{value.map { |k, v| "#{JSON.generate(k.to_s)}:#{dump(v)}" }.join(',')}}"
      when Array then "[#{value.map { |item| dump(item) }.join(',')}]"
      when String, Symbol then JSON.generate(value.to_s)
      when Float then number(value)
      when Integer, true, false, nil then JSON.generate(value)
      else raise TypeError, "Till: a public value must be JSON data, not #{value.class}"
      end
    end

    # A float as Number.prototype.toString of JavaScript writes it: the shortest digits, with an
    # exponent only below 1e-6 or from 1e21.
    def number(float)
      return "null" unless float.finite?
      return "0" if float.zero?

      digits, point = digits_of(float.abs)
      "#{'-' if float.negative?}#{place(digits, point)}"
    end

    # The shortest digits of the float (Ruby and JavaScript both give the shortest digits that read
    # back as the same float), and the place of the decimal point after the first digit of them.
    def digits_of(float)
      mantissa, exponent = float.to_s.split("e")
      whole, fraction = mantissa.to_s.split(".")
      digits = "#{whole}#{fraction}"
      point = whole.to_s.size + exponent.to_i
      stripped = digits.sub(/\A0+/, "")
      [stripped.sub(/0+\z/, ""), point - (digits.size - stripped.size)]
    end

    def place(digits, point)
      size = digits.size
      return digits + ("0" * (point - size)) if point.between?(size, 21)
      return "#{digits[0, point]}.#{digits[point..]}" if point.positive? && point <= 21
      return "0.#{'0' * -point}#{digits}" if point > -6 && point <= 0

      exponent = point - 1
      "#{digits[0]}#{".#{digits[1..]}" if size > 1}e#{exponent.negative? ? '-' : '+'}#{exponent.abs}"
    end
  end
end

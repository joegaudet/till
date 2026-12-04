# frozen_string_literal: true

require "json"
require "strscan"

module Till
  # Turns the string of an env var into the typed value (SPEC.md section 6).
  module Coercion
    TYPES = %i[string int number bool url json enum].freeze
    MAX_SAFE_INTEGER = 9_007_199_254_740_991

    MESSAGES = {
      int: "the value is not an integer",
      number: "the value is not a number",
      bool: "the value is not a boolean (true, false, 1, 0, yes, no, on, off)",
      url: "the value is not an absolute URL",
      json: "the value is not valid JSON"
    }.freeze

    # The white space of JavaScript `trim()` and `\s`, so that Ruby agrees with the TypeScript core.
    NOT_SPACE = /[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/
    INT = /\A[+-]?[0-9]+\z/
    NUMBER = /\A[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?\z/
    URL = /\A[a-zA-Z][a-zA-Z0-9+.-]*:[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+\z/
    TRUE_WORDS = %w[true 1 yes on].freeze
    FALSE_WORDS = %w[false 0 no off].freeze
    # A JSON string with only the escapes of RFC 8259.
    JSON_STRING = %r{"(?:[^"\\]++|\\["\\/bfnrt]|\\u\h{4})*+"}

    module_function

    # The typed value of `raw` for the type, or a CoercionError with the fixed message.
    def coerce(type, raw, values: nil)
      raise ArgumentError, "Till: unknown type #{type.inspect}" unless TYPES.include?(type)

      text = utf8(raw)
      return text.valid_encoding? ? text : raw if type == :string
      raise CoercionError, message(type, values) unless text.valid_encoding?

      parse(type, type == :json ? text : trim(text), values)
    end

    def message(type, values)
      return "the value is not one of: #{values.to_a.join(', ')}" if type == :enum

      MESSAGES.fetch(type)
    end

    # Removes the white space at the start and at the end.
    def trim(text)
      first = text.index(NOT_SPACE)
      last = text.rindex(NOT_SPACE)
      return "" unless first && last

      text[first..last] || ""
    end

    # False for text that Ruby's JSON parser accepts but RFC 8259 does not: a comment, or a bad
    # escape in a string. JSON.parse finds the other errors.
    def strict_json?(text)
      scanner = StringScanner.new(text)
      until scanner.eos?
        next if scanner.skip(%r{[^"/]+})
        return false unless scanner.skip(JSON_STRING)
      end
      true
    end

    def parse(type, text, values)
      case type
      when :int then int(text)
      when :number then number(text)
      when :bool then bool(text)
      when :url then url(text)
      when :json then json(text)
      else enum(text, values)
      end
    end

    def int(text)
      value = Integer(text, 10) if INT.match?(text)
      raise CoercionError, MESSAGES[:int] unless value && value.abs <= MAX_SAFE_INTEGER

      value
    end

    def number(text)
      value = text.to_f if NUMBER.match?(text)
      raise CoercionError, MESSAGES[:number] unless value&.finite?

      value
    end

    def bool(text)
      word = text.downcase
      return true if TRUE_WORDS.include?(word)
      return false if FALSE_WORDS.include?(word)

      raise CoercionError, MESSAGES[:bool]
    end

    def url(text)
      raise CoercionError, MESSAGES[:url] unless URL.match?(text)

      text
    end

    def json(text)
      raise CoercionError, MESSAGES[:json] unless strict_json?(text)

      JSON.parse(text)
    rescue JSON::ParserError
      raise CoercionError, MESSAGES[:json]
    end

    def enum(text, values)
      raise CoercionError, message(:enum, values) unless values&.include?(text)

      text
    end

    # The value as UTF-8. ENV tags each value with the encoding of the locale, and a container
    # with no locale gives US-ASCII.
    def utf8(raw)
      raw.encoding == Encoding::UTF_8 ? raw : raw.dup.force_encoding(Encoding::UTF_8)
    end
  end
end

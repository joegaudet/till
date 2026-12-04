# frozen_string_literal: true

module Till
  # The result of the keys in one env (SPEC.md sections 8 and 9.4): the typed values, the missing
  # keys and the invalid keys, in manifest order. `inspect` and `to_h` never show a value.
  class Report
    # A key whose value does not coerce, with the fixed error message.
    class Invalid
      attr_reader :key, :error

      def initialize(key, error)
        @key = key
        @error = error
        freeze
      end
    end

    # The environment name (TILL_ENV), or nil.
    attr_reader :environment
    # The env var name and the typed value of each key that has a value, and nil for an optional
    # key with no value.
    attr_reader :values
    # The keys with no value that are not optional.
    attr_reader :missing
    # An Invalid for each key whose value does not coerce.
    attr_reader :invalid
    # The number of keys that have a value.
    attr_reader :present

    def self.build(keys, env, environment)
      lookups = keys.map { |key| key.lookup(env) }
      new(environment: environment,
          values: lookups.reject { |l| %i[missing invalid].include?(l.status) }.to_h { |l| [l.key.env_name, l.value] },
          missing: lookups.select { |l| l.status == :missing }.map(&:key),
          invalid: lookups.select { |l| l.status == :invalid }.map { |l| Invalid.new(l.key, l.error.to_s) },
          present: lookups.count(&:value?))
    end

    def initialize(environment:, values:, missing:, invalid:, present:)
      @environment = environment
      @values = values.freeze
      @missing = missing.freeze
      @invalid = invalid.freeze
      @present = present
      freeze
    end

    def ok? = missing.empty? && invalid.empty?

    # The boot line: "Till: 7 keys present, types valid (production)".
    def summary
      "Till: #{count(present)} present, types valid#{" (#{environment})" if environment}"
    end

    # The summary, or the list of all problems: a line for each key with the name, the kind, the
    # type and, for an invalid key, the error.
    def message
      return summary if ok?

      [headline, *rows, "Run `till check#{" -e #{environment}" if environment}` for the reason."].join("\n")
    end

    alias to_s message

    # MissingKeys if a key is missing, else InvalidKeys if a key is invalid, else nil.
    def error
      return MissingKeys.new(self) unless missing.empty?

      InvalidKeys.new(self) unless invalid.empty?
    end

    def to_h
      { environment: environment, present: present, missing: missing.map(&:env_name),
        invalid: invalid.map { |i| { key: i.key.env_name, error: i.error } } }
    end

    def inspect = "#<Till::Report #{to_h}>"

    private

    def count(number) = number == 1 ? "1 key" : "#{number} keys"

    def headline
      # @type var parts: Array[String]
      parts = []
      parts << "#{count(missing.size)} #{missing.size == 1 ? 'is' : 'are'} missing" unless missing.empty?
      parts << "#{count(invalid.size)} #{invalid.size == 1 ? 'is' : 'are'} invalid" unless invalid.empty?
      "Till: #{parts.join(' and ')}#{" for #{environment}" if environment}"
    end

    def rows
      # @type var table: Array[[Key, String?]]
      table = missing.map { |key| [key, nil] } + invalid.map { |i| [i.key, i.error] }
      name_width = table.map { |key, _| key.env_name.size }.max.to_i
      type_width = table.map { |key, _| key.type.size }.max.to_i
      table.map do |key, error|
        cells = [key.env_name.ljust(name_width), key.kind.to_s, error ? key.type.to_s.ljust(type_width) : key.type.to_s]
        "  #{[*cells, error].compact.join('  ')}"
      end
    end
  end
end

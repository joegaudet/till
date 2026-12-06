# frozen_string_literal: true

module Till
  # One key of the manifest, as `till gen` writes it in config/till.rb.
  class Key
    KINDS = %i[secret server public].freeze
    NAME = /\A[a-z][a-z0-9_]*\z/
    # The value of `default:` when the key has no default. A default of nil is JSON null.
    NONE = Object.new.freeze

    attr_reader :name, :type, :kind, :values, :default, :description, :env_name

    # The keywords are those of `key` in config/till.rb.
    def initialize(name:, type:, kind:, values: nil, default: NONE, optional: false, description: nil) # rubocop:disable Metrics/ParameterLists
      @name = check_name(name)
      @type = check(type, Coercion::TYPES, "type")
      @kind = check(kind, KINDS, "kind")
      @values = check_values(values)
      @default = check_default(default)
      @optional = optional ? true : false
      @description = description
      @env_name = @name.to_s.upcase
      freeze
    end

    def default? = !NONE.equal?(@default)
    def optional? = @optional

    # The typed value of an env var string. Raises CoercionError.
    def coerce(raw) = Coercion.coerce(type, raw, values: values)

    # What the env gives for this key. `env` is ENV or a Hash of env var names to strings.
    def lookup(env)
      raw = env[env_name]
      return Lookup.new(self, :set, coerce(raw)) unless raw.nil?
      return Lookup.new(self, :default, default) if default?

      Lookup.new(self, optional? ? :none : :missing)
    rescue CoercionError => e
      Lookup.new(self, :invalid, nil, e.message)
    end

    private

    def fail!(text)
      raise DefinitionError, "Till: #{text}"
    end

    def check_name(name)
      fail!("the key name #{name.to_s.inspect} is not valid. Use a-z, 0-9 and _, and start with a letter.") unless
        (name.is_a?(Symbol) || name.is_a?(String)) && NAME.match?(name.to_s)
      name.to_sym
    end

    def check(value, allowed, field)
      symbol = value.respond_to?(:to_sym) ? value.to_sym : value
      return symbol if allowed.include?(symbol)

      fail!("the key :#{name} has an unknown #{field} #{value.inspect}. Use one of: #{allowed.join(', ')}.")
    end

    def check_values(values)
      if type == :enum
        fail!("the enum key :#{name} needs values: a list of unique strings.") unless enum_values?(values)
        return Key.frozen_copy(values)
      end
      fail!("the key :#{name} has values, but only an enum key can have values.") unless values.nil?
      nil
    end

    def enum_values?(values)
      values.is_a?(Array) && !values.empty? && values.all?(String) && values.uniq.size == values.size
    end

    def check_default(default)
      return default if NONE.equal?(default)

      fail!("the secret key :#{name} has a default. A secret key cannot have a default.") if kind == :secret
      fail!("the default of the key :#{name} does not agree with the type #{type}.") unless default_valid?(default)

      Key.frozen_copy(type == :number ? default.to_f : default)
    end

    def default_valid?(default)
      case type
      when :int then default.is_a?(Integer) && default.abs <= Coercion::MAX_SAFE_INTEGER
      when :number then (default.is_a?(Integer) || default.is_a?(Float)) && default.to_f.finite?
      when :bool then [true, false].include?(default)
      when :json then Key.json_data?(default)
      else default.is_a?(String) && coerces_to_itself?(default)
      end
    end

    def coerces_to_itself?(text)
      Coercion.coerce(type, text, values: values) == text
    rescue CoercionError
      false
    end

    class << self
      # True for the data that JSON can hold: a Hash with String keys, an Array, a String, a finite
      # number, true, false or nil.
      def json_data?(value)
        case value
        when Hash then value.all? { |k, v| k.is_a?(String) && json_data?(v) }
        when Array then value.all? { |item| json_data?(item) }
        when Float then value.finite?
        when String, Integer, true, false, nil then true
        else false
        end
      end

      # A deep copy that no caller can change.
      def frozen_copy(value)
        case value
        when Hash then value.to_h { |k, v| [-k, frozen_copy(v)] }.freeze
        when Array then value.map { |item| frozen_copy(item) }.freeze
        when String then -value
        else value
        end
      end
    end
  end

  # The result of one key in one env: `:set` (from the env var), `:default`, `:none` (an optional
  # key with no value), `:missing` or `:invalid` (with the fixed error message).
  class Lookup
    attr_reader :key, :status, :value, :error

    def initialize(key, status, value = nil, error = nil)
      @key = key
      @status = status
      @value = value
      @error = error
      freeze
    end

    def value? = %i[set default].include?(status)

    def inspect = "#<Till::Lookup #{key.env_name} #{status}>"
  end
end

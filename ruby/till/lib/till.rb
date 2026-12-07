# frozen_string_literal: true

require_relative "till/version"
require_relative "till/errors"
require_relative "till/coercion"
require_relative "till/key"
require_relative "till/report"
require_relative "till/env"
require_relative "till/browser_config"
require_relative "till/binary"

# Typed access to the env vars of a Till manifest. See https://ember-workbench.dev/till/.
#
# `till gen` writes config/till.rb with `Till.define`, and `till run -- <command>` gives each value
# to the process as an env var. The gem has no store code and no YAML parser.
module Till
  # The version of spec/VERSION that this gem follows. The TypeScript and Python code have the
  # same constant, and each test suite checks it against that file.
  SPEC_VERSION = "0.1.0"

  # The block of `Till.define`: one `key` call for each key of the manifest.
  class Definition
    attr_reader :keys

    def initialize
      @keys = []
    end

    # The arguments are those that `till gen` writes: `key :web_concurrency, :int, kind: :server,
    # default: 2`. The type is :string if there is none.
    def key(name, type = :string, kind:, **options)
      key = Key.new(name: name, type: type, kind: kind, **options)
      raise DefinitionError, "Till: the key :#{key.name} is defined two times." if @keys.any? { |k| k.name == key.name }

      @keys << key
      key
    end
  end

  class << self
    # The keys, in manifest order.
    attr_reader :keys
    # The typed values: `Till.env.web_concurrency`.
    attr_reader :env

    # Sets the keys of the manifest. A call replaces the keys of an earlier call. If the block
    # raises DefinitionError, the earlier keys stay.
    def define(&)
      definition = Definition.new
      definition.instance_eval(&)
      @keys = definition.keys.freeze
      @env = Env.new(@keys)
      @keys
    end

    # Removes all keys.
    def reset!
      @keys = []
      @env = Env.new(@keys.freeze)
      nil
    end

    # The environment name from TILL_ENV, or nil. `till run` sets TILL_ENV for the child.
    def environment
      name = ENV.fetch("TILL_ENV", nil)
      name unless name.nil? || name.empty?
    end

    # The typed value of a string, or a CoercionError with the fixed message of SPEC.md section 6.
    def coerce(type, raw, values: nil)
      Coercion.coerce(type, raw, values: values)
    end

    # The values, the missing keys and the invalid keys of the env (ENV, or a Hash).
    def report(env: ENV, environment: self.environment)
      Report.build(keys, env, environment)
    end

    # Returns the report if each key has a valid value. Else raises MissingKeys (a key is missing)
    # or InvalidKeys, with all the problems in the message.
    def check!(env: ENV, environment: self.environment)
      result = report(env: env, environment: environment)
      error = result.error
      raise error if error

      result
    end

    # The typed values of the public keys that have a value, in manifest order, by env var name.
    def public_config(env: ENV)
      keys.select { |key| key.kind == :public }.map { |key| key.lookup(env) }.select(&:value?)
          .to_h { |lookup| [lookup.key.env_name, lookup.value] }
    end

    # The browser config as JSON, with <, >, &, U+2028 and U+2029 escaped (SPEC.md section 10).
    def public_config_json(values = public_config)
      BrowserConfig.json(values)
    end

    # The browser config in its script element, for a page.
    def public_config_tag(values = public_config)
      BrowserConfig.tag(values)
    end
  end

  reset!
end

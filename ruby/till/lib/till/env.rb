# frozen_string_literal: true

module Till
  # `Till.env`: a method for each key that gives the typed value. Each call reads ENV again, so
  # there is no cache. A key with no value raises MissingKeys, and a value that does not coerce
  # raises InvalidKeys. The message of each lists all the problems of the env at that time.
  #
  # A key can have the name of a Ruby method (HASH, DISPLAY, FREEZE): its method replaces the Ruby
  # method on this object. So the object calls no method on itself, and its work is in Env.read.
  class Env
    # The typed value of the key in ENV, or MissingKeys or InvalidKeys with the full report.
    def self.read(key)
      lookup = key.lookup(ENV)
      return lookup.value unless %i[missing invalid].include?(lookup.status)

      raise(lookup.status == :missing ? MissingKeys : InvalidKeys, Till.report)
    end

    def initialize(keys)
      @keys = keys.to_h { |key| [key.name, key] }.freeze
      keys.each do |key|
        define_singleton_method(key.name) { Env.read(key) }
      end
    end

    # The typed value by key name (`:web_concurrency`) or by env var name (`"WEB_CONCURRENCY"`).
    def [](name)
      key = @keys[name.to_s.downcase.to_sym]
      Kernel.raise KeyError, "Till: the manifest has no key #{name.to_s.upcase}" unless key

      Env.read(key)
    end

    def inspect = "#<Till::Env #{@keys.size} keys>"
    alias to_s inspect
  end
end

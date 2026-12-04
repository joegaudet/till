# frozen_string_literal: true

module Till
  # The base class of all Till errors.
  class Error < StandardError; end

  # A bad `Till.define`: an unknown type or kind, bad enum values or a bad default.
  class DefinitionError < Error; end

  # A string that does not coerce to the type of its key. The message is one of the fixed
  # messages of SPEC.md section 6. It never contains the value.
  class CoercionError < Error; end

  # A key that is missing or invalid. The message lists ALL missing and invalid keys at that time,
  # with the name, the kind and the type of each key, and never a value. `report` holds the data.
  # Rescue `Till::ConfigError` to catch the two subclasses.
  class ConfigError < Error
    attr_reader :report

    def initialize(report)
      @report = report
      super(report.message)
    end
  end

  # At least one key that is not optional has no value and no default.
  class MissingKeys < ConfigError; end

  # At least one value does not coerce to the type of its key.
  class InvalidKeys < ConfigError; end
end

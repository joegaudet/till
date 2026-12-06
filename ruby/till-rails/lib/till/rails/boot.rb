# frozen_string_literal: true

module Till
  module Rails
    # The work of the Railtie, as plain methods.
    module Boot
      DEFAULT_PATH = "config/till.rb"

      module_function

      # Loads the file that `till gen` writes, if it is there. Returns the full path, or nil.
      def load_manifest(root, path = DEFAULT_PATH)
        file = File.expand_path(path, root.to_s)
        return nil unless File.file?(file)

        load file
        file
      end

      # The boot check. It logs one line and returns the report, or raises MissingKeys or
      # InvalidKeys with all the problems. The environment name is TILL_ENV, else `environment`.
      # TILL_SKIP_CHECK=1 skips the check, for example for assets:precompile in a Docker build.
      def check(logger:, environment:, env: ENV, path: DEFAULT_PATH)
        if skip?(env)
          logger.info("Till: the boot check is skipped (TILL_SKIP_CHECK=#{env['TILL_SKIP_CHECK']})")
          return nil
        end
        if Till.keys.empty?
          logger.warn("Till: no keys. Run `till gen` to write #{path}.")
          return nil
        end

        report = Till.check!(env: env, environment: Till.environment || environment)
        logger.info(report.summary)
        report
      end

      # True if TILL_SKIP_CHECK is a true word of the bool type (1, true, yes, on).
      def skip?(env)
        value = env["TILL_SKIP_CHECK"]
        return false if value.nil?

        Till.coerce(:bool, value) == true
      rescue CoercionError
        false
      end
    end
  end
end

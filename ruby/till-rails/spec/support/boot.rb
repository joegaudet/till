# frozen_string_literal: true

# Boots the test app in a child process, for the specs of a boot that fails or that skips the
# check. Each Rails app boots one time in a process.
require_relative "app"

begin
  TestApp.initialize!
rescue Till::ConfigError => e
  warn("#{e.class}: #{e.message}")
  exit 1
end
print TILL_LOG.string

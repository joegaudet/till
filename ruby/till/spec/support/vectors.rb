# frozen_string_literal: true

require "json"

# Reads the shared vectors in spec/ at the repo root.
module Vectors
  DIR = File.expand_path("../../../../spec", __dir__)

  module_function

  def path(name)
    File.join(DIR, name)
  end

  def read(name)
    JSON.parse(File.read(path(name), encoding: "UTF-8"))
  end
end

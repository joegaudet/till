# frozen_string_literal: true

module Till
  # Starts the standalone Till CLI that the gem carries. The release puts the binary for the
  # platform in libexec/ of the gem. A gem from git, or for a platform with no binary, has none.
  module Binary
    ROOT = File.expand_path(File.dirname(__FILE__, 3))
    INSTALL = "npm install -g @till-ts/cli"

    module_function

    def path
      File.join(ROOT, "libexec", Gem.win_platform? ? "till.exe" : "till")
    end

    # Replaces this process with the binary, with the arguments. If there is no binary that can
    # run, it writes the reason to `err` and returns the exit status: 127 (no binary) or 126 (the
    # system cannot start it).
    def run(argv, path: Binary.path, err: $stderr)
      unless File.file?(path) && File.executable?(path)
        err.puts(missing_message)
        return 127
      end
      # The [command, argv0] form never runs a shell. RBS has no signature for it.
      Kernel.exec([path, path], *argv) # steep:ignore
    rescue SystemCallError => e
      err.puts("till: Till cannot start #{path}: #{e.message}")
      126
    end

    def missing_message
      <<~TEXT
        till: The till gem has no Till binary for this platform (#{RUBY_PLATFORM}).
        Install the Till CLI with npm:

          #{INSTALL}

        Then make sure that your PATH finds the npm till before the till of this gem.
      TEXT
    end
  end
end

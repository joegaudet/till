# frozen_string_literal: true

require "fileutils"
require "open3"
require "rbconfig"
require "tmpdir"

RSpec.describe Till::Binary do
  let(:gem_root) { File.expand_path("../..", __dir__) }

  # A copy of the gem's exe/ and lib/ in a temporary folder, so that each example controls libexec/.
  def install_copy(dir)
    FileUtils.cp_r(%w[exe lib].map { |name| File.join(gem_root, name) }, dir)
    File.join(dir, "exe", "till")
  end

  def run_exe(exe, *args)
    Open3.capture3(RbConfig.ruby, exe, *args)
  end

  it "runs libexec/till of the gem" do
    expect(described_class.path).to eq(File.join(gem_root, "libexec", "till"))
  end

  it "gives the arguments, the output and the exit status of the binary" do
    Dir.mktmpdir do |dir|
      exe = install_copy(dir)
      FileUtils.mkdir_p(File.join(dir, "libexec"))
      binary = File.join(dir, "libexec", "till")
      File.write(binary, "#!/bin/sh\necho \"till $# args: $1|$2\"\necho \"to stderr\" >&2\nexit 3\n")
      File.chmod(0o755, binary)

      out, err, status = run_exe(exe, "run", "--", "bin/dev with space")
      expect([out, err, status.exitstatus]).to eq(["till 3 args: run|--\n", "to stderr\n", 3])
    end
  end

  it "tells how to install the CLI, and exits with 127, when the gem has no binary" do
    Dir.mktmpdir do |dir|
      out, err, status = run_exe(install_copy(dir), "--version")
      expect([out, status.exitstatus]).to eq(["", 127])
      expect(err).to include("has no Till binary for this platform", "npm install -g @till-ts/cli")
    end
  end

  it "does not use a file that it cannot run" do
    Dir.mktmpdir do |dir|
      path = File.join(dir, "till")
      File.write(path, "not a program")
      err = StringIO.new
      expect(described_class.run([], path: path, err: err)).to eq(127)
      expect(err.string).to include("npm install -g @till-ts/cli")
    end
  end

  # In a child process, because a successful exec replaces the process. A 2 MiB argument makes exec
  # fail with E2BIG on Linux (128 KiB for each argument) and on macOS (1 MiB for all of them).
  it "exits with 126 when the system cannot start the binary" do
    Dir.mktmpdir do |dir|
      path = File.join(dir, "till")
      File.write(path, "#!/bin/sh\necho started\n")
      File.chmod(0o755, path)
      script = 'require "till/binary"; exit Till::Binary.run(["x" * 2_097_152], path: ARGV[0])'
      out, err, status = Open3.capture3(RbConfig.ruby, "-I", File.join(gem_root, "lib"), "-e", script, path)
      expect([out, status.exitstatus]).to eq(["", 126])
      expect(err).to start_with("till: Till cannot start #{path}:")
    end
  end
end

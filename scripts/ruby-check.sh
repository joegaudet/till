#!/bin/sh
# The Ruby gate. `pnpm ruby:check` and CI both run this file. For each gem it installs the bundle
# if it is not complete, then runs RuboCop, Steep and RSpec.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
for gem in till till-rails; do
  echo "== ruby/$gem"
  (
    cd "$root/ruby/$gem"
    bundle check >/dev/null 2>&1 || bundle install
    bundle exec rubocop
    bundle exec steep check
    bundle exec rspec
  )
done

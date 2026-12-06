# till-rails

[Till](https://ember-workbench.dev/till/) for Rails 7.1 and later. The gem has:

- A Railtie that loads `config/till.rb` before the environment config and the initializers of the
  app. Thus these files can use `Till.env`.
- The boot check. After the initializers, the Railtie checks all keys. A missing key or an invalid
  value stops the boot.
- `till_public_config_tag`: a view helper for the inject mode of Ember.

The `till` gem has `Till.env` and the Till CLI. Its README tells about the types and the errors.

## Install

```ruby
# Gemfile
gem "till"
gem "till-rails"
```

## Set up

1. Add the Ruby output to the `gen` section of `till.yml`:

   ```yaml
   gen:
     ruby: config/till.rb
   ```

2. Run `till gen`. It writes `config/till.rb`. Add this file to git, and do not edit it. Run
   `till gen` again after each change to `till.yml`.

3. Start the app under `till run`. `till run` reads the values from the stores and gives them to
   the app as env vars:

   ```bash
   till run -- bin/dev
   ```

4. Use `till run` in the Procfile for production:

   ```text
   web: till run -e production -- bundle exec puma
   ```

## Use

```ruby
# config/initializers/stripe.rb
Stripe.api_key = Till.env.stripe_secret_key
```

```ruby
# config/environments/production.rb
config.action_mailer.smtp_settings = { password: Till.env.smtp_password }
```

## The boot check

When the boot is good, the log has one line:

```text
Till: 7 keys present, types valid (production)
```

If a key is missing or a value is invalid, the boot stops with `Till::MissingKeys` or
`Till::InvalidKeys`. The message lists all the problems at one time. It never shows a value:

```text
Till::MissingKeys: Till: 1 key is missing for production
  MAILGUN_API_KEY  secret  string
Run `till check -e production` for the reason.
```

If an initializer reads a key that is missing or invalid, the boot stops at that line, with the
same message.

The environment name comes from `TILL_ENV`, which `till run` sets. If `TILL_ENV` is not set, the
boot check uses `Rails.env`.

The check runs at each boot: the server, the console, rake tasks and tests. Run these commands
under `till run`, or skip the check.

### TILL_SKIP_CHECK

Some commands boot the app but use no values. An example is `assets:precompile` in a Docker build.
Set `TILL_SKIP_CHECK=1` to skip the boot check for these commands:

```dockerfile
RUN SECRET_KEY_BASE_DUMMY=1 TILL_SKIP_CHECK=1 ./bin/rails assets:precompile
```

The Railtie then logs `Till: the boot check is skipped (TILL_SKIP_CHECK=1)`. The values `1`,
`true`, `yes` and `on` skip the check. Other values do not skip it.

`TILL_SKIP_CHECK` skips only the boot check. If code reads a key that has no value,
`Till.env` still raises `Till::MissingKeys`.

### Another file

`config.till.path` sets a different file for the manifest code. Set it in
`config/application.rb`:

```ruby
config.till.path = "config/till.gen.rb"
```

If the app has no manifest code, the Railtie does not check. It logs a warning that tells you to
run `till gen`.

## The browser config (Ember inject mode)

Put the helper in the page that holds the Ember app:

```erb
<%= till_public_config_tag %>
```

The helper writes the typed values of the `public` keys:

```html
<script type="application/json" id="till-public">{"CHECKOUT_MODE":"hosted"}</script>
```

Only `public` keys go into the tag. The helper reads the env at each call. The JSON escapes `<`,
`>` and `&`, so the HTML is safe.

## Checks

```bash
bundle install
bundle exec rubocop
bundle exec steep check
bundle exec rspec
```

The specs boot a small Rails app (`spec/support/app.rb`). A boot that must fail runs in a child
process. `sh scripts/ruby-check.sh` at the repo root runs these checks for each gem.

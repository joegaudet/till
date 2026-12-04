# frozen_string_literal: true

module Till
  module Rails
    # View helpers. The Railtie adds them to all views.
    module Helper
      # The browser config of the public keys (SPEC.md section 10), for the inject mode of Ember:
      # `<script type="application/json" id="till-public">{...}</script>`. It reads the env at each
      # call. The JSON escapes <, > and &, so the HTML is safe.
      def till_public_config_tag
        Till.public_config_tag.html_safe
      end
    end
  end
end

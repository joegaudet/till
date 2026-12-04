# frozen_string_literal: true

RSpec.describe Till::Rails::Helper do
  def render(template)
    ActionController::Base.render(inline: template)
  end

  it "writes the browser config of the public keys in a page" do
    expect(render("<main><%= till_public_config_tag %></main>")).to eq(
      '<main><script type="application/json" id="till-public">{"CHECKOUT_MODE":"hosted"}</script></main>'
    )
  end

  it "reads the env at each render, and escapes the text that could end the script element" do
    ENV.update("CHECKOUT_MODE" => "embedded", "MOTD" => "</script><b>&")
    expect(render("<%= till_public_config_tag %>")).to eq(
      '<script type="application/json" id="till-public">' \
      '{"CHECKOUT_MODE":"embedded","MOTD":"\u003c/script\u003e\u003cb\u003e\u0026"}</script>'
    )
  end

  it "gives HTML that is safe, with no secret or server value" do
    tag = ActionView::Base.empty.till_public_config_tag
    expect(tag).to be_html_safe
    expect(tag).not_to include("sk_test_1", "key-1", "WEB_CONCURRENCY")
  end
end

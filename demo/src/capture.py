"""Captures the real replay console (scene 2) for the film. Serve the repo root on :8012 first."""
import json
from playwright.sync_api import sync_playwright
OUT = "demo/src/assets/"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome-stable")
    pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
    for name, at in (("warning", 11.3), ("alert", 14.7)):
        pg.goto("about:blank")
        pg.goto(f"http://localhost:8012/graphics/replay.html#scene=s2&at={at}")
        # The phone-push chip only reports a local token setup, so it is left out.
        pg.add_style_tag(content="#pushchip{display:none!important}*{animation:none!important}")
        pg.wait_for_timeout(5000)
        pg.screenshot(path=f"{OUT}{name}.jpg", type="jpeg", quality=93)
    info = pg.evaluate("""()=>{const r=q=>{const b=document.querySelector(q).getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
      const m=REPLAY.map,c=m.getCenter();return {map:r('#map'),status:r('#status'),rail:r('#rail'),evidence:r('#evidence'),center:[c.lat,c.lng],zoom:m.getZoom()}}""")
    json.dump(info, open(OUT + "layout.json", "w")); print(info)
    b.close()

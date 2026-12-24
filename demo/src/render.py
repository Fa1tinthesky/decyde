"""Renders film.html. Serve the repo root on :8012, then:
  render.py stills OUT_DIR 0.5 3.7 ...   or   render.py movie OUT.mp4 [START_FRAME END_FRAME]
"""
import asyncio, base64, subprocess, sys
from pathlib import Path
from playwright.async_api import async_playwright

WORKERS = 4


async def main(mode, out, times):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome-stable")

        async def page():
            pg = await b.new_page(viewport={"width": 960, "height": 540})
            pg.on("pageerror", lambda e: print("PAGE ERROR", e))
            await pg.goto("http://localhost:8012/demo/src/film.html")
            return pg, await pg.evaluate("ready")

        async def grab(pg, i):
            return base64.b64decode((await pg.evaluate(f"frame({i}),document.getElementById('c').toDataURL('image/jpeg',.96)")).split(",")[1])

        pages = await asyncio.gather(*[page() for _ in range(WORKERS)])
        n = pages[0][1]
        want = [round(float(t) * 60) for t in times] if mode == "stills" else list(range(*(map(int, times) if times else (0, n))))
        done, queue = {}, iter(want)
        ff = None
        if mode == "movie":
            ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", "60", "-c:v", "mjpeg", "-i", "-",
                                   "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "medium",
                                   "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out], stdin=subprocess.PIPE)
        written = want[0]

        async def work(pg):
            nonlocal written
            for i in queue:
                img = await grab(pg, i)
                if ff is None:
                    Path(out, f"{i:05d}.jpg").write_bytes(img)
                    continue
                done[i] = img
                while written in done:
                    ff.stdin.write(done.pop(written))
                    written += 1

        await asyncio.gather(*[work(pg) for pg, _ in pages])
        if ff:
            ff.stdin.close()
            assert ff.wait() == 0 and written == want[-1] + 1
        print("frames", len(want))
        await b.close()


asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3:]))

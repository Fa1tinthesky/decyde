"""Edits the music and synthesises every sound effect. Usage: mix.py vanguard.wav OUT.wav [--fx-only]
vanguard.wav: 48 kHz stereo WAV of "Vanguard" by Scott Buckley (CC BY 4.0), see ../README.md.
"""
import sys, wave
import numpy as np

SR, DUR = 48000, 28.2
N = int(SR * DUR)
rng = np.random.default_rng(4)
w = wave.open(sys.argv[1])
assert w.getframerate() == SR and w.getnchannels() == 2
song = np.frombuffer(w.readframes(-1), np.int16).reshape(-1, 2) / 32768
music, fx = np.zeros((N, 2)), np.zeros((N, 2))

# film start, film end, song start, fade in, fade out. Joins sit on the 0.449 s beat or inside the rest.
for a, b, s, fi, fo in ((0, 14.43, 63.55, .03, .06), (14.37, 21.95, 211.57, .06, .55), (21.4, DUR, 224.5, .55, 1.0)):
    n = int((b - a) * SR); x = song[int(s * SR):int(s * SR) + n].copy()
    x[:int(fi * SR)] *= np.sin(np.linspace(0, np.pi / 2, int(fi * SR)))[:, None]
    x[-int(fo * SR):] *= np.cos(np.linspace(0, np.pi / 2, int(fo * SR)))[:, None]
    i = int(a * SR); m = min(len(x), N - i); music[i:i + m] += x[:m]


def put(t, x, gain=1.0, pan=0.0):
    """pan may be a number or an array from -1 (left) to 1 (right)."""
    i = int(t * SR); m = min(len(x), N - i); p = (np.broadcast_to(pan, len(x))[:m] + 1) * np.pi / 4
    fx[i:i + m, 0] += x[:m] * np.cos(p) * gain; fx[i:i + m, 1] += x[:m] * np.sin(p) * gain


tt = lambda d: np.arange(int(d * SR)) / SR
def band(d, lo, hi):
    n = int(d * SR); F = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    F *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); x = np.fft.irfft(F, n); return x / np.abs(x).max()
def whoosh(d, peak=.6, lo=250, hi=2600):
    t = tt(d) / d; return band(d, lo, hi) * np.where(t < peak, (t / peak) ** 2, ((1 - t) / (1 - peak)) ** 1.6)
def ping(f, d=.9, k=5): t = tt(d); return (np.sin(2 * np.pi * f * t) + .3 * np.sin(4.01 * np.pi * f * t)) * np.exp(-k * t) * np.minimum(1, t / .004)
def boom(d=1.4): t = tt(d); return np.sin(2 * np.pi * (38 * t + 9 * (1 - np.exp(-9 * t)))) * np.exp(-3.2 * t) * np.minimum(1, t / .003)
def snap():
    x = band(.7, 900, 9000) * np.exp(-14 * tt(.7)); t = tt(.7); gate = (rng.random(int(.7 * 90) + 1) > .45)[(t * 90).astype(int)]; return x * (.35 + gate)

for t, p in ((.45, 0), (3.6, -.05)):
    put(t, boom(), .75); put(t - .005, snap(), .42, p); put(t + .05, band(1.6, 60, 300) * np.exp(-2.6 * tt(1.6)), .25)
put(1.95, whoosh(1.65, .85), .3, np.linspace(.5, -.4, int(1.65 * SR)))
put(5.3, whoosh(.95, .5, 150, 1200), .2)
# rewind: reversed tail, rising pitch, and ticks that speed up
r = tt(1.95); put(6.15, np.sin(2 * np.pi * (90 * r + 95 * r ** 2)) * (r / 1.95) ** 2.2 * .5 + whoosh(1.95, .97, 300, 5000) * .7, .34, np.linspace(-.5, .5, len(r)))
k = 6.2
while k < 7.9: put(k, band(.03, 2500, 9000) * np.exp(-160 * tt(.03)), .3, .35 * np.sin(k * 9)); k += .15 - .1 * (k - 6.2) / 1.7
put(8.1, boom(1.6), .5)
put(9.95, np.concatenate([ping(880, .16, 9), ping(587, .5, 7)]), .16, .1)
put(10.8, ping(1175, .7, 6), .17, .1)
# anchor chain on the seabed: irregular low scrapes with metallic links
t = tt(2.5); env = np.minimum(1, t / .3) * np.minimum(1, (2.5 - t) / .4)
put(11.6, band(2.5, 70, 420) * env * (.6 + .4 * np.sin(2 * np.pi * 5.3 * t + 2 * np.sin(3 * t))), .42, .08)
for a in np.cumsum(rng.uniform(.07, .16, 19)): put(11.7 + a, sum(np.sin(2 * np.pi * f * tt(.14)) for f in (1310, 2170, 3390)) / 3 * np.exp(-38 * tt(.14)), rng.uniform(.03, .09), .1)
for i in range(3): put(12.25 + .3 * i, ping((988, 1109, 1319)[i], 1.1, 4), .17, -.12)
for i in range(9): put(14.4 + .11 * i, ping(1568 + 98 * (i % 3), .09, 30), .1, .05 + .06 * i)
put(13.9, whoosh(.7, .55), .16, .4)
put(15.7, whoosh(.75, .8), .26)
for i, f in enumerate((784, 1047, 784, 1047)): put(16.65 + .13 * i, ping(f, .3, 9), .24)
put(16.65, boom(.8), .35)
put(17.33, ping(1319, .5, 7), .13, .3)
put(18.4, whoosh(.85, .5), .26, np.linspace(.4, -.3, int(.85 * SR)))
put(20.8, ping(392, 1.8, 2.2) + ping(588, 1.8, 2.4), .13, -.3)
put(21.85, whoosh(1.65, .95, 200, 3500), .24, np.linspace(-.5, .5, int(1.65 * SR)))
put(23.5, boom(1.5), .4); put(23.5, ping(1176, 1.6, 2.6), .1)
put(25.0, whoosh(.6, .7, 200, 1500), .1)

duck = np.ones(N)  # the music gives way briefly to the cuts and the alert
for a, d, g in ((.45, .9, .5), (3.6, .9, .55), (11.6, 2.5, .72), (16.65, .7, .6)):
    i = int(a * SR); m = int(d * SR); duck[i:i + m] = np.minimum(duck[i:i + m], g + (1 - g) * np.linspace(0, 1, m) ** 2)
duck = np.convolve(duck, np.ones(960) / 960, "same")
mix = fx if "--fx-only" in sys.argv else music * 1.15 * duck[:, None] + fx * .8
mix = np.tanh(mix * 1.0)
mix[-int(.25 * SR):] *= np.linspace(1, 0, int(.25 * SR))[:, None]
o = wave.open(sys.argv[2], "wb"); o.setnchannels(2); o.setsampwidth(2); o.setframerate(SR); o.writeframes((np.clip(mix, -1, 1) * 32000).astype(np.int16).tobytes()); o.close()
rms = lambda x, a, b: 20 * np.log10(np.sqrt((x[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print("sec  music  fx"); print("\n".join(f"{s:>3} {rms(music, s, s + 1):6.1f} {rms(fx, s, s + 1):6.1f}" for s in range(28)))

"""Section start = first frame where the target nav pill is active and the previous one is not (the route has changed)."""
import json, subprocess, sys, numpy as np
vid, marks = sys.argv[1], json.load(open(sys.argv[2]))
X = {"overview": 995, "segments": 1105, "predict": 1214, "batch": 1326, "whatif": 1430, "assistant": 1529, "close": 995}
order = ["1 overview", "2 segments", "3 predict", "4 batch", "5 whatif", "6 assistant", "7 close"]
def active(fr, x): return abs(int(fr[20, x, 0]) - 237) < 6 and abs(int(fr[20, x, 2]) - 254) < 4 and fr[20, x, 0] < 245
out = {"1 overview": 0.0, "end": marks["end"]}
for prev, k in zip(order, order[1:]):
    t = marks[k]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", vid, "-t", "8", "-vf", "fps=30,crop=1920:40:0:0",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, 40, 1920, 3)
    xs, xp = X[k.split()[1]], X[prev.split()[1]]
    i = next(i for i, fr in enumerate(f) if active(fr, xs) and not active(fr, xp))
    out[k] = round(t + i / 30, 2); print(f"{k:12} mark {t:7.2f}  route change {out[k]:7.2f}  (+{out[k]-t:.2f}s)")
json.dump(out, open(sys.argv[3], "w"), indent=1)

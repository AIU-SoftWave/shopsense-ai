"""Write the burned-in caption file: six section labels plus the live URL, in the 80 px strip under the page.

Usage: python captions.py cuts.json captions.ass
"""
import json, sys

LABELS = {"1 overview": "1 · Analytics Overview & Segments", "2 segments": "2 · Segments Explorer",
          "3 predict": "3 · Single Prediction & SHAP", "4 batch": "4 · Batch CSV Prediction",
          "5 whatif": "5 · What-If Simulator (Bonus 2)", "6 assistant": "6 · Smart AI Assistant (Bonus 1)"}
HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Section,Archivo SemiBold,38,&H00F7FAFB,&H00F7FAFB,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,4,0,0,0,1
Style: Url,IBM Plex Mono,32,&H00C6BEB9,&H00C6BEB9,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,6,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

def ts(s):
    m = int(s // 60)
    return f"0:{m:02d}:{s - m * 60:05.2f}"

cuts = json.load(open(sys.argv[1]))
keys = sorted(cuts, key=cuts.get)
events = [f"Dialogue: 0,{ts(0)},{ts(cuts['end'] + 1)},Url,,0,0,0,,{{\\pos(1872,1040)}}https://shopsense.asaleh.dev"]
for k, nxt in zip(keys, keys[1:]):
    if k in LABELS:
        events.append(f"Dialogue: 0,{ts(cuts[k])},{ts(cuts[nxt])},Section,,0,0,0,,{{\\pos(48,1040)}}{LABELS[k]}")
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as f:
    f.write(HEADER + "\n".join(events) + "\n")

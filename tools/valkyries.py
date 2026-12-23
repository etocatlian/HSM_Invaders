#!/usr/bin/env python3
"""Plays Wagner's Ride of the Valkyries (1856, public domain) on an 8-bit orchestra and writes valkyries.js.

Our own arrangement: every sound is computed here from console-style pulse, saw and noise waves, then placed in a concert
hall. No recording is used. It is worked out ahead of time so that a phone only has to play one clip.
Needs Python with numpy and scipy, and ffmpeg.   python3 tools/valkyries.py [sample.wav]
"""
import base64, subprocess, sys, tempfile
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 44100
LENGTH, BARS = 142, 81  # 2:22, as long as the part of the original it follows. About 103 beats a minute, three beats a bar.
BAR = LENGTH / BARS
EIGHTH = BAR / 9
rng = np.random.default_rng(1856)
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
    return NAMES[name[0]] + name.count('#') + 12 * (int(name[-1]) + 1)


# ---------- The score ----------
# One chord a bar, and the tune as note@start:length in eighths. '<' starts before the bar line.
RIDE = [  # the call, in B minor
    ('Bm', 'F#4@-1:.9 B4@0:1.45 F#4@1.5:.5 B4@2:.95 D5@3:2.9 B4@6:2.9'),
    ('Bm', 'D5@0:1.45 B4@1.5:.5 D5@2:.95 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.45 D5@1.5:.5 F#5@2:.95 A5@3:2.9 A4@6:2.9'),
    ('D', 'D5@0:1.45 A4@1.5:.5 D5@2:.95 F#5@3:4.8'),
    ('D', 'A4@-1:.9 D5@0:1.45 A4@1.5:.5 D5@2:.95 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.45 D5@1.5:.5 F#5@2:.95 A5@3:2.9 F#5@6:2.9'),
    ('F#m', 'A5@0:1.45 F#5@1.5:.5 A5@2:.95 C#6@3:2.9 C#5@6:2.9'),
    ('F#', 'F#5@0:1.45 C#5@1.5:.5 F#5@2:.95 A#5@3:5.6'),
]
STORM = [  # the riders gather
    ('Em', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 B5@3:5.7'),
    ('Em', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 B5@3:5.7'),
    ('F#', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 A#5@3:2.9 F#5@6:2.9'),
    ('Bm', 'B5@0:1.45 F#5@1.5:.5 B5@2:.95 D6@3:5.7'),
    ('Em', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 B5@3:5.7'),
    ('Em', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 B5@3:5.7'),
    ('F#', 'F#5@-1:.9 G5@0:1.45 E5@1.5:.5 G5@2:.95 C#6@3:5.7'),
    ('F#', 'F#5@-1:.9 F#5@0:1.45 F#5@1.5:.5 F#5@2:.95 A#5@3:2.9 C#6@6:2.9'),
]
GLORY = [  # the same call in B major, everybody plays
    ('B', 'F#4@-1:.9 B4@0:1.45 F#4@1.5:.5 B4@2:.95 D#5@3:2.9 B4@6:2.9'),
    ('B', 'D#5@0:1.45 B4@1.5:.5 D#5@2:.95 F#5@3:2.9 D#5@6:2.9'),
    ('F#', 'F#5@0:1.45 C#5@1.5:.5 F#5@2:.95 A#5@3:2.9 A#4@6:2.9'),
    ('F#', 'C#5@0:1.45 A#4@1.5:.5 C#5@2:.95 F#5@3:4.8'),
    ('B', 'F#5@-1:.9 B5@0:1.45 F#5@1.5:.5 B5@2:.95 D#6@3:2.9 B5@6:2.9'),
    ('E', 'G#5@0:1.45 E5@1.5:.5 G#5@2:.95 B5@3:2.9 E5@6:2.9'),
    ('F#', 'A#5@0:1.45 F#5@1.5:.5 A#5@2:.95 C#6@3:2.9 A#5@6:2.9'),
    ('B', 'B5@0:1.45 F#5@1.5:.5 B5@2:.95 D#6@3:5.6'),
]
INTRO = [('Bm', '')] * 12  # trills and rushing strings, then the horses, then the brass
CALM = [('B', 'B5@0:5.5'), ('F#', 'A#4@0:5.5')]
TURN = [('B', 'B5@0:5.5'), ('G', 'D5@3:2.9 G5@6:2.9'), ('F#', 'A#5@0:8.5')]
# name, bars, how full the orchestra is (0 to 1)
FORM = [('intro', INTRO, 0.3), ('ride', RIDE, 0.55), ('ride', RIDE, 0.75), ('storm', STORM, 0.65), ('glory', GLORY, 0.9), ('calm', CALM, 0.5),
        ('ride', RIDE, 0.8), ('storm', STORM, 0.75), ('glory', GLORY, 0.92), ('glory', GLORY, 1), ('turn', TURN, 0.85)]
assert sum(len(bars) for _, bars, _ in FORM) == BARS
LOOP = 2  # the player jumps back to this bar from the same place in the next round


def chord(name):
    root = NAMES[name[0]] + name.count('#')
    return [root, root + (3 if name.endswith('m') else 4), root + 7]


def tones(name, low, high):  # every note of the chord within a range
    return [n for n in range(low, high + 1) if n % 12 in [c % 12 for c in chord(name)]]


def near(name, note):  # the chord's root nearest to a note
    return min((n for n in range(note - 6, note + 7) if n % 12 == chord(name)[0] % 12), key=lambda n: abs(n - note))


# ---------- The instruments ----------
@lru_cache(None)
def table(wave, bright, top):
    """One turn of a wave, drawn from its overtones so that it never whistles. bright: how far the overtones reach."""
    k = np.arange(1, top + 1)
    size = {'saw': 1 / k, 'pulse': np.abs(np.sin(np.pi * k * 0.25)) / k, 'square': (k % 2) / k, 'triangle': (k % 2) / k ** 2}[wave]
    if wave == 'saw' or wave == 'pulse':
        size = size * np.exp(-((k - 1) / bright))
    turn = np.sin(2 * np.pi * np.outer(np.arange(2048) / 2048, k)) @ size
    return turn / np.sqrt(np.mean(turn ** 2))


def tone(note, n, wave, bright, wobble=0.0, scoop=0.0, cents=0.0):
    """A plain tone, n samples long. bright is one overtone reach, or a curve of them over the note, as in a swelling horn."""
    t = np.arange(n) / RATE
    f = 440 * 2 ** ((note - 69 + cents / 100) / 12)
    bend = np.zeros(n)
    if wobble:
        bend += wobble * np.clip((t - 0.18) / 0.25, 0, 1) * np.sin(2 * np.pi * 5.4 * t + rng.uniform(0, 1))
    if scoop:
        bend -= scoop * np.exp(-t / 0.03)
    turns = np.cumsum(f * 2 ** (bend / 1200)) / RATE + rng.uniform()
    at = ((turns % 1) * 2048).astype(int)
    top = max(1, min(48, int(15000 / f)))
    if np.isscalar(bright):
        return table(wave, bright, top)[at]
    steps = [1.2, 2.5, 5, 10, 20]
    where = np.interp(bright, steps, range(5))
    out = np.zeros(n)
    for i, b in enumerate(steps):
        share = np.clip(1 - np.abs(where - i), 0, 1)
        if share.any():
            out += share * table(wave, b, top)[at]
    return out


def shape(secs, attack, release, sustain=1.0, fall=0.12, swell=0.0):
    n = int((secs + release) * RATE)
    t = np.arange(n) / RATE
    env = np.clip(t / attack, 0, 1) * (sustain + (1 - sustain) * np.exp(-t / fall))
    env *= 1 + swell * np.clip(t / secs, 0, 1) ** 2
    return env * np.clip((secs + release - t) / release, 0, 1) ** 1.5


def brass(note, secs, force=1.0, wave='saw'):
    """Bites, settles, and swells when it is held, and its brightness follows its loudness."""
    long = secs > 0.45
    env = shape(secs, 0.022, 0.09, 0.72 if long else 0.85, 0.1, 0.45 if long else 0)
    bright = np.clip(1.5 + 9 * force * env ** 1.3, 1.2, 20)
    out = np.zeros((len(env), 2))
    for cents, pan in ((-6, -0.5), (0, 0.1), (7, 0.5)):
        one = tone(note, len(env), wave, bright, 9 if long else 0, 45, cents) * env
        out += one[:, None] * [np.sqrt((1 - pan) / 2), np.sqrt((1 + pan) / 2)]
    return out / 1.7


def strings(note, secs, tremolo=False, bright=9.0):
    env = shape(secs, 0.05 if secs > 0.3 else 0.012, 0.12 if secs > 0.3 else 0.05)
    if tremolo:
        env = env * (0.72 + 0.28 * np.sign(np.sin(2 * np.pi * 13 * np.arange(len(env)) / RATE)))
    out = np.zeros((len(env), 2))
    for cents, pan in ((-13, -0.9), (-5, 0.6), (4, -0.4), (12, 0.9)):
        one = tone(note, len(env), 'saw', bright, 0, 0, cents + rng.uniform(-2, 2)) * env
        out += one[:, None] * [np.sqrt((1 - pan) / 2), np.sqrt((1 + pan) / 2)]
    return out / 2


def reed(note, secs, wave='square'):
    env = shape(secs, 0.006, 0.03)
    return np.repeat((tone(note, len(env), wave, 6) * env)[:, None], 2, 1) * [0.6, 0.8]


def timpani(note, force=1.0):
    t = np.arange(int(1.1 * RATE)) / RATE
    f = 440 * 2 ** ((note - 69) / 12)
    out = sum(a * np.sin(2 * np.pi * f * r * (t + 0.0012 * (1 - np.exp(-t / 0.03)))) * np.exp(-t * d)
              for r, a, d in ((1, 1, 4), (1.5, 0.75, 5), (1.98, 0.7, 5), (2.44, 0.5, 6), (3.9, 0.5, 9), (5.1, 0.4, 13)))
    out = np.tanh(2.2 * force * out) + 0.5 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 90)
    return np.repeat(out[:, None], 2, 1) * [0.8, 0.6]


def crunch(n, hold):  # console noise: every random value is held for a few samples
    return np.repeat(rng.uniform(-1, 1, n // hold + 1), hold)[:n]


def cymbal(secs=2.8, force=1.0):
    n = int(secs * RATE)
    t = np.arange(n) / RATE
    ring = sum(np.sign(np.sin(2 * np.pi * f * t + i)) for i, f in enumerate((2110, 3047, 3989, 5153, 6421, 7919))) / 6
    out = np.stack([crunch(n, 2) * 0.8 + ring * 0.5, crunch(n, 2) * 0.8 + ring * 0.5], 1)
    out = sosfilt(butter(2, 2600, 'high', fs=RATE, output='sos'), out, axis=0)
    return out * (np.exp(-t * 2.1) * 0.6 + np.exp(-t * 14))[:, None] * force


def snare(force=1.0):
    n = int(0.16 * RATE)
    t = np.arange(n) / RATE
    out = crunch(n, 3) * np.exp(-t * 26) + 0.5 * np.sin(2 * np.pi * 195 * t) * np.exp(-t * 30)
    return np.repeat(out[:, None], 2, 1) * force


# ---------- The seats ----------
# How loud each group is against the tune, in decibels, and how much of it goes into the hall.
SEATS = {'tune': (0, 0.3), 'horns': (-2, 0.4), 'chords': (-3.5, 0.4), 'gallop': (-2, 0.25), 'bass': (-4, 0.15), 'violins': (-4, 0.35),
         'trill': (-9.5, 0.3), 'timpani': (5, 0.3), 'cymbals': (2, 0.35), 'snare': (-2, 0.3)}


class Hall:
    def __init__(self, secs):
        self.stems = {k: np.zeros((int(secs * RATE), 2)) for k in SEATS}

    def add(self, seat, at, sound, loud=1.0):
        i, stem = int(at * RATE), self.stems[seat]
        if i < 0:
            sound, i = sound[-i:], 0
        part = stem[i:i + len(sound)]
        part += sound[:len(part)] * loud

    def mix(self):
        n = int(2.6 * RATE)
        t = np.arange(n) / RATE
        echo = rng.normal(size=(n, 2)) * np.exp(-t * 3.1)[:, None] * np.clip(t / 0.02, 0, 1)[:, None]
        echo = sosfilt(butter(1, [260, 5200], 'band', fs=RATE, output='sos'), echo, axis=0)
        echo = np.concatenate([np.zeros((int(0.018 * RATE), 2)), echo / np.sqrt((echo ** 2).sum(0))])
        dry = sum(s * 10 ** (SEATS[k][0] / 20) for k, s in self.stems.items())
        wet = sum(s * 10 ** (SEATS[k][0] / 20) * SEATS[k][1] for k, s in self.stems.items())
        out = dry + fftconvolve(wet, echo, axes=0)[:len(dry)] * 1.6
        return out


def notes_of(text):
    for item in text.split():
        name, when = item.split('@')
        at, length = when.split(':')
        yield midi(name), float(at), float(length)


def play_bar(hall, start, kind, name, tune, full, bar, bars, nxt):
    """One bar for the whole orchestra. full: how many are playing. nxt: the chord that follows."""
    e = EIGHTH
    root, last, grand = near(name, 40), bar == bars - 1, kind == 'glory'
    # The tune: horns and trumpets in octaves, with the high trumpets joining for the big ones.
    for note, at, length in notes_of(tune):
        t, secs = start + at * e, length * e
        accent = 1.12 if at in (0, 3) else 1
        accent *= 0.75 + 0.35 * full
        hall.add('tune', t, brass(note, secs, full), accent)
        hall.add('tune', t, brass(note - 12, secs, full), 0.75 * accent)
        if full > 0.7:
            under = max(n for n in tones(name, 40, note - 3))
            hall.add('horns', t, brass(under, secs, full, 'pulse'), 0.9)
        if full > 0.85:
            hall.add('horns', t, brass(note + 12, secs, full, 'pulse'), 0.32)
    # Trombones hold the harmony, and swell into the next bar.
    if kind != 'intro' or bar > 7:
        for n in tones(name, 52, 63):
            hall.add('chords', start, brass(n, 8.6 * e, 0.5 * full), 0.5 + 0.5 * full)
    # The horses: long, short, medium on every beat.
    for beat in range(0 if kind == 'intro' and bar < 4 else 3):
        for k, (at, length) in enumerate(((0, 1.1), (1.5, 0.35), (2, 0.7))):
            t, n = start + (beat * 3 + at) * e, root + [0, 7, 12][(beat + k) % 3 if beat else k]
            hall.add('gallop', t, strings(n + 12, length * e, bright=7), 1.1 if k == 0 else 0.75)
            hall.add('gallop', t, reed(n + 24, length * e, 'pulse'), 0.35)
            if full > 0.6:
                hall.add('snare', t, snare(), [1, 0.5, 0.75][k] * (full - 0.35))
    for at, length in ((0, 5.4), (6, 2.6)):
        t, secs = start + at * e, length * e
        for n, w, loud in ((root - 12, 'saw', 0.5), (root, 'saw', 0.8), (root, 'triangle', 0.7)):
            env = shape(secs, 0.02, 0.08, 0.8)
            hall.add('bass', t, np.repeat((tone(n, len(env), w, 6) * env)[:, None], 2, 1) * 0.7, loud * (0.6 + 0.4 * full))
    # Violins: a shimmering chord, then a rush up into the next bar.
    high = tones(name, 74, 90)
    if full > 0.5:
        for n in high[:3]:
            hall.add('violins', start, strings(n, 5.8 * e, True), 0.36)
    top = near(nxt, 83)
    rush = [n for n in range(top - 24, top) if n % 12 in {c % 12 for c in SCALE[grand or nxt in ('B', 'E')]}][-12:]
    for i, n in enumerate(rush):
        hall.add('violins', start + (6 + i * 0.25) * e, strings(n, 0.27 * e, bright=12), 0.45 + 0.5 * i / 12)
    hall.add('violins', start, strings(near(name, 83), 0.8 * e, bright=12), 0.8)
    # Flutes and clarinets: long trills.
    base = min((n for n in tones(name, 86, 92)), key=lambda n: abs(n - 90))
    above = base + (1 if name in ('Bm', 'D', 'F#m', 'Em', 'F#') else 2)
    count = 16 if last or kind in ('intro', 'calm') else 11
    for i in range(count):
        hall.add('trill', start + (3 + i * 0.36) * e, reed(above if i % 2 else base, 0.36 * e), 0.7 + 0.3 * i / count)
    # Drums.
    low = near(name, 43)
    hall.add('timpani', start, timpani(low, 1), 0.6 + 0.4 * full)
    if full > 0.5:
        hall.add('timpani', start + 6 * e, timpani(low - 5 if low > 43 else low, 0.8), 0.45)
        if grand:
            for at in (1.5, 2, 3):
                hall.add('timpani', start + at * e, timpani(low, 0.8), 0.5)
    if last:  # a roll into the next part
        for i in range(24):
            t = start + (3 + i / 4) * e
            hall.add('timpani', t, timpani(low, 0.7), 0.12 + 0.5 * (i / 24) ** 1.5)
            hall.add('snare', t, snare(), 0.12 + 0.7 * (i / 24) ** 1.5)
        n = int(6 * e * RATE)
        rise = cymbal(6 * e, 1)[::-1]
        hall.add('cymbals', start + 3 * e, rise[:n], 0.5)
    if bar == 0 and kind != 'intro':
        hall.add('cymbals', start, cymbal(), 1)
    elif (grand and bar % 2 == 0) or (kind in ('ride', 'storm') and bar == 4 and full > 0.6) or (kind == 'intro' and bar == 8):
        hall.add('cymbals', start, cymbal(2.2), 0.7)


SCALE = {False: [11, 13, 14, 16, 18, 19, 21], True: [11, 13, 15, 16, 18, 20, 22]}  # B minor, B major


def perform():
    """The whole piece, followed by its first bars once more: the player loops from there, so the hall never falls silent."""
    order = [(kind, bars, full, b) for kind, bars, full in FORM for b in range(len(bars))]
    order += [('intro', INTRO, 0.3, b) for b in range(LOOP + 1)]
    total = len(order) * BAR
    hall = Hall(total + 1)
    for i, (kind, bars, full, b) in enumerate(order):
        if kind == 'intro':
            full = 0.3 + b * 0.03
        name, tune = bars[b]
        nxt = order[i + 1][1][order[i + 1][3]][0] if i + 1 < len(order) else 'Bm'
        play_bar(hall, i * BAR + 0.05, kind, name, tune, full, b, len(bars), nxt)
    return hall


def master(out):
    out = sosfilt(butter(2, 45, 'high', fs=RATE, output='sos'), out, axis=0)
    body = sosfilt(butter(1, [700, 3200], 'band', fs=RATE, output='sos'), out, axis=0)
    out = out + 0.35 * body  # what a phone's small speaker can play
    out = out / np.sqrt(np.mean(out ** 2)) * 0.17
    return np.tanh(out * 1.15) / 1.15


if __name__ == '__main__':
    out = master(perform().mix())
    loop = [LOOP * BAR, (BARS + LOOP) * BAR]
    out = out[:int((loop[1] + 0.4) * RATE)]
    # The last instant before the jump turns into the one before the start, so the join can't be heard.
    n, start, end = int(0.05 * RATE), int(loop[0] * RATE), int(loop[1] * RATE)
    fade = np.linspace(0, 1, n)[:, None]
    out[end - n:end] = out[end - n:end] * (1 - fade) + out[start - n:start] * fade
    wav = Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mktemp(suffix='.wav'))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-', str(wav)], input=out.astype('<f4').tobytes(), check=True)
    clip = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(wav), '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
    Path(__file__).resolve().parent.parent.joinpath('valkyries.js').write_text(f"""'use strict';
// Wagner's Ride of the Valkyries (1856, public domain), our own arrangement for an 8-bit orchestra.
// Made by tools/valkyries.py, which also holds the score. No recording is used. Loaded by game.js once music is wanted.
const VALKYRIES = {{ bar: {BAR:.5f}, loop: [{loop[0]:.4f}, {loop[1]:.4f}], clip: '{base64.b64encode(clip).decode()}' }};
""")
    print(f'{loop[1]:.1f} s, {len(clip) / 1e6:.2f} MB, peak {np.abs(out).max():.2f}')

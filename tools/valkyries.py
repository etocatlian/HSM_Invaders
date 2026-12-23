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
LENGTH, BARS = 142, 79  # 2:22, as long as the part of the original it follows. About 100 beats a minute, three beats a bar.
BAR = LENGTH / BARS
EIGHTH = BAR / 9
rng = np.random.default_rng(1856)
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
    return NAMES[name[0]] + name.count('#') + 12 * (int(name[-1]) + 1)


# ---------- The score ----------
# The tune follows the opening of the concert piece bar by bar, after the edition at flutetunes.com (Wagner, 1856).
# The chords under it and the orchestra are ours.
# One chord a bar, and the tune as note@start:length in eighths. A note at -1 leads into the bar.
RIDE = [  # the call, in B minor
    ('Bm', 'F#4@-1:0.9 B4@0:1.5 F#4@1.5:0.45 B4@2:0.9 D5@3:2.9 B4@6:2.9'),
    ('Bm', 'D5@0:1.5 B4@1.5:0.45 D5@2:0.9 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.5 D5@1.5:0.45 F#5@2:0.9 A5@3:2.9 A4@6:2.9'),
    ('D', 'D5@0:1.5 A4@1.5:0.45 D5@2:0.9 F#5@3:11.9'),
    ('D', ''),
    ('D', ''),
    ('D', ''),
    ('D', 'A4@-1:0.93 D5@0:1.5 A4@1.5:0.45 D5@2:0.9 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.5 D5@1.5:0.45 F#5@2:0.9 A5@3:2.9 F#5@6:2.9'),
    ('F#m', 'A5@0:1.5 F#5@1.5:0.45 A5@2:0.9 C#6@3:2.9 C#5@6:2.9'),
    ('F#', 'F#5@0:1.5 C#5@1.5:0.45 F#5@2:0.9 A#5@3:24.9'),
    ('F#', ''),
    ('F#', ''),
    ('F#', ''),
]
STORM = [  # the riders gather
    ('Em', 'F#4@-1:0.9 G4@0:1.5 E4@1.5:0.45 G4@2:0.9 B4@3:3.9'),
    ('Em', 'F#5@-1:0.93 G5@0:1.5 E5@1.5:0.45 G5@2:0.9 B5@3:3.9'),
    ('C', 'F#4@-1:0.93 G4@0:1.5 E4@1.5:0.45 G4@2:0.9 C5@3:2.9 F#4@6:2.9'),
    ('Bm', 'B4@0:1.5 D5@1.5:0.45 F#5@2:0.9 B5@3:12.9'),
    ('Bm', ''),
    ('Em', 'F#4@-1:0.93 G4@0:1.5 E4@1.5:0.45 G4@2:0.9 B4@3:3.9'),
    ('Em', 'F#5@-1:0.93 G5@0:1.5 E5@1.5:0.45 G5@2:0.93 B5@3:3.9'),
    ('F#', 'F#4@-1:0.93 G4@0:1.5 E4@1.5:0.45 G4@2:0.93 C#5@3:2.9 F#4@6:2.9'),
    ('B', 'B4@0:1.5 D#5@1.5:0.45 F#5@2:0.9 B5@3:12.9'),
    ('B', ''),
]
AGAIN = [  # the call once more
    ('Bm', 'F#4@-1:0.93 B4@0:1.5 F#4@1.5:0.45 B4@2:0.93 D5@3:2.9 B4@6:2.9'),
    ('Bm', 'D5@0:1.5 B4@1.5:0.45 D5@2:0.93 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.5 D5@1.5:0.45 F#5@2:0.93 A5@3:2.9 A4@6:2.9'),
    ('D', 'D5@0:1.5 A4@1.5:0.45 D5@2:0.93 F#5@3:3.9'),
    ('D', 'A4@-1:0.93 D5@0:1.5 A4@1.5:0.45 D5@2:0.93 F#5@3:2.9 D5@6:2.9'),
    ('D', 'F#5@0:1.5 D5@1.5:0.45 F#5@2:0.93 A5@3:2.9 F#5@6:2.9'),
    ('F#m', 'A5@0:1.5 F#5@1.5:0.45 A5@2:0.93 C#6@3:2.9 C#5@6:2.9'),
    ('F#', 'F#5@0:1.5 C#5@1.5:0.45 F#5@2:0.93 A#5@3:5.9'),
]
CRY = [  # the riders' battle cry
    ('G+', 'G5@0:0.93 D#5@1:1.5 G4@2.5:0.5 B4@3:3.9'),
    ('G+', 'G5@0:0.93 D#5@1:1.5 G4@2.5:0.5 B4@3:3.9'),
    ('Em', 'B4@-1:0.9 B4@-0.5:0.5 E5@0:6.9'),
    ('C', 'E5@-1:0.9 E5@-0.5:0.5 G5@0:6.9'),
    ('C', 'G5@3:2.9 C5@6:2'),
    ('C', 'C5@-1:0.93 G5@3:3.9'),
    ('D', 'C5@-1:0.93 F#5@0:6.9 F#5@7:1'),
    ('D', 'F#5@-1:0.93 A5@0:5.9'),
    ('G+', 'G5@0:0.93 D#5@1:1.5 G4@2.5:0.5 B4@3:2.9 B5@6:0.93'),
    ('G+', 'G5@0:0.93 D#5@1:1.5 G4@2.5:0.5 B4@3:2.9 B5@6:0.93'),
    ('C', 'G5@0:0.93 E5@1:1.5 G4@2.5:0.5 C5@3:2.9 C6@6:0.93'),
    ('C', 'G5@0:0.93 E5@1:1.5 G4@2.5:0.5 C5@3:2.9 C6@6:0.93'),
    ('F#', 'F#5@0:16.9'),
    ('F#', ''),
]
GLORY = [  # the call in B major, everybody plays
    ('B', 'F#4@-1:0.93 B4@0:1.5 F#4@1.5:0.45 B4@2:0.9 D#5@3:2.9 B4@6:2.9'),
    ('B', 'D#5@0:1.5 B4@1.5:0.45 D#5@2:0.9 F#5@3:2.9 D#5@6:2.9'),
    ('D#m', 'F#5@0:1.5 D#5@1.5:0.45 F#5@2:0.9 A#5@3:2.9 A#4@6:2.9'),
    ('D#m', 'D#5@0:1.5 A#4@1.5:0.45 D#5@2:0.9 F#5@3:3.9'),
    ('D#m', 'A#4@-1:0.93 D#5@0:1.5 A#4@1.5:0.45 D#5@2:0.9 F#5@3:2.9 D#5@6:2.9'),
    ('D#m', 'F#5@0:1.5 D#5@1.5:0.45 F#5@2:0.9 A#5@3:2.9 F#5@6:2.9'),
    ('F#', 'A#5@0:1.5 F#5@1.5:0.45 A#5@2:0.9 C#6@3:2.9 C#5@6:2.9'),
    ('F#', 'F#5@0:1.5 C#5@1.5:0.45 F#5@2:0.9 A#5@3:3.9'),
    ('E', 'F#4@-1:0.93 G#4@0:1.5 E4@1.5:0.45 G#4@2:0.9 B4@3:3.9'),
    ('E', 'F#5@-1:0.9 G#5@0:1.5 E5@1.5:0.45 G#5@2:0.9 B5@3:3.9'),
    ('F#', 'F#4@-1:0.9 G#4@0:1.5 E4@1.5:0.45 G#4@2:0.9 C#5@3:2.9 F#4@6:2.9'),
    ('B', 'B4@0:1.5 F#4@1.5:0.45 B4@2:0.9 D#5@3:3.9'),
    ('E', 'F#4@-1:0.9 G#4@0:1.5 E4@1.5:0.45 G#4@2:0.9 B4@3:3.9'),
    ('E', 'F#5@-1:0.9 G#5@0:1.5 E5@1.5:0.45 G#5@2:0.9 B5@3:3.9'),
    ('F#', 'F#4@-1:0.9 G#4@0:1.5 E4@1.5:0.45 G#4@2:0.9 C#5@3:2.9 F#4@6:2.9'),
    ('B', 'B4@0:1.5 F#4@1.5:0.45 B4@2:0.9 D#5@3:0.95 B4@4.5:0.45 D#5@5:0.9 F#5@6:0.95 D#5@7.5:0.45'),
]
TURN = [  # the last descent
    ('B', 'F#5@-1:0.9 B5@0:3.9 A#5@4:1 G#5@5:0.93 F#5@6:0.93 E5@7:1'),
    ('B', 'D#5@-1:0.93 C#5@0:0.93 B4@1:1 A#4@2:0.93 G#4@3:0.93 F#4@4:1 E4@5:0.93 D#4@6:0.93 F#4@7:1'),
    ('B', 'B4@-1:0.93 B5@0:3.9 A#5@4:1 G#5@5:0.93 F#5@6:0.93 E5@7:1'),
    ('F#', 'D#5@-1:0.93 C#5@0:0.93 B4@1:1 A#4@2:0.93 G#4@3:0.93 F#4@4:1 E4@5:0.93 D#4@6:0.93 F#4@7:1'),
    ('B', 'B4@-1:0.93 B4@0:2 B5@3:2'),
]
INTRO = [('Bm', '')] * 12  # trills and rushing strings, then the horses, then the brass
# name, bars, how full the orchestra is (0 to 1)
FORM = [('intro', INTRO, 0.3), ('ride', RIDE, 0.55), ('storm', STORM, 0.65), ('ride', AGAIN, 0.8), ('cry', CRY, 0.75),
        ('glory', GLORY[:8], 0.92), ('glory', GLORY[8:], 1), ('turn', TURN, 1)]
assert sum(len(bars) for _, bars, _ in FORM) == BARS
LOOP = 2  # the player jumps back to this bar from the same place in the next round


def chord(name):
    root = NAMES[name[0]] + name.count('#')
    return [root, root + (3 if name.endswith('m') else 4), root + (8 if name.endswith('+') else 7)]


def tones(name, low, high):  # every note of the chord within a range
    return [n for n in range(low, high + 1) if n % 12 in [c % 12 for c in chord(name)]]


def near(name, note):  # the chord's root nearest to a note
    return min((n for n in range(note - 6, note + 7) if n % 12 == chord(name)[0] % 12), key=lambda n: abs(n - note))


# ---------- The instruments ----------
# In the manner of an Atari ST: square waves, noise, chords as fast ripples, a buzzing bass, and sixteen loudness steps set
# fifty times a second. Only there are more voices than the three it had, enough for an orchestra.
WIDTHS = {'thin': 0.2, 'horn': 0.5, 'round': 0.5, 'buzz': 0.06}


@lru_cache(None)
def table(wave, top):
    """One turn of a wave, drawn from its overtones so that it never whistles."""
    k = np.arange(1, top + 1)
    at = np.arange(2048) / 2048
    if wave == 'triangle':
        turn = np.round(np.abs(at * 2 - 1) * 15) / 15 * 2 - 1
    else:
        size = np.abs(np.sin(np.pi * k * WIDTHS[wave])) / k * np.cos(np.pi / 2 * k / (top + 1)) ** 0.5
        turn = np.sin(2 * np.pi * np.outer(at, k)) @ size
    return (turn - turn.mean()) / np.sqrt(np.mean((turn - turn.mean()) ** 2))


def tone(note, n, wave, wobble=0.0, scoop=0.0, cents=0.0):
    """A plain tone, n samples long. note may be a curve, for chords that are played as a very fast ripple."""
    t = np.arange(n) / RATE
    bend = np.zeros(n) + cents
    if wobble:
        bend += wobble * np.clip((t - 0.2) / 0.2, 0, 1) * np.sign(np.sin(2 * np.pi * 6 * t))
    if scoop:
        bend -= scoop * np.exp(-t / 0.02)
    f = 440 * 2 ** ((note - 69 + bend / 100) / 12)
    turns = np.cumsum(f) / RATE + rng.uniform()
    return table(wave, max(1, min(60, int(16000 / np.max(f)))))[((turns % 1) * 2048).astype(int)]


def shape(secs, attack, release, sustain=1.0, fall=0.12, swell=0.0):
    n = int((secs + release) * RATE)
    t = np.arange(n) / RATE
    env = np.clip((t + 0.004) / attack, 0, 1) * (sustain + (1 - sustain) * np.exp(-t / fall))
    env *= 1 + swell * np.clip(t / secs, 0, 1) ** 2
    env *= np.clip((secs + release - t) / release, 0, 1)
    # Sixteen steps of loudness, fifty times a second, with the corners just softened enough not to click.
    env = np.round(env[(t * 50).astype(int) * (RATE // 50)] * 15) / 15
    return fftconvolve(env, np.ones(90) / 90)[:n]


def spread(sound, pan):
    return sound[:, None] * [np.sqrt((1 - pan) / 2) * 1.2, np.sqrt((1 + pan) / 2) * 1.2]


def brass(note, secs, force=1.0, wave='horn'):
    long = secs > 0.45
    env = shape(secs, 0.017, 0.06, 0.7 if long else 0.85, 0.09, 0.45 if long else 0)
    return sum(spread(tone(note, len(env), wave, 11 if long else 0, 60, cents) * env, pan) for cents, pan in ((-5, -0.6), (6, 0.6))) / 1.4


def strings(note, secs, tremolo=False):
    env = shape(secs, 0.01, 0.04, 0.8)
    if tremolo:
        env = env * (0.65 + 0.35 * np.sign(np.sin(2 * np.pi * 15 * np.arange(len(env)) / RATE)))
    return spread(tone(note, len(env), 'thin') * env, rng.choice([-0.7, 0.7]))


def ripple(notes, secs):
    """A chord on one voice: its notes take turns, fifty times a second."""
    env = shape(secs, 0.02, 0.1, 0.8, 0.2, 0.5)
    turn = (np.arange(len(env)) / RATE * 50).astype(int) % len(notes)
    return spread(tone(np.array(notes, float)[turn], len(env), 'horn') * env, 0)


def reed(note, secs, wave='round'):
    env = shape(secs, 0.006, 0.02)
    return spread(tone(note, len(env), wave) * env, 0.3)


def low(note, secs):
    env = np.clip(np.minimum(np.arange(n := int((secs + 0.02) * RATE)) / 200, (n - np.arange(n)) / 600), 0, 1)  # the triangle knows only on and off
    return spread(tone(note, n, 'triangle') * env, 0)


def timpani(note, force=1.0):
    """A triangle that falls in pitch, with a knock of noise: the console's kettledrum."""
    t = np.arange(int(0.55 * RATE)) / RATE
    drop = note + 14 * np.exp(-t / 0.035)
    out = tone(drop, len(t), 'triangle') * np.exp(-t * 6) + 0.55 * tone(drop + 12, len(t), 'round') * np.exp(-t * 11) + 0.9 * crunch(len(t), 9) * np.exp(-t * 45)
    return spread(out * force, -0.2)


def crunch(n, hold):
    """Noise from a shift register, like the console's: only high or low, each value held for a few samples."""
    return np.repeat(rng.choice([-1.0, 1.0], n // hold + 1), hold)[:n]


def cymbal(secs=2.2, force=1.0):
    n = int(secs * RATE)
    t = np.arange(n) / RATE
    env = np.round((np.exp(-t * 2.4) * 0.65 + np.exp(-t * 14) * 0.35) * 15) / 15
    out = np.stack([crunch(n, 3), crunch(n, 3)], 1)
    return sosfilt(butter(1, 1500, 'high', fs=RATE, output='sos'), out, axis=0) * env[:, None] * force


def snare(force=1.0):
    n = int(0.12 * RATE)
    t = np.arange(n) / RATE
    return spread(crunch(n, 5) * np.round(np.exp(-t * 30) * 15) / 15 * force, 0.1)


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
        """The groups together, two echoes a console would play on a spare voice, and a little of a big hall."""
        dry = sum(s * 10 ** (SEATS[k][0] / 20) for k, s in self.stems.items())
        wet = sum(s * 10 ** (SEATS[k][0] / 20) * SEATS[k][1] for k, s in self.stems.items())
        out = dry.copy()
        for beats, loud in ((0.75, 0.55), (1.5, 0.28)):
            late = int(beats * EIGHTH * RATE)
            out[late:] += wet[:-late, ::-1] * loud
        n = int(1.8 * RATE)
        t = np.arange(n) / RATE
        room = rng.normal(size=(n, 2)) * np.exp(-t * 4)[:, None]
        room = sosfilt(butter(1, [300, 4500], 'band', fs=RATE, output='sos'), room, axis=0)
        return out + fftconvolve(wet, room / np.sqrt((room ** 2).sum(0)), axes=0)[:len(dry)] * 0.3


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
            hall.add('horns', t, brass(under, secs, full, 'round'), 0.9)
        if full > 0.85:
            hall.add('horns', t, brass(note + 12, secs, full, 'thin'), 0.4)
    # Trombones hold the harmony, and swell into the next bar.
    if kind != 'intro' or bar > 7:
        hall.add('chords', start, ripple(tones(name, 57, 68), 8.6 * e), 1)
        for n in tones(name, 50, 61)[:2]:
            hall.add('chords', start, brass(n, 8.6 * e, full, 'round'), 0.3 + 0.5 * full)
    # The horses: long, short, medium on every beat.
    for beat in range(0 if kind == 'intro' and bar < 4 else 3):
        for k, (at, length) in enumerate(((0, 1.1), (1.5, 0.35), (2, 0.7))):
            t, n = start + (beat * 3 + at) * e, root + [0, 7, 12][(beat + k) % 3 if beat else k]
            hall.add('gallop', t, strings(n + 12, length * e), 1.1 if k == 0 else 0.75)
            hall.add('gallop', t, reed(n + 24, length * e, 'horn'), 0.35)
            if full > 0.6:
                hall.add('snare', t, snare(), [1, 0.5, 0.75][k] * (full - 0.35))
    for at, length in ((0, 5.4), (6, 2.6)):
        t, secs = start + at * e, length * e
        hall.add('bass', t, low(root, secs), 0.6 + 0.4 * full)
        hall.add('bass', t, reed(root, secs, 'buzz'), 0.45 * full)
    # Violins: a shimmering chord, then a rush up into the next bar.
    high = tones(name, 74, 90)
    if full > 0.5:
        for n in high[:3]:
            hall.add('violins', start, strings(n, 5.8 * e, True), 0.36)
    top = near(nxt, 83)
    rush = [n for n in range(top - 24, top) if n % 12 in {c % 12 for c in SCALE[grand or nxt in ('B', 'E')]}][-12:]
    for i, n in enumerate(rush):
        hall.add('violins', start + (6 + i * 0.25) * e, strings(n, 0.27 * e), 0.45 + 0.5 * i / 12)
    hall.add('violins', start, strings(near(name, 83), 0.8 * e), 0.8)
    # Flutes and clarinets: long trills.
    base = min((n for n in tones(name, 86, 92)), key=lambda n: abs(n - 90))
    above = base + (1 if name in ('Bm', 'D', 'F#m', 'Em', 'F#') else 2)
    count = 16 if last or kind == 'intro' else 11
    for i in range(count):
        hall.add('trill', start + (3 + i * 0.36) * e, reed(above if i % 2 else base, 0.36 * e), 0.7 + 0.3 * i / count)
    # Drums.
    drum = near(name, 43)
    hall.add('timpani', start, timpani(drum, 1), 0.6 + 0.4 * full)
    if full > 0.5:
        hall.add('timpani', start + 6 * e, timpani(drum - 5 if drum > 43 else drum, 0.8), 0.45)
        if grand:
            for at in (1.5, 2, 3):
                hall.add('timpani', start + at * e, timpani(drum, 0.8), 0.5)
    if last:  # a roll into the next part
        for i in range(24):
            t = start + (3 + i / 4) * e
            hall.add('timpani', t, timpani(drum, 0.7), 0.12 + 0.5 * (i / 24) ** 1.5)
            hall.add('snare', t, snare(), 0.12 + 0.7 * (i / 24) ** 1.5)
        n = int(6 * e * RATE)
        rise = cymbal(6 * e, 1)[::-1]
        hall.add('cymbals', start + 3 * e, rise[:n], 0.5)
    if bar == 0 and kind != 'intro':
        hall.add('cymbals', start, cymbal(), 1)
    elif (grand and bar % 2 == 0) or (kind in ('storm', 'cry') and bar == 5) or (kind == 'intro' and bar == 8):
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

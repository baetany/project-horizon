#!/usr/bin/env python3
"""Build the game's audio from tools/audio/sources.json.

Every entry names a freely licensed recording (Wikimedia Commons) with its
author and licence. The script downloads the original once into
tools/audio/.cache, cuts and levels it, makes ambience seamless loops, encodes
MP3 into assets/audio, and writes assets/audio/manifest.json plus the audio
section of CREDITS.md. Needs ffmpeg and numpy.

    python3 tools/audio/build.py
"""
import json, os, re, subprocess, sys, urllib.parse
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'tools', 'audio', 'sources.json')
CACHE = os.path.join(ROOT, 'tools', 'audio', '.cache')
OUT = os.path.join(ROOT, 'assets', 'audio')
MAX_TRACK = 270
SR = 44100
UA = 'audio-asset-build/1.0 (non-commercial game)'

# loudness targets (dBFS RMS over the loudest 300 ms) so effects sit together
TARGET = {
    'gun': -11, 'explosion': -10, 'crash': -14, 'glass': -16, 'punch': -17, 'swing': -24,
    'door': -19, 'horn': -17, 'reload': -22, 'cash': -21, 'alarm': -20, 'step': -26,
    'hurt': -20, 'land': -20, 'bump': -20, 'drill': -20, 'chute': -18, 'shutter': -22,
    'siren': -16, 'heli': -15, 'city': -24, 'waves': -22, 'rain': -24, 'birds': -27,
    'night': -27, 'wind': -24, 'engine': -18, 'thunder': -13, 'dog': -20, 'fire': -22,
    'dice': -20, 'coin': -22, 'click': -26, 'tick': -28, 'checkpoint': -22, 'dry': -24,
}


def target_for(name):
    for k, v in TARGET.items():
        if name == k or name.startswith(k + '_') or name.startswith(k):
            return v
    return -18


def fetch(url):
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, urllib.parse.unquote(urllib.parse.urlsplit(url).path.rsplit('/', 1)[-1]))
    if not os.path.exists(fn) or os.path.getsize(fn) == 0:
        print('  download', os.path.basename(fn))
        subprocess.run(['curl', '-sfL', '-A', UA, '-o', fn, url], check=True)
    return fn


def decode(fn, start=0.0, length=None, mono=True):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(start)]
    if length: cmd += ['-t', str(length)]
    cmd += ['-i', fn, '-f', 'f32le', '-ac', '1' if mono else '2', '-ar', str(SR), '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy()
    return a if mono else a.reshape(-1, 2)


def encode(a, path, kbps):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ch = 1 if a.ndim == 1 else 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', path], input=a.astype(np.float32).tobytes(), check=True)


def loud_rms(a):
    m = a if a.ndim == 1 else a.mean(axis=1)
    w = int(0.3 * SR)
    if len(m) <= w: return float(np.sqrt(np.mean(m ** 2)) + 1e-9)
    c = np.cumsum(np.concatenate([[0], m.astype(np.float64) ** 2]))
    return float(np.sqrt(np.max(c[w:] - c[:-w]) / w) + 1e-9)


def level(a, name, gain_db=0.0):
    a = a - (a.mean(axis=0) if a.ndim > 1 else a.mean())        # remove DC offset
    g = 10 ** ((target_for(name) + gain_db) / 20) / loud_rms(a)
    peak = float(np.max(np.abs(a))) * g
    if peak > 0.97: g *= 0.97 / peak                             # never clip
    return a * g


def fades(a, fin, fout):
    n = len(a)
    i, o = min(int(fin * SR), n // 2), min(int(fout * SR), n // 2)
    env = np.ones(n, dtype=np.float32)
    if i: env[:i] = np.linspace(0, 1, i)
    if o: env[n - o:] = np.linspace(1, 0, o)
    return a * (env if a.ndim == 1 else env[:, None])


def join(a, b, xfade=0.5):
    """Equal-power crossfade from the end of a into the start of b."""
    X = min(int(xfade * SR), len(a) // 2, len(b) // 2)
    t = np.linspace(0, np.pi / 2, X)
    fi, fo = np.sin(t), np.cos(t)
    if a.ndim > 1: fi, fo = fi[:, None], fo[:, None]
    mid = a[len(a) - X:] * fo + b[:X] * fi
    return np.concatenate([a[:len(a) - X], mid, b[X:]]).astype(np.float32)


def make_loop(a, xfade=1.5, pad=0.12):
    """Equal-power crossfade of the tail into the head, then pad both ends with
    wrapped audio so the file is periodic: any window of one period loops
    cleanly even if the decoder adds a little delay at the start."""
    X = int(xfade * SR)
    L = len(a) - X
    t = np.linspace(0, np.pi / 2, X)
    fi, fo = np.sin(t), np.cos(t)
    if a.ndim > 1: fi, fo = fi[:, None], fo[:, None]
    body = a[:L].copy()
    body[:X] = a[:X] * fi + a[L:L + X] * fo
    P = int(pad * SR)
    full = np.concatenate([body[-P:], body, body[:P]])
    return full, pad, pad + L / SR


def main():
    src = json.load(open(SRC))
    manifest = {'sfx': {}, 'loops': {}, 'gain': {}, 'stations': []}
    stations = {s['id']: dict(s, tracks=[]) for s in src['stations']}
    credits = []
    for e in src['items']:
        name, kind = e.get('name', e['id']), e['kind']
        print(kind, name, '<-', e['title'])
        fn = fetch(e['url'])
        if kind == 'sfx':
            a = decode(fn, e.get('start', 0), e.get('len'), mono=True)
            if e.get('rate'):  # tape-style retune: slower is lower and longer
                n = int(len(a) / e['rate'])
                a = np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.float32)
            a = fades(level(a, name, e.get('gain_db', 0)), e.get('fin', 0.002), e.get('fout', 0.03))
            rel = f"sfx/{e['id']}.mp3"
            encode(a, os.path.join(OUT, rel), 112)
            manifest['sfx'].setdefault(name, []).append(rel)
        elif kind == 'loop':
            mono = e.get('mono', False)
            a = decode(fn, e.get('start', 0), e.get('len'), mono=mono)
            # longer, less repetitive beds: more takes joined with short crossfades
            for part in e.get('parts', []):
                b = decode(fetch(part['url']), part.get('start', 0), part.get('len'), mono=mono)
                a = join(level(a, name), level(b, name), part.get('xfade', 0.5))
            full, ls, le = make_loop(level(a, name, e.get('gain_db', 0)), e.get('xfade', 1.5))
            rel = f"loops/{e['id']}.mp3"
            encode(full, os.path.join(OUT, rel), 96 if full.ndim > 1 else 80)
            manifest['loops'][name] = {'file': rel, 'loopStart': round(ls, 4), 'loopEnd': round(le, 4)}
        elif kind == 'track':
            rel = f"radio/{e['id']}.mp3"
            dst = os.path.join(OUT, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            # radio edits: long songs end with a fade after MAX_TRACK seconds
            src_dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', fn],
                                           capture_output=True, text=True).stdout.strip())
            start = e.get('start', 0)
            length = e.get('len') or min(src_dur - start, MAX_TRACK)
            af = 'loudnorm=I=-15:TP=-1.5:LRA=11'
            if length < src_dur - start - 1: af += f',afade=t=out:st={length - 5:.2f}:d=5'
            cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-t', f'{length:.2f}',
                   '-i', fn, '-af', af, '-ar', str(SR), '-ac', '2',
                   '-c:a', 'libmp3lame', '-b:a', '96k', dst]
            subprocess.run(cmd, check=True)
            dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst],
                                       capture_output=True, text=True).stdout.strip())
            stations[e['station']]['tracks'].append({'file': rel, 'title': e['song'], 'artist': e['artist_short'], 'dur': round(dur, 2)})
        # tuning numbers the game reads (e.g. the rpm an engine take was recorded at)
        manifest['gain'].update(e.get('meta', {}))
        credits.append(e)
    manifest['stations'] = [s for s in stations.values() if s['tracks']]
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    write_credits(credits, src['stations'])
    total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs)
    print(f'done: {len(credits)} files, {total / 1e6:.1f} MB in assets/audio')


def write_credits(items, stations):
    names = {s['id']: s['name'] for s in stations}
    lines = ['<!-- audio:start (tools/audio/build.py writes this part) -->', '## 소리와 라디오 음악', '',
             '모두 사람이 직접 녹음하거나 연주한 파일이고, 자유 라이선스예요. AI로 만든 음악이나 소리는 넣지 않았어요.',
             '위키미디어 공용(Wikimedia Commons) 파일과, Freesound 녹음을 5초씩 모은 ESC-50 데이터셋',
             '(Karol J. Piczak, https://github.com/karolpiczak/ESC-50, 데이터셋 전체는 CC BY-NC 3.0)에서 CC0와 CC BY 녹음만 골랐고,',
             '충격음, 문, 동전, 주사위 같은 짧은 소리는 Kenney(kenney.nl)의 CC0 효과음 묶음에서 가져왔어요.',
             '라디오 음악은 작곡가 Kevin MacLeod(incompetech.com)의 연주곡이고 CC BY 4.0이에요. 원본과 같은 파일을',
             '그 곡을 쓰는 공개 GitHub 저장소에서 받았고, 파일 안에 적힌 작곡가 정보로 진짜인지 확인했어요.',
             '잘라 쓰고 음량을 맞추고 MP3로 바꿨어요(tools/audio/build.py). 원본 페이지에서 작가와 라이선스 원문을 볼 수 있어요.', '']
    for kind, head in (('track', '라디오 음악'), ('sfx', '효과음'), ('loop', '배경 소리(반복 재생용으로 이어 붙임)')):
        rows = [e for e in items if e['kind'] == kind]
        if not rows: continue
        lines += [f'### {head}', '']
        seen = set()
        for e in rows:
            extra = f" (라디오 {names.get(e.get('station'), '')})" if kind == 'track' else ''
            for c in [e] + e.get('parts', []):
                if (c['page'], c['title']) in seen: continue
                seen.add((c['page'], c['title']))
                via = {'ESC-50': ', ESC-50 데이터셋에서', 'Kenney': ' (여러 파일)'}.get(c.get('via'), '')
                if c.get('via') == 'GitHub': via = f", 파일은 github.com/{c['repo']}에서"
                lines.append(f"- {c['title']}, {c['artist']}, {c['license']}{via}{extra}  ")
                lines.append(f"  {c['page']}")
        lines.append('')
    lines.append('<!-- audio:end -->')
    path = os.path.join(ROOT, 'CREDITS.md')
    txt = open(path).read()
    block = '\n'.join(lines)
    if '<!-- audio:start' in txt:
        txt = re.sub(r'<!-- audio:start.*?<!-- audio:end -->', lambda m: block, txt, flags=re.S)
    else:
        txt = txt.rstrip() + '\n\n' + block + '\n'
    open(path, 'w').write(txt)


if __name__ == '__main__':
    main()

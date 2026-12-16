"""Local AI worker. JSON lines on stdout, diagnostics on stderr. No song upload."""
import argparse
import contextlib
import json
import math
import os
import pathlib
import re
import time
import socket
import sys


def emit(event, **kwargs):
    print(json.dumps(dict(event=event, **kwargs), ensure_ascii=True), flush=True)


def progress(stage, message, percent=None, state='running', stream=None):
    payload = dict(event='progress', stage=stage, message=message,
                   percent=percent, state=state)
    print(json.dumps(payload, ensure_ascii=True), file=stream or sys.stdout, flush=True)


class DemucsProgressStream:
    """Forward stderr, translating only Demucs' audio-seconds tqdm lines.

    Model download bars (bytes, items) are intentionally not interpreted as
    separation progress. A completed compute bar is not a completed stage.
    """
    pattern = re.compile(r'(\d{1,3})%\s*\|[^\r\n]*?([0-9.]+)\s*/\s*([0-9.]+)\s*\[[^\]\r\n]*(?:s/seconds|seconds/s)')

    def __init__(self, target, protocol):
        self.target, self.protocol = target, protocol
        self.pending = ''
        self.last = -1
        self.last_time = 0

    def write(self, text):
        written = self.target.write(text)
        self.pending += text
        parts = re.split(r'[\r\n]', self.pending)
        self.pending = parts.pop()[-4096:]
        # tqdm writes CR before each update, not necessarily after it.
        for part in parts + [self.pending]:
            match = self.pattern.search(part)
            if not match:
                continue
            try:
                current, total = float(match[2]), float(match[3])
                if not math.isfinite(current) or not math.isfinite(total) or total <= 0:
                    continue
                pct = min(99, max(0, int(match[1])))
            except ValueError:
                continue
            now = time.monotonic()
            if pct > self.last and (now - self.last_time >= .2 or pct == 99):
                self.last, self.last_time = pct, now
                progress('separate', 'Demucs: %.1f / %.1f s audio' % (current, total), pct, stream=self.protocol)
        return written

    def flush(self):
        return self.target.flush()

    def __getattr__(self, name):
        return getattr(self.target, name)


def offline():
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    original = socket.socket.connect
    original_ex = socket.socket.connect_ex
    def connect(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            raise OSError('Offline mode: download the models explicitly first')
        return original(self, address)
    def connect_ex(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            raise OSError('Offline mode: download the models explicitly first')
        return original_ex(self, address)
    socket.socket.connect = connect
    socket.socket.connect_ex = connect_ex


def separate(source, out, device):
    from demucs.separate import main
    progress('separate', 'Demucs: wczytywanie modelu i separacja...')
    # Demucs writes progress to stdout; keep stdout reserved for protocol.
    protocol = sys.stdout
    relay = DemucsProgressStream(sys.stderr, protocol)
    with contextlib.redirect_stdout(relay), contextlib.redirect_stderr(relay):
        main(['-n', 'htdemucs', '-d', device, '--two-stems', 'vocals',
              '--mp3', '--mp3-bitrate', '192', '--out', str(out), str(source)])
    base = out / 'htdemucs' / source.stem
    files = [base / 'vocals.mp3', base / 'no_vocals.mp3']
    if not all(p.is_file() and p.stat().st_size for p in files):
        raise RuntimeError('Demucs did not produce both stems')
    return files


def transcribe(source, args):
    from faster_whisper import WhisperModel
    progress('transcribe', 'Whisper: wczytywanie modelu ' + args.model)
    with contextlib.redirect_stdout(sys.stderr):
        model = WhisperModel(args.model, device=args.device,
                             compute_type='int8' if args.device == 'cpu' else 'float16',
                             local_files_only=not args.download)
        segments, info = model.transcribe(str(source), language=None if args.language == 'auto' else args.language,
                                           word_timestamps=True, vad_filter=False,
                                           condition_on_previous_text=False, beam_size=5)
    result = []
    duration = float(info.duration)
    for seg in segments:
        words = []
        for w in seg.words or []:
            if w.start is None or w.end is None or not w.word.strip():
                continue
            if not all(math.isfinite(x) for x in (w.start,w.end)):
                continue
            a = max(0, min(round(duration*1000), round(w.start*1000)))
            b = max(a, min(round(duration*1000), round(w.end*1000)))
            prob = float(w.probability) if w.probability is not None else None
            words.append({'text': w.word, 'start': a, 'end': b,
                          'probability': prob if prob is not None and math.isfinite(prob) else None})
        if words:
            result.append({'text': seg.text, 'words': words})
        progress('transcribe', 'Whisper: %d / %d s' % (min(duration, seg.end), duration), min(99, max(0, round(100*seg.end/duration))) if duration > 0 else None)
    return result, info.language, round(duration*1000)


def rhythm(source):
    import librosa
    import numpy as np
    progress('rhythm', 'Analiza rytmu: dekodowanie audio...')
    y, sr = librosa.load(str(source), sr=22050, mono=True, duration=3600)
    duration = round(len(y)/sr*1000)
    if not len(y) or float(np.max(np.abs(y))) < 1e-5:
        return {'duration': duration, 'bpm': None, 'beats': []}
    progress('rhythm', 'Analiza rytmu: wykrywanie uderzen i BPM...')
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(np.asarray(tempo).reshape(-1)[0]) if np.size(tempo) else 0
    times = librosa.frames_to_time(beats, sr=sr)
    return {'duration': duration, 'bpm': round(bpm, 1) if math.isfinite(bpm) and bpm > 0 else None,
            'beats': sorted(set(round(float(t)*1000) for t in times if 0 <= t*1000 <= duration))}


def normalize_word(word):
    import unicodedata
    import re
    word = word.lower().replace('ł','l').replace('’',"'")
    word = ''.join(c for c in unicodedata.normalize('NFKD',word) if not unicodedata.combining(c))
    if re.search(r'[0-9]',word):
        raise ValueError('MMS: zapisz liczby slownie')
    return re.sub(r"[^a-z']",'',word).strip("'")


def reference_lines(reference):
    import re
    lines = []
    for line in reference.splitlines():
        if not line.strip():
            continue
        tokens = re.findall(r'\s*\S+\s*',line)
        normalized = []
        prefix = ''
        for text in tokens:
            token = normalize_word(text)
            if not token:
                if any(c.isalpha() for c in text):
                    raise ValueError('MMS: only Latin PL/EN text is supported')
                if normalized:
                    normalized[-1]['text'] += text
                else:
                    prefix += text
                continue
            normalized.append({'text':prefix+text,'token':token})
            prefix = ''
        if normalized:
            lines.append(normalized)
    if not lines:
        raise ValueError('MMS: no alignable reference words')
    if sum(len(w['token']) for line in lines for w in line)>12000:
        raise ValueError('MMS: reference too long')
    return lines


def forced_align(source, reference, device):
    import torch
    import torchaudio
    import librosa
    from torchaudio.pipelines import MMS_FA as bundle
    lines = reference_lines(reference)
    flat = [w for line in lines for w in line]
    progress('forced', 'MMS: wczytywanie modelu akustycznego...')
    # TorchAudio 2.5/2.6 recommended; later versions may lack the CTC API.
    if not hasattr(torchaudio.functional, 'forced_align'):
        raise RuntimeError('MMS requires TorchAudio 2.5/2.6 with forced_align')
    y, sr = librosa.load(str(source), sr=bundle.sample_rate, mono=True, duration=1201)
    if len(y)/sr > 1200:
        raise ValueError('MMS: maximum audio duration is 20 minutes')
    if not len(y):
        raise ValueError('MMS: empty audio')
    model = bundle.get_model().to(device).eval()
    tokenizer, aligner = bundle.get_tokenizer(), bundle.get_aligner()
    emissions, starts, ends = [], [], []
    chunk = sr*20
    with torch.inference_mode():
        for offset in range(0,len(y),chunk):
            part = y[offset:offset+chunk]
            # Pad tiny last chunks to the convolution receptive field.
            if len(part)<400:
                import numpy as np
                part=np.pad(part,(0,400-len(part)))
            emission,_ = model(torch.from_numpy(part).unsqueeze(0).to(device))
            frame = emission[0].cpu()
            count = frame.shape[0]
            if count:
                emissions.append(frame)
                real_length=min(chunk,len(y)-offset)
                starts.extend(round((offset+real_length*i/count)/sr*1000) for i in range(count))
                ends.extend(round((offset+real_length*(i+1)/count)/sr*1000) for i in range(count))
            progress('forced', 'MMS: emisje %d / %d s' % (min(len(y),offset+chunk)/sr,len(y)/sr), min(99, round(100*min(len(y),offset+chunk)/len(y))))
    if not emissions:
        raise ValueError('MMS: no audio emissions')
    emission=torch.cat(emissions,dim=0)
    targets=tokenizer([w['token'] for w in flat])
    if emission.shape[0]*sum(map(len,targets))>100_000_000:
        raise ValueError('MMS: alignment too large; split the song')
    progress('forced', 'MMS: dopasowywanie slow do emisji...')
    spans=aligner(emission, targets)
    if len(spans)!=len(flat):
        raise RuntimeError('MMS: unexpected alignment length')
    for word, span in zip(flat,spans):
        if not span:
            raise RuntimeError('MMS: empty word alignment')
        word.update(start=starts[span[0].start],end=ends[span[-1].end-1],
                    probability=sum(float(x.score) for x in span)/len(span))
        del word['token']
    return lines, round(len(y)/sr*1000)


def run(args):
    source = pathlib.Path(args.source).resolve()
    out = pathlib.Path(args.out).resolve()
    if not args.download:
        offline()
    stems = []
    if args.separate:
        progress('separate', 'Demucs: przygotowanie...')
        stems = separate(source, out, args.device)
        progress('separate', 'Wokal i podklad gotowe', 100, 'done')
    result = {'stems': bool(stems), 'segments': [], 'language': args.language, 'duration': 0, 'rhythm': None, 'forced': None}
    if args.transcribe:
        progress('transcribe', 'Whisper: przygotowanie...')
        segs, language, duration = transcribe(stems[0] if stems else source, args)
        result.update(segments=segs, language=language, duration=duration)
        progress('transcribe', 'Rozpoznawanie zakonczone', 100, 'done')
    if args.reference:
        progress('forced', 'MMS: przygotowanie...')
        reference=pathlib.Path(args.reference).read_text(encoding='utf-8')
        rows,duration=forced_align(stems[0] if stems else source,reference,args.device)
        result.update(forced={'reference':reference,'lines':rows},duration=duration,language=args.language)
        progress('forced', 'Dopasowanie zakonczone', 100, 'done')
    if args.rhythm:
        progress('rhythm', 'Analiza rytmu: przygotowanie...')
        result['rhythm'] = rhythm(stems[1] if stems else source)
        if not result['duration']:
            result['duration'] = result['rhythm']['duration']
        progress('rhythm', 'Analiza rytmu zakonczona', 100, 'done')
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--source', required=True)
    p.add_argument('--out', required=True)
    p.add_argument('--reference')
    p.add_argument('--model', choices=['tiny','base','small','medium','large-v3','turbo'], default='small')
    p.add_argument('--language', choices=['auto','pl','en'], default='auto')
    p.add_argument('--device', choices=['cpu','cuda'], default='cpu')
    for flag in ['separate','transcribe','rhythm','download']:
        p.add_argument('--'+flag, action='store_true')
    args = p.parse_args()
    try:
        emit('result', data=run(args))
    except (Exception, SystemExit) as exc:
        emit('error', message=str(exc) or type(exc).__name__)
        return 1
    return 0

if __name__ == '__main__':
    sys.exit(main())

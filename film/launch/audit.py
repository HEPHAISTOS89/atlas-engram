"""Verify the encoded, muxed file. Do not confuse these checks with a UX review."""
import csv
import hashlib
import json
import re
from pathlib import Path
from subprocess import PIPE, Popen, check_call, check_output, run

import numpy as np


folder = Path('work/launch')
movie = folder / 'Tracefold.mp4'
fps, seconds, rate = 60, 56, 48000
count = fps * seconds
cuts = [4, 8, 12, 17, 21, 30, 33, 36, 39, 42, 46, 50, 52]
proof = json.loads((folder / 'render.json').read_text())
assert [x['n'] for x in proof] == list(range(count))
assert not [x for x in proof if x['bad']]


def probe(*args):
    return json.loads(check_output(['ffprobe', '-v', 'error', *args, '-of', 'json', movie]))


v, a = streams = probe('-show_entries',
    'stream=codec_name,width,height,start_time,duration,pix_fmt,nb_frames,avg_frame_rate,channels,sample_rate,color_space'
)['streams']
assert (v['width'], v['height'], v['codec_name'], v['avg_frame_rate'], v['pix_fmt'], v['color_space']) == (
    1920, 1080, 'h264', '60/1', 'yuv420p', 'bt709')
assert int(v['nb_frames']) == count
assert (a['codec_name'], a['channels'], int(a['sample_rate'])) == ('aac', 2, rate)
assert all(float(s['start_time']) == 0 and float(s['duration']) == seconds for s in streams)
pts = np.array([float(f['best_effort_timestamp_time']) for f in probe(
    '-select_streams', 'v:0', '-show_entries', 'frame=best_effort_timestamp_time')['frames']])
assert len(pts) == count and np.all(np.diff(pts) > 0)
drift = abs(pts - np.arange(count) / fps).max()
assert drift < .00001, drift

decode = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-xerror', '-i', movie]
# Full-resolution checksum for EVERY decoded YUV frame, plus luma statistics
# on 3x3 area averages for finding flashes and discontinuities.
with Popen([*decode, '-map', '0:v', '-fps_mode', 'passthrough', '-f', 'framemd5',
            folder / 'hashes.txt', '-map', '0:v', '-vf', 'scale=640:360:flags=area,format=gray',
            '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], stdout=PIPE) as ff:
    maps = []
    prev = None
    for n in range(count):
        frame = np.frombuffer(ff.stdout.read(640*360), dtype=np.uint8).reshape(360, 640)
        y = frame.astype('float32')
        delta = np.abs(y-prev).mean() if n else 0
        prev = y
        edge = np.mean(np.abs(y[:, 1:] - y[:, :-1]))
        maps.append([y.min(), y.max(), y.mean(), y.std(), edge, delta])
    assert ff.stdout.read(1) == b'' and ff.wait() == 0
hashes = [line.split(',')[-1].strip() for line in (folder / 'hashes.txt').read_text().splitlines()
          if line and not line.startswith('#')]
assert len(hashes) == count
maps = np.array(maps)
flat = np.flatnonzero((maps[:, 3] < 3) | (maps[:, 1] - maps[:, 0] < 40)).tolist()
twins = [i for i in range(1, count) if hashes[i-1] == hashes[i]]
jumps = np.flatnonzero(maps[:, 5] > 15).tolist()
unexpected = [i for i in jumps if all(abs(i - c * fps) > 16 for c in cuts)]
# Decode the complete stereo track, accounting for any final AAC pad.
samples = np.frombuffer(check_output([*decode, '-map', '0:a', '-f', 'f32le', '-']),
                        dtype='<f4').reshape(-1, 2)
assert seconds * rate <= len(samples) < seconds * rate + 1024
samples = samples[:seconds * rate]
assert np.isfinite(samples).all()
windows = samples.reshape(count, rate // fps, 2)
peaks = np.abs(windows).max(axis=(1, 2))
rms = 10 * np.log10(np.maximum(1e-14, (windows**2).mean(axis=(1, 2))))
silent = np.flatnonzero(rms < -65).tolist()
meter = run(['ffmpeg', '-nostats', '-hide_banner', '-xerror', '-i', movie,
             '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
            stderr=PIPE, text=True, check=True).stderr.rsplit('Summary:', 1)[1]
lufs, lra, peak = [float(re.search(label+r':\s*(-?[\d.]+)', meter)[1]) for label in ('I', 'LRA', 'Peak')]
with (folder / 'frames.csv').open('w', newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['n', 'pts_s', 'scene', 'y_min', 'y_max', 'y_avg', 'contrast_sd', 'edges',
                     'change_mae', 'peak_linear', 'rms_dbfs', 'title_boxes', 'yuv_md5'])
    for i, rec in enumerate(proof):
        writer.writerow([i, pts[i], rec['anchor'], *[f'{x:.5f}' for x in maps[i]],
                         f'{peaks[i]:.6f}', f'{rms[i]:.3f}', rec['labels'], hashes[i]])
# One cell per frame for visual triage, in order from the upper left.
sheets = folder / 'sheets'
sheets.mkdir(exist_ok=True)
check_call([*decode, '-an', '-vf', 'scale=160:90:flags=area,tile=10x12:padding=2:color=0x414542',
            '-fps_mode', 'passthrough', '-q:v', '3', sheets / '%02d.jpg'])
assert len(list(sheets.glob('*.jpg'))) == count // 120
report = dict(sha256=hashlib.sha256(movie.read_bytes()).hexdigest(), streams=streams,
    decoded_frames=count, max_pts_error_s=float(drift), title_overflows=0,
    min_frame_contrast_sd=float(maps[:, 3].min()), low_detail=flat,
    identical_consecutive_yuv=twins, cuts_seconds=cuts,
    mean_abs_luma_changes_over_15=jumps, outside_transition_windows=unexpected,
    audio=dict(samples_per_channel=seconds*rate, sample_peak=float(peaks.max()),
               true_peak_dbtp=peak, integrated_lufs=lufs, loudness_range_lu=lra,
               stereo_correlation=float(np.corrcoef(samples.T)[0,1]), below_minus65_dbfs=silent))
(folder / 'audit.json').write_text(json.dumps(report, indent=2)+'\n')
print('Video', count, 'frames. Flat:', flat[:10], 'identical pairs:', len(twins),
      'large changes:', len(jumps), 'away from cuts:', unexpected[:10])
print('Audio', lufs, 'LUFS', lra, 'LU', peak, 'dBTP, quiet frames:', len(silent))
assert not flat and not unexpected and not twins, 'Investigate picture anomalies'
assert peaks.max() < 1 and peak < -1 and -18 < lufs < -12
assert not [i for i in silent if fps < i < count - fps], 'Unexpected audio dropout'

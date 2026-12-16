"""No AI models needed: exercise real worker protocol and tqdm translation."""
import io
import importlib.util
import json
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
spec=importlib.util.spec_from_file_location('worker',Path(__file__).resolve().parents[1]/'src/ai/worker.py')
w=importlib.util.module_from_spec(spec);spec.loader.exec_module(w)
protocol=io.StringIO();raw=io.StringIO();relay=w.DemucsProgressStream(raw,protocol)
with patch.object(w.time,'monotonic',return_value=1):
    relay.write('\r 15%|##### | 46.8/315.9 [01:16<06:34, 1.47s/seconds]')
    relay.write('\r 30%|##### | 30M/100M [00:01<00:03, 1MB/s]')
    relay.write('\r100%|##### | 315.9/315.9 [07:16<00:00, 1.38s/seconds]')
    # A repeated progress frame may be processed again but must not be emitted twice.
events=[json.loads(line) for line in protocol.getvalue().splitlines()]
assert [e['percent'] for e in events]==[15,99],events
assert all(e['stage']=='separate' and e['state']=='running' for e in events)
assert '46.8 / 315.9' in events[0]['message'],events
print('Demucs progress translation OK')

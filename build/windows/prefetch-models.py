"""Download model weights only. No user audio is accessed."""
import argparse
import torch
from faster_whisper.utils import download_model
from demucs.pretrained import get_model

parser = argparse.ArgumentParser()
parser.add_argument('--mms', action='store_true')
args = parser.parse_args()
print('Downloading Whisper small...', flush=True)
download_model('small')
print('Downloading Demucs htdemucs...', flush=True)
get_model('htdemucs')
if args.mms:
    print('Downloading MMS forced alignment...', flush=True)
    from torchaudio.pipelines import MMS_FA
    MMS_FA.get_model()
print('Model cache ready.', flush=True)

"""Parse only local .dem files with a matching cached OpenDota ID."""
import argparse
from pathlib import Path
import subprocess
from collect import CACHE, BASE

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--node', default='node')
    args=parser.parse_args()
    for file in sorted(args.folder.glob('*.dem'), reverse=True):
        if not file.stem.isdecimal() or not (CACHE / (file.stem+'.json')).exists():
            continue
        if (BASE / 'replay' / (file.stem+'.json')).exists():
            continue
        subprocess.run([args.node, str(Path(__file__).with_name('replay.js')), str(file)], timeout=120)

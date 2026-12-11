"""Merge several MiSS adapters trained on the same base into one.

MiSS adds a low-rank term to every target projection:

    Y = base(X) + scale * S @ D.T       S[t,j] = sum(X[t,k] for k % rank == j)

Two adapters on the same base share everything except D, so their combined
effect is exact and lossless:

    S @ D1.T + S @ D2.T  ==  S @ (D1 + D2).T

A merged artifact is therefore what the model would compute if it could hold
both adapters at once — not an approximation. The engine takes one `adapter_id`
per request, so this is the only way to run two capabilities together without
the model choosing between them.

Two constraints the engine enforces, both learned the hard way:

  * The archive must be written by the hand-built writer in peft2lightning.py,
    not by torch.save. The engine reads tensors with its own C++ PTH reader,
    which needs that exact storage layout; a re-zipped torch.save registers as
    "adapter content digest mismatch" even when the bytes look right.
  * `content_version` must be recomputed over the *merged* tensors:
    sha256(jsoncpp-compact manifest without the field, then the BF16 bytes of
    every D in target order). Keeping either input's value fails the same check.

  python -I merge-adapters.py \
      --out models/neko-svg.pth --weights 0.6,0.4 \
      models/neko-adapter-g1m.pth models/svg-adapter-g1m.pth

The weights scale each input's D before summing, so 0.6/0.4 keeps 60% of the
first adapter's deviation from the base. With `--scale` the sum is then
multiplied again at inference, which is usually what you want to leave at 1.
"""

import argparse
import hashlib
import json
import os
import sys
import zipfile

import torch

# Sibling module: the converter owns both the digest rule and the PTH writer,
# and duplicating either here would drift from what the engine accepts.
_peft_work = os.environ.get(
    'RWKV_PEFT_WORK',
    os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'rwkv-peft-work'),
)
sys.path.insert(0, _peft_work)
try:
    from peft2lightning import jsoncpp_compact, write_adapter_pth  # noqa: E402
except ModuleNotFoundError as exc:
    raise SystemExit(
        f"peft2lightning.py not found in {_peft_work}; set RWKV_PEFT_WORK to the directory containing peft2lightning.py"
    ) from exc


def load(path: str):
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if n.endswith('/miss.json')]
        if not names:
            raise SystemExit(f"{path}: no miss.json")
        manifest = json.loads(z.read(names[0]))
    return manifest, torch.load(path, map_location='cpu', weights_only=False)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--weights', default='',
                    help='comma-separated weight per adapter (defaults to equal); '
                         'a nargs list would swallow the positional paths')
    ap.add_argument('--scale', type=float, default=1.0,
                    help='effective scale written into the manifest')
    ap.add_argument('adapters', nargs='+')
    args = ap.parse_args()

    if len(args.adapters) < 2:
        raise SystemExit("need at least two adapters to merge")

    loaded = [(p, *load(p)) for p in args.adapters]
    weights = ([float(w) for w in args.weights.split(',')] if args.weights
               else [1.0 / len(loaded)] * len(loaded))
    if len(weights) != len(loaded):
        raise SystemExit(f"{len(weights)} weights for {len(loaded)} adapters")

    first = loaded[0][1]
    for path, m, _ in loaded:
        if m['rank'] != first['rank']:
            raise SystemExit(f"{path}: rank {m['rank']} != {first['rank']}")
        if m['layout'] != first['layout']:
            raise SystemExit(f"{path}: layout {m['layout']} != {first['layout']}")
        if m['base_fingerprint'] != first['base_fingerprint']:
            raise SystemExit(f"{path}: trained on a different base")

    key_sets = [set(sd) for _, _, sd in loaded]
    if any(ks != key_sets[0] for ks in key_sets):
        union = set().union(*key_sets)
        gaps = {os.path.basename(p): sorted(union - ks)
                for (p, _, _), ks in zip(loaded, key_sets) if union - ks}
        # A one-sided delta is not a merge, it is a silent capability change.
        raise SystemExit(f"adapters cover different targets: {gaps}")

    merged = {}
    for key in sorted(key_sets[0]):
        total = None
        for (_, _, sd), w in zip(loaded, weights):
            piece = sd[key].float() * w
            total = piece if total is None else total + piece
        merged[key] = total.to(torch.bfloat16).contiguous()

    manifest = dict(first)
    manifest.pop('content_version', None)
    manifest['scale'] = args.scale

    digest = hashlib.sha256()
    digest.update(jsoncpp_compact(manifest).encode('utf-8'))
    for target in first['targets']:
        digest.update(merged[target['name']].contiguous().view(torch.int16).numpy().tobytes())
    manifest['content_version'] = digest.hexdigest()

    os.makedirs(os.path.dirname(os.path.abspath(args.out)) or '.', exist_ok=True)
    write_adapter_pth(args.out, merged, jsoncpp_compact(manifest))

    print(f"merged {len(loaded)} adapters -> {args.out}")
    print(f"  {len(merged)} tensors, rank {first['rank']}, "
          f"weights {weights}, scale {args.scale}")
    print(f"  content_version {manifest['content_version'][:16]}...")


if __name__ == '__main__':
    main()

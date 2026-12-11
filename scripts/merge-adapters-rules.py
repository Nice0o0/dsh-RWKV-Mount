"""Combine several MiSS adapters with different structural rules.

Linear summation of two D matrices is exact but useless when the adapters pull
in orthogonal directions (persona vs. output format): the model receives two
full-strength, mutually exclusive instructions. This script offers alternatives
that change *which* part of each adapter survives, rather than only by how much.

Rules, each motivated by a specific failure seen in the linear experiment:

  concat   Widen the bottleneck: put the two rank-16 bases side by side into one
           rank-32 D, so S is [T,32] and the model sees both subspaces as
           separate channels. This is the only rule that keeps both signals at
           full strength without adding them; it needs a rank-32 manifest and
           the engine's `modulo_rank_zero_pad` layout still applies.

  gated    Per-tensor scaling by relative magnitude. Where one adapter is much
           stronger on a target, it dominates that target instead of meeting the
           other at 50/50. Averages two directions weighted by |D| / (|D1|+|D2|).

  layers   Split by depth: early layers from one adapter, late layers from the
           other. Persona tends to live in the accumulated state across all
           layers, while format constraints bite hardest at the output layers;
           this tests whether the conflict is positional.

  targets  Split by projection: attention targets from one adapter, FFN from the
           other. Attention carries context routing, FFN carries token-level
           substitution, so this separates "what to talk about" from "which
           tokens to emit".

  project  Remove the component of D2 that lies inside D1's subspace before
           adding (Gram-Schmidt). Keeps both directions but forbids them from
           sharing a rank channel; each adapter keeps its own 16 dims of a
           rank-32 space.

  python -I merge-adapters-rules.py --rule concat \
      --out mix-concat.pth A.pth B.pth
"""

import argparse
import hashlib
import json
import os
import re
import sys
import zipfile

import torch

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


def load(path):
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if n.endswith('/miss.json')]
        if not names:
            raise SystemExit(f"{path}: no miss.json in archive")
        manifest = json.loads(z.read(names[0]))
    return manifest, torch.load(path, map_location='cpu', weights_only=False)


def rule_concat(sds, manifest):
    """Side-by-side rank widening: rank 16+16 -> 32, same S prefix sum."""
    out = {}
    for key in sds[0]:
        out[key] = torch.cat([sd[key].float() for sd in sds], dim=1)
    m = dict(manifest)
    m['rank'] = m['rank'] * len(sds)
    m['alpha'] = m['alpha'] * len(sds)   # keep alpha/rank = 1
    return out, m


def rule_gated(sds, manifest):
    """Per-tensor normalisation: the stronger adapter owns that projection."""
    out = {}
    for key in sds[0]:
        mags = [sd[key].float().norm() for sd in sds]
        total = sum(mags)
        if total == 0:
            out[key] = sds[0][key].float()
            continue
        out[key] = sum(sd[key].float() * (m / total) for sd, m in zip(sds, mags))
    return out, dict(manifest)


def rule_layers(sds, manifest):
    """First half of the depth from adapter 1, second half from adapter 2."""
    def layer(key):
        m = re.match(r'blocks\.(\d+)\.', key)
        return int(m.group(1)) if m else -1
    max_layer = max(layer(k) for k in sds[0])
    split = max_layer // 2
    out = {}
    for key in sds[0]:
        src = sds[0] if layer(key) <= split else sds[1]
        out[key] = src[key].float()
    return out, dict(manifest)


def rule_targets(sds, manifest):
    """Attention projections from adapter 1, FFN from adapter 2."""
    out = {}
    for key in sds[0]:
        src = sds[1] if '.ffn.' in key else sds[0]
        out[key] = src[key].float()
    return out, dict(manifest)


def rule_project(sds, manifest):
    """Concatenate after removing the component of the second inside the first.

    D1 stays untouched, D2 loses whatever lies in span(D1), so the widened rank
    carries two non-overlapping subspaces instead of two overlapping ones.
    """
    out = {}
    for key in sds[0]:
        a = sds[0][key].float()
        b = sds[1][key].float()
        # Project b's columns out of a's column space: b_perp = b - a (a^+ b)
        try:
            coef = torch.linalg.lstsq(a, b).solution      # [rank1, rank2]
            b_perp = b - a @ coef
        except RuntimeError:
            b_perp = b
        out[key] = torch.cat([a, b_perp], dim=1)
    m = dict(manifest)
    m['rank'] = m['rank'] * 2
    m['alpha'] = m['alpha'] * 2
    return out, m


RULES = {
    'concat': rule_concat,
    'gated': rule_gated,
    'layers': rule_layers,
    'targets': rule_targets,
    'project': rule_project,
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--rule', required=True, choices=sorted(RULES))
    ap.add_argument('--out', required=True)
    ap.add_argument('adapters', nargs='+')
    args = ap.parse_args()

    if len(args.adapters) < 2:
        raise SystemExit("need at least two adapters to merge")
    if args.rule in ('layers', 'targets', 'project') and len(args.adapters) != 2:
        raise SystemExit(f"--rule {args.rule} expects exactly 2 adapters, got {len(args.adapters)}")

    loaded = [(p, *load(p)) for p in args.adapters]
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
        raise SystemExit(f"adapters cover different targets: {gaps}")

    sds = [sd for _, _, sd in loaded]
    raw, manifest = RULES[args.rule](sds, first)

    merged = {k: v.to(torch.bfloat16).contiguous() for k, v in raw.items()}

    # The manifest's target shapes must match the new rank or the engine will
    # reject the archive when it validates each tensor against the declaration.
    targets = []
    for t in first['targets']:
        name = t['name']
        shape = list(merged[name].shape)
        targets.append({**t, 'shape': shape})

    manifest = dict(manifest)
    manifest.pop('content_version', None)
    manifest['targets'] = targets
    manifest['scale'] = 1.0

    digest = hashlib.sha256()
    digest.update(jsoncpp_compact(manifest).encode('utf-8'))
    for t in targets:
        digest.update(merged[t['name']].contiguous().view(torch.int16).numpy().tobytes())
    manifest['content_version'] = digest.hexdigest()

    os.makedirs(os.path.dirname(os.path.abspath(args.out)) or '.', exist_ok=True)
    write_adapter_pth(args.out, merged, jsoncpp_compact(manifest))
    print(f"{args.rule}: {len(merged)} tensors, rank {manifest['rank']}, -> {args.out}")
    print(f"  content_version {manifest['content_version'][:16]}...")


if __name__ == '__main__':
    main()

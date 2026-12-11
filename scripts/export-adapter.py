"""Export a training checkpoint into a slim inference adapter.

`rwkv_miss_tune` writes `checkpoint-N/training.pth` holding four tensors per
target — master, gradient, adam_m, adam_v — plus an initial state. The server
only needs the master weights, rounded once to BF16, with the MiSS manifest
appended. Shipping the training file works (the trainer's own `training.pth`
does parse), but it carries 75% dead weight: 210 MB versus 24 MB.

The manifest is copied verbatim from the checkpoint's own `archive/miss.json`,
so the base fingerprint and the content_version keep matching what the trainer
wrote.

  python -I export-adapter.py \
      --checkpoint training/neko-g1m-adapter/checkpoint-200 \
      --out models/neko-adapter-g1m.pth
"""

import argparse
import json
import os
import tempfile
import zipfile

import torch


def read_manifest(checkpoint_pth: str) -> bytes:
    """The MiSS manifest the trainer embedded, minus the training-only fields.

    `tensor_source: "master"` describes what the *checkpoint* holds: FP32 master
    weights. An inference package holds the same numbers already rounded to
    BF16, so the claim is false, and the server rejects the archive with
    "adapter tensor count mismatch" rather than a helpful message. A previously
    exported adapter carries no `tensor_source` field at all — that is the shape
    to reproduce.
    """
    with zipfile.ZipFile(checkpoint_pth) as src:
        # NoRA checkpoints carry `archive/nora.json` instead of `miss.json`;
        # both hold the same manifest keys, only `method` and `layout` differ.
        names = [n for n in src.namelist() if n.endswith(('/miss.json', '/nora.json'))]
        if not names:
            raise SystemExit(f"{checkpoint_pth}: no miss.json or nora.json in the archive")
        manifest = json.loads(src.read(names[0]))
    manifest.pop('tensor_source', None)
    return json.dumps(manifest, indent=2).encode('utf-8')


def slim_state(checkpoint_pth: str) -> dict:
    """Master weights only, BF16, with the `.master` suffix stripped."""
    obj = torch.load(checkpoint_pth, map_location='cpu', weights_only=False)
    state = obj.get('state_dict', obj)
    out = {}
    for key, value in state.items():
        if not torch.is_tensor(value):
            continue
        if not key.endswith('.master'):
            continue
        name = key[: -len('.master')]
        out[name] = value.to(torch.bfloat16).contiguous()
    if not out:
        raise SystemExit(f"{checkpoint_pth}: no .master tensors to export")
    return out


def write_pth(state: dict, manifest: bytes, out_path: str, manifest_name: str = "miss.json") -> None:
    """torch.save into `archive/`, then append the manifest beside it.

    torch names the archive root after the file's stem, so saving to
    `<tmp>/archive.pth` yields entries under `archive/` already. That is the
    layout the engine expects and the one peft2lightning.py produces; copying
    entries under a *different* root instead would break the storage offsets the
    pickle records.
    """
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'archive.pth')
        torch.save(state, raw)
        with zipfile.ZipFile(raw) as src, zipfile.ZipFile(out_path, 'w', zipfile.ZIP_STORED) as dst:
            for item in src.infolist():
                dst.writestr(item, src.read(item.filename))
            dst.writestr(f'archive/{manifest_name}', manifest)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--checkpoint', required=True, help='checkpoint-N directory or its training.pth')
    ap.add_argument('--out', required=True, help='destination adapter .pth')
    args = ap.parse_args()

    src = args.checkpoint
    if os.path.isdir(src):
        src = os.path.join(src, 'training.pth')
    if not os.path.exists(src):
        raise SystemExit(f"{src}: not found")

    manifest = read_manifest(src)
    state = slim_state(src)
    # The engine picks its reader from the manifest entry name and then checks
    # that name against the manifest's own `method`. NoRA packages must ship
    # nora.json.
    method = json.loads(manifest).get("method", "miss")
    write_pth(state, manifest, args.out, "nora.json" if method == "nora" else "miss.json")

    before = os.path.getsize(src)
    after = os.path.getsize(args.out)
    print(f"{len(state)} tensors  {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB  {args.out}")
    fp = json.loads(manifest).get('base_fingerprint', '')
    print(f"  base fingerprint: {fp[:16] if fp else '(none)'}")


if __name__ == '__main__':
    main()

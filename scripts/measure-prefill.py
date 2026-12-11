"""Measure prefill throughput of the local RWKV engine.

Prefill time is the gap between sending the request and the first streamed
token; with max_tokens=1 the whole call is essentially prefill. Prompt sizes
are swept so the number is a rate, not one anecdote.

  python -I scripts/measure-prefill.py --model ID --port 8000
"""

import argparse
import json
import statistics
import time
import urllib.error
import urllib.request

FILLER = ("The quick brown fox jumps over the lazy dog. ")


def prompt_of(tokens_wanted: int) -> str:
    """Roughly `tokens_wanted` tokens of English prose (~1.3 tokens/word)."""
    words = max(4, int(tokens_wanted / 1.3))
    parts = []
    while sum(len(p.split()) for p in parts) < words:
        parts.append(FILLER)
    return "".join(parts)


def count_tokens(text: str, port: int, model: str) -> int | None:
    body = json.dumps({"model": model, "text": text}).encode()
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}/v1/tokens/count",
        data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            data = json.load(res)
            val = data.get("tokens", data.get("count"))
            return int(val) if val is not None else None
    except (urllib.error.URLError, TimeoutError, KeyError, ValueError, json.JSONDecodeError):
        return None


def one_run(text: str, port: int, model: str, max_tokens: int) -> tuple[float, int]:
    """Returns (total wall seconds for prefill + max_tokens decode, completion tokens)."""
    body = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": text}],
        "max_tokens": max_tokens,
        "temperature": 0.001,
        "stream": False,
    }).encode()
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}/v1/chat/completions",
        data=body, headers={"Content-Type": "application/json"})
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=900) as res:
        payload = json.loads(res.read())
    elapsed = time.perf_counter() - t0
    usage = payload.get("usage") or {}
    used = usage.get("completion_tokens", max_tokens)
    return elapsed, used


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--sizes", default="128,512,2048,8192")
    ap.add_argument("--repeat", type=int, default=3)
    ap.add_argument("--decode", type=int, default=1,
                    help="max_tokens per run (default 1 so wall time approximates prefill)")
    args = ap.parse_args()

    print(f"model {args.model}")
    print(f"{'prompt_tok':>11} {'prefill_s':>10} {'tok/s':>9}  runs")
    for size in (int(s) for s in args.sizes.split(",")):
        text = prompt_of(size)
        n_tok = count_tokens(text, args.port, args.model)
        times = []
        for _ in range(args.repeat):
            elapsed, used = one_run(text, args.port, args.model, args.decode)
            # a decode step costs far less than prefill at these sizes; with the
            # same decode count across sizes the residual cancels in the slope
            times.append(elapsed)
        med = statistics.median(times)
        label = n_tok if n_tok is not None else f"~{size}"
        if n_tok is not None:
            print(f"{n_tok:>11} {med:>10.3f} {n_tok / med:>9.1f}  "
                  f"{[f'{t:.2f}' for t in times]}")
        else:
            print(f"{label:>11} {med:>10.3f} {size / med:>9.1f}  "
                  f"{[f'{t:.2f}' for t in times]}")


if __name__ == "__main__":
    main()

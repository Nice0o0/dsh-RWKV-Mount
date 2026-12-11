# Capability cards

English | [简体中文](cards.zh-CN.md) | [Back to README](../README.en.md)

The server returns ids and tensor shapes, with no semantics at all. "What is this state for" is something you write, and it is the only source of routing accuracy.

---

The server returns ids and tensor shapes, **with no semantics at all**. "What is this state for" is something you write, and it is the only source of routing accuracy.

```json
{
  "version": 1,
  "cards": [
    {
      "id": "svg-graphics",
      "name": "SVG graphics",
      "description": "Draw vector graphics and illustrations as SVG markup. Use it when the user asks to draw, sketch, or illustrate something.",
      "tags": ["svg", "draw", "画图"],
      "mount": { "adapterId": "svg", "adapterScale": 1 },
      "system": "You are a local-first assistant with read-only tools..."
    }
  ]
}
```

### Fields

| Field | Required | Meaning |
|---|---|---|
| `id` | ✅ | The value the model writes in its tool call; case-insensitive |
| `name` | | Short name for the router; defaults to `id` |
| `description` | ✅ | **The most important field**: phrase it as the user would ask |
| `tags` | | Disambiguation and topic-shift terms |
| `mount.stateId` | one of | A `state_id` from `/v1/state/upload` |
| `mount.adapterId` | one of | An `adapter_id` from `/v1/adapters` |
| `mount.adapterScale` | | Absolute effective scale; the manifest's value applies when omitted |
| `mount.adapterVersion` | | Pin a content version; newest applies when omitted |
| `system` | | Replaces DSH's system prompt while mounted — see below |
| `enabled` | | `false` withholds the card from the router |

### How to write a description

Same Chinese request, two descriptions:

```
❌ "Turn numbers into Markdown tables with a conclusion."
   → the model decides it must find a file first, calls list_files / search_files, routing fails

✅ "Format data as a Markdown table... This capability formats whatever
    data appears in the request; it does not look for files."
   → correctly selects data-tables
```

**Rule**: rule out the misunderstandings the model is likely to have. It picks tools by literal association, not by reasoning about what a capability is for.

### `system`: matching the trained bytes

A state/adapter learns a mapping from **a specific prefix to its answers**. If the system prompt at inference is not the byte sequence it was trained on, the capability stops working — the model is being shown a distribution it never saw.

Measured: an adapter trained with a one-line contract (1416 chars) and served under DSH's full coding instructions (1800+ chars) replied with unrelated content.

Two fixes:

1. **Train against the runtime system prompt** (preferred; the capability then keeps tool use)
2. **Write `system` in the card** (current approach; no retraining, but tool guidance is lost while mounted)

```json
{ "id": "svg", "description": "Draw vector graphics as SVG.", "mount": { "adapterId": "svg" }, "system": "<the exact System from training>" }
```

---

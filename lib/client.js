window.__ModuleLoader__.load({ id: "dsh-rwkv-mount", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  NAMESPACE: () => NAMESPACE,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/RwkvMountSettings.tsx
var import_react2 = require("react");

// src/client/fields.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
function Field(props) {
  const className = props.wide ? "rwkv-field rwkv-wide" : "rwkv-field";
  if (props.asGroup) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className, role: "group", "aria-label": props.label, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "rwkv-label", children: props.label }),
      props.children,
      props.hint ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "rwkv-hint", children: props.hint }) : null
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "rwkv-label", children: props.label }),
    props.children,
    props.hint ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "rwkv-hint", children: props.hint }) : null
  ] });
}
function TextInput(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "input",
    {
      className: "rwkv-input",
      type: props.type ?? "text",
      value: props.value ?? "",
      placeholder: props.placeholder,
      list: props.list,
      disabled: props.disabled,
      spellCheck: false,
      autoComplete: "off",
      onChange: (event) => props.onChange(event.target.value)
    }
  );
}
function NumberInput(props) {
  const [text, setText] = (0, import_react.useState)(props.value === void 0 ? "" : String(props.value));
  const [focused, setFocused] = (0, import_react.useState)(false);
  (0, import_react.useEffect)(() => {
    if (!focused) setText(props.value === void 0 ? "" : String(props.value));
  }, [props.value, focused]);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "input",
    {
      className: "rwkv-input",
      inputMode: props.integer ? "numeric" : "decimal",
      value: text,
      placeholder: props.placeholder,
      disabled: props.disabled,
      onFocus: () => setFocused(true),
      onBlur: () => {
        setFocused(false);
        setText(props.value === void 0 ? "" : String(props.value));
      },
      onChange: (event) => {
        const next = event.target.value;
        setText(next);
        if (next.trim() === "") {
          props.onChange(void 0);
          return;
        }
        const parsed = Number(next);
        if (!Number.isFinite(parsed)) return;
        if (props.integer && !Number.isInteger(parsed)) return;
        if (props.min !== void 0 && parsed < props.min) return;
        props.onChange(parsed);
      }
    }
  );
}
function SelectInput(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", { className: "rwkv-input rwkv-select", value: props.value, disabled: props.disabled, onChange: (event) => props.onChange(event.target.value), children: props.options.map(([value, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value, children: label }, value)) });
}
function Check(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "rwkv-check", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { type: "checkbox", checked: props.checked, disabled: props.disabled, onChange: (event) => props.onChange(event.target.checked) }),
    props.label
  ] });
}

// src/client/Segment.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function Segment(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "rwkv-segment", role: "group", children: props.options.map(([value, label]) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", "aria-pressed": props.value === value, disabled: props.disabled, onClick: () => props.onChange(value), children: label }, value)) });
}

// src/core/directives.ts
var DIRECTIVE_HELP = [
  { syntax: "@mount:<\u80FD\u529B id>", meaning: "\u8FD9\u6B21\u6D88\u606F\u6302\u8F7D\u6307\u5B9A\u80FD\u529B\u5361\uFF0C\u8DF3\u8FC7\u8DEF\u7531\u5224\u65AD" },
  { syntax: "@state:<state id>", meaning: "\u76F4\u63A5\u6302\u8F7D\u8FD9\u4E2A\u521D\u59CB state\uFF1B\u5199\u6210 @state: \u8868\u793A\u6E05\u7A7A" },
  { syntax: "@adapter:<adapter id>", meaning: "\u76F4\u63A5\u6302\u8F7D\u8FD9\u4E2A adapter\uFF1B\u5199\u6210 @adapter: \u8868\u793A\u6E05\u7A7A" },
  { syntax: "@scale:<\u6570\u5B57>", meaning: "\u8986\u76D6 adapter \u7684\u6709\u6548\u7F29\u653E" },
  { syntax: "@unmount", meaning: "\u8FD9\u6B21\u6D88\u606F\u4EC0\u4E48\u90FD\u4E0D\u6302\uFF0C\u8D70\u88F8\u57FA\u6A21" }
];

// src/client/url.ts
function isHttpUrl(value) {
  const trimmed = value.trim();
  if (trimmed === "" || /^https?:\/\/\//i.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "" && url.username === "" && url.password === "" && url.search === "" && url.hash === "";
  } catch {
    return false;
  }
}
function normalizeBaseURL(value) {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.startsWith("//") || /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

// src/client/RwkvMountSettings.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var DEFAULT_TOPIC_SHIFT_THRESHOLD = 0.05;
var BLANK_MODEL = { id: "", baseURL: "http://127.0.0.1:8000", model: "", contextWindow: 32768 };
var DEFAULTS = {
  models: [],
  catalogPath: "",
  routeEveryMessage: false,
  routeOnTopicShift: true,
  topicShiftThreshold: DEFAULT_TOPIC_SHIFT_THRESHOLD,
  refreshEveryMessages: 0,
  routerStateId: "",
  routerAdapterId: "",
  fixedStateId: "",
  fixedAdapterId: "",
  fixedAdapterScale: 1,
  thinking: "full",
  historyEmptyThink: true,
  maxSteps: 15,
  maxConsecutiveFailures: 2,
  protocolRetries: 2,
  decisionMaxTokens: 4096,
  answerMaxTokens: 4096,
  loopGuard: true,
  outputRepairs: true,
  guards: true,
  currentDate: true,
  editMode: "tolerant",
  historyMode: "auto-fold",
  recordTraces: true,
  traceDir: ""
};
function normalize(value) {
  const raw = typeof value === "object" && value !== null ? value : {};
  return {
    ...DEFAULTS,
    ...raw,
    models: (raw.models ?? []).map((model) => ({ ...model })),
    topicShiftThreshold: typeof raw.topicShiftThreshold === "number" ? raw.topicShiftThreshold : DEFAULTS.topicShiftThreshold
  };
}
function cleanModel(model) {
  const result = {};
  for (const [key, value] of Object.entries(model)) {
    if (value === "" || value === void 0) continue;
    result[key] = typeof value === "string" ? value.trim() : value;
  }
  return result;
}
function modelFailure(model, others) {
  if (!model.id.trim()) return "\u8BF7\u586B\u5199\u6A21\u578B ID";
  if (!/^[A-Za-z0-9][\w.-]*$/.test(model.id.trim())) return "\u6A21\u578B ID \u53EA\u80FD\u5305\u542B\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u70B9\u3001\u4E0B\u5212\u7EBF\u548C\u8FDE\u5B57\u7B26";
  if (others.some((other) => other.id === model.id.trim())) return `\u5DF2\u6709\u4E00\u4E2A\u6A21\u578B\u53EB ${model.id}`;
  if (!isHttpUrl(normalizeBaseURL(model.baseURL))) return "\u670D\u52A1\u5730\u5740\u9700\u8981\u662F IP:\u7AEF\u53E3 \u6216 http(s) \u5730\u5740";
  if (!model.model.trim()) return "\u8BF7\u586B\u5199\u4E0A\u6E38\u6A21\u578B ID";
  return void 0;
}
var CATALOG_ROUTE = "/api/rwkv-mount/catalog";
function CatalogStatus(props) {
  if (props.path.trim() === "") {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u672A\u914D\u7F6E\u80FD\u529B\u76EE\u5F55\u3002\u8BBE\u7F6E\u540E\uFF0C\u6BCF\u6761\u6D88\u606F\u4F1A\u5148\u7531\u57FA\u6A21\u5224\u65AD\u8BE5\u6302\u54EA\u4E2A\u80FD\u529B\uFF0C\u518D\u628A\u539F\u59CB prompt \u4EA4\u7ED9\u6302\u8F7D\u540E\u7684\u6A21\u578B\u3002 \u7559\u7A7A\u65F6\uFF0C\u82E5\u914D\u7F6E\u4E86\u4E0B\u65B9\u300C\u56FA\u5B9A\u6302\u8F7D\u300D\u6216\u4F7F\u7528\u5BF9\u8BDD\u6307\u4EE4\u4ECD\u4F1A\u751F\u6548\uFF1B\u5426\u5219\u8D70\u6A21\u578B\u515C\u5E95\u914D\u7F6E\u3002" });
  }
  const { summary, failure, busy } = props;
  const ready = summary?.cards.filter((card) => card.ready).length ?? 0;
  const total = summary?.cards.length ?? 0;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-catalog", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-catalog-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-hint", children: failure !== void 0 ? `\u65E0\u6CD5\u8BFB\u53D6\u80FD\u529B\u72B6\u6001\uFF1A${failure}` : summary === void 0 ? busy ? "\u6B63\u5728\u8BFB\u53D6\u2026" : "\u5C1A\u672A\u8BFB\u53D6" : `\u53EF\u6302\u8F7D ${ready} / ${total} \u4E2A\u80FD\u529B` }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-secondary", disabled: busy, onClick: props.onRefresh, children: busy ? "\u5237\u65B0\u4E2D\u2026" : "\u5237\u65B0\u72B6\u6001" })
    ] }),
    summary !== void 0 && summary.cards.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "rwkv-rows", children: summary.cards.map((card) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { className: "rwkv-row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: card.ready ? "rwkv-badge rwkv-badge-ok" : "rwkv-badge rwkv-badge-bad", children: card.ready ? "\u53EF\u7528" : "\u4E0D\u53EF\u7528" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-row-id", children: card.id }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-row-name", children: card.name }),
      card.reason !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-hint", children: card.reason }) : null
    ] }, card.id)) }) : null,
    summary !== void 0 && (summary.stateIds?.length ?? 0) + (summary.adapterIds?.length ?? 0) > 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "rwkv-hint", children: [
      "\u670D\u52A1\u5668\u4E0A\u53EF\u76F4\u63A5\u7528\u6307\u4EE4\u6307\u5B9A\u7684 id\uFF1A",
      (summary.stateIds ?? []).length > 0 ? ` state ${summary.stateIds.join("\u3001")}` : "",
      (summary.adapterIds ?? []).length > 0 ? ` adapter ${summary.adapterIds.join("\u3001")}` : ""
    ] }) : null
  ] });
}
function ModelEditor(props) {
  const [draft, setDraft] = (0, import_react2.useState)({ ...props.initial });
  const [busy, setBusy] = (0, import_react2.useState)(false);
  const [failure, setFailure] = (0, import_react2.useState)(void 0);
  const mountedRef = (0, import_react2.useRef)(true);
  (0, import_react2.useEffect)(() => () => {
    mountedRef.current = false;
  }, []);
  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFailure(void 0);
  };
  const disabled = props.disabled || busy;
  const invalid = modelFailure(draft, props.others);
  const save = async () => {
    setBusy(true);
    try {
      const ok = await props.onSave(cleanModel({ ...draft, baseURL: normalizeBaseURL(draft.baseURL) }));
      if (mountedRef.current && !ok) {
        setFailure("DSH \u6CA1\u6709\u63A5\u53D7\u8FD9\u4EFD\u914D\u7F6E\uFF08\u6821\u9A8C\u5931\u8D25\uFF0C\u6216\u914D\u7F6E\u5DF2\u5728\u522B\u5904\u4FEE\u6539\uFF09\uFF0C\u8349\u7A3F\u5DF2\u4FDD\u7559");
      }
    } catch (error) {
      if (mountedRef.current) setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-editor", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-editor-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-editor-title", children: draft.name || draft.id || (props.isNew ? "\u65B0\u6A21\u578B" : "\u6A21\u578B") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "rwkv-editor-sub", children: [
        "rwkv-mount/",
        draft.id || "\u2026"
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u6A21\u578B ID", hint: "DSH \u91CC\u9009\u62E9\u6A21\u578B\u65F6\u663E\u793A\u7684\u540D\u5B57", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.id, disabled, placeholder: "rwkv-2.9b", onChange: (value) => set("id", value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u663E\u793A\u540D", hint: "\u7559\u7A7A\u5219\u540C\u6A21\u578B ID", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.name, disabled, placeholder: "\u9ED8\u8BA4\u540C\u6A21\u578B ID", onChange: (value) => set("name", value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u670D\u52A1\u5730\u5740", hint: "RWKV-Infer4CUDA\uFF08\u6216 rwkv_lightning_cuda\uFF09\u7684\u5730\u5740\uFF0C\u586B\u5230\u7AEF\u53E3", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.baseURL, disabled, placeholder: "127.0.0.1:8000", onChange: (value) => set("baseURL", value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u4E0A\u6E38\u6A21\u578B ID", hint: "/v1/models \u91CC\u7684 id", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.model, disabled, placeholder: "rwkv7-g1m-2.9b-\u2026", onChange: (value) => set("model", value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u670D\u52A1\u5BC6\u7801", hint: "\u670D\u52A1\u7AEF --password \u7684\u503C\uFF1B\u6CA1\u8BBE\u5C31\u7559\u7A7A", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.apiKey, disabled, type: "password", onChange: (value) => set("apiKey", value === "" ? void 0 : value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u4E0A\u4E0B\u6587\u7A97\u53E3", hint: "\u544A\u8BC9 DSH \u7684\u7A97\u53E3\u5927\u5C0F", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: draft.contextWindow, disabled, integer: true, min: 1, placeholder: "32768", onChange: (value) => set("contextWindow", value) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u6709 catalogPath \u65F6\uFF0C\u4E0B\u9762\u4E24\u9879\u88AB\u80FD\u529B\u5361\u53D6\u4EE3\uFF1B\u7559\u7A7A\u5219\u59CB\u7EC8\u7528\u5B83\u4EEC\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u515C\u5E95 state ID", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.stateId, disabled, onChange: (value) => set("stateId", value === "" ? void 0 : value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u515C\u5E95 adapter ID", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: draft.adapterId, disabled, onChange: (value) => set("adapterId", value === "" ? void 0 : value) }) })
    ] }),
    failure !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-error", children: failure }) : null,
    invalid !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: invalid }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-editor-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-secondary", disabled: busy, onClick: props.onCancel, children: "\u53D6\u6D88" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-primary", disabled: disabled || invalid !== void 0, onClick: () => void save(), children: busy ? "\u4FDD\u5B58\u4E2D\u2026" : "\u4FDD\u5B58" })
    ] })
  ] });
}
function ModelCard(props) {
  const [open, setOpen] = (0, import_react2.useState)(false);
  const [removing, setRemoving] = (0, import_react2.useState)(false);
  const model = props.model;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { className: "rwkv-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-card-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-card-title", children: model.name || model.id || "(\u672A\u547D\u540D)" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-card-meta", children: model.baseURL }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-card-meta", children: model.model || "(\u672A\u586B\u4E0A\u6E38\u6A21\u578B)" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "button",
        {
          type: "button",
          className: "rwkv-btn rwkv-secondary",
          onClick: () => {
            setOpen((value) => {
              if (value) setRemoving(false);
              return !value;
            });
          },
          children: open ? "\u6536\u8D77" : "\u7F16\u8F91"
        }
      )
    ] }),
    open ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        ModelEditor,
        {
          initial: model,
          others: props.others,
          disabled: props.disabled,
          isNew: false,
          onCancel: () => {
            setOpen(false);
            setRemoving(false);
          },
          onSave: async (next) => {
            const ok = await props.onSave(next);
            if (ok) {
              setOpen(false);
              setRemoving(false);
            }
            return ok;
          }
        }
      ),
      removing ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-editor-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "rwkv-hint", children: [
          "\u5220\u9664 ",
          model.id,
          "\uFF1F"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-secondary", onClick: () => setRemoving(false), children: "\u53D6\u6D88" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-danger", disabled: props.disabled, onClick: props.onRemove, children: "\u5220\u9664" })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "rwkv-editor-actions", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-danger", disabled: props.disabled, onClick: () => setRemoving(true), children: "\u5220\u9664\u6B64\u6A21\u578B" }) })
    ] }) : null
  ] });
}
function RwkvMountSettings(props) {
  const subscribe = (0, import_react2.useCallback)((listener) => props.form.subscribe(listener), [props.form]);
  const getSnapshot = (0, import_react2.useCallback)(() => props.form.getSnapshot(), [props.form]);
  const snapshot = (0, import_react2.useSyncExternalStore)(subscribe, getSnapshot);
  const config = normalize(snapshot.value);
  const [error, setError] = (0, import_react2.useState)(void 0);
  const [adding, setAdding] = (0, import_react2.useState)(void 0);
  const [catalogSummary, setCatalogSummary] = (0, import_react2.useState)(void 0);
  const [catalogFailure, setCatalogFailure] = (0, import_react2.useState)(void 0);
  const [catalogBusy, setCatalogBusy] = (0, import_react2.useState)(false);
  const [refreshTick, setRefreshTick] = (0, import_react2.useState)(0);
  const modelsKey = (0, import_react2.useMemo)(
    () => JSON.stringify(config.models.map((m) => [m.id, m.baseURL, m.apiKey ?? ""])),
    [config.models]
  );
  (0, import_react2.useEffect)(() => {
    const controller = new AbortController();
    let active = true;
    const run = async () => {
      setCatalogBusy(true);
      try {
        const response = await fetch(CATALOG_ROUTE, {
          headers: { accept: "application/json" },
          signal: controller.signal
        });
        let body;
        try {
          body = await response.json();
        } catch {
        }
        if (!active) return;
        if (!response.ok || body === void 0) {
          setCatalogFailure(body?.error ?? `HTTP ${response.status}`);
          setCatalogSummary(void 0);
        } else if (body.error !== void 0) {
          setCatalogFailure(body.error);
          setCatalogSummary(body);
        } else {
          setCatalogSummary(body);
          setCatalogFailure(void 0);
        }
      } catch (cause) {
        if (!active || controller.signal.aborted) return;
        setCatalogFailure(cause instanceof Error ? cause.message : String(cause));
        setCatalogSummary(void 0);
      } finally {
        if (active) setCatalogBusy(false);
      }
    };
    void run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [config.catalogPath, modelsKey, refreshTick]);
  const write = (0, import_react2.useCallback)(async (field, value) => {
    setError(void 0);
    const attemptedRevision = props.form.getSnapshot().revision;
    const accepted = value === void 0 || value === "" ? await props.form.unset(field) : await props.form.set(field, value);
    if (accepted) return true;
    const reason = await props.explain(field, value, attemptedRevision);
    setError(`\u4FDD\u5B58 ${String(field)} \u88AB\u62D2\u7EDD${reason === "" ? "" : `\uFF1A${reason}`}`);
    return false;
  }, [props.form, props.explain]);
  if (snapshot.status === "loading") return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "rwkv-section", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u6B63\u5728\u8BFB\u53D6\u914D\u7F6E\u2026" }) });
  if (snapshot.status === "unavailable") {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "rwkv-section", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u8FD9\u4E2A\u914D\u7F6E\u4E0D\u53EF\u7528\uFF1A\u63D2\u4EF6\u6CA1\u6709\u5728\u5F53\u524D profile \u4E2D\u6CE8\u518C\u3002" }) });
  }
  const disabled = !snapshot.writable;
  const routeSummary = config.routeEveryMessage ? "\u6BCF\u6761\u6D88\u606F\u90FD\u91CD\u65B0\u5224\u65AD" : config.routeOnTopicShift ? `\u6CBF\u7528\u6302\u8F7D\uFF0C\u6362\u8BDD\u9898\u65F6\u91CD\u65B0\u5224\u65AD\uFF08\u9608\u503C ${config.topicShiftThreshold}\uFF09` : "\u6CBF\u7528\u6302\u8F7D\uFF0C\u53EA\u5728\u660E\u786E\u8981\u6C42\u5207\u6362\u65F6\u91CD\u65B0\u5224\u65AD";
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "rwkv-section", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h2", { className: "rwkv-title", children: "RWKV Mount" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "rwkv-intro", children: [
      "\u6BCF\u6761\u6D88\u606F\u5148\u7528",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: "\u88F8\u57FA\u6A21" }),
      "\u5224\u65AD\u8BE5\u6302\u54EA\u4E2A state/adapter\uFF0C\u6302\u597D\u4E4B\u540E\u518D\u628A",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: "\u539F\u59CB prompt" }),
      "\u4EA4\u7ED9\u6302\u8F7D\u540E\u7684\u6A21\u578B\u6267\u884C\u3002"
    ] }),
    error !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-error", children: error }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u63A8\u7406\u670D\u52A1" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "rwkv-cards", children: config.models.map((model, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      ModelCard,
      {
        model,
        others: config.models.filter((_, at) => at !== index),
        disabled,
        onSave: (next) => write("models", config.models.map((item, at) => at === index ? next : item)),
        onRemove: () => void write("models", config.models.filter((_, at) => at !== index))
      },
      model.id || String(index)
    )) }),
    adding !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "rwkv-card", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      ModelEditor,
      {
        initial: adding,
        others: config.models,
        disabled,
        isNew: true,
        onCancel: () => setAdding(void 0),
        onSave: async (next) => {
          const ok = await write("models", [...config.models, next]);
          if (ok) setAdding(void 0);
          return ok;
        }
      }
    ) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "rwkv-btn rwkv-primary", disabled, onClick: () => setAdding({ ...BLANK_MODEL }), children: "\u6DFB\u52A0\u6A21\u578B" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u80FD\u529B\u76EE\u5F55" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "catalogPath", wide: true, hint: "\u80FD\u529B\u5361\u7247 JSON \u7684\u7EDD\u5BF9\u8DEF\u5F84\u3002\u7559\u7A7A\u5219\u4E0D\u505A\u8DEF\u7531\u3002", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.catalogPath, disabled, onChange: (value) => void write("catalogPath", value), placeholder: "/path/to/capabilities.json" }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      CatalogStatus,
      {
        path: config.catalogPath,
        summary: catalogSummary,
        failure: catalogFailure,
        busy: catalogBusy,
        onRefresh: () => setRefreshTick((tick) => tick + 1)
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u56FA\u5B9A\u6302\u8F7D" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "rwkv-hint", children: [
      "\u586B\u4E86\u5C31\u8BA9\u6BCF\u6761\u6D88\u606F\u90FD\u6302\u5B83\uFF0C\u5B8C\u5168\u8DF3\u8FC7\u8DEF\u7531\u5224\u65AD\u2014\u2014\u76F8\u5F53\u4E8E\u300C\u5C31\u7528\u8FD9\u4E2A\uFF0C\u522B\u731C\u4E86\u300D\u3002 \u7559\u7A7A\u5219\u6309\u80FD\u529B\u76EE\u5F55\u8DEF\u7531\u3002\u5BF9\u8BDD\u91CC\u7684 ",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { children: "@state:" }),
      " / ",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { children: "@adapter:" }),
      " \u6307\u4EE4\u53EF\u4EE5\u4E34\u65F6\u8986\u76D6\u8FD9\u91CC\u3002"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Field, { label: "\u56FA\u5B9A state ID", hint: "\u7559\u7A7A = \u4E0D\u56FA\u5B9A\uFF1B\u8F93\u5165\u6846\u4F1A\u5217\u51FA\u670D\u52A1\u5668\u4E0A\u5DF2\u6709\u7684", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.fixedStateId, disabled, list: "rwkv-mount-states", onChange: (value) => void write("fixedStateId", value), placeholder: "\u9009\u62E9\u6216\u586B\u5199" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("datalist", { id: "rwkv-mount-states", children: (catalogSummary?.stateIds ?? []).map((id) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: id }, id)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Field, { label: "\u56FA\u5B9A adapter ID", hint: "\u7559\u7A7A = \u4E0D\u56FA\u5B9A\uFF1B\u8F93\u5165\u6846\u4F1A\u5217\u51FA\u670D\u52A1\u5668\u4E0A\u5DF2\u6709\u7684", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.fixedAdapterId, disabled, list: "rwkv-mount-adapters", onChange: (value) => void write("fixedAdapterId", value), placeholder: "\u9009\u62E9\u6216\u586B\u5199" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("datalist", { id: "rwkv-mount-adapters", children: (catalogSummary?.adapterIds ?? []).map((id) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: id }, id)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "adapter \u7F29\u653E", hint: "\u53EA\u5728\u586B\u4E86 adapter \u65F6\u751F\u6548", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.fixedAdapterScale, disabled, min: 0, onChange: (value) => void write("fixedAdapterScale", value ?? 1) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u5728\u5BF9\u8BDD\u91CC\u76F4\u63A5\u6307\u5B9A" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u9ED8\u8BA4\u7531\u57FA\u6A21\u81EA\u5DF1\u5224\u65AD\u8BE5\u6302\u4EC0\u4E48\u3002\u60F3\u7ED5\u8FC7\u5B83\u3001\u76F4\u63A5\u70B9\u540D\u65F6\uFF0C\u5728\u6D88\u606F\u5F00\u5934\u5199\u6307\u4EE4\uFF08\u53EA\u5BF9\u8FD9\u6761\u6D88\u606F\u751F\u6548\uFF0C\u4E4B\u540E\u4ECD\u6309\u539F\u6302\u8F7D\uFF09\uFF1A" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "rwkv-rows", children: DIRECTIVE_HELP.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { className: "rwkv-row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { className: "rwkv-row-id", children: entry.syntax }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "rwkv-row-name", children: entry.meaning })
    ] }, entry.syntax)) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u6302\u8F7D\u65F6\u673A" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "rwkv-hint", children: [
      "\u5F53\u524D\uFF1A",
      routeSummary,
      "\u3002\u4E00\u6B21\u8DEF\u7531 = \u4E00\u6B21\u989D\u5916\u751F\u6210\uFF1B\u6362\u6302\u8F7D\u4F1A\u8BA9\u670D\u52A1\u7AEF\u524D\u7F00\u7F13\u5B58\u5931\u6548\u3002"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.routeEveryMessage, disabled, label: "\u6BCF\u6761\u6D88\u606F\u90FD\u91CD\u65B0\u5224\u65AD", onChange: (value) => void write("routeEveryMessage", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.routeOnTopicShift, disabled, label: "\u68C0\u6D4B\u5230\u6362\u8BDD\u9898\u65F6\u91CD\u65B0\u5224\u65AD", onChange: (value) => void write("routeOnTopicShift", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u6362\u8BDD\u9898\u9608\u503C", hint: "\u76F8\u4F3C\u5EA6\u4F4E\u4E8E\u6B64\u503C\u7B97\u6362\u8BDD\u9898\uFF1B\u8D8A\u5927\u8D8A\u5BB9\u6613\u91CD\u65B0\u5224\u65AD", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.topicShiftThreshold, disabled, min: 0, onChange: (value) => void write("topicShiftThreshold", value ?? DEFAULT_TOPIC_SHIFT_THRESHOLD) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u6BCF N \u6761\u6D88\u606F\u91CD\u65B0\u5224\u65AD", hint: "0 \u8868\u793A\u4E0D\u6309\u6761\u6570\u5237\u65B0", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.refreshEveryMessages, disabled, integer: true, min: 0, onChange: (value) => void write("refreshEveryMessages", value ?? 0) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u8DEF\u7531\u9636\u6BB5\u7528\u7684\u6302\u8F7D" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "rwkv-hint", children: "\u7559\u7A7A\u8868\u793A\u8DEF\u7531\u8DD1\u5728\u88F8\u57FA\u6A21\u4E0A\u3002\u57FA\u6A21\u683C\u5F0F\u4E0D\u7A33\u65F6\u53EF\u6302\u4E00\u4E2A agent state \u7A33\u5B9A\u8DEF\u7531\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u8DEF\u7531 state ID", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.routerStateId, disabled, onChange: (value) => void write("routerStateId", value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u8DEF\u7531 adapter ID", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.routerAdapterId, disabled, onChange: (value) => void write("routerAdapterId", value) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u6267\u884C\u9636\u6BB5" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { asGroup: true, label: "\u601D\u8003\u6A21\u5F0F", hint: "full \u8BA9 prompt \u4EE5 Assistant: <think \u7ED3\u5C3E", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      Segment,
      {
        value: config.thinking,
        disabled,
        options: [["full", "\u5F00\uFF08\u5B8C\u6574\u601D\u8003\uFF09"], ["off", "\u5173"]],
        onChange: (value) => void write("thinking", value)
      }
    ) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.historyEmptyThink, disabled, label: "\u5386\u53F2\u6B65\u9AA4\u4E0D\u5E26\u601D\u8003\uFF08\u7A7A <think></think>\uFF09", onChange: (value) => void write("historyEmptyThink", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u6BCF\u8F6E\u6700\u591A\u6B65\u6570", hint: "\u8D85\u8FC7\u540E\u64A4\u6389\u5DE5\u5177\u5F3A\u5236\u6536\u5C3E", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.maxSteps, disabled, integer: true, min: 1, onChange: (value) => void write("maxSteps", value ?? DEFAULTS.maxSteps) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u8FDE\u7EED\u5931\u8D25\u5C01\u7981", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.maxConsecutiveFailures, disabled, integer: true, min: 0, onChange: (value) => void write("maxConsecutiveFailures", value ?? DEFAULTS.maxConsecutiveFailures) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u683C\u5F0F\u91CD\u95EE\u6B21\u6570", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.protocolRetries, disabled, integer: true, min: 0, onChange: (value) => void write("protocolRetries", value ?? DEFAULTS.protocolRetries) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u51B3\u5B9A\u9636\u6BB5 token \u4E0A\u9650", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.decisionMaxTokens, disabled, integer: true, min: 1, onChange: (value) => void write("decisionMaxTokens", value ?? DEFAULTS.decisionMaxTokens) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u4F5C\u7B54\u9636\u6BB5 token \u4E0A\u9650", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NumberInput, { value: config.answerMaxTokens, disabled, integer: true, min: 1, onChange: (value) => void write("answerMaxTokens", value ?? DEFAULTS.answerMaxTokens) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "rwkv-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u7F16\u8F91\u6A21\u5F0F", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        SelectInput,
        {
          value: config.editMode,
          options: [["tolerant", "tolerant\uFF08\u5BB9\u9519\u5339\u914D\uFF09"], ["line-edit", "line-edit\uFF08\u8BED\u4E49\u951A\u70B9\uFF09"], ["literal", "literal\uFF08\u7CBE\u786E\u5339\u914D\uFF09"]],
          onChange: (value) => void write("editMode", value === "" ? DEFAULTS.editMode : value),
          disabled
        }
      ) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "\u4E0A\u4E0B\u6587\u7BA1\u7406", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        SelectInput,
        {
          value: config.historyMode,
          options: [["auto-fold", "auto-fold\uFF08\u9ED8\u8BA4\uFF09"], ["full", "full\uFF08\u4E0D\u6298\u53E0\uFF09"], ["worklist", "worklist\uFF08\u5DE5\u5355\uFF09"], ["relay", "relay\uFF08\u63A5\u529B\u5361\uFF09"]],
          onChange: (value) => void write("historyMode", value === "" ? DEFAULTS.historyMode : value),
          disabled
        }
      ) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "rwkv-subtitle", children: "\u515C\u5E95\u4E0E\u6392\u67E5" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.loopGuard, disabled, label: "\u590D\u8BFB\u622A\u65AD", onChange: (value) => void write("loopGuard", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.outputRepairs, disabled, label: "\u4FEE\u6B63\u6A21\u578B\u8F93\u51FA\uFF08\u89E3\u6790\u5BB9\u9519\u3001\u5DE5\u5177\u540D/\u53C2\u6570\u7EA0\u6B63\uFF09", onChange: (value) => void write("outputRepairs", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.guards, disabled, label: "\u63D2\u4EF6\u515C\u5E95\uFF08\u683C\u5F0F\u91CD\u95EE\u3001\u91CD\u590D\u62E6\u622A\u3001\u5F3A\u5236\u6536\u5C3E\uFF09", onChange: (value) => void write("guards", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Check, { checked: config.recordTraces, disabled, label: "\u8BB0\u5F55\u8FD0\u884C\u8F68\u8FF9\uFF08\u5BF9\u8BDD\u89C6\u56FE\u7684 RWKV \u6807\u7B7E\u9875\uFF09", onChange: (value) => void write("recordTraces", value) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Field, { label: "trace \u76EE\u5F55", hint: "\u7559\u7A7A\u5219\u5199\u5728 DSH \u4F1A\u8BDD\u76EE\u5F55\u65C1\u8FB9", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TextInput, { value: config.traceDir, disabled, onChange: (value) => void write("traceDir", value) }) })
  ] });
}

// src/client/RwkvMountTraceView.tsx
var import_react3 = require("react");

// src/client/trace-rows.ts
function isDiagnosticStep(record) {
  return record.stage === "step" && (record.decision === "catalog-error" || record.decision === "no-catalog" || record.decision === "internal-request");
}
function isReportableDiagnostic(record) {
  return record.stage === "step" && record.decision === "catalog-error" && (record.error ?? "") !== "";
}
function purposeKey(record) {
  return record.purpose === void 0 || record.purpose === "" || record.purpose === "chat" || record.purpose === "agent" ? "" : record.purpose;
}
function mergeRepairs(stepRepairs, genRepairs) {
  if (stepRepairs === void 0 && genRepairs === void 0) return void 0;
  const merged = [.../* @__PURE__ */ new Set([...genRepairs ?? [], ...stepRepairs ?? []])];
  return merged;
}
function rowsOf(records) {
  const rows = [];
  let request = 0;
  const pendingByPurpose = /* @__PURE__ */ new Map();
  const closeRow = (record, pending) => {
    if (pending === void 0) return record;
    const repairs = mergeRepairs(record.repairs, pending.repairs);
    return {
      ...record,
      ...pending.output === void 0 ? {} : { output: pending.output },
      ...pending.prompt === void 0 ? {} : { prompt: pending.prompt },
      ...pending.finish === void 0 ? {} : { finish: pending.finish },
      ...pending.action === void 0 ? {} : { action: pending.action },
      ...pending.outcome === void 0 ? {} : { outcome: pending.outcome },
      ...repairs === void 0 ? {} : { repairs },
      ...pending.stop === void 0 ? {} : { stop: pending.stop }
    };
  };
  for (const record of records) {
    const key = purposeKey(record);
    if (isReportableDiagnostic(record)) {
      rows.push({
        kind: key === "" ? "answer" : "internal",
        record,
        request,
        tokens: 0
      });
      pendingByPurpose.delete(key);
      request++;
      continue;
    }
    if (record.stage === "step" && !isDiagnosticStep(record)) {
      const kind = key === "" ? "answer" : "internal";
      const pending = pendingByPurpose.get(key);
      rows.push({ kind, record: closeRow(record, pending), request, tokens: record.totalTokens ?? 0 });
      pendingByPurpose.delete(key);
      request++;
      continue;
    }
    if (isDiagnosticStep(record)) {
      continue;
    }
    if (record.stage === "route") {
      rows.push({ kind: "route", record, request, tokens: 0 });
      continue;
    }
    if (record.stage === "mount") {
      rows.push({ kind: "mount", record, request, tokens: 0 });
      continue;
    }
    if (record.output !== void 0 || record.prompt !== void 0) {
      pendingByPurpose.set(key, record);
    }
  }
  return rows;
}

// src/client/RwkvMountTraceView.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var TRACES_ROUTE = "/api/rwkv-mount/traces";
var POLL_MS = 2e3;
var KIND_TAG = {
  route: "\u8DEF\u7531",
  mount: "\u6302\u8F7D",
  answer: "\u4F5C\u7B54",
  internal: "\u5185\u90E8"
};
var TRIGGER_LABEL = {
  first: "\u9996\u6761\u6D88\u606F",
  cleared: "\u5DF2\u6E05\u7A7A\u6302\u8F7D",
  directive: "\u7528\u6237\u6307\u5B9A",
  explicit: "\u660E\u786E\u8981\u6C42\u5207\u6362",
  "topic-shift": "\u6362\u8BDD\u9898",
  "mount-unavailable": "\u6302\u8F7D\u5931\u6548",
  filler: "\u7EAF\u5E94\u7B54\uFF0C\u8DF3\u8FC7",
  retry: "\u91CD\u8BD5",
  keep: "\u6CBF\u7528\u4E0A\u6B21"
};
function mountOf(record) {
  return typeof record.mount === "object" && record.mount !== null ? record.mount : {};
}
function afterThink(output) {
  const text = output.trimStart();
  if (!text.startsWith("<think")) return text;
  const end = text.indexOf("</think>");
  return end < 0 ? "" : text.slice(end + "</think>".length).trim();
}
function thinkOf(output) {
  const text = output.trimStart();
  if (!text.startsWith("<think")) return "";
  const openEnd = text.indexOf(">");
  if (openEnd < 0) return "";
  const end = text.indexOf("</think>", openEnd + 1);
  return text.slice(openEnd + 1, end < 0 ? void 0 : end).trim();
}
function toneOf(row) {
  if (row.kind === "internal") return "neutral";
  if (row.kind === "mount") {
    const mount = mountOf(row.record);
    const active = mount.cardId !== void 0 && mount.cardId !== "" || mount.stateId !== void 0 || mount.adapterId !== void 0;
    return active ? "clean" : "neutral";
  }
  if (row.kind === "route") {
    if (row.record.outcome === "run") return "clean";
    if (row.record.outcome === "final") return "neutral";
    return "error";
  }
  const decision = row.record.decision ?? "";
  if (decision === "catalog-error" || row.record.error !== void 0) return "error";
  const repaired = (row.record.repairs ?? []).length > 0 || (row.record.attempts ?? 1) > 1;
  if (repaired) return "touched";
  if (decision.startsWith("tool ") || decision === "final model" || decision === "final exit" || decision === "final bare") {
    return "clean";
  }
  return "touched";
}
function previewOf(row) {
  const record = row.record;
  if (row.kind === "mount") {
    const mount = mountOf(record);
    const parts = [];
    if (mount.cardId !== void 0 && mount.cardId !== "") parts.push(mount.cardId);
    if (mount.stateId !== void 0) {
      parts.push(`state ${mount.stateId.length > 12 ? `${mount.stateId.slice(0, 12)}\u2026` : mount.stateId}`);
    }
    if (mount.adapterId !== void 0) parts.push(`adapter ${mount.adapterId}${mount.adapterScale === void 0 ? "" : `@${mount.adapterScale}`}`);
    if (mount.trigger !== void 0) parts.push(TRIGGER_LABEL[mount.trigger] ?? mount.trigger);
    return parts.length === 0 ? "\u672A\u6302\u8F7D\uFF0C\u8D70\u88F8\u57FA\u6A21" : parts.join(" \xB7 ");
  }
  if (row.kind === "internal") {
    const output = (record.output ?? "").replace(/\s+/g, " ").trim();
    return output === "" ? `(${record.purpose ?? "\u5185\u90E8\u8BF7\u6C42"})` : output.slice(0, 200);
  }
  const action = afterThink(record.output ?? "");
  const call = /<tool_calls?>\s*([\s\S]*)/.exec(action);
  if (call !== null) {
    let payload = call[1].replace(/<\/tool_calls?>\s*$/, "").trim();
    try {
      const parsed = JSON.parse(payload);
      payload = JSON.stringify(parsed.arguments ?? parsed);
    } catch {
    }
    return payload.replace(/\s+/g, " ").slice(0, 220);
  }
  const text = action || thinkOf(record.output ?? "");
  return text.replace(/\s+/g, " ").slice(0, 220) || "\uFF08\u7A7A\u8F93\u51FA\uFF09";
}
function timeOf(at) {
  if (at === void 0) return "";
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("zh-CN", { hour12: false });
}
function TokenBar(props) {
  const segments = (0, import_react3.useMemo)(() => {
    const closing = props.rows.filter((row) => row.kind === "answer" || row.kind === "internal");
    const weights = closing.map((row) => Math.max(row.tokens, 1));
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    return closing.map((row, index) => ({ row, percent: weights[index] / total * 100 }));
  }, [props.rows]);
  const totalTokens = props.rows.reduce((sum, row) => sum + row.tokens, 0);
  if (segments.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-axes", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-axis-row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-axis-label", children: "\u8BF7\u6C42" }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-bar", children: segments.map(({ row, percent }) => {
        const tone = toneOf(row);
        const title = `\u8BF7\u6C42 #${row.request + 1} \xB7 ${row.tokens > 0 ? `${row.tokens.toLocaleString()} token` : "\u672A\u8BB0\u5F55 token"}${row.record.durationMs === void 0 ? "" : ` \xB7 ${(row.record.durationMs / 1e3).toFixed(1)}s`}`;
        return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            className: `rl-bar-seg rl-bar-${tone}${props.selectedRequest === row.request ? " rl-bar-active" : ""}`,
            style: { flexGrow: percent },
            title,
            onClick: () => props.onPick(row.request)
          },
          `${row.request}-${row.kind}`
        );
      }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-axis-row rl-axis-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-axis-label", children: "\u6A21\u578B" }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-axis-value", children: props.rows.at(-1)?.record.model ?? "\u2014" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-axis-row rl-axis-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-axis-label", children: "\u603B\u8BA1" }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-axis-value", children: totalTokens > 0 ? `${totalTokens.toLocaleString()} token \u603B\u8BA1` : "\u5C1A\u672A\u8BB0\u5F55 token" })
    ] })
  ] });
}
function Inspector(props) {
  const row = props.row;
  const record = row.record;
  const mount = mountOf(record);
  const output = record.output ?? "";
  const think = thinkOf(output);
  const answer = afterThink(output);
  const repairs = mount.repairs ?? record.repairs ?? [];
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("aside", { className: "rl-inspector", "aria-label": "\u8BF7\u6C42\u8BE6\u60C5", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-inspector-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `rl-tag rl-tone-${toneOf(row)}`, children: KIND_TAG[row.kind] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-inspector-title", children: [
        "\u8BF7\u6C42 #",
        row.request + 1,
        record.decision === void 0 ? "" : ` \xB7 ${record.decision}`
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "rl-icon", "aria-label": "\u5173\u95ED", onClick: props.onClose, children: "\xD7" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-inspector-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u6A21\u578B" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: record.model ?? "\u2014" }),
        record.purpose !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u7528\u9014" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: record.purpose })
        ] }) : null,
        record.finish !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u7ED3\u675F" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: record.finish })
        ] }) : null,
        mount.cardId !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u80FD\u529B" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: mount.cardId === "" ? "\u65E0" : mount.cardId })
        ] }) : null,
        mount.stateId !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "state" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: mount.stateId })
        ] }) : null,
        mount.adapterId !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "adapter" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-kv-value", children: [
            mount.adapterId,
            mount.adapterScale === void 0 ? "" : ` @ ${mount.adapterScale}`
          ] })
        ] }) : null,
        mount.trigger !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u89E6\u53D1" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: TRIGGER_LABEL[mount.trigger] ?? mount.trigger })
        ] }) : null,
        mount.via !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u65B9\u5F0F" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: mount.via })
        ] }) : null,
        record.generations !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u751F\u6210" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-kv-value", children: [
            record.generations,
            " \u6B21"
          ] })
        ] }) : null,
        record.attempts !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u91CD\u8BD5" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: record.attempts })
        ] }) : null,
        record.totalTokens !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "token" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-kv-value", children: [
            record.promptTokens ?? 0,
            " \u5165 / ",
            record.completionTokens ?? 0,
            " \u51FA"
          ] })
        ] }) : null,
        record.durationMs !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u65F6\u957F" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-kv-value", children: [
            (record.durationMs / 1e3).toFixed(1),
            "s"
          ] })
        ] }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-key", children: "\u65F6\u95F4" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-kv-value", children: timeOf(record.at) })
      ] }),
      mount.reason !== void 0 && mount.reason !== "" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-section-title", children: "\u8DEF\u7531\u7406\u7531" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-prose", children: mount.reason })
      ] }) : null,
      repairs.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-section-title", children: "\u4FEE\u590D" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-prose", children: repairs.join(", ") })
      ] }) : null,
      record.error !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-notice rwkv-error", children: record.error }) : null,
      think !== "" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-section-title", children: "\u601D\u8003" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("pre", { className: "rl-pre", children: think })
      ] }) : null,
      answer !== "" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-section-title", children: "\u8F93\u51FA" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("pre", { className: "rl-pre", children: answer })
      ] }) : null,
      record.prompt !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-section-title", children: "\u5B9E\u9645\u63D0\u793A\u8BCD\uFF08\u6A21\u578B\u6536\u5230\u7684\u5B57\u8282\uFF09" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("pre", { className: "rl-pre", children: record.prompt })
      ] }) : null
    ] })
  ] });
}
function RwkvMountTraceView(props) {
  const [body, setBody] = (0, import_react3.useState)(void 0);
  const [error, setError] = (0, import_react3.useState)(void 0);
  const [selected, setSelected] = (0, import_react3.useState)(void 0);
  const [onlyTouched, setOnlyTouched] = (0, import_react3.useState)(false);
  (0, import_react3.useEffect)(() => {
    setBody(void 0);
    setError(void 0);
    setSelected(void 0);
    setOnlyTouched(false);
    if (props.session.trim() === "") return;
    let stopped = false;
    let timer;
    let controller;
    let first = true;
    const load = async () => {
      const visible = typeof document === "undefined" || document.visibilityState === "visible";
      if (first || visible) {
        first = false;
        controller = new AbortController();
        try {
          const response = await fetch(`${TRACES_ROUTE}/${encodeURIComponent(props.session)}`, {
            headers: { accept: "application/json" },
            signal: controller.signal
          });
          let payload;
          try {
            payload = await response.json();
          } catch {
          }
          if (stopped) return;
          if (!response.ok || payload === void 0 || payload.error !== void 0) {
            setError(payload?.error ?? `HTTP ${response.status}`);
          } else {
            setBody(payload);
            setError(void 0);
          }
        } catch (cause) {
          if (!stopped && !controller.signal.aborted) {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        }
      }
      if (!stopped) timer = setTimeout(() => {
        void load();
      }, POLL_MS);
    };
    void load();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer !== void 0) clearTimeout(timer);
    };
  }, [props.session]);
  const rows = (0, import_react3.useMemo)(() => rowsOf(body?.records ?? []), [body]);
  const shown = onlyTouched ? rows.filter((row) => toneOf(row) === "touched" || toneOf(row) === "error") : rows;
  const rowKey = (row, index) => `${row.request}-${row.kind}-${row.record.at ?? ""}-${index}`;
  const routed = rows.filter((row) => row.kind === "route");
  const mounts = rows.filter((row) => row.kind === "mount");
  const handled = mounts.filter((row) => {
    const m = mountOf(row.record);
    return m.via === "model" && (m.cardId !== void 0 && m.cardId !== "" || m.stateId !== void 0 || m.adapterId !== void 0);
  }).length;
  const current = mounts.at(-1);
  const currentCard = current === void 0 ? void 0 : mountOf(current.record).cardId;
  const selectedRow = selected === void 0 ? void 0 : shown.find((row, index) => rowKey(row, index) === selected);
  if (props.session.trim() === "") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "rl-root", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-empty", children: "\u672A\u9009\u62E9\u4F1A\u8BDD\u3002" }) });
  if (error !== void 0 && body === void 0) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "rl-root", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("p", { className: "rl-notice rwkv-error", children: [
    "\u8BFB\u53D6\u8F68\u8FF9\u5931\u8D25\uFF1A",
    error
  ] }) });
  if (body === void 0) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "rl-root", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-empty", children: "\u52A0\u8F7D\u4E2D\u2026" }) });
  if (rows.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-root", children: [
      error !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("p", { className: "rl-notice rwkv-error", children: [
        "\u5237\u65B0\u5931\u8D25\uFF08\u5DF2\u4FDD\u7559\u65E7\u6570\u636E\uFF09\uFF1A",
        error
      ] }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-empty", children: "\u8FD9\u4E2A\u4F1A\u8BDD\u8FD8\u6CA1\u6709\u8BB0\u5F55\u3002\u53D1\u4E00\u6761\u6D88\u606F\u540E\uFF0C\u8FD9\u91CC\u4F1A\u663E\u793A\u6BCF\u6B21\u8BF7\u6C42\u7684\u8DEF\u7531\u9009\u62E9\u3001\u6302\u8F7D\u7ED3\u679C\u548C\u6267\u884C\u4EA7\u51FA\u3002" }),
      body.recording === false ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-notice", children: "\u6CE8\u610F\uFF1A\u8F68\u8FF9\u843D\u76D8\u5DF2\u5728\u8BBE\u7F6E\u91CC\u5173\u95ED\u3002" }) : null
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "rl-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "rl-toggles", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "rl-toggle", "aria-pressed": onlyTouched, onClick: () => {
        setOnlyTouched((value) => !value);
        setSelected(void 0);
      }, children: "\u53EA\u770B\u515C\u5E95" }) }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "rl-summary", children: [
        shown.length,
        " \u6761\u8BB0\u5F55 \xB7 ",
        routed.length,
        " \u6B21\u8DEF\u7531 \xB7 ",
        handled,
        " \u6B21\u9009\u4E2D\u80FD\u529B",
        currentCard !== void 0 ? ` \xB7 \u5F53\u524D\u6302\u8F7D ${currentCard === "" ? "\u65E0" : currentCard}` : ""
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      TokenBar,
      {
        rows: onlyTouched ? shown : rows,
        selectedRequest: selectedRow?.request,
        onPick: (request) => {
          const index = shown.findIndex((row) => row.request === request && (row.kind === "answer" || row.kind === "internal"));
          if (index >= 0) setSelected(rowKey(shown[index], index));
        }
      }
    ),
    error !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("p", { className: "rl-notice rwkv-error", children: [
      "\u5237\u65B0\u5931\u8D25\uFF08\u663E\u793A\u4E0A\u6B21\u6570\u636E\uFF09\uFF1A",
      error
    ] }) : null,
    body.recording === false ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-notice", children: "\u8F68\u8FF9\u53EA\u5728\u5185\u5B58\u91CC\uFF0CDSH \u91CD\u542F\u540E\u6E05\u7A7A\u3002" }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: `rl-body${selectedRow === void 0 ? "" : " rl-body-open"}`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "rl-ledger", children: shown.map((row, index) => {
        const key = rowKey(row, index);
        const tone = toneOf(row);
        const first = index === 0 || shown[index - 1].request !== row.request;
        return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "button",
          {
            type: "button",
            className: `rl-row${first ? " rl-row-first" : ""}${selected === key ? " rl-row-selected" : ""}`,
            onClick: () => setSelected((currentKey) => currentKey === key ? void 0 : key),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-row-ordinal", children: first ? `#${row.request + 1}` : "" }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `rl-tag rl-tone-${tone}`, children: KIND_TAG[row.kind] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-row-text", children: previewOf(row) }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "rl-row-time", children: timeOf(row.record.at) })
            ]
          },
          key
        );
      }) }),
      selectedRow === void 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Inspector, { row: selectedRow, onClose: () => setSelected(void 0) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "rl-footnote", children: body.dir ?? "" })
  ] });
}

// src/client/styles.ts
var CSS = `
.rwkv-section{container-type:inline-size;display:flex;flex-direction:column;gap:12px;max-width:720px;color:var(--dsw-alias-label-primary)}
.rwkv-title{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}
.rwkv-intro{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-tertiary)}
.rwkv-subtitle{margin:20px 0 0;font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary)}
.rwkv-rows{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
.rwkv-checks{display:flex;gap:20px;flex-wrap:wrap}
.rwkv-block-head{display:flex;align-items:center;justify-content:space-between}
.rwkv-plus{font-size:18px;line-height:1}
textarea.rwkv-prose{font-family:inherit;font-size:14px;line-height:22px}
.rwkv-cards{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}
.rwkv-card-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.rwkv-card-title{font:var(--dsw-font-xs-13);font-weight:600;color:var(--dsw-alias-label-primary);flex:none}
.rwkv-card-meta{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-tertiary);word-break:break-all}
.rwkv-card-head .rwkv-btn{margin-left:auto;flex:none}
.rwkv-btn-primary{background:var(--dsw-alias-brand-primary-new-colorprimary-new-color,var(--dsw-static-blue-500,#3b82f6));color:#fff}
.rwkv-btn-secondary{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2)}
.rwkv-card{border:.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);border-radius:var(--dsw-radius-xl);padding:12px 14px;display:flex;flex-direction:column;gap:12px}
.rwkv-head{display:flex;align-items:center;gap:10px;min-height:28px}
.rwkv-identity{display:inline-flex;align-items:center;gap:6px;flex:none;max-width:60%}
.rwkv-name{font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rwkv-tag{flex:none;padding:1px 6px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xs);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.rwkv-dot{display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.rwkv-meta{flex:1 1 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.rwkv-actions{display:inline-flex;align-items:center;gap:4px;margin-left:auto;flex:none}
.rwkv-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);font:inherit;font-size:14px;line-height:22px;cursor:pointer}
.rwkv-btn:disabled{opacity:.4;cursor:default}
.rwkv-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.rwkv-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.rwkv-secondary{border:.5px solid var(--dsw-alias-border-l3);background:transparent;color:var(--dsw-alias-label-primary)}
.rwkv-secondary:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid)}
.rwkv-small{height:28px;padding:0 10px;border-radius:var(--dsw-radius-sm);font-size:12px;line-height:18px}
.rwkv-danger{border:.5px solid var(--dsw-alias-border-l3);background:transparent;color:var(--dsw-alias-state-error-primary,#f85149)}
.rwkv-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.rwkv-link{box-sizing:border-box;display:inline-flex;align-items:center;height:28px;padding:0 10px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.rwkv-link:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.rwkv-editor{border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform);padding:14px 16px;display:flex;flex-direction:column;gap:14px}
.rwkv-editor-head{display:flex;align-items:baseline;gap:8px}
.rwkv-editor-title{font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary)}
.rwkv-editor-sub{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.rwkv-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px}
.rwkv-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 14px}
.rwkv-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.rwkv-wide{grid-column:1/-1}
.rwkv-label{display:inline-flex;align-items:center;gap:10px;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.rwkv-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.rwkv-error{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}
.rwkv-saved{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary)}
.rwkv-input{box-sizing:border-box;width:100%;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);font:inherit;font-size:14px;line-height:22px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.rwkv-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.rwkv-input::placeholder{color:var(--dsw-alias-label-dimmed)}
.rwkv-input:disabled{opacity:.6;cursor:default}
textarea.rwkv-input{height:auto;min-height:64px;padding:6px 10px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:18px}
.rwkv-select{appearance:none;cursor:pointer;padding-right:32px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;background-size:12px 12px}
.rwkv-check{display:inline-flex;align-items:center;gap:8px;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);cursor:pointer}
.rwkv-check input{width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-button-primary-fill)}
.rwkv-details{border-top:.5px solid var(--dsw-alias-border-l2);padding-top:10px}
.rwkv-summary{display:flex;align-items:center;gap:6px;width:fit-content;padding:2px 4px;margin-left:-4px;border-radius:var(--dsw-radius-sm);cursor:pointer;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary);list-style:none}
.rwkv-summary::-webkit-details-marker{display:none}
.rwkv-summary::before{content:'';width:5px;height:5px;border-right:1.5px solid currentcolor;border-bottom:1.5px solid currentcolor;transform:rotate(-45deg) translate(-1px,-1px);transition:transform 120ms ease}
.rwkv-details[open]>.rwkv-summary::before{transform:rotate(45deg) translate(-1px,-1px)}
.rwkv-summary:hover{color:var(--dsw-alias-label-primary)}
.rwkv-details-body{display:flex;flex-direction:column;gap:12px;padding-top:12px}
.rwkv-block{display:flex;flex-direction:column;gap:12px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}
.rwkv-block-title{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.rwkv-editor-actions{display:flex;justify-content:flex-end;align-items:center;gap:8px}
.rwkv-editor-actions .rwkv-error,.rwkv-editor-actions .rwkv-saved{margin-right:auto}
.rwkv-add{box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:center;gap:6px;height:56px;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xl);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;cursor:pointer}
.rwkv-add:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.rwkv-add:disabled{opacity:.4;cursor:default}
.rwkv-segment{display:inline-flex;flex-wrap:wrap;padding:2px;gap:2px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);width:fit-content}
.rwkv-segment button{height:26px;padding:0 10px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.rwkv-segment button[aria-pressed=true]{background:var(--dsw-alias-settings-card-fill);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 .5px var(--dsw-alias-border-l3)}
.rwkv-list{display:flex;flex-direction:column;gap:4px}
.rwkv-option{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-height:36px;padding:0 6px 0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;text-align:left}
button.rwkv-option{cursor:pointer;padding-right:10px}
.rwkv-option[aria-pressed=true]{border-color:var(--dsw-alias-state-business-primary)}
.rwkv-option-main{display:flex;align-items:center;gap:8px;flex:1;min-width:0;height:34px;padding:0;border:none;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.rwkv-option-main:disabled,button.rwkv-option:disabled{cursor:default}
.rwkv-option-name{font-size:14px;line-height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rwkv-option-meta{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.rwkv-option-state{margin-left:auto;flex:none;font-size:12px;line-height:18px;color:var(--dsw-alias-state-business-primary)}
.rwkv-upload{display:flex;flex-direction:column;gap:6px;padding-top:4px}
.rwkv-upload-row{display:flex;align-items:center;gap:8px}
@container (max-width:560px){.rwkv-grid,.rwkv-grid3{grid-template-columns:minmax(0,1fr)}}
.rwkv-developer-head{width:100%;padding:0;border:none;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}
.rwkv-chevron{flex:none;width:5px;height:5px;margin:0 2px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:rotate(-45deg) translate(-1px,-1px);transition:transform 120ms ease}
.rwkv-developer-head[aria-expanded=true] .rwkv-chevron{transform:rotate(45deg) translate(-1px,-1px)}
.rwkv-developer-body{display:flex;flex-direction:column;gap:12px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}
.rwkv-toggle{align-items:flex-start}
.rwkv-toggle input{margin-top:4px}
.rwkv-toggle-hint{display:block}
.rwkv-dir{display:flex;gap:8px;align-items:center}
.rwkv-dir .rwkv-btn{flex:none;white-space:nowrap}
.rwkv-session-meta{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.rwkv-block-head .rwkv-actions .rwkv-btn{white-space:nowrap}
.rwkv-stats{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform)}
.rwkv-stats-head{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:baseline}
.rwkv-stat{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.rwkv-stat b{font-size:16px;margin-right:4px;color:var(--dsw-alias-label-primary)}
.rwkv-counts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rwkv-count{display:inline-flex;gap:4px;align-items:baseline;padding:1px 8px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);font-size:12px;line-height:18px}
.rwkv-session-toggle{cursor:pointer}
.rwkv-sessions{list-style:none;margin:0;padding:0 2px 0 0;display:flex;flex-direction:column;gap:6px;max-height:440px;overflow-y:auto}
.rwkv-session{border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-lg);padding:6px 10px}
.rwkv-session-head{display:flex;gap:8px;align-items:center}
.rwkv-session-title{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;border:none;background:transparent;padding:0;text-align:left;font:inherit;color:inherit;cursor:pointer}
.rwkv-session-task{font-size:13px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rwkv-session-body{display:flex;flex-direction:column;gap:8px;padding:8px 0 4px}
.rwkv-session-body .rl-ledger{height:340px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}
/* RWKV trace ledger, after DSH's Trajectory view (ui-trajectory TrajectoryTable / Toolbar). */
.rl-root{--rl-bottom:calc(var(--dsh-composer-height,152px) + 16px);isolation:isolate;display:flex;flex-direction:column;height:100%;min-height:0;width:100%;box-sizing:border-box;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.rl-toolbar{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;box-sizing:border-box;min-height:32px;padding:4px 6px;border-bottom:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}
.rl-toggles{display:flex;flex-wrap:wrap;align-items:center;gap:2px}
.rl-toggle{display:inline-flex;align-items:center;height:20px;padding:0 7px;gap:4px;border:0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;font:var(--dsw-font-xxs-12)}
.rl-toggle:hover,.rl-toggle[aria-pressed=true]{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.rl-summary{margin-left:auto;padding-right:4px;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-notice{flex:none;margin:0;padding:6px 12px;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);border-bottom:.5px solid var(--dsw-alias-border-l1)}
.rl-ledger{position:relative;flex:1;min-height:0;overflow:hidden;display:flex}
.rl-scroll{flex:1;min-width:0;overflow-y:auto;overflow-x:hidden;padding-bottom:var(--rl-bottom,0px)}
.rl-table{width:100%;table-layout:fixed;border-spacing:0;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xxs-12)}
.rl-event-col{width:96px}
.rl-table td{box-sizing:border-box;height:30px;padding:0 8px;overflow:hidden;border-bottom:.5px solid var(--dsw-alias-border-l1);white-space:nowrap;text-overflow:ellipsis}
.rl-table tr{outline:none;transition:background-color 120ms}
.rl-table tr:not(.rl-step-row){cursor:pointer}
.rl-table tr:not(.rl-step-row):hover{background:var(--dsw-alias-interactive-bg-hover)}
.rl-table tr[data-selected=true]{background:var(--dsw-alias-interactive-bg-active)}
.rl-table tr:focus-visible{box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.rl-table tr[data-turn-start=true]:not(:first-child) td{border-top:1.5px solid var(--dsw-alias-border-l1)}
.rl-event{position:relative;overflow:visible!important;padding-left:36px!important;padding-right:4px!important;text-align:right}
.rl-rail{position:absolute;left:0;top:-1px;bottom:-1px;width:2px;background:color-mix(in srgb,var(--dsw-static-blue-500,#3b82f6) 22%,var(--dsw-alias-bg-layer-1))}
.rl-rail-touched{background:color-mix(in srgb,var(--dsw-alias-state-warn-label,#d9822b) 45%,var(--dsw-alias-bg-layer-1))}
.rl-rail-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-bg-layer-1))}
.rl-turn-label{position:absolute;top:0;left:0;padding:1px 5px;border-radius:0 0 2px;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-module-platform);font:8px/10px var(--ds-font-family-code,ui-monospace,monospace);white-space:nowrap}
.rl-tag{display:inline-flex;align-items:center;box-sizing:border-box;height:19px;padding:0 5px;border-radius:var(--dsw-radius-xs);font-size:10px;line-height:16px;font-weight:650;letter-spacing:.035em;white-space:nowrap}
.rl-tone-clean{color:color-mix(in srgb,var(--dsw-alias-brand-primary-new-colorprimary-new-color) 60%,var(--dsw-alias-state-error-secondary));background:color-mix(in srgb,color-mix(in srgb,var(--dsw-alias-brand-primary-new-colorprimary-new-color) 55%,var(--dsw-alias-state-error-secondary)) 15%,var(--dsw-alias-bg-layer-1))}
.rl-tone-touched{color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary)}
.rl-tone-error{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,var(--dsw-alias-bg-layer-1))}
.rl-tone-neutral{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform)}
.rl-content{padding-left:4px!important}
.rl-content-inner{display:flex;align-items:center;gap:6px;min-width:0}
.rl-text{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rl-dim{color:var(--dsw-alias-label-tertiary)}
.rl-call-name{color:var(--dsw-alias-label-primary);font:400 12px/18px Menlo,Consolas,'Liberation Mono','PingFang SC',monospace}
.rl-call-payload{margin-left:7px;color:var(--dsw-alias-label-secondary);font:400 12px/18px var(--ds-font-family-code,ui-monospace,monospace)}
.rl-chips{display:inline-flex;flex-wrap:wrap;gap:4px}
.rl-chip{flex:none;padding:0 5px;border-radius:var(--dsw-radius-xs);font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform);white-space:nowrap}
.rl-chip-warn{color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary)}
.rl-cut{flex:none;padding:0 5px;border-radius:var(--dsw-radius-xs);font-size:10px;line-height:16px;color:var(--dsw-alias-brand-primary-new-colorprimary-new-color);background:color-mix(in srgb,var(--dsw-alias-brand-primary-new-colorprimary-new-color) 10%,var(--dsw-alias-bg-module-platform))}
.rl-chip-muted{color:var(--dsw-alias-label-tertiary)}
.rl-step-row td{height:22px;border-bottom:.5px dashed var(--dsw-alias-border-l1)}
.rl-step{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;color:var(--dsw-alias-label-tertiary);font-size:11px}
.rl-change{flex:none;padding:0 4px;border-radius:var(--dsw-radius-xs);font:10px/15px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary);cursor:default}
.rl-step-note{flex:none}
.rl-change-list{display:flex;flex-direction:column;gap:2px;font:11px/16px var(--ds-font-family-code,ui-monospace,monospace)}
.rl-step code,.rl-kv code{font:11px/16px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-secondary)}
.rl-empty{margin:0;padding:16px;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary)}
.rl-inspector{position:absolute;top:0;right:0;bottom:0;z-index:5;width:min(560px,72%);display:flex;flex-direction:column;box-sizing:border-box;padding-bottom:var(--rl-bottom,0px);border-left:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-panel,-8px 0 24px rgba(0,0,0,.06))}
.rl-inspector-head{flex:none;display:flex;align-items:center;gap:10px;padding:10px 12px 8px 16px}
.rl-inspector-title{flex:1;min-width:0;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-icon{width:24px;height:24px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font-size:18px;line-height:1;cursor:pointer}
.rl-icon:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.rl-tabs{flex:none;display:flex;gap:16px;padding:0 16px;border-bottom:.5px solid var(--dsw-alias-border-l2)}
.rl-tabs button{height:32px;padding:0;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);cursor:pointer}
.rl-tabs button[aria-selected=true]{color:var(--dsw-alias-state-business-primary);border-bottom-color:var(--dsw-alias-state-business-primary)}
.rl-inspector-body{flex:1;min-height:0;overflow:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px}
.rl-kv{display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 12px;font:var(--dsw-font-xs-13)}
.rl-kv-key{color:var(--dsw-alias-label-tertiary)}
.rl-kv-value{min-width:0;overflow-wrap:anywhere}
.rl-section-title{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary);font-weight:500}
.rl-prose{font:var(--dsw-font-xs-13);line-height:20px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap}
.rl-pre{margin:0;padding:8px 10px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform);font:12px/18px var(--ds-font-family-code,ui-monospace,monospace);white-space:pre-wrap;word-break:break-word}
.rl-pre-full{flex:1}
/* Capability catalog: the list of abilities and whether each can be mounted now. */
.rwkv-catalog{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.rwkv-catalog-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rwkv-row{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform)}
.rwkv-row-main{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;flex:1}
.rwkv-row-id{font:var(--dsw-font-xs-13);font-weight:500;color:var(--dsw-alias-label-primary)}
.rwkv-row-name{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary)}
.rwkv-model-row{flex-direction:column;align-items:stretch}
.rwkv-badge{flex:none;padding:0 6px;border-radius:var(--dsw-radius-sm);font:11px/18px var(--ds-font-family-code,ui-monospace,monospace)}
.rwkv-badge-ok{background:var(--dsw-alias-bg-success-weak,rgba(46,160,67,.15));color:var(--dsw-alias-label-success,#2ea043)}
.rwkv-badge-bad{background:var(--dsw-alias-bg-danger-weak,rgba(248,81,73,.15));color:var(--dsw-alias-label-danger,#f85149)}
/* Trace tab: one row per routing/mount/step record, expandable to its bytes. */
/* Trace tab: two columns inside rl-root \u2014 the ledger of rows, and the inspector. */
/* Trace tab: the top bar, one segment per request, weighted by token count. */
.rl-axes{display:flex;flex-direction:column;gap:2px;margin:0 0 8px;flex:none}
.rl-axis-row{display:flex;align-items:center;gap:8px;min-height:14px}
.rl-axis-label{flex:none;width:30px;text-align:right;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}
.rl-axis-value{font:10px/14px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-axis-meta{opacity:.85}
.rl-bar{display:flex;flex:1;min-width:0;height:10px;border-radius:3px;overflow:hidden;gap:1px;background:var(--dsw-alias-bg-module-platform)}
.rl-bar-seg{border:0;padding:0;min-width:1px;cursor:pointer;opacity:.75}
.rl-bar-seg:hover{opacity:1}
.rl-bar-active{outline:1.5px solid var(--dsw-alias-label-primary);outline-offset:-1px;opacity:1}
.rl-bar-clean{background:var(--dsw-alias-brand-primary-new-colorprimary-new-color,var(--dsw-static-blue-500,#3b82f6))}
.rl-bar-touched{background:var(--dsw-alias-state-warn-label,#d9822b)}
.rl-bar-error{background:var(--dsw-alias-state-error-primary,#f85149)}
.rl-bar-neutral{background:var(--dsw-alias-border-l2,#555)}
.rl-body{display:flex;flex:1;min-height:0;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);overflow:hidden}
.rl-body .rl-ledger{flex:1;min-width:0;display:flex;flex-direction:column;overflow:auto;border:0;border-radius:0}
.rl-body .rl-inspector{position:static;width:min(520px,50%);border-left:.5px solid var(--dsw-alias-border-l2);overflow:auto}
.rl-row{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 10px 6px 0;border:0;border-bottom:.5px solid var(--dsw-alias-border-l2);background:none;text-align:left;color:inherit;font:inherit;cursor:pointer}
.rl-row:hover{background:var(--dsw-alias-bg-module-platform)}
.rl-row-first{border-top:.5px solid var(--dsw-alias-border-l2)}
.rl-row-selected{background:var(--dsw-alias-bg-module-platform)}
.rl-row-ordinal{flex:none;width:26px;text-align:right;font:11px/16px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-tertiary)}
.rl-row-text{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-primary)}
.rl-row-time{flex:none;font:11px/16px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-tertiary)}
.rl-facts{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:0 0 8px;font:var(--dsw-font-xs-13)}
.rl-facts dt{color:var(--dsw-alias-label-tertiary)}
.rl-facts dd{margin:0;color:var(--dsw-alias-label-primary);word-break:break-all}
.rl-inspector-time{flex:none;font:11px/16px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-tertiary)}
.rl-footnote{margin:8px 0 0;font:11px/16px var(--ds-font-family-code,ui-monospace,monospace);color:var(--dsw-alias-label-tertiary);word-break:break-all}
.rwkv-trace-row{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform)}
.rwkv-trace-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;background:none;border:0;padding:0;cursor:pointer;text-align:left;color:inherit;font:inherit}
.rwkv-trace-body{display:flex;flex-direction:column;gap:6px;padding-left:4px}
`;
function mountStyles() {
  if (typeof document === "undefined") return () => {
  };
  const id = "dsh-rwkv-mount-styles";
  document.getElementById(id)?.remove();
  const tag = document.createElement("style");
  tag.id = id;
  tag.dataset.plugin = "dsh-rwkv-mount";
  tag.textContent = CSS;
  document.head.appendChild(tag);
  return () => tag.remove();
}

// src/client/index.tsx
var NAMESPACE = "rwkv-mount";
var inject = ["slots", "configForms", "remote"];
function apply(ctx) {
  const services = ctx;
  const form = services.configForms.get(NAMESPACE);
  const explain = async (field, value, revision) => {
    const mutate = services.remote?.settings?.mutate;
    if (mutate === void 0) return "";
    const op = value === void 0 || value === "" ? { op: "unset", path: [field] } : { op: "set", path: [field], value };
    try {
      const result = await mutate.call(services.remote.settings, NAMESPACE, [op], revision);
      return result.ok ? "" : result.error?.message ?? result.error?.code ?? "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  ctx.effect(() => mountStyles(), "rwkv-mount: settings styles");
  ctx.effect(
    () => services.configForms.whileServed([NAMESPACE], () => services.slots.inject("settings.section", () => services.slots.register({
      name: "settings.section",
      id: "rwkv-mount",
      order: 15,
      label: () => "RWKV Mount",
      inject: () => ({ form, explain })
    }, RwkvMountSettings))),
    "rwkv-mount: settings section"
  );
  ctx.effect(
    () => services.configForms.whileServed([NAMESPACE], () => services.slots.inject("conversation.view", () => services.slots.register({
      name: "conversation.view",
      id: "rwkv-mount-trace",
      order: 45,
      label: () => "RWKV Mount",
      inject: (sessionId) => ({ session: typeof sessionId === "string" ? sessionId : "" })
    }, RwkvMountTraceView))),
    "rwkv-mount: trace view"
  );
}
return module.exports; } });
//# sourceMappingURL=client.js.map

window.__ModuleLoader__.load({ id: "dsh-computer-use", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
"use strict";
(() => {
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });

  // src/client/index.tsx
  var import_react = __require("react");
  var import_jsx_runtime = __require("react/jsx-runtime");
  var NS = "computer-use";
  function injectCss() {
    if (typeof document === "undefined") return;
    const tag = "dsh-computer-use/style.css";
    if (document.querySelector(`style[data-plugin-css=${JSON.stringify(tag)}]`) !== null) return;
    const style = document.createElement("style");
    style.dataset.plugin = NS;
    style.dataset.pluginCss = tag;
    style.textContent = `
.dcu-wrap{display:flex;flex-direction:column;gap:16px;font-size:13px}
.dcu-title{font-size:16px;font-weight:600;margin:0}
.dcu-desc{color:var(--dsw-alias-label-tertiary,inherit);margin:0;font-size:12.5px}
.dcu-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid var(--dsw-alias-border-l2-darkmode-thin,rgba(127,127,127,.22));border-radius:10px;background:var(--dsw-alias-surface-2,rgba(127,127,127,.06))}
.dcu-row .lbl{font-weight:600}
.dcu-row .sub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,inherit)}
.dcu-switch{position:relative;width:44px;height:24px;flex:none;cursor:pointer}
.dcu-switch input{opacity:0;width:0;height:0}
.dcu-slider{position:absolute;inset:0;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.28));border-radius:999px;transition:.18s}
.dcu-slider:before{content:'';position:absolute;width:18px;height:18px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.18s}
.dcu-switch input:checked+.dcu-slider{background:var(--dsw-alias-interactive-bg-primary,#2f81f7)}
.dcu-switch input:checked+.dcu-slider:before{transform:translateX(20px)}
.dcu-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600}
.dcu-badge.on{background:rgba(63,185,80,.18);color:#3fb950}
.dcu-badge.off{background:rgba(127,127,127,.18);color:var(--dsw-alias-label-tertiary,inherit)}
.dcu-list{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.dcu-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 6px 4px 10px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));font-size:12px}
.dcu-chip button{border:none;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,inherit);font-size:14px;line-height:1;padding:2px 4px;border-radius:4px}
.dcu-chip button:hover{background:var(--dsw-alias-interactive-bg-hover-danger,rgba(216,97,97,.2));color:#d86161}
.dcu-add{display:flex;gap:8px;margin-top:8px}
.dcu-add input{flex:1;background:var(--dsw-specific-input-major,transparent);border:1px solid var(--dsw-alias-border-l2-darkmode-thin,rgba(127,127,127,.22));border-radius:8px;padding:6px 10px;color:var(--dsw-alias-label-primary,inherit);font-size:12.5px}
.dcu-add button{border:none;border-radius:8px;padding:6px 12px;background:var(--dsw-alias-interactive-bg-primary,#2f81f7);color:#fff;cursor:pointer;font-size:12.5px}
.dcu-add button:disabled{opacity:.5;cursor:default}
.dcu-hint{color:var(--dsw-alias-label-tertiary,inherit);font-size:11.5px;margin:4px 0 0}
.dcu-section-title{font-size:13px;font-weight:600;margin:0 0 4px}
/* \u8F93\u5165\u6846\u5DE5\u5177\u884C\u5F00\u5173\uFF08conversation.input.left\uFF0C\u9644\u4EF6\u6309\u94AE\u65C1\uFF09 */
.dcu-toggle-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:none;border-radius:8px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-tertiary,inherit);transition:color .15s,background .15s}
.dcu-toggle-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.dcu-toggle-btn.on{color:#3fb950}
.dcu-toggle-btn.on:hover{background:rgba(63,185,80,.15)}
.dcu-toggle-btn:disabled{opacity:.5;cursor:default}
.dcu-toggle-btn svg{width:15px;height:15px;display:block}
`;
    document.head.appendChild(style);
  }
  function apply(ctx) {
    injectCss();
    const scope = ctx.settingsScope.bind({ namespace: NS });
    ctx.slots.inject(
      "settings.section",
      () => ctx.slots.register(
        {
          name: "settings.section",
          id: NS,
          order: 200,
          label: () => "Computer Use",
          inject: () => ({ scope })
        },
        ComputerUseSection
      )
    );
    ctx.slots.inject(
      "conversation.input.left",
      () => ctx.slots.register(
        {
          name: "conversation.input.left",
          id: `${NS}-toggle`,
          order: 110,
          label: () => "Computer Use",
          inject: () => ({ scope })
        },
        ComposerToggle
      )
    );
  }
  function ComposerToggle(props) {
    const scope = props.scope;
    const snapshot = (0, import_react.useSyncExternalStore)(
      (cb) => scope.subscribe(cb),
      () => scope.getSnapshot()
    );
    const [busy, setBusy] = (0, import_react.useState)(false);
    const value = snapshot.value;
    const enabled = snapshot.status === "ready" && value?.enabled === true;
    const writable = snapshot.writable;
    const toggle = async () => {
      if (!writable || busy) return;
      setBusy(true);
      try {
        await scope.set("enabled", !enabled);
      } catch (err) {
        console.error("[dsh-computer-use] \u8F93\u5165\u6846\u5F00\u5173\u5207\u6362\u5931\u8D25:", err);
      } finally {
        setBusy(false);
      }
    };
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      "button",
      {
        type: "button",
        className: `dcu-toggle-btn${enabled ? " on" : ""}`,
        title: enabled ? "Computer Use \u5DF2\u5F00\u542F\uFF08\u53EF\u64CD\u4F5C\u7535\u8111\uFF09\uFF1A\u70B9\u51FB\u5173\u95ED\uFF0C\u5931\u53BB\u6743\u9650" : "Computer Use \u5DF2\u5173\u95ED\uFF1A\u70B9\u51FB\u5F00\u542F\uFF0C\u83B7\u5F97\u64CD\u4F5C\u7535\u8111\u7684\u6743\u9650",
        "aria-label": "Computer Use \u5F00\u5173",
        "aria-pressed": enabled,
        disabled: !writable || busy,
        onClick: () => void toggle(),
        children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M18.36 6.64a9 9 0 1 1-12.73 0" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", { x1: "12", y1: "2", x2: "12", y2: "12" })
        ] })
      }
    );
  }
  function ComputerUseSection(props) {
    const scope = props.scope;
    const snapshot = (0, import_react.useSyncExternalStore)(
      (cb) => scope.subscribe(cb),
      () => scope.getSnapshot()
    );
    const [busy, setBusy] = (0, import_react.useState)(false);
    const [error, setError] = (0, import_react.useState)(null);
    const value = snapshot.value;
    if (snapshot.status === "loading") {
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { padding: 16 }, children: "\u52A0\u8F7D\u4E2D\u2026" });
    }
    if (snapshot.status === "unavailable" || value === void 0) {
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { padding: 16 }, children: "\u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4\u4E0D\u53EF\u7528\uFF08\u63D2\u4EF6\u672A\u6302\u8F7D host \u534A\u8FB9\uFF09\u3002" });
    }
    const enabled = value.enabled === true;
    const writable = snapshot.writable;
    const toggle = async () => {
      if (!writable) return;
      setBusy(true);
      setError(null);
      try {
        await scope.set("enabled", !enabled);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    };
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dcu-wrap", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: "dcu-title", children: "Computer Use" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dcu-desc", children: "\u5F00\u542F\u540E\uFF0CAI \u53EF\u622A\u5C4F\u3001\u79FB\u52A8\u9F20\u6807\u3001\u70B9\u51FB\u3001\u8F93\u5165\uFF0C\u50CF\u4EBA\u4E00\u6837\u64CD\u4F5C\u4F60\u7684 GUI \u5E94\u7528\u3002 \u5173\u95ED\u4F1A\u7ACB\u5373\u7EC8\u6B62\u540E\u53F0\u6267\u884C\u670D\u52A1\u3001\u9690\u85CF\u63A7\u5236\u5DE5\u5177\uFF0C\u5E76\u81EA\u52A8\u6E05\u7406\u8FD0\u884C\u671F\u95F4\u4EA7\u751F\u7684\u6240\u6709\u622A\u56FE\u3002" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dcu-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "lbl", children: [
            "\u542F\u7528\u63A7\u5236\u529F\u80FD",
            " ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: `dcu-badge ${enabled ? "on" : "off"}`, children: enabled ? "\u5DF2\u5F00\u542F" : "\u5DF2\u5173\u95ED" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "sub", children: "\u603B\u5F00\u5173\uFF1A\u5173\u95ED = \u505C\u670D\u52A1 + \u9690\u85CF\u5DE5\u5177" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dcu-switch", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { type: "checkbox", checked: enabled, disabled: !writable || busy, onChange: () => void toggle() }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dcu-slider" })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dcu-row", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "lbl", children: "Python \u89E3\u91CA\u5668" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "sub", children: [
          "\u540E\u7AEF\u6267\u884C\u670D\u52A1\u4F7F\u7528\uFF08\u5DF2\u914D\u7F6E ",
          value.pythonPath || "python",
          "\uFF09\u3002\u672C\u673A\u9700 pip \u5B89\u88C5 pyautogui / mss\u3002"
        ] })
      ] }) }),
      error !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dcu-hint", style: { color: "#d86161" }, children: error })
    ] });
  }
  if (typeof module !== "undefined" && module !== null) {
    module.exports = {
      apply,
      inject: ["slots", "settingsScope"]
    };
  }
})();
return module.exports; } });
//# sourceMappingURL=client.js.map

/*
 * Calculator logic for the Santronic 90S-style calculator.
 *
 * Immediate-execution model (like the original): typing "2 + 3 +" evaluates
 * "2 + 3" as soon as the second operator is pressed. Errors (division by
 * zero, sqrt of a negative number, overflow, ...) show "Error" and lock the
 * keypad until C / CE / ⌫ is pressed.
 */
"use strict";

(() => {
  const MAX_DIGITS = 12; // max digits of the main number (before ".")

  const displayEl = document.getElementById("display");
  const exprEl = document.getElementById("expr");
  const padEl = document.getElementById("pad");

  const state = {
    entry: "0",   // number currently being typed (string)
    acc: null,    // accumulator: result of the operations typed so far
    op: null,     // pending binary operator: "+", "-", "*", "/"
    fresh: true,  // next digit starts a new entry
    error: false, // an error occurred: keypad locked until clear
  };

  /* ---------- helpers ---------- */

  const isNum = (ch) => ch >= "0" && ch <= "9";

  const toStr = (n) => {
    if (!Number.isFinite(n)) return null; // Infinity / NaN -> Error
    let s;
    if (n !== 0 && (Math.abs(n) >= 1e12 || Math.abs(n) < 1e-9)) {
      s = n.toExponential(6).replace(/e([+-])0?(\d+)$/, "e$1$2");
    } else {
      s = String(Number(n.toPrecision(12)));
    }
    return s.length > 17 ? n.toExponential(6) : s;
  };

  const fmt = (s) => {
    if (s === null) return "Error";
    const [neg, tail] = s.startsWith("-") ? ["-", s.slice(1)] : ["", s];
    if (tail.includes("e")) return s; // keep scientific notation compact
    const [int, frac] = tail.split(".");
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return neg + grouped + (frac !== undefined ? "." + frac : "");
  };

  const exprText = () => {
    if (state.error) return "";
    if (state.acc !== null && state.op) {
      return `${fmt(toStr(state.acc))} ${state.op}`;
    }
    return state.op ? `${state.entry} ${state.op}` : "";
  };

  const render = () => {
    const text = state.error ? "Error" : fmt(state.entry);
    displayEl.textContent = text;
    displayEl.classList.toggle("error", state.error);
    exprEl.textContent = exprText();
  };

  const fail = () => {
    state.error = true;
    state.op = null;
    state.acc = null;
    state.entry = "0";
    state.fresh = true;
    render();
  };

  /* ---------- evaluation ---------- */

  const apply = (op, a, b) => {
    switch (op) {
      case "+": return a + b;
      case "-": return a - b;
      case "*": return a * b;
      case "/": return b === 0 ? null : a / b; // division by zero -> Error
    }
    return b;
  };

  // Evaluate the pending operation with the current entry.
  // Returns true on success; on failure it shows "Error" and returns falsy.
  const chain = () => {
    const r = apply(state.op, state.acc, parseFloat(state.entry));
    if (r === null || !Number.isFinite(r)) return fail();
    state.acc = r;
    state.entry = toStr(r);
    return true;
  };

  const clearAll = () => {
    state.entry = "0";
    state.acc = null;
    state.op = null;
    state.fresh = true;
    state.error = false;
  };

  const clearEntry = () => {
    state.entry = "0";
    state.fresh = true;
    state.error = false;
  };

  const backspace = () => {
    state.error = false;
    if (state.fresh) return; // nothing typed to delete
    state.entry = state.entry.replace(/\d$/, "");
    if (!/\d/.test(state.entry)) state.entry = "0";
    state.fresh = state.entry === "0";
  };

  const sign = () => {
    if (state.fresh) state.fresh = false;
    if (parseFloat(state.entry) !== 0) {
      state.entry = state.entry.startsWith("-")
        ? state.entry.slice(1)
        : "-" + state.entry;
    } else {
      state.entry = "0";
      state.fresh = true;
    }
  };

  /* ---------- key handling ---------- */

  const press = (key) => {
    // Any key press while in error state resets the calculator (like the
    // original Santronic: after an error, a new digit starts from scratch).
    if (state.error) {
      clearAll();
      return render();
    }

    switch (key) {
      case "C": clearAll(); break;
      case "CE": clearEntry(); break;
      case "DEL": backspace(); break;

      case "NEG": sign(); break;

      case "PI":
        state.entry = "3.14159265359";
        state.fresh = false;
        break;

      case "SQRT": {
        const v = parseFloat(state.entry);
        if (v < 0) return fail(); // sqrt of a negative number -> Error
        state.entry = toStr(Math.sqrt(v));
        state.fresh = false;
        break;
      }

      case "%": {
        if (state.op && state.acc !== null) {
          // In a chain like "200 + 5 %", % means "5% of 200".
          state.entry = toStr((state.acc * parseFloat(state.entry)) / 100);
        } else {
          state.entry = toStr(parseFloat(state.entry) / 100);
        }
        state.fresh = false;
        break;
      }

      case ".":
        if (state.fresh) {
          state.entry = "0.";
          state.fresh = false;
        } else if (!state.entry.includes(".")) {
          state.entry += ".";
        }
        break;

      case "+": case "-": case "*": case "/": case "=": {
        if (!state.op) {
          if (key === "=") break; // "=" with no pending operation: no-op
          state.acc = parseFloat(state.entry);
          state.op = key;
          state.fresh = true;
        } else if (state.fresh) {
          // operator right after an operator ("5 + +") just replaces the
          // pending operator instead of evaluating
          state.op = key === "=" ? null : key;
          state.fresh = true;
        } else {
          if (!chain()) return; // invalid operation -> "Error" is shown
          state.op = key === "=" ? null : key;
          state.fresh = true;
        }
        break;
      }

      default: {
        // digit
        const digits = state.entry.replace(/[-.]/g, "").length;
        if (state.fresh) {
          state.entry = key;
          state.fresh = false;
        } else if (digits < MAX_DIGITS) {
          state.entry += key;
        }
      }
    }
    render();
  };

  /* ---------- wiring ---------- */

  // Clicks / taps on the pad.
  padEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (btn) press(btn.dataset.key);
  });

  // Keyboard support.
  const KEY_MAP = {
    "+": "+", "-": "-", "*": "*", x: "*", X: "*", "×": "*", "/": "/", "÷": "/",
    "=": "=", Enter: "=", "%": "%", ".": ".", ",": ".",
    c: "C", C: "C", Backspace: "DEL", Escape: "CE",
    p: "PI", P: "PI", s: "SQRT", S: "SQRT",
    n: "NEG", N: "NEG",
  };

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let key = null;
    if (isNum(e.key)) key = e.key;
    else if (KEY_MAP[e.key]) key = KEY_MAP[e.key];
    if (!key) return;
    e.preventDefault();
    press(key);

    // flash the on-screen key for visual feedback
    const btn = padEl.querySelector(`button[data-key="${key}"]`);
    if (btn) {
      btn.classList.add("pressed");
      setTimeout(() => btn.classList.remove("pressed"), 120);
    }
  });

  render();
})();

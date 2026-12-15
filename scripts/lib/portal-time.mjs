// Loads the ORIGINAL portal's createFilename() and its date helpers from
// research/source/cwmapping3_4326.min.js into a vm, so our port can be compared with it.
// The original reads the clock and the local timezone; callers pin both (see gen-time-fixtures.mjs).
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FUNCS = [
  "createFilename",
  "createDate",
  "DOY",
  "dayNo",
  "dateFromJDay",
  "millify",
  "getSWeek",
  "getSMonth",
  "getEcnMonth",
  "getNasaWeek",
  "getmidMonth",
  "addZero",
  "addZeroJDay",
  "parseDate",
  "formatDate",
];
const VARS = ["weeks", "nasaweeks", "months", "monthdays", "tenminutes"];

export function extractFunction(src, name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(`function ${name} not found in portal source`);
  let depth = 0;
  for (let k = src.indexOf("{", i); k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}" && --depth === 0) return src.slice(i, k + 1);
  }
  throw new Error(`unbalanced braces in ${name}`);
}

function extractVar(src, name) {
  const m = new RegExp(`var ${name}=(\\[[^\\]]*\\]);`).exec(src);
  if (!m) throw new Error(`var ${name} not found in portal source`);
  return `var ${name}=${m[1]};`;
}

/**
 * Returns createFilename(product, "YYYY-MM-DD", hour?, minute?) bound to a pinned clock.
 * `now` is the moment the portal "runs" at; it affects DOY() for dates in the current year.
 */
export function loadPortalTime(sourcePath, now) {
  const src = readFileSync(sourcePath, "utf8");
  const RealDate = Date;
  const fixed = now.getTime();
  // Date with a pinned "now", same timezone behaviour as the host process.
  function PinnedDate(...args) {
    if (!new.target) return new RealDate(fixed).toString();
    return args.length ? new RealDate(...args) : new RealDate(fixed);
  }
  PinnedDate.prototype = RealDate.prototype;
  PinnedDate.now = () => fixed;
  PinnedDate.UTC = RealDate.UTC;
  PinnedDate.parse = RealDate.parse;
  const ctx = vm.createContext({
    Date: PinnedDate,
    Math,
    String,
    Number,
    isNaN,
    activeHour: "00",
    activeMinute: "00",
    activeMillidate: 0,
  });
  // formatDate is used by dateFromJDay; it may live in another file, so provide the portal's YYYY-MM-DD.
  let code = VARS.map((v) => extractVar(src, v)).join("\n");
  for (const f of FUNCS) {
    try {
      code += "\n" + extractFunction(src, f);
    } catch (e) {
      if (f !== "formatDate") throw e;
      code +=
        "\nfunction formatDate(d){return d.getFullYear()+'-'+addZero(d.getMonth()+1)+'-'+addZero(d.getDate());}";
    }
  }
  vm.runInContext(code, ctx);
  return (product, date, hour = "00", minute = "00") => {
    ctx.activeHour = hour;
    ctx.activeMinute = minute;
    try {
      return { url: ctx.createFilename(product, date) ?? null };
    } catch (e) {
      return { error: String(e.message ?? e) };
    }
  };
}

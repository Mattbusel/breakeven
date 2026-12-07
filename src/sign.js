// The published dataset is a signed envelope (qstate hybrid ML-DSA-65 + SLH-DSA-SHA2-128s).
import { readFileSync } from "node:fs";
import * as q from "./qstate/qstate_notary_wasm.js";

export const SUITE = "mldsa65+slh-sha2-128s";
export const CONTEXT = "breakeven.dataset.v1";
export const ENVELOPE_VERSION = "breakeven-dataset/1";

let state = null;
function keys() {
  if (state) return state;
  q.initSync({ module: readFileSync(new URL("./qstate/qstate_notary_wasm_bg.wasm", import.meta.url)) });
  const hex = process.env.BREAKEVEN_QSTATE_SEED;
  if (!hex || hex.length !== 64) throw new Error("BREAKEVEN_QSTATE_SEED (64 hex chars) is not set");
  const seed = Buffer.from(hex, "hex");
  const pk = Buffer.from(q.public_key(seed, SUITE));
  state = { seed, pk, fingerprint: Buffer.from(q.fingerprint(pk)).toString("hex") };
  return state;
}

export function publicKey() {
  const k = keys();
  return { suite: SUITE, suite_name: q.suite_name(SUITE), context: CONTEXT, public_key_b64: k.pk.toString("base64"), fingerprint: k.fingerprint };
}

export function envelope(payload) {
  const k = keys();
  const text = JSON.stringify(payload);
  const t0 = Date.now();
  const sig = Buffer.from(q.sign(k.seed, SUITE, Buffer.from(text, "utf8"), Buffer.from(CONTEXT)));
  return { v: ENVELOPE_VERSION, suite: SUITE, context: CONTEXT, key: k.fingerprint, sign_ms: Date.now() - t0, payload: text, sig: sig.toString("base64") };
}

export function verifyEnvelope(env) {
  const k = keys();
  return q.verify(k.pk, Buffer.from(env.payload, "utf8"), Buffer.from(env.context), Buffer.from(env.sig, "base64")) === 3;
}

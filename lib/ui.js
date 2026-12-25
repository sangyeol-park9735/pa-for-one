import { KEY, BASE } from "../config.js";
import { SignSpeak } from "./signspeak.js";
import { Gate, readLink } from "./gate.js";

export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
export function say(text, bad = false) {
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
}
export function explain(err) {
  if (err.name === "NotAllowedError") return "The camera or microphone is blocked. Allow it in your browser, or try the sample.";
  if (err.name === "NotFoundError") return "No camera or microphone was found. Try the sample.";
  if (err.code === "invalid_api_key") return "Sign-Speak did not accept this key.";
  if (err.code === "quota_exceeded" || err.code === "insufficient_credits") return "This demo has used up its Sign-Speak credit.";
  return err.message || "Something went wrong. Please try again.";
}
// ---- the gate: a publishable key and the person's consent come before any call ----
const gate = new Gate(sessionStorage, KEY);
const KEY_HELP = {
  secret: "That is a secret key. PA for One refuses secret keys. Please use a publishable key (it starts with s8k_pk_).",
  unknown: "That does not look like a Sign-Speak publishable key. It should start with s8k_pk_.",
};
// A judging link carries a key after "#k=". Keep it for this tab and take it out of the address bar at once.
const link = readLink(location.hash);
let keyProblem = "";
if (link.key) {
  history.replaceState(null, "", location.pathname + location.search + link.rest);
  keyProblem = KEY_HELP[gate.offer(link.key)] ?? "";
}
function show(id) {
  for (const s of ["nokey", "consent", "setup", "board"]) $(s).hidden = s !== id;
  $("withdraw").hidden = !gate.agreed;
  scrollTo(0, 0);
  ($(id).querySelector("h2") ?? $(id).querySelector("select, input, button"))?.focus({ preventScroll: true });
}
// Calls onReady with a client once there is a key and the person has agreed.
export function start(onReady) {
  const route = () => {
    if (!gate.key) { $("keyerror").textContent = keyProblem; return show("nokey"); }
    if (!gate.agreed) return show("consent");
    onReady(new SignSpeak({ key: gate.key, base: BASE, fetch: gate.guard((...a) => fetch(...a)) }));
    show("setup");
  };
  $("keyform").onsubmit = (e) => {
    e.preventDefault();
    keyProblem = KEY_HELP[gate.offer($("key").value)] ?? "";
    $("key").value = "";
    route();
  };
  $("consentform").onsubmit = (e) => {
    e.preventDefault();
    if (!$("agree").checked) return;
    gate.agree();
    route();
  };
  $("withdraw").onclick = () => { gate.withdraw(); location.reload(); };
  route();
}
// How loud the sound is at a given second, from the sound itself.
async function loudness(blob) {
  const sound = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
  const data = sound.getChannelData(0), width = Math.round(sound.sampleRate * 0.05);
  return (t) => { const from = Math.floor(t * sound.sampleRate); let sum = 0; for (let i = from; i < from + width && i < data.length; i++) sum += data[i] ** 2; return Math.sqrt(sum / width); };
}
export async function playBlob(blob, onLevel) {
  const at = onLevel && await loudness(blob).catch(() => null);
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  try {
    await audio.play();
    if (at) (function draw() { onLevel(audio.ended ? 0 : at(audio.currentTime)); if (!audio.ended && !audio.paused) requestAnimationFrame(draw); })();
    await new Promise((r) => { audio.onended = audio.onerror = r; });
  } catch { /* Sound blocked. Everything is also on the screen. */ } finally { URL.revokeObjectURL(url); }
}

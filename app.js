import { $, el, explain, playBlob, say, start } from "./lib/ui.js";
import { openCamera, closeCamera, record } from "./lib/camera.js";
import { Listener } from "./lib/listen.js";
import { hintFor, judge, Seen, splitAnnouncements, toAlert } from "./lib/announcements.js";

const SAMPLE_TRIP = { kind: "flight", number: "218", place: "B14", destination: "Denver", name: "" };
const SAMPLE_CALLS = [
  ["default-female", "Flight seven thirty one to Boston is now boarding at gate A three."],
  ["default-male", "Please do not leave your bags unattended."],
  ["default-female", "Attention passengers on flight two eighteen to Denver. Your gate has changed. Please go to gate B twenty two. Again, please go to gate B twenty two."],
];

let api, trip, listener, seen, before, others, lock, waiting = [];
start((ready) => { api = ready; });

$("trip").onsubmit = async (e) => {
  e.preventDefault();
  $("state").textContent = "Listening"; $("level").hidden = false;
  begin(Object.fromEntries(["kind", "number", "place", "destination", "name"].map((k) => [k, $(k).value.trim()])));
  try {
    listener = new Listener({ onClip: (b) => hear(b), onLevel: (v) => { $("level").value = v; } });
    await listener.start();
    lock = await navigator.wakeLock?.request("screen").catch(() => null);
    say("Put the phone where it can hear the loudspeaker.");
  } catch (err) { end(); say(explain(err), true); }
};

$("sample").onclick = async () => {
  begin({ ...SAMPLE_TRIP }); $("state").textContent = "Sample terminal"; $("level").hidden = false;
  try {
    for (const [i, [voice, text]] of SAMPLE_CALLS.entries()) {
      if (!trip) return;
      say(`Sample terminal: announcement ${i + 1} of ${SAMPLE_CALLS.length} is playing.`);
      const sound = await api.speak(text, { voice });
      before = "";
      // As on a real phone, nothing can be known until the announcement is over.
      await playBlob(sound, (v) => { $("level").value = v; }); $("level").value = 0;
      await hear(sound);
    }
    if (trip) say("The sample is over.");
  } catch (err) { say(explain(err), true); }
};

function begin(t) {
  trip = t; seen = new Seen(); before = ""; others = 0;
  $("others").replaceChildren(); $("othercount").textContent = "0";
  $("mytrip").textContent = [`${t.kind} ${t.number}`, t.destination, t.place].filter(Boolean).join("  ·  ");
  $("setup").hidden = true; $("board").hidden = false;
}
function end() {
  listener?.stop(); listener = null; lock?.release?.(); lock = null; trip = null; waiting = [];
  $("board").hidden = true; $("setup").hidden = false; say("");
}
$("stop").onclick = end;

async function hear(blob) {
  const mine = trip;
  try {
    const { text } = await api.hear(blob, { hint: hintFor(trip) });
    if (mine !== trip || !text?.trim()) return;
    // An announcement can run across two recordings, so look at the last one as well.
    const joined = `${before} ${text}`.trim();
    before = text;
    let hit = false;
    for (const part of splitAnnouncements(joined)) {
      const found = judge(part, trip);
      if (found.match === "no") continue;
      hit = true;
      const alert = toAlert(found, trip);
      if (seen.isNew(alert)) queue({ ...alert, match: found.match, raw: part, place: found.place });
    }
    if (!hit) {
      $("othercount").textContent = ++others;
      $("others").prepend(el("li", { textContent: text }));
    }
  } catch (err) { say(explain(err), true); }
}

function queue(alert) {
  alert.clip = api.sign(alert.signed).then((j) => j.output.url).catch(() => null);
  waiting.push(alert);
  if (!$("alert").open) show();
}
async function show() {
  const a = waiting[0];
  if (!a) return;
  if (a.place && a.match === "yes") {
    trip = Object.assign(trip, { place: a.place.code });
    $("mytrip").textContent = [`${trip.kind} ${trip.number}`, trip.destination, trip.place].filter(Boolean).join("  ·  ");
  }
  $("guess").hidden = a.match !== "maybe";
  $("big").textContent = a.big; $("plain").textContent = a.signed; $("raw").textContent = a.raw;
  $("alert").dataset.urgent = a.urgent;
  $("avatar").hidden = true; $("wait").hidden = false; $("wait").textContent = "Signing this for you…";
  $("alert").showModal();
  navigator.vibrate?.(a.urgent ? [400, 150, 400, 150, 800] : [300]);
  const url = await a.clip;
  if (waiting[0] !== a) return;
  if (url) { $("avatar").src = url; $("avatar").hidden = false; $("wait").hidden = true; }
  else $("wait").textContent = "The signed version did not load. The words are below.";
}
$("alert").onclose = () => { waiting.shift(); show(); };
$("ok").onclick = () => $("alert").close();

// ---- the other direction: sign a question, staff read or hear it ----
$("ask").onclick = () => { listener?.pause(); $("said").textContent = ""; $("speak").hidden = true; $("desk").showModal(); };
$("deskclose").onclick = () => $("desk").close();
$("desk").onclose = () => { stopRec?.(); closeCamera($("cam")); listener?.resume(); };
let stopRec = null;
$("rec").onclick = async () => {
  if (stopRec) return stopRec();
  let file;
  try {
    $("speak").hidden = true; $("said").textContent = "";
    $("cam").hidden = false;
    const rec = record(await openCamera($("cam")), { maxMs: 20000 });
    stopRec = rec.stop;
    $("rec").textContent = "Done signing";
    const blob = await rec.done;
    stopRec = null; closeCamera($("cam")); $("cam").hidden = true;
    if (!$("desk").open) return;
    $("rec").disabled = true; $("said").textContent = "Reading your signing…";
    file = await api.upload(blob);
    const { text } = await api.readSigning(file.id, { model: "iris.5.glance", hint: hintFor(trip) });
    $("said").textContent = text || "No signing was found. Please try again.";
    $("speak").hidden = !text;
  } catch (err) { $("said").textContent = explain(err); } finally {
    stopRec = null; $("rec").disabled = false; $("rec").textContent = "Sign again";
    if (file) api.deleteFile(file.id).catch(() => {});
  }
};
$("speak").onclick = async () => { try { await playBlob(await api.speak($("said").textContent)); } catch (err) { say(explain(err), true); } };

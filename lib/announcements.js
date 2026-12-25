// Finds the one announcement that is about your trip.

const DIGITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const LETTERS = { bee: "b", be: "b", see: "c", sea: "c", dee: "d", gee: "g", ay: "a", hey: "a", alpha: "a", bravo: "b", charlie: "c", delta: "d", echo: "e", foxtrot: "f" };

// "two eighteen" -> 218, "forty two" -> 42, "one oh five" -> 105, "two hundred five" -> 205
export function wordsToNumbers(text) {
  const out = [];
  let run = "";
  let tens = false;
  let hundred = false;
  const flush = () => { if (run) out.push(String(Number(run))); run = ""; tens = hundred = false; };
  // "flight 2-1-8" and "flight 2 18" are one number.
  const joined = text.toLowerCase().replace(/\b(flight|train|bus|number|service)\s+\d{1,2}(?:[- ]\d{1,2})+\b/g, (m, kind) => `${kind} ${m.slice(kind.length).replace(/\D/g, "")}`);
  for (const w of joined.replace(/-/g, " ").split(/\s+/).filter(Boolean)) {
    const bare = w.replace(/[^a-z0-9]/g, "");
    const ends = /[.,!?;:]$/.test(w);
    if (bare in DIGITS || bare in TEENS || bare in TENS) {
      const n = DIGITS[bare] ?? TEENS[bare] ?? TENS[bare];
      if (tens && bare in DIGITS && n > 0) run = run.slice(0, -1) + n;
      else if (hundred) run = String(Number(run) + n);
      else run += String(n);
      hundred = hundred && bare in TENS;
      tens = bare in TENS;
    } else if (bare === "hundred" && run) {
      run = String(Number(run) * 100); hundred = true; tens = false;
    } else if (bare === "and" && hundred) {
      continue;
    } else { flush(); out.push(w); continue; }
    if (ends) { flush(); out[out.length - 1] += w.at(-1); }
  }
  flush();
  // The speech model sometimes writes "gate B twenty two" as "Fate b twenty two" or "Debut twenty two".
  // Only fix that in front of a gate code.
  return out.join(" ")
    .replace(/\bdebut(?=\s+\d{1,3}\b)/gi, "gate b")
    .replace(/\b(?:fate|date|gait|kate|gates)(?=\s+(?:[a-z]|bee|see|sea|dee|gee|alpha|bravo|charlie|delta)\s?\d{1,3}\b)/gi, "gate");
}

const STATION = /\b(gate|track|platform)\s+(?:number\s+)?([a-z]+\s?\d{1,3}|\d{1,3}\s?[a-z]?)\b/gi;
export function placesIn(text) {
  const t = wordsToNumbers(text).replace(/\b(gate|track|platform)\s+([a-z]+)\s+(?=\d)/gi, (m, kind, l) => {
    const letter = LETTERS[l.toLowerCase()] ?? (l.length === 1 ? l : null);
    return letter ? `${kind} ${letter}` : m;
  });
  return [...t.matchAll(STATION)].map((m) => ({ kind: m[1].toLowerCase(), code: m[2].replace(/\s/g, "").toUpperCase(), index: m.index }));
}

export function numbersIn(text) {
  return [...wordsToNumbers(text).matchAll(/\b(?:flight|train|bus|number|service)\s+(?:number\s+)?(?:[a-z]{1,9}\s+)?([a-z]{0,2}\s?\d{1,4})\b/gi)]
    .map((m) => m[1].replace(/\D/g, ""));
}

// What kind of news is it? The first rule that fits wins, most urgent first.
const NEWS = [
  ["cancelled", /\bcancel+ed\b|\bcancellation\b/i],
  ["last", /\b(final|last) (boarding )?call\b|\bdoors (are|will be) clos/i],
  ["moved", /\b(gate|track|platform) change|\bnow (departing |boarding |leaving |arriving )?(from|at|on)\b|\bhas (been )?(moved|changed)\b|\bchanged? to\b/i],
  ["delayed", /\bdelay(ed)?\b|\bnew departure time\b|\brunning late\b/i],
  ["boarding", /\bboarding\b/i],
];

// One recording can hold several announcements. A new one starts where another flight or train is
// named, where someone is paged, or at an opening such as "Attention".
export function splitAnnouncements(text) {
  const parts = [];
  let numbers = [];
  for (const s of text.match(/[^.!?]+[.!?]*/g) ?? []) {
    const here = numbersIn(s);
    const fresh = here.some((n) => numbers.length && !numbers.includes(n)) || /^\s*(attention|passenger|paging|please(?!\s+(?:go|proceed|move|head)\b)|this is)\b/i.test(s);
    if (!parts.length || fresh) { parts.push(s.trim()); numbers = here; }
    else { parts[parts.length - 1] += " " + s.trim(); numbers = numbers.concat(here); }
  }
  return parts.filter(Boolean);
}

const mentions = (text, name) => Boolean(name) && new RegExp(`\\b${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);

// trip: { number, place, destination, name }
export function judge(text, trip) {
  const mine = (trip.number ?? "").replace(/\D/g, "");
  const heard = numbersIn(text);
  const places = placesIn(text);
  const numberHit = Boolean(mine) && heard.includes(String(Number(mine)));
  const paged = mentions(text, trip.name);
  const placeHit = places.some((p) => p.code === (trip.place ?? "").replace(/\s/g, "").toUpperCase());
  const cityHit = mentions(text, trip.destination);
  const otherService = heard.length > 0 && !numberHit;

  let match = "no";
  if (numberHit || paged) match = "yes";
  // Same gate or same city, and no other flight or train was named: tell the person, but say it is a guess.
  else if ((placeHit || cityHit) && !otherService) match = "maybe";
  if (match === "no") return { match };

  let news = paged && !numberHit ? "paged" : NEWS.find(([, rx]) => rx.test(text))?.[0] ?? "other";
  const known = (trip.place ?? "").replace(/\s/g, "").toUpperCase();
  const spoken = wordsToNumbers(text);
  // "It was at gate B14" and "not from gate B14" name the old place.
  const current = places.filter((p) => p.code !== known && !/\b(was|were|not|no longer)\b(?:(?!\bnow\b)[^.!?]){0,30}$/i.test(spoken.slice(0, p.index)));
  // "Flight 218 is boarding at gate B22" is a gate change if your ticket says B14, even if nobody says so.
  if (numberHit && known && current.length && (news === "boarding" || news === "other")) news = "moved";
  // "Now boarding at gate B14" is not a change when B14 is the gate you already have.
  if (news === "moved" && known && places.length && !current.length && !/\bchang|\bmoved\b/i.test(text)) news = /\bboarding\b/i.test(text) ? "boarding" : "other";
  const out = { match, news };
  if (news === "moved") {
    const to = /\b(?:to|now (?:departing |boarding |leaving |arriving )?(?:from|at|on)|from)\s+(?=(gate|track|platform))/i;
    const after = spoken.search(to);
    const target = current.find((p) => after < 0 || p.index >= after - 2) ?? current[0];
    if (target) out.place = { kind: target.kind, code: target.code };
  }
  const time = wordsToNumbers(text).match(/\b(\d{1,2}):?(\d{2})?\s?(a\.?m|p\.?m)\b/i);
  if (time && (news === "delayed" || news === "moved")) out.time = `${time[1]}${time[2] ? ":" + time[2] : ""} ${time[3].replace(".", "").toLowerCase()}`;
  const mins = wordsToNumbers(text).match(/\b(\d{1,3}) minutes?\b/i);
  if (mins && news === "delayed") out.minutes = Number(mins[1]);
  return out;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Short fixed sentences. The avatar signs these, never a raw transcript.
export function toAlert(j, trip) {
  const what = trip.kind === "train" ? "train" : trip.kind === "bus" ? "bus" : "flight";
  const lines = {
    cancelled: ["Cancelled", `Your ${what} is cancelled. Go to the desk.`],
    last: ["Last call", `Last call for your ${what}. Go now.`],
    moved: j.place ? [`${cap(j.place.kind)} ${j.place.code}`, `Your ${what} moved. Go to ${j.place.kind} ${j.place.code}.`] : ["It moved", `Your ${what} moved. Check the board for the new place.`],
    delayed: [j.time ? `Now ${j.time}` : j.minutes ? `${j.minutes} minutes late` : "Delayed",
      j.time ? `Your ${what} is late. The new time is ${j.time}.` : j.minutes ? `Your ${what} is ${j.minutes} minutes late.` : `Your ${what} is late. Check the board for the new time.`],
    boarding: ["Boarding", `Your ${what} is boarding.`],
    paged: ["They called your name", "They called your name. Go to the desk."],
    other: ["News for you", `There is news about your ${what}. Read the words on the screen.`],
  };
  const [big, signed] = lines[j.news];
  return { big, signed: j.match === "maybe" ? `Maybe this is for you. ${signed}` : signed, urgent: ["cancelled", "last", "moved", "paged"].includes(j.news) };
}

// Clips overlap so no sentence is cut in half, so the same news can be heard twice.
export class Seen {
  constructor(windowMs = 45000) { this.windowMs = windowMs; this.last = new Map(); }
  isNew(alert, now = Date.now()) {
    const t = this.last.get(alert.signed);
    this.last.set(alert.signed, now);
    return t === undefined || now - t > this.windowMs;
  }
}

export const hintFor = (trip) =>
  ["Station or airport announcements.", trip.number && `${cap(trip.kind || "flight")} ${trip.number}.`, trip.place && `Gate or track ${trip.place}.`, trip.destination && `To ${trip.destination}.`, trip.name && `Passenger ${trip.name}.`].filter(Boolean).join(" ");

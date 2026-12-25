import test from "node:test";
import assert from "node:assert/strict";
import { judge, numbersIn, placesIn, Seen, splitAnnouncements, toAlert, wordsToNumbers } from "../lib/announcements.js";

const trip = { kind: "flight", number: "UA 218", place: "B14", destination: "Denver", name: "Jordan Lee" };
const alertFor = (t, tr = trip) => { const j = judge(t, tr); return j.match === "no" ? null : toAlert(j, tr); };

test("spoken numbers", () => {
  assert.equal(wordsToNumbers("flight two eighteen"), "flight 218");
  assert.equal(wordsToNumbers("flight two one eight."), "flight 218.");
  assert.equal(wordsToNumbers("track forty-two"), "track 42");
  assert.equal(wordsToNumbers("train one oh five to"), "train 105 to");
  assert.equal(wordsToNumbers("flight two hundred and five"), "flight 205");
  assert.equal(wordsToNumbers("flight twelve twenty"), "flight 1220");
});

test("gates are read however the speech model writes them", () => {
  for (const t of ["gate B22", "Gate B 22", "gate bee twenty-two", "gate Bravo twenty two"]) assert.equal(placesIn(t)[0]?.code, "B22", t);
  assert.equal(placesIn("Track 7.")[0].code, "7");
  assert.deepEqual(numbersIn("United flight 218 and flight number 90"), ["218", "90"]);
});

test("a gate change for my flight", () => {
  const a = alertFor("Attention passengers on United flight two eighteen to Denver. Your gate has changed from B14 to gate bee twenty two.");
  assert.equal(a.big, "Gate B22");
  assert.equal(a.signed, "Your flight moved. Go to gate B22.");
  assert.equal(a.urgent, true);
});

test("other people's news stays quiet", () => {
  assert.equal(alertFor("Flight 731 to Boston is now boarding at gate A3."), null);
  assert.equal(alertFor("Flight 731 to Denver is cancelled."), null);
  assert.equal(alertFor("Please do not leave bags unattended."), null);
  assert.equal(alertFor("Flight 2180 is cancelled."), null);
});

test("same gate with no flight number is marked as a guess", () => {
  const a = alertFor("Final boarding call at gate B14.");
  assert.match(a.signed, /^Maybe this is for you\. Last call/);
});

test("delays, cancellations, boarding and paging", () => {
  assert.equal(alertFor("Flight 218 is delayed. The new departure time is 4:35 pm.").signed, "Your flight is late. The new time is 4:35 pm.");
  assert.equal(alertFor("Flight 218 is delayed by forty five minutes.").signed, "Your flight is 45 minutes late.");
  assert.equal(alertFor("Flight 218 has been canceled.").big, "Cancelled");
  assert.equal(alertFor("Flight 218 is now boarding all groups.").big, "Boarding");
  assert.equal(alertFor("Passenger Jordan Lee, please come to the desk.").big, "They called your name");
});

test("trains and tracks", () => {
  const t = { kind: "train", number: "171", place: "", destination: "Boston" };
  assert.equal(alertFor("Train one seventy one to Boston is now departing from track nine.", t).signed, "Your train moved. Go to track 9.");
});

test("the same news is not shown twice in a row", () => {
  const s = new Seen(1000);
  const a = { signed: "x" };
  assert.equal(s.isNew(a, 0), true);
  assert.equal(s.isNew(a, 500), false);
  assert.equal(s.isNew(a, 5000), true);
});

test("two announcements in one recording are kept apart", () => {
  const parts = splitAnnouncements("Flight 731 is cancelled. Go to the desk. Flight 218 to Denver is now boarding. Flight 218 is boarding group two.");
  assert.equal(parts.length, 2);
  assert.equal(alertFor(parts[0]), null);
  assert.equal(alertFor(parts[1]).big, "Boarding");
  assert.equal(splitAnnouncements("Attention passengers on flight 218. Your gate has changed. It is now gate B22.").length, 1);
});

test("the new gate wins over the old one", () => {
  for (const line of [
    "Flight 2-1-8 was at gate B14 and is now at gate B22.",
    "Flight 218 will not leave from gate B14. It is now at gate B22.",
    "Flight 2 18 is boarding at gate B22.",
  ]) assert.equal(alertFor(line).signed, "Your flight moved. Go to gate B22.", line);
  assert.equal(alertFor("Flight 218 is now boarding at gate B14.").big, "Boarding");
  assert.equal(alertFor("Flight 731 was at gate B22 and is now at gate B14."), null);
});

test("a misheard gate is still a gate", () => {
  // words Sign-Speak's speech model returned in live checks
  assert.equal(alertFor("Flight two eighteen is now departing from Fate b twenty two.").signed, "Your flight moved. Go to gate B22.");
  assert.equal(alertFor("Flight two eighteen is now departing from Debut twenty two.").signed, "Your flight moved. Go to gate B22.");
  assert.equal(placesIn("gates c thirty")[0].code, "C30");
  assert.equal(placesIn("The new date is 22 May.").length, 0);
});
test("a direction that follows the news belongs to it", () => {
  const parts = splitAnnouncements("Attention passengers on flight 218 to Denver. Your gate has changed. Please go to gate B22. Again, please go to gate B22.");
  assert.equal(parts.length, 1);
  assert.equal(alertFor(parts[0]).signed, "Your flight moved. Go to gate B22.");
  assert.equal(splitAnnouncements("Flight 218 is boarding. Please do not leave bags unattended.").length, 2);
});
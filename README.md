# PA for One

Your phone listens to the loudspeaker. When the news is about your trip, it signs it to you.

PA for One was built for the IRIS 5 Hackathon. It runs in the browser, with no build step and no server of its own. Every language step is done by the Sign-Speak API.

## Why

A gate change is often said once, out loud, to a whole terminal. A Deaf traveler can miss it. Turning every announcement into text is not much help either, because a terminal talks all day. PA for One keeps quiet about other people's flights and signs the one that is yours.

## Try it

**Judges:** open the prototype link in the submission form. It ends in `#k=...`. That is a publishable key with a credit cap, made only for judging. The page keeps the key for that tab and takes it out of the address bar.

1. Read the first screen and agree. Nothing is sent to Sign-Speak before that.
2. Press **Try a sample terminal** with the sound on. Three announcements play. Only the third is about flight 218, and only that one opens the yellow card. The other two go to "Heard, but not about you".
3. Try your own: enter a flight number, press **Start listening**, and read out an announcement with that number.
4. **Ask the desk** goes the other way. Sign a question, and staff can read it or hear it.

Opened without a key, the page only says what it is and offers a field for your own publishable key. The deployed page carries no key, so it is not a public service.

## Run it yourself

You need Node 20 or newer and a Sign-Speak **publishable** key (`s8k_pk_...`).

```
npm test        # 19 unit tests, no network
npm start       # serves this folder at http://localhost:8080
```

Then open `http://localhost:8080/#k=YOUR_PUBLISHABLE_KEY`, or open the page and paste the key into the field.

`config.js` ships with an empty key on purpose. Secret keys (`s8k_sk_`) are refused by the code, because they do not belong in a browser.

## How it works

| Step | Code | Sign-Speak API |
|---|---|---|
| Consent comes first. A wrapper around `fetch` rejects every call until the person has agreed. | `lib/gate.js` | none |
| The phone makes 11-second recordings that overlap by 1.5 seconds. Silent ones are thrown away on the phone. | `lib/listen.js` | none |
| Each recording is written down, with your number and gate as a spelling hint. | `hear` in `lib/signspeak.js` | `POST /audio/transcriptions` with `asr.1` |
| Plain code decides: yours, maybe yours, or not yours. No model takes part in that step. | `lib/announcements.js` | none |
| A match opens one large card and signs one short sentence. | `sign` | `POST /sign/generations` with `slg.3.md` |
| Ask the desk reads a signed question, then deletes the clip. | `upload`, `readSigning`, `deleteFile` | `POST /files`, `POST /sign/translations` with `iris.5.glance`, `DELETE /files/{id}` |
| Staff can hear the question. The sample terminal uses the same voices. | `speak` | `POST /audio/speech` with `tts.1` |

## What has been checked

- `npm test` covers the consent gate, the key rules, spoken numbers, changed gates, delays, cancelled trips, paging by name, repeated calls and other people's flights. Two cases are real mistakes from live runs, where "gate B twenty two" came back as "Fate b twenty two" and "Debut twenty two".
- The whole flow was run against the live API in Chrome on a desktop, by script: the sample terminal, listening through the microphone with a recorded announcement fed in as the sound, and Ask the desk with a video file fed in as the camera. That video showed avatar signing, not a person.

Not checked yet: a real terminal, phones, Safari and Firefox, screen readers, and use by Deaf travelers. The last one matters most.

## Privacy

- While it listens, sound goes to Sign-Speak to be written down. Your trip details go along as a hint.
- The video from Ask the desk goes to Sign-Speak to be read. PA for One asks Sign-Speak to delete it afterwards.
- PA for One has no server and keeps nothing. Your agreement and the key last for one browser tab, and the footer has a button to withdraw.
- Sign-Speak's terms let it use what it receives to run and improve its services, including to train its AI. The first screen says so before anything is sent.

## Limits

- A noisy hall can hide an announcement. Keep checking the board.
- Ask the desk can misread a question. In one run, "Where is gate B22?" came back as "He went to Gate B22." The words are shown before anything is said out loud, and there is a button to sign again.
- News arrives some seconds after it is spoken, because the recording has to end first.
- The page has to stay open with the screen on.
- The first screen is in written English only. We tried a signed version, but IRIS 5 read it back with a different meaning, so it was left out.
- PA for One is for everyday travel news. It is not for medical, legal, financial or emergency matters.

The signing avatars and the models are Sign-Speak's.

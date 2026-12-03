# MaryTTS

Gives Gladys a free, local voice with **MaryTTS**, the open-source
text-to-speech server of the DFKI (German Research Center for Artificial
Intelligence) and of Saarland University. It runs on a machine of your network,
without Internet and without graphics card: the texts stay at home. The scene
announcements are spoken by it on your speakers.

## What you get

- A **voice for Gladys** (Gladys 5.3.0 or later): once selected, the **Talk on a
  speaker** scene action speaks with MaryTTS on your speakers (Sonos, Google
  Cast, AirPlay…).
- **French, English and German** voices (MaryTTS has no Spanish voice: see
  Limits). Each user hears their language, with the voice set for it.
- **One voice per language**, chosen among those installed on your server (the
  first one of the language by default), a **speed** and an optional **audio
  effect** (robot, whisper, stadium, chorus, jet pilot).
- **Test the voice**, **Show the voices** and **Check the server** buttons in
  the configuration.
- Two scene triggers: **MaryTTS server unavailable** and **MaryTTS server
  back**, for example to be warned when announcements can no longer be spoken.

## Before you start

- Run a MaryTTS 5.x server on a machine of your network. The simplest is the
  Docker image of the community, which already holds French, English and
  German voices (about 400 MB, 500 MB of memory):
  `docker run -d --restart unless-stopped -p 59125:59125 synesthesiam/marytts:5.2`.
- Or install MaryTTS by hand from
  [github.com/marytts/marytts](https://github.com/marytts/marytts) (Java), then
  add voices with its installer.
- The server listens on port **59125**. Its web page at `http://<host>:59125`
  lets you try the voices.
- Not affiliated with the DFKI nor with the MaryTTS project.

## Configuration

1. Install the integration, then open its **Configuration** tab.
2. **Server address**: the address of your MaryTTS server, for example
   `http://<host>:59125`. A bare `host:port` is completed with `http://`.
3. **Voice for French / English / German / Spanish** (optional): the name of a
   voice installed on the server, for example `upmc-pierre-hsmm`,
   `cmu-slt-hsmm` or `dfki-pavoque-neutral-hsmm`. Empty: the first voice of the
   server in that language.
4. **Speed** (much slower to much faster) and **Audio effect** (none by
   default).
5. Save, then press **Show the voices** to see the voices of the server,
   **Check the server** to see its version, and **Test the voice** to check
   that a clip comes back (seconds of sound and time taken; the button does not
   play it).
6. Open **Integrations → Artificial Intelligence** and choose MaryTTS in the
   **Voice** card.

## Using it in scenes

Add a **Talk on a speaker** action to a scene, pick a speaker and type the
text. Gladys asks this integration for the clip, then serves it to the speaker
on your local network.

The triggers **MaryTTS server unavailable** (the server stopped answering) and
**MaryTTS server back** start a scene, for example to send you a message. The
server is checked every 5 minutes.

The voice assistant of Gladys stays text-only with a voice integration: its
page runs over HTTPS, and the clip is served over the local network in HTTP,
which the browser blocks. This is a limit of Gladys, the same for every voice
integration.

## Limits

- **No Spanish voice** in MaryTTS: an announcement in Spanish fails, unless you
  set any voice in **Voice for Spanish** (it then reads Spanish with its own
  accent).
- The voices of MaryTTS are clear but synthetic, older than neural voices.
- **Gladys waits 30 seconds** for the clip. MaryTTS is fast: measured, 0.3 s
  for a sentence, 7 to 15 s for the 2,000 characters Gladys allows.
- The clips are WAV (16 or 48 kHz depending on the voice). Gladys refuses clips
  over 5 MB: a longer clip is resampled to a lower rate.
- A clip already made (same text, voice, speed and effect) is kept in memory
  (the 16 latest), and one announcement on several speakers asks the server
  once.
- The speed applies through SSML; the effect is applied by MaryTTS to the whole
  clip.

## Troubleshooting

- **Supervision** shows whether the server answers, its version and its number
  of voices.
- A failed announcement is written in the **logs** of the integration, with
  the reason the server gave (voice not installed, no answer in time…). The text
  spoken is never written.
- "Cannot be reached": check the address and the port (59125 by default), and
  that the port of the container is published.
- "Not installed": the voice name has a typo, or the voice was removed from the
  server. **Show the voices** gives the exact names.
- More details in debug: set the log level of the integration to debug.

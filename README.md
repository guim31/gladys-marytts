# Gladys MaryTTS

A text-to-speech provider for [Gladys Assistant](https://gladysassistant.com)
(5.3.0 or later) that speaks with [**MaryTTS**](https://github.com/marytts/marytts),
the open-source text-to-speech server of the DFKI and Saarland University, run
on your own network. No cloud, no graphics card: once selected as the voice of
Gladys, the scene announcements are spoken by your MaryTTS server on your
speakers.

## Features

- French, English and German voices (and any other language installed on the
  server); a voice per language of Gladys, chosen among those of the server
  (`/voices`), or the first one of the language by default.
- A speed (through SSML `prosody rate`) and an optional audio effect of MaryTTS
  (robot, whisper, stadium, chorus, jet pilot).
- **Test the voice**, **Show the voices** and **Check the server** buttons.
- Status in Supervision, checked every 5 minutes with `/version` and `/voices`
  (never a synthesis), and scene triggers **MaryTTS server unavailable** /
  **MaryTTS server back**.
- A clip over the 5 MB Gladys accepts is resampled; one announcement on
  several speakers asks the server once; the 16 latest clips are kept in
  memory. The texts are never written to the logs.

## Requirements

- Gladys Assistant 5.3.0 or later.
- A MaryTTS 5.x server reachable from Gladys, for example
  `docker run -d -p 59125:59125 synesthesiam/marytts:5.2` (French, English and
  German voices, about 500 MB of memory).

## Installation

In Gladys, open **Integrations → Install from GitHub** and enter
`https://github.com/guim31/gladys-marytts`. Then fill the server address
(`http://<host>:59125`) and, if you like, a voice per language, a speed and an
effect, save, and choose MaryTTS in **Integrations → Artificial Intelligence →
Voice**. The full guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)).

## Limits

- MaryTTS has no Spanish voice: a Spanish announcement fails unless a voice of
  another language is set for Spanish.
- The voices (HMM) are clear but synthetic.
- Gladys waits 30 seconds for a clip; MaryTTS is fast (measured: 0.3 s for a
  sentence, 7 to 15 s for 2,000 characters).
- Tested for real against `synesthesiam/marytts:5.2` (MaryTTS 5.2, 19 voices);
  not tested on a real Gladys instance with real speakers. Feedback welcome.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests never touch the network: `test/fixtures/marytts/` holds real answers
of MaryTTS 5.2 (voice list, version, WAV clips in French and English, errors).
See [`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [MaryTTS](https://github.com/marytts/marytts) by the DFKI and Saarland
  University (LGPL-3.0), and the Docker image
  [synesthesiam/docker-marytts](https://github.com/synesthesiam/docker-marytts),
  used for the real tests and the fixtures. The voices have their own licenses.
- Cover: the MaryTTS logo, from the
  [MaryTTS repository](https://github.com/marytts/marytts).
- Built on the official
  [JavaScript template](https://github.com/GladysAssistant/integration-template-js)
  and [SDK](https://github.com/GladysAssistant/integration-sdk-js) of Gladys,
  and on the shape of [gladys-pocket-tts](https://github.com/guim31/gladys-pocket-tts).

Not affiliated with the DFKI nor with the MaryTTS project.

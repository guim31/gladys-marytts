# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-03

### Added

- MaryTTS as the voice of Gladys (5.3.0 or later): the scene announcements are
  spoken by a MaryTTS 5.x server of your network, without Internet.
- A voice per language (French, English, German, Spanish), chosen among the
  voices of the server or the first one of the language; a speed and an
  optional audio effect (robot, whisper, stadium, chorus, jet pilot).
- **Test the voice**, **Show the voices** and **Check the server** buttons.
- Status in Supervision and scene triggers **MaryTTS server unavailable** /
  **MaryTTS server back**, the server being checked every 5 minutes.
- WAV clips resampled when over the 5 MB Gladys accepts; one announcement on
  several speakers asks the server once.
- Documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-marytts/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-marytts/releases/tag/v1.0.0

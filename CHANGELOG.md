# Changelog

All the notable changes of DisTube are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.2.12]

### Fixed

- A failed `play()` no longer leaves an empty queue behind: the cleanup in `play()` checked
  `hasPlayTask`, which always saw the play task the call itself had queued, so `queue.remove()`
  never ran. The emptied queue stayed in the manager and a later queue viewer rendered a missing
  current song. `TaskQueue` now exposes `hasPendingPlayTask` (an `isPlay` task queued behind the
  running one) and `play()` uses it for the cleanup.

## [6.2.11]

### Fixed

- The crossfade swap is synchronized with the media clock instead of the wall clock: the
  transition stream now starts at the fade boundary. A boundary timer that fired early skipped
  audio, and one that fired late replayed audio; the swap now waits (bounded to 4 seconds) for the
  media clock to reach the boundary and only falls back when the playback is stalled.
- A crossfade transition stream is no longer spawned when resolving the next song takes longer than
  the remaining time before the fade: the stream was killed immediately, which also left an
  abandoned source session (notably a SABR session) behind.

## [6.2.10]

### Fixed

- Crossfade scheduling is idempotent: arming the same schedule twice (the library right after
  `playSong`, the bot after loading the guild settings) no longer cancels the first warm-up and
  spawns a second transition stream and its sources.
- The fading-out crossfade input is padded with silence to the fade duration: when the media ended
  slightly before the rounded song duration, `acrossfade` received less than the fade duration and
  emitted no frame, which aborted the transition as "not ready".

## [6.2.9]

### Added

- `primaryStartTime` in `PreparedCrossfadeInput` and `CrossfadeStreamOptions`: the media timestamp (in seconds) the fading-out input is trimmed to before the crossfade begins.

### Fixed

- Crossfade transitions no longer replay the end of the fading-out song when its source cannot start the stream at an arbitrary position: the input is now trimmed to the fade boundary on the media's own timeline (`-copyts` + `atrim`), instead of starting the fade at the boundary the source happened to deliver.

## [6.2.8]

### Fixed

- Automatically schedule crossfade in `Queue.addToQueue()` and `Queue.shuffle()`: songs enqueued or reordered while a track is already playing now properly arm the crossfade transition timer.

## [6.2.7]

This release backports high-value core stability and playback improvements from upstream PR [skick1234/DisTube#354](https://github.com/skick1234/DisTube/pull/354).

### Added

- `autoplayAttempts` option in `DisTubeOptions` (defaults to `3`), enabling automatic retries with alternative related songs when an autoplay track fails to play (Upstream commit `b43832b`).
- `DisTubeError.is(error)` type guard and `transient?: boolean` property on `DisTubeError` to distinguish recoverable network failures.
- `retryRequest(fn, retries, delay)` and `isTransientFailure(error)` utility helpers to automatically retry transient network errors like HTTP 408, 500, 502, 503, 504, ECONNRESET, and ETIMEDOUT (Upstream commit `5a4cf6f`).

### Changed

- Fallback stream resolution now uses smart duration matching: when searching for playable alternative streams across plugins, candidates with durations matching within ±5 seconds of the target song are preferred, avoiding short previews and mismatched uploads (Upstream commit `8bf9edf`).
- `Queue.addToQueue` immediately aborts any in-flight autoplay lookup via an `AbortController`, ensuring user-enqueued tracks always take immediate precedence over pending autoplay queries (Upstream commit `aecf2ae`).
- `Queue.seek(time)` bounds seek position against the actively playing fallback stream's duration rather than the original unplayable metadata duration, preventing playback stalls on truncated fallback audio (Upstream commit `0054a97`).
- `DisTubeHandler.followRedirectLink` now wraps redirect resolution in `retryRequest` to withstand transient network hiccups (Upstream commit `5a4cf6f`).

## [6.2.6]

This version removes a permanent deadlock that killed a queue when the last song failed to play.

### Fixed

- Stop the voice and remove the queue directly when a playing error empties the queue (in
  `QueueManager.playSong` and `#handlePlayingError`). The previous `queue.stop()` call queued a task
  on the `_taskQueue` that was already locked by the failing task, so the queue could never finish
  stopping: it hung mid-teardown, never emitted `deleteQueue` and left the host's controller message
  stale forever.

## [6.2.5]

This version removes audible and noisy artifacts of the crossfade path when fading loud, high-RMS tracks.

### Fixed

- Avoid catastrophic 16-bit integer polarity wrap-around and hard clipping when crossfading loud EDM/dariacore/hyperflip tracks.
- Normalize inputs to 32-bit float (`sample_fmts=fltp`) before the `acrossfade` filter so equal-power curves sum without wrapping at ±32767.
- Add `alimiter=limit=0.95:attack=5:release=50:level=disabled` right after `acrossfade` to keep peaks below 0 dBFS before PCM output.

## [6.2.4]

This version removes two audible and noisy artifacts of the crossfade path.

### Fixed

- Apply the queue volume to a stream at the moment it is created, not only when it is played. The
  volume transformer processes each chunk when it is written, so a stream that buffered PCM during a
  warm-up (a preloaded song or the crossfade transition stream, which is prepared tens of seconds in
  advance) played its buffered beginning at full volume: the merge surfaced as a burst roughly as
  loud as the difference between the default volume and 100% (about +10 dB at volume 50) right at the
  fade boundary, before the correct gain took over.
- Ignore `ERR_STREAM_PREMATURE_CLOSE` on a transition stream. `@discordjs/voice` destroys the audio
  resource pipeline of the previous stream when the player switches resources, and that teardown is
  reported on the outgoing stream as a premature close. It is a normal hand-over, not a crossfade
  failure, so it is no longer debugged as one; a warm-up stream that was torn down that way is still
  dropped so it is never swapped in.
- Export `volumeToGain`, the function that converts a volume percentage into the gain applied to the
  PCM stream, so hosts can prepare a stream with the same curve as `DisTubeVoice`.

## [6.2.3]

This version makes a dying crossfade transition stream diagnosable instead of crashing the host
process silently.

### Fixed

- Attach an error listener to the warmed-up transition stream. A transition FFmpeg that died early
  (for example on a hostile input) used to emit on an event with no listener, crashing the host
  process with an unhandled error, before aborting the crossfade into the regular transition path.
  The queue now clears its crossfade state on the failure.
- Include the last FFmpeg stderr lines in the `FFMPEG_EXITED` error. An exit code alone (for example
  `234`, which is an `EINVAL` truncated to 8 bits on POSIX) does not explain the failure; the
  attached output names the exact FFmpeg error that killed the process.

## [6.2.2]

This version makes the crossfade viable on sources whose playlists cannot be fast-seeked. A new
`crossfade.preparePrimaryInput` option rewrites the fading-out song's FFmpeg input right before the
transition stream is spawned, so bots can replace a seek-hostile stream url with one that starts a
few seconds before the fade boundary instead.

### Added

- `crossfade.preparePrimaryInput`: an optional adapter invoked with the fading-out song's stream url
  and the fade boundary (in seconds), returning a replacement input url along with the seek offset
  inside it and its own FFmpeg input options (which replace the default streaming-oriented ones).
  Streaming inputs that cannot fast-seek — HLS playlists, for example — force FFmpeg to re-download
  the whole stream and discard everything before the seek position, which can miss the swap window
  on slow sources; the adapter lets a host trim the input down to the tail of the song beforehand.
- `CrossfadeStreamOptions.primaryInputArgs`: FFmpeg input options that replace the default options of
  the first (fading out) input of the transition stream.
- Failures inside the adapter fall back to the original url, and all flows without an adapter keep
  their previous behavior.

## [6.2.1]

This patch hardens the crossfade against slow sources. A transition stream that has not produced any
audio when the fade window opens no longer takes over the playback: the queue aborts the crossfade
and keeps the regular transition, so the song never sits in the buffering state waiting for FFmpeg.

### Fixed

- Never swap in a transition stream with no audio yet. A warmed-up crossfade stream that stayed
  silent at the fade boundary used to leave the player buffering until FFmpeg caught up, and the
  stuck-track watchdog then skipped the song on slow sources.
- Arm the fade boundary from the playback position that is read after the preload await, so a slow
  preload cannot push the swap past the drift tolerance.

## [6.2.0]

This version introduces audio crossfade between consecutive songs. Instead of a hard switch between
two streams, a queue can seamlessly mix the fading out song with the fading in song using a single
transition stream powered by FFmpeg's `acrossfade` filter.

The transition stream is pre-spawned before the fade window begins so that both inputs are buffered
ahead of time, ensuring the crossfade starts on schedule without network stalls or decoding delays.

### Added

- The `crossfade` option on DisTube, accepting an object with:
  - `duration`: the default crossfade duration in seconds for new queues (disabled by default, `0`).
  - `curve`: the FFmpeg `acrossfade` fade curve (default `"qsin"`, equal-power).
  - `warmup`: the number of seconds before the fade window when the transition stream is spawned
    to warm up its buffers (default `5` seconds).
- `Queue#crossfade` property (`0` to `12` seconds) to configure or toggle crossfade per queue at runtime.
- `Queue#scheduleCrossfade()` to re-arm the crossfade transition immediately if `Queue#crossfade` is modified mid-song.
- `CrossfadeOptions` and `CrossfadeStreamOptions` exported types.

### Fixed

- Resolved file URLs with Windows drive letters (`file:///C:/...`) and UNC network shares properly
  when decoding local audio files with FFmpeg.

## [6.1.0]

This version adds the events that the playback and the queue were missing. A bot can now react to
what happens to a song without polling the queue: the events are emitted after the change, with the
queue and the data of the change.

A queue can also prepare its next song in advance. When the preloading is enabled, DisTube resolves
the stream of the next song and creates its stream before the current song ends, so the transition
between two songs does not wait for the resolution any more.

### Added

- The playback events: `pauseSong`, `resumeSong`, `seekSong`, `setVolume`, `skipSong` and
  `shuffleQueue`. They carry the queue and the data of the change: the paused or resumed song, the
  seek position, the new and the old volumes, the skipped song or the shuffled songs.
- The `changeFilter` event, with the new and the old filters. It is emitted only when the filters
  actually change.
- The `voiceChannelChange` event, emitted when the bot is moved to another voice channel, with the
  old and the new channels.
- The `preload` option prepares the next song of a queue in advance. It accepts a boolean, or an
  object with an `enabled` field and a `threshold` field: the number of seconds remaining in the
  current song before the preparation starts, 15 by default. The default is disabled.
- The preload events: `preloadSong` when the preparation starts, `preloadedSong` when the next song
  is ready, and `preloadError` when it fails. A failed preload never interrupts the playback: the
  song is resolved again when it starts.

## [6.0.2]

The documentation of the library, of the wiki and of the website no longer names the services or the
plugins of the upstream repository. This fork does not maintain them, so the examples use a plugin
of their own, and the pages that were about one service now say what a plugin needs.

The plugin API did not change.

## [6.0.1]

The first version that the workflow of the fork publishes. The library did not change: it is the
code of 6.0.0, built by the pipeline and signed with a provenance attestation.

## [6.0.0]

The plugin API got a new shape, and the API that was deprecated in v5.2 is gone.

### Added

- `Plugin#source` and `Plugin#aliases` declare the identifiers of a source. `DisTube#getPlugin()`
  finds a plugin with one of them, and the identifiers default to the name of the class.
- `DisTube#search()` searches the plugins and returns a `SearchResult`. The `source` option of
  `SearchOptions` and `PlayOptions` routes a query to a single source.
- `ExtractorPlugin#search()` returns the songs of a source. The default implementation delegates to
  `searchSong()`, so the existing plugins keep working unchanged.
- `SearchResult` is the result of a search, at every level: it carries the songs, the optional
  playlist, the query type and the sources that contributed to it.
- `Plugin#destroy()` releases the resources of a plugin. `DisTube#destroy()` calls it, and it also
  closes the stream server.
- `StreamServer` is the local HTTP server of DisTube. A plugin that cannot hand out a static URL to
  FFmpeg registers a handler on it instead of running its own server: one server for the whole bot,
  on an ephemeral port, with a random prefix in the URLs.
- `PluginError` and `PluginErrorCode` are the errors a plugin raises: an unsupported URL, a missing
  song, a missing stream, an unavailable source and an age-restricted content.
- `DisTubeError.withMessage()` creates an error with a custom message and a `cause`.
- `DisTube.create()` waits for the plugins to be initialized.
- `SongInfo#metadata` attaches source specific data to a song.
- `Queue#isActive` tells whether the queue is still active.

### Changed

- The three plugin types are merged into `ExtractorPlugin`. `InfoExtractorPlugin` and
  `PlayableExtractorPlugin` extend it and only change their `type`.
- `Plugin#playable` declares that a plugin cannot play the songs it resolves. The `Song` constructor
  then forces `playFromSource` to `false`, and DisTube looks for a playable version of the song with
  the other plugins.
- The proxy of a song that cannot be played tries **every** searchable plugin, in the order they
  were registered, instead of only the first one.
- `DisTubeError.withMessage()` is polymorphic: calling it on a subclass creates an instance of that
  subclass.
- The init of a plugin can be asynchronous. A failure is reported as a warning instead of crashing
  the process.
- `@discordjs/voice` requires 0.19.1 or later, and DAVE encryption is enabled explicitly.

### Fixed

- Emitting the `error` event without a listener does not crash the process any more.
- A track that does not produce any audio is detected and skipped, instead of playing silence
  forever.
- Applying an audio filter does not remove the current song from the queue when the restart of the
  stream fails.
- `Queue#previous()` does not queue the song twice in the repeat-queue mode.
- The error of a failed search is not lost any more: it is kept as the `cause` of the error.
- The `empty` event is emitted when the queue runs out of songs. It was declared but never emitted.
- The metadata of a song is not wiped by the metadata of its playlist.
- The intents of the client are checked without `instanceof`, so a project with more than one copy of
  discord.js in its tree works.

### Removed

- The 12 shortcut methods of `DisTube`: `pause`, `resume`, `stop`, `setVolume`, `skip`, `previous`,
  `shuffle`, `jump`, `setRepeatMode`, `toggleAutoplay`, `addRelatedSong` and `seek`. Use the queue
  methods instead: `distube.getQueue(guild).pause()`.
- `Queue#isPlaying()`, `Queue#isPaused()` and `Queue#playing`. Use the `paused` property and the
  `isActive` getter.
- The `InfoExtratorPlugin` and `PlayableExtratorPlugin` aliases, which had a typo in their name.

[6.1.0]: https://github.com/carlylekatto/DisTube/releases/tag/6.1.0
[6.0.2]: https://github.com/carlylekatto/DisTube/releases/tag/6.0.2
[6.0.1]: https://github.com/carlylekatto/DisTube/releases/tag/6.0.1
[6.0.0]: https://github.com/carlylekatto/DisTube/releases/tag/6.0.0

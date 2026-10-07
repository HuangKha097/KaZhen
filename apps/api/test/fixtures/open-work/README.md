# Recorded Opus fixture

`recorded-opus.webm` was generated on 2026-10-07 by the application's
SpeakingRecorder component using native MediaRecorder in the Codex in-app
browser. Its source is a synthetic 440 Hz AudioContext oscillator, not a person
or a physical microphone. No private speech is included.

The component adds the WebM Duration element. The fixture is 491550 bytes;
Cloudinary reports MKA/Opus and duration30.6242s while the original retains
DocType `webm`. The Atlas/provider repair suite checks actual upload, trusted
metadata, original byte equality, immutable submit and teacher playback.

This is codec/flow regression input, not evidence of physical device, microphone
permission, iOS/Android compatibility or production acceptance.

`one-pixel.jpg` is a synthetic1×1 RGB(128,64,32) JPEG generated with Pillow.
It exercises Cloudinary's `jpg` classification versus the policy's canonical
`jpeg` name and contains no personal image.

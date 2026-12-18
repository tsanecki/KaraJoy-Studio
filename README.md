# KaraJoy Studio

KaraJoy Studio is a local desktop editor for KaraJoy `.kj` karaoke projects. It combines a scene editor, lyric timing tools, media layers, a preview renderer, audio monitoring, optional AI assistance, and an Effect Designer. It uses the KaraJoy player data model; the player itself is not modified.

> **Version status:** this is a development release. Always keep a backup of an original project before importing or editing it.

## Contents

- [Install and start](#install-and-start)
- [The editor at a glance](#the-editor-at-a-glance)
- [Create or open a project](#create-or-open-a-project)
- [Assets and layers](#assets-and-layers)
- [Lyrics: paste, import, and synchronize](#lyrics-paste-import-and-synchronize)
- [Text layout and ordinary text layers](#text-layout-and-ordinary-text-layers)
- [Audio and the mixer](#audio-and-the-mixer)
- [Effect Designer](#effect-designer)
- [Text particle effects](#text-particle-effects)
- [AI Assistant](#ai-assistant)
- [Saving, validation, undo, and recovery](#saving-validation-undo-and-recovery)
- [KaraFun Studio quick orientation](#karafun-studio-quick-orientation)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Limitations and technical notes](#limitations-and-technical-notes)
- [Development](#development)

## Install and start

Requires Node.js 22+ and npm. From the project directory:

```sh
npm install
npm start
```

Build an installer with `npm run build:win`, `npm run build:linux`, or `npm run build:mac`. Build output is placed in `dist/`. See [README-WINDOWS.md](README-WINDOWS.md) for the Windows AI installer.

The normal editor does not require Python. FFmpeg with libvpx is needed for some embedded KFN videos; put it on `PATH`, or set `KARAJOY_FFMPEG` and optionally `KARAJOY_FFPROBE`.

## The editor at a glance

| Area | Purpose |
|---|---|
| **Project** (left) | Project metadata, imports, assets, mixer, and layer order. |
| **Scene preview** (centre) | Live KaraJoy-style preview. Pause before dragging a selected layer. |
| **Transport** | Play/pause, step, seek, playback rate, and the transport audio track. |
| **Timeline** | Audio waveform, lyric segments, zoom, snap grid, and loop range. |
| **Lyrics / Effect Designer** | Edit timing and text, or switch to animation and effect controls. |
| **Scene and layer properties** (right) | Canvas size, background, position, scale, rotation, opacity, text style, and layer-specific fields. |

Layers are drawn from front to back in the left panel. Move the selected layer with **Up** and **Down**. The selected layer can also be dragged on the preview while playback is paused; coordinates are logical scene pixels.

## Create or open a project

1. Choose **New** and add an audio file, or open an existing `.kj` project.
2. Set the title, artist, scene width, height, and background colour.
3. Add a **Lyrics** layer, a background, media, or an ordinary text layer.
4. Synchronize lyrics and arrange the layers.
5. Use **Validate KJ**, then **Save** or **Save As**. Open the saved file in the KaraJoy player for a final check.

KaraJoy Studio can import KFN packages (including KFNB/ZIP variants supported by the bundled KaraJoy importer), LRC, and SRT. KFN import may be visually lossy in the same situations as KaraJoy's converter. LRC/SRT timestamps describe lines; syllable or word timestamps are estimated inside each line.

## Assets and layers

### Import assets

Use the buttons in **Assets**:

- **+ Audio** — imports an audio file, adds it to the manifest and to the mixer, and makes the first imported track the default transport track.
- **+ Image** — imports an image and creates an image layer sized to the scene.
- **+ Video** — imports a video and creates a video layer sized to the scene. The preview uses the video as a muted visual source; audio should be imported as an audio track when it must be mixed.

The asset remains in the project archive and can be referenced by layers. Importing an asset does not automatically remove or replace existing assets.

### Add and configure layers

Available layer types include:

- **Lyrics** — timed lines and segments, karaoke highlighting, text effects, and particles.
- **Text** — a static text string with font size, colour, position, scale, rotation, and opacity.
- **Solid** — a coloured background or panel.
- **Image** and **Video** — media layers referencing imported assets.
- **Sprite** — an image with its own active interval, fades, motion curves, and optional colour key.
- **Visualization** — a Butterchurn/MilkDrop preset, including imported `.milk` presets.
- **CDG** — preserved/imported graphics content where supported by the project.

Select a layer to edit its properties. Most layers can have optional **Start** and **End** times. For images, video, solids, sprites, and visualizations you can set width and height. For text you can set font size; lyrics additionally expose font weight/style, highlight, outline, look-ahead, hold time, and alignment.

### Importing an asset into a file: practical recipe

1. Click **+ Image**, **+ Video**, or **+ Audio** and choose the file.
2. Confirm that the new item appears under **Assets**.
3. For image/video, select the automatically created layer and adjust its position, size, timing, opacity, or order.
4. For audio, select the track in the transport and adjust its monitoring level in **Mixer**.
5. Save the project. The binary asset is stored inside the `.kj` archive; an external source file is not required for playback.

## Lyrics: paste, import, and synchronize

### Paste lyrics

Select a lyrics layer and click **Paste lyrics**. Each non-empty input line becomes a lyric line. Use `|` to specify segment boundaries manually. Without separators, choose one of:

- **Syllables (PL)** — Polish heuristic syllabification.
- **Syllables (EN)** — English heuristic syllabification.
- **Words** — one segment per word-like unit.

The generated timings are placeholders. The choice is remembered locally and is shared by the paste and subtitle import dialogs. Neither syllabifier is a pronunciation dictionary; irregular pronunciation and sung extensions may require manual correction.

### Import LRC or SRT

Click **LRC / SRT**, choose the file, and select the split mode. A new lyrics layer is created. Existing lyrics are preserved. Imported timestamps are used as line timing; segment timing is interpolated within each line.

### Manual synchronization

1. Select the first segment, or select where synchronization should begin.
2. Click **Start synchronization**.
3. Start playback and press **Space** at the start of each next segment. Each tap closes the previous segment and opens the next one.
4. Use **End segment** to leave a deliberate gap. Use **Backspace** to undo the most recent tap.
5. Set **Latency correction (ms)** if your keyboard/audio monitoring introduces a consistent reaction delay. The correction is subtracted from the tap time.
6. Click **Finish synchronization** or press **Escape**.

While synchronizing, normal editing and undo are intentionally locked. The whole synchronization pass becomes one undoable change when it ends.

### Correct timing afterwards

Edit **Start (ms)** and **End (ms)** in the table, or drag a segment and its edges on the timeline. Use the snap grid for consistent timing. **Split** divides a segment proportionally; **Merge** joins it with the following segment. **Shift ms** moves the entire lyric layer, including animation keyframes. Use Ctrl/Cmd-click for multi-selection where supported.

The timeline also supports zoom, **Fit all**, loop-in/loop-out, and Shift-click to set a loop range. Ctrl/Cmd + mouse wheel changes zoom.

## Text layout and ordinary text layers

Use the right-hand **Text styles** selector to apply a built-in style, or save the current style to the local style library with **Save custom**. A style changes presentation properties; it is not a complete project template.

For a lyrics layer, the renderer displays the current line and highlights its timed segments. `lookAhead` controls how early a line becomes visible; `hold` controls how long it remains visible after its last segment. Alignment, fill, highlight, outline, font weight, font style, and outline width are independent of timing.

For a **Text** layer, edit the string directly in the layer inspector. Use **Start** and **End** when the text should only appear during part of the song.

## Audio and the mixer

Imported audio tracks appear in **Mixer**. The transport track determines the editor clock and waveform. Mixer volume and mute are for local monitoring; they do not export a newly mixed audio file and do not replace the source audio in the project. If several tracks are present, verify which one is selected as the transport track before synchronizing.

## Effect Designer

Select a layer and click **Effects**. The lyric table is replaced by the Effect Designer; click **Text ↩** to return. Playback, seeking, and the scene preview remain available.

### Keyframes

Keyframes can target the whole layer or the selected lyric segment. Animate X/Y position, X/Y scale, rotation, and opacity. Add or overwrite a keyframe at the current cursor time, or edit points in the graph. Supported interpolation is **linear**, **step**, **ease-in**, **ease-out**, and **ease-in-out**. Keyframe time is absolute song time in milliseconds. Existing animation can override the corresponding base value in the inspector.

### Text effects

The Studio preview and WebM export render particle effects saved in the project. KaraJoy Player applies automatic word effects as a playback preference.

On a lyrics layer, **Text effects** provide highlight mode (`wipe` or `block`), frame (`outline`, `none`, `shadow`, or `glow`), aspect ratio, depth, a row trajectory or active-syllable effect curve, presets such as neutral/bounce/slide/spin/zoom, editable X/Y/Z/rotation points, phase, duration, anchor, repeat mode, and timed colour/highlight/offset events.

Trajectory phases are normalized from 0 to 1. A row trajectory is stretched across the row's visible time. Duration and repeat are most significant for an active-syllable effect. On imported diagonal KFN layouts, the dedicated X/Y motion profile follows KaraJoy's diagonal movement; you can switch back to a normal curve in the designer.

### Sprite effects

In **Effects → Sprite**, select an imported image or create a new sprite layer. Set its start/end time, fade-in, fade-out, colour key, and whether motion loops or continues during transitions. Edit separate normalized curves for **Entry**, **Motion**, and **Exit**. The exit curve is played in reverse. Presets include pop, slide, spin, float, and neutral.

### Media transitions

For image, video, and solid layers, enable **Media effects**. Set tint and blend mode (`source-over` or `lighter`). Add timed events for colour, offsets, fill, blend, or (for images) image changes. Image changes support `cut`, `crossfade`, `left`, `right`, `up`, and `down` transitions.

## Text particle effects

Particle effects are configured in **Effects → Text** for a lyrics layer. They can be attached at three scopes: **Layer** (default for the whole layer), **Row** (one lyric line), or **Syllable** (one segment). The nearest declaration wins. **Inherit** removes the declaration at the current scope; **Disable in this scope** writes an empty list and suppresses inherited particles.

Available types are `drip` (falling drops), `explode` (burst), `sparks` (streaks), `glitter` (twinkling stars), `bubbles` (rising outlined bubbles), and `confetti` (rotating coloured strips). All six may be combined.

For each type choose the trigger (syllable **start** or **end**), duration (100–5000 ms), count (1–96), gravity (−1200…1200), speed (0–800), size (1–16), integer seed (0…4294967295), optional colour (`#RRGGBB` or `#RRGGBBAA`), and hue variation (0–100% in HSV). Negative gravity makes particles rise; positive gravity makes them fall. The seed makes randomness deterministic, so seeking and previewing remain stable. White and grey remain effectively achromatic under hue variation. Particle settings require the KJ `text-particles-v1` feature.

## AI Assistant

AI is optional and local. No API key is used and audio is not sent to a cloud service. Model weights are not included in the source archive; downloading them requires permission and internet access. Open **AI Assistant**, choose an audio track, language, Whisper model, and CPU/CUDA device. Optional tasks are Demucs vocal/instrumental separation, Whisper transcription and word timings, rhythm/BPM/beat analysis, and experimental MMS forced alignment for explicit Polish or English reference text.

Results remain temporary until **Apply to project**. You can choose whether to add separated tracks, make the instrumental the default track, add a new lyrics layer, and save rhythm analysis. AI-generated syllable timing is still estimated between word boundaries; review it on the timeline.

## Saving, validation, undo, and recovery

- **Save** writes the current `.kj`; **Save As** selects a new path.
- **Validate KJ** runs local checks and bundled KaraJoy codec validation before saving.
- Editor changes, effects, and AI application participate in Undo/Redo.
- A recovery copy is created approximately every 15 seconds while the project is dirty and no gesture or synchronization is active. It does not overwrite the original.
- **Recover** restores the single local recovery slot. Keep manual backups for important work.

The archive limit is 256 MiB. Existing unedited data, assets, and `source/` entries are preserved where possible, but ZIP byte-for-byte identity is not guaranteed.

## KaraFun Studio quick orientation

KaraJoy Studio is easier to approach if you already know KaraFun Studio, but the concepts are intentionally different:

| KaraFun Studio habit | KaraJoy Studio equivalent |
|---|---|
| Song/project media and objects | **Assets** plus **Layers**. Import first, then configure the generated layer. |
| Karaoke text editor | A **Lyrics** layer with rows and timed segments. |
| Beat/word timing | Select a segment and tap **Space** in synchronization mode, then fine-tune milliseconds on the timeline. |
| Visual object properties | The right-hand layer inspector; animation is in **Effects → Keyframes**. |
| Object entrance/exit animation | Sprite curves, media transition events, or layer keyframes. |
| Text animation presets | **Effects → Text**; row trajectories and active-syllable curves are separate. |
| Particle decoration | **Effects → Text**, with layer → row → syllable inheritance. |
| Preview/playback track | The transport track and local mixer. The mixer is monitoring, not a final audio mixer. |

The fastest workflow is: import audio, create a lyrics layer, paste or import the text, synchronize with Space, add image/video/background layers, then use Effect Designer for animation. Start with built-in presets and inspect the generated curves before editing individual points.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Ctrl/Cmd + N / O | New / Open |
| Ctrl/Cmd + S | Save |
| Ctrl/Cmd + Shift + S | Save As |
| Ctrl/Cmd + Z / Ctrl/Cmd + Shift + Z (or Y) | Undo / Redo |
| Space | Play/pause, or place the next sync marker |
| Backspace / Enter during sync | Undo marker / finish current segment |
| Escape | Finish synchronization or clear multi-selection |
| Left / Right Arrow | Seek 100 ms; Shift seeks 1000 ms |
| Home / End | Go to start / end |
| + / − | Zoom timeline |
| Delete | Delete selected segment |

## Limitations and technical notes

- The editor preview uses KaraJoy renderer code, but native Electron, codecs, fonts, and stateful MilkDrop visuals can still differ from the final player in edge cases.
- Particle effects, sprites, media transitions, and keyframes are stored in the native KJ data model. Unsupported or not-yet-exposed fields are preserved when possible.
- There is no full MilkDrop curve editor, free-form Bézier editor, or editor for every pagination event.
- Subtitle and syllable splitting is heuristic. Imported subtitle timings do not guarantee accurate syllable timing.
- CD+G remains graphical content rather than editable lyric text.
- The mixer is local monitoring and does not render a new mixed audio file.
- The KaraJoy player is not changed by Studio. See the [KJ format documentation](https://github.com/tsanecki/KaraJoy/blob/main/docs/KJ-1.0.md).

## Development

```sh
npm test
npm run check
node examples/generate.cjs
python scripts/smoke-browser.py
python scripts/smoke-effects.py
```

The renderer and importer sources are pinned under `src/upstream/`. To rebuild the generated renderer after updating the local KaraJoy source, use `npm run build:renderer` and `npm run sync:player` as described by the project scripts.

The sample projects are `examples/demo.kj` and `examples/effect-demo.kj`; the latter demonstrates lyrics, sprites, particles, media transitions, and keyframes. Generate it with:

```sh
node examples/generate-effects.cjs
```

### Eksport video

Przycisk **Eksport video** zapisuje scenę z dźwiękiem jako **WebM (VP8 + Opus), 30 FPS**, w rozdzielczości projektu. Eksport obejmuje cały utwór od początku i korzysta z aktualnych ustawień miksera odsłuchu. Nie zawiera zaznaczeń ani kontrolek edytora. Nie wymaga instalacji FFmpeg.

Eksport odbywa się w czasie rzeczywistym: pozostaw okno aktywne i nie minimalizuj go. Postęp jest widoczny w oknie eksportu; można go anulować. Po zakończeniu wybierz miejsce zapisu. Limit nagrania wynosi 512 MiB. Odtwarzanie po eksporcie jest zatrzymane, a poprzednia pozycja i prędkość zostają przywrócone.

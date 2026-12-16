# Dither + Rain

![Dither + Rain: a lighthouse photo dithered in the Apple II neon palette, with the one-panel controls](docs/banner.png)

Drop in a picture, get a looping dithered GIF with rain falling through it. One panel inside Hermes Desktop.

1. **Drop an image** on the page (or click the drop box). PNG, JPEG or WEBP; it keeps its own shape.
2. **Grade**: exposure, contrast, saturation, hue.
3. **Dither**: palette (Apple II neon by default), cells, ordered or error-diffusion, method, threshold, spread.
4. **Rain**: density, fall speed, length, direction.
5. **Make GIF**. The loop closes exactly, so it repeats with no jump.

Rarely used controls are under **more** in each section; the **?** button shows what a section's controls do. Frames, FPS and size are under **gif settings**.

**It remembers.** Close Hermes Desktop and reopen the page: your settings and your last picture are where you left them.
**Presets.** Type a name and press **SAVE** to keep the current Grade, Dither, Rain and loop settings; click a preset to load it (the picture is not changed), **x** deletes it. *share as a file* exports and imports presets as a `.json` file.
**Clear all** (next to Make GIF, press twice to confirm) puts every setting back to the defaults and the picture back to the sample. Saved presets stay.

## Install

Once it is in the catalog:

```
hermes plugins install dither-rain
hermes plugins enable dither-rain --no-allow-tool-override
```

Before then, from this repository:

```
hermes plugins install themacbeth/hermes-dither-rain --no-enable
hermes plugins enable dither-rain --no-allow-tool-override
```

Quit Hermes Desktop completely and relaunch it once (the plugin's API mounts at startup). **Dither** appears in the sidebar.

## What it does on your computer (disclosure)

- **Nothing runs in the background.** There is no server, no subprocess and no scheduled task. The Python side has three small endpoints: the page, and reading and writing the saved state.
- **No network.** The page contains no web address, loads no font, script or image from anywhere, and sends nothing. The build script checks that no `http://` or `https://` address is left in the page.
- **Isolated.** Desktop shows the page in a sandboxed frame without `allow-same-origin`, so it runs as an opaque origin and cannot read Hermes Desktop's storage or call its APIs. Browser storage is blocked there by design, so the page hands its state to Desktop and Desktop keeps it (next point).
- **Files.** One file: `<hermes home>/plugin-data/dither-rain/state.json` (a few KB to a few hundred KB). It holds your last settings, your presets, and the last picture **after** it was shrunk and reduced to a small palette (not your original file). **Clear all** replaces it with the defaults; deleting the file does the same. The original picture you drop is read in memory and never written anywhere. The GIF is saved only when you press **Make GIF**, through your browser's normal download.
- **No telemetry, no credentials, no self-update.** Updates arrive only through `hermes plugins update`.

## Layout

```
plugin.yaml, __init__.py                 manifest; registers the bundled skill
dashboard/plugin_api.py                  /page returns the HTML; /state reads and writes state.json
desktop/plugin.js                        the Desktop page (SDK only): a sandboxed frame showing the HTML, relays its saved state
app/maker.html                           the built page (one file)
app/build.py, app/src/, app/*.js         sources: python app/build.py rebuilds maker.html (and checks no web address is in it)
docs/                                    banner and screenshots used by this README
skills/dither-rain/SKILL.md              bundled skill
```

`app/src/engine.js` is the dither and rain engine, `app/src/rc.js` and `app/src/piece.js` are small shared helpers (a range coder and file naming), and `app/src/studio.template.html` is the page. `app/sources.js` holds the generated sample picture shown before you drop your own.

## License

MIT. Not affiliated with Nous Research.

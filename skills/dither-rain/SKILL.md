---
name: dither-rain
description: Use when someone wants to turn a picture into a looping dithered GIF with rain.
---

# Dither + Rain

A page in Hermes Desktop (sidebar: **Dither**, or the command palette: "Open Dither + Rain"). It runs in the page itself: no server, no network. It remembers your last settings and picture between sessions.

## How to use it

1. Drop a PNG, JPEG or WEBP onto the picture, or click the drop box. A sample picture is shown until then. The picture keeps its shape.
2. **Grade**: exposure, contrast, saturation, hue.
3. **Dither**: ORDERED or ERROR DIFFUSION, palette, cells (the grid; fewer cells = chunkier pixels), method, threshold, spread. Choosing a palette such as 1-bit or INK / PAPER shows its colour controls.
4. **Rain**: density, fall speed, length, direction. Each rain drop is one dither cell.
5. **MAKE GIF** (bottom of the panel). It renders every frame in the page and downloads the file. The loop closes exactly: the last frame steps straight back into the first.

Under **more** in each section: bright, gamma, poster, grayscale, invert (grade); pre-gamma, serpentine, shimmer and noise (dither); slant, spread, noise, wander and seed (rain). **image detail** sets how much of the original is kept before dithering. **gif settings**: frames, fps, size (720 is a good size for posting). The **?** button on a section shows its explanation.

## Presets, memory, clear all

- **PRESETS**: type a name, **SAVE**; click a preset to load it (settings only, the picture stays); **x** deletes. *share as a file* exports and imports a `.json`.
- Reopening the page restores the last settings and the last picture (a shrunk copy, in `plugin-data/dither-rain/state.json`).
- **CLEAR ALL** (press twice): default settings and the sample picture again. Presets are kept.

## Tips

- Raise THRESHOLD for a darker result, lower it for lighter. THRESHOLD and CELLS change the look most.
- ORDERED methods (Bayer, Yliluoma) keep the loop stable; ERROR DIFFUSION shimmers more.
- A small number of colours and a large cell size make a chunkier, more graphic GIF; 128 cells is a good start.

## Not included

There is no collection and no script export in this plugin; the GIF is the output. This skill does not make GIFs by itself: the picture work happens in the page.

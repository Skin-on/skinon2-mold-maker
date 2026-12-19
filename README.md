# Skin-on² mold maker

Design a flat silicone touch skin and get the files to make it: mold, electrode films, stencils and a build guide. Everything runs in the browser, and nothing is uploaded.

**Open it: https://alex-crr.github.io/skinon2-mold-maker/**

## Steps

1. **Design.** Load an SVG or DXF outline, or pick a shape.
2. **Electrodes.** Set the grid, the relief slits, the interlock holes and an optional mirrored second tail.
3. **Mold.** Set the layer thicknesses, walls, screws and pour mouth. The frame is flat. A gasket is optional, and its groove sits in the carriers.
4. **Files.** Hover over a file to see it in the preview. Download one, or everything as a zip.
5. **Build.** Follow the guide, with silicone weights and a working-time timer.

## Files

| Folder | Content |
|---|---|
| `cut/` | DXF for the PMMA inserts and the seal strips |
| `print/` | STL for the two carriers and the frame |
| `electrodes/` | Films (DXF), ink (Gerber), stencils (STL and DXF) |
| `settings.json` | Reload it with "Load settings" to get the same mold back |
| `build_guide.md` | The guide, with your values |

All dimensions are in millimetres.

## Limits

- Flat molds only. The outline is the largest closed contour, and inner holes are ignored.
- A line that a concave outline splits keeps only its longest part.
- The stencils and Gerbers come from the geometry alone. Check them in your own software before you print.

## Development

`core.js` holds the geometry and has no DOM code. `app.js` is the interface. There is no build step.

```
npm install
npm test
npm start      # http://localhost:8000
```

Libraries, loaded from CDNs: clipper-lib, libtess, fflate, three.js r128.

Based on the Skin-On and MUCA work by Marc Teyssier et al.

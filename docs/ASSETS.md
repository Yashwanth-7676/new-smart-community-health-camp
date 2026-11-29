# Asset credits

## Landing Earth globe

The requested licensed textures are not present in this checkout. No third-party
Earth imagery has been downloaded, copied, or committed.

| Requested file | Status | License / attribution |
| --- | --- | --- |
| `frontend/public/textures/earth/day.webp` | Missing | Not verified; not included |
| `frontend/public/textures/earth/bump.webp` | Missing | Not verified; not included |
| `frontend/public/textures/earth/specular.webp` | Missing | Not verified; not included |
| `frontend/public/textures/earth/night.webp` | Optional and missing | Not verified; not included |

The following NASA Earth Observatory image is a candidate day-map source:
[NASA Earth Observatory image 74393](https://eoimages.gsfc.nasa.gov/images/imagerecords/74000/74393/world.200412.3x5400x2700.jpg).
Its asset-specific reuse and attribution metadata has not been verified in this
checkout, so it is not used or credited as an included texture. The required
texture files must be present and individually license-checked before replacing
the current fallback.

The existing files under `frontend/public/images/globe/` are original
procedural fallback artwork with adjacent SVG sources; they are not NASA
imagery. `earth-day.webp` is used only when the licensed surface maps fail to
load, and `earth-static.webp` is used for static accessibility/performance
fallbacks. Neither includes camp markers or demo labels.

| Fallback file | Dimensions | Size |
| --- | ---: | ---: |
| `frontend/public/images/globe/earth-day.webp` | 2048 × 1024 | 46,222 bytes |
| `frontend/public/images/globe/earth-static.webp` | 900 × 600 | 11,838 bytes |

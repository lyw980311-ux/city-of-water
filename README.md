# A City Made of Water

A Spectacles (SPECS) Lens made at SPECS Hack Brussels, December 2026, in Lens Studio 5.25.2.

Brussels grew on the river Senne. Its mills, quays, bridges and sluices lived on the water, and in 1867-1871
the river was vaulted over and vanished from the city. In this Lens the hidden water network of Brussels
rises as a curtain of light threads above a floor map. You pinch a thread, pull the water out and carry it
to one of eight places where the river once worked. The place appears as the water fills it, and the water
goes back to its old job:

- the mill wheels turn (the Overmolen mills, a fulling mill)
- the river enters the town at the Grande Ecluse
- water flows under the Pont de la Carpe and the Pont Neuf
- a barge floats at the old port quays
- the buried river runs through the vault of 1867-1871
- fish swim in the 15th-century fish basins

Each connection stays after you let go, so others can watch the place fill. The cathedral, the town hall,
Manneken Pis and the Bourse are shown dimly for orientation. A guide in front of the viewer explains each
step the first time.

## Try it

**You need** [Lens Studio](https://ar.snap.com/lens-studio) 5.25.2 or newer. An older version may not open the
project. Spectacles are optional: the Lens also runs in the Lens Studio Preview.

1. Download the project: the ZIP of the latest
   [release](https://github.com/lyw980311-ux/city-of-water/releases), or **Code → Download ZIP**, or
   `git clone https://github.com/lyw980311-ux/city-of-water.git`.
2. Unzip it and open `CityOfWater.esproj` in Lens Studio. On first open, Lens Studio rebuilds `Cache/` and
   `Support/`, which takes a moment.
3. **In the Preview:** the Spectacles Interaction Kit lets the mouse act as a hand. Click a thread of the
   curtain and hold, drag the water over a glowing ring on the floor map, and let go.
4. **On Spectacles:** pair your device in Lens Studio (your own Snap account) and send the Lens to it. Stand
   with room in front of you: the floor map lies about 1.4 to 3 m ahead.

**In the experience,** the guide in front of you leads you through it:
1. Pinch a thread of light and hold it until the water comes out.
2. Carry it to a glowing ring and hold your hand above it.
3. Let go: the stream stays and the place fills.

**Quick look without hands:** select the `CityWater` object in the scene and set `debugFill` to 1 to see every
place at once. Or turn on `debugAutoPour` to fill them one after another in the editor.

**Settings** on the `CityWater` object:

| setting | what it does |
|---|---|
| `mapScale` | map and curtain size |
| `structureScale` | size of the places |
| `showGuide` | turns the guide on or off; its texts are editable (a vertical bar starts a new line) |
| `landmarksTakeWater` | lets the cathedral, town hall, Manneken Pis and the Bourse take water too |
| `debugLog` | turn off for a demo |

Brightness of the curtain and the map is set on the `FabricCurtain` object.

**Known limits:**
- So far this has been tested in the Lens Studio Preview, not yet on Spectacles hardware.
- At `mapScale` 2 the curtain is wide. Lower `mapScale` if it does not fit your view.
- The project still holds two editor test helpers (the `AiPreviewAgent*` and `Leaf` packages). They are not
  needed to run the Lens.

## Where things are

- `Assets/Scripts/FabricCurtain.ts`: the base experience (curtain, floor map, grabbing threads).
- `Assets/Scripts/City/`:
  - `CityWater.ts`: controller (streams, kept connections, labels).
  - `CityStructure.ts`: one place, its fill and its motion.
  - `CityMeshes.ts`: the line-drawn forms.
  - `CityData.ts`: places, positions and their sources.
  - `CityGuide.ts`: the first-time guide.
- `Tools/city/`: the generator for the CityWater shader graph (`make_city_shader.py`).
- `NOTES-city.md`: development log, tuning values, how to test in the editor.

## Sources

`SOURCES.md` lists what each place rests on, and what is an illustrative reconstruction. Every form is a
simplified line drawing, and some exact spots are placed inside a documented area. The main historical source
is the Brussels heritage service leaflet "Circuit de la Senne" (patrimoine.brussels). Map data and positions
come from © OpenStreetMap contributors (ODbL).

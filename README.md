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

## Open it

Open `CityOfWater.esproj` in Lens Studio 5.25.2, then use the Preview or push to Spectacles. Lens Studio
rebuilds `Cache/` and `Support/` on first open.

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

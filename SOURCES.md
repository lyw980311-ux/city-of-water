# Sources — A City Made of Water

What each historical element rests on, and what is reconstructed. Checked 2026-12-10.

## Sources used

1. **"Circuit de la Senne"**, Chemins de ronde walking leaflet, Brussels-Capital Region heritage service
   (patrimoine.brussels / erfgoed.brussels), bilingual FR/NL, 2 pages, "Design by DMS - Ed. 2014".
   https://patrimoine.brussels/liens/publications-numeriques/versions-pdf/chemins-de-ronde/circuit-de-la-senne
   What it says that this prototype uses:
   - Mills stood in the city mainly between the Ile Saint-Gery, the "Grande Ecluse" and the "Petite Ecluse".
     The first ones, mentioned from 1175, belonged to the Duke of Brabant; the leaflet names
     Moutmolen, Slachmolen and **Ruismolen**. Later ones: Baertmolen, Driesmolen, Slijpmolen.
   - The Ile d'Overmolen ("Petite Ile"), near Notre-Dame de Bon Secours, lay at today's **Place Fontainas**.
     One picture caption reads "Moulins d'Overmolen, vers 1750".
   - The river had about ten main bridges, among them the **pont de la Carpe** (NL: Karperbrug), the pont des
     Vanniers and the Oude Spuy.
   - Inside the 14th-century walls the main arm followed today's boulevards M. Lemonnier, Anspach and
     E. Jacqmain (NL text).
   - The main arm entered the town through the **Grande Ecluse**, built into the second wall; the building,
     rebuilt in 1871 at **boulevard Poincare 77**, is now a restaurant and still shows the gate mechanism.
     The side arm passed the Petite Ecluse (boulevard de l'Abattoir 9, demolished 1927). Main bridges named
     on the leaflet's map: Pont des Vanniers, **Pont Neuf** (Nieuwbrug), Pont de la Carpe, Oude Spuy.
2. **OpenStreetMap** (© OpenStreetMap contributors, ODbL), looked up with Nominatim and the OSM API on
   2026-12-10:
   - Rue du Pont de la Carpe / Karperbrug, way 150205022 — https://www.openstreetmap.org/way/150205022
   - Rue du Pont Neuf / Nieuwbrug, way 1199738937 (a short segment) — https://www.openstreetmap.org/way/1199738937
   - Manneken Pis, node 240866019 — https://www.openstreetmap.org/node/240866019
   - Cathedral of St Michael and St Gudula, way 13431536 — https://www.openstreetmap.org/way/13431536
   - Hotel de Ville (amenity=townhall), way 1126164595 — https://www.openstreetmap.org/way/1126164595
   - Boulevard Poincare 77 (address of the Grande Ecluse), node 13038937998 — https://www.openstreetmap.org/node/13038937998
   - Place Fontainas, way 73993025; the Bourse position comes from `Assets/Scripts/MapInfoData.ts` (OSM, via
     `Tools/mapinfo_proc.py`), which also places the other landmarks within 0.1 cm of the values above.
   Added 12/10 ~17:40 (new kinds):
   - Quai aux Briques / Baksteenkaai, way 30272973 — https://www.openstreetmap.org/way/30272973
   - Place De Brouckere, relation 11840571 — https://www.openstreetmap.org/relation/11840571
   - Rue des Poissonniers, way 12357557 — https://www.openstreetmap.org/way/12357557
   - Rue Auguste Orts, way 411724192 — https://www.openstreetmap.org/way/411724192
   - Rue Paul Devaux, way 12359069 — https://www.openstreetmap.org/way/12359069
   - Place Saint-Gery 23 (Riches-Claires site, not used yet), node 2522240923
4. **The old port** (search results only, pages not read in full, 12/10): the quays of the Sainte-Catherine
   quarter belonged to the old port of Brussels; its basins (Sainte-Catherine, des Marchands, des Barques, au
   Foin...) were filled in. The sources give different dates (1853, end of the 19th c., early 20th c. for the
   end of port activity), so the lens shows no date.
   - visit.brussels, "Ancien port - Marche aux Poissons" — https://www.visit.brussels/fr/visiteurs/venue-details.Ancien-port-Marche-aux-Poissons.1613
   - patrimoine.brussels, Bruxelles Ville d'Art et d'Histoire, "Le quartier Sainte-Catherine et les anciens
     quais" — https://patrimoine.brussels/liens/publications-numeriques/versions-pdf/bvah/le-quartier-sainte-catherine-et-les-anciens-quais
   - Wikipedia, "Quays Quarter" — https://en.wikipedia.org/wiki/Quays_Quarter
5. **Floor-map projection**: the one in `Tools/water_proc.py`. `Tools/city/place_sites.py` fits it on the 23
   landmarks of MapInfoData.ts (max error 0.06 cm on the floor, about 1 m) and converts the sites.

## Name

The brief says "Ruyschmolen". The source above spells it **Ruismolen**. Web searches for "Ruysmolen",
"Ruyschmolen" and "Ruismolen" + Brussel found no other source, so the prototype uses "Ruismolen".

## Verified, used as is

| Element | Value in the lens | Basis |
|---|---|---|
| Pont de la Carpe, location | floor (-8.4, 33.8): the middle of Rue du Pont de la Carpe | the street keeps the bridge's name (OSM); the bridge is listed as a main Senne bridge (source 1) |
| Pont de la Carpe, span direction | along the street (south to north end) | assumes the bridge carried the street; the exact crossing point on the street is not known |
| Mill district | Ile d'Overmolen = Place Fontainas, floor (-32.8, 36.2) | source 1 |
| Ruismolen existed, ducal, early | label only | source 1 |
| Manneken Pis | floor (-28.9, 52.8) | OSM node 240866019 |
| Hotel de Ville | floor (-15.4, 56.7) | OSM way 1126164595 |
| Bourse | floor (-7.7, 47.3) | MapInfoData (OSM) |
| Cathedral St Michael and St Gudula | floor (6.9, 90.0) | OSM way 13431536 |
| Grande Ecluse | floor (-77.4, 20.4): boulevard Poincare 77 | address from source 1, geocoded with OSM |
| Pont Neuf, location | floor (38.3, 54.9): Rue du Pont Neuf | street named after the bridge (OSM); bridge listed on source 1's map |
| Bourse built 1867-1873 on the boulevard over the vaulted Senne | label | source 1 |
| The Senne vaulted 1867-1871 (architect L. Suys) under Bd M. Lemonnier, J. Anspach, E. Jacqmain; diverted out of the Pentagon in 1955 | label; anchor Place De Brouckere (20.5, 49.0), on that line | source 1; OSM relation 11840571 |
| 15th-c. fish basins ("sauvoirs") that kept fish alive, excavated 1999 between Rue des Poissonniers, Rue A. Orts and Rue P. Devaux | label; anchor (-4.0, 40.0) inside that block | source 1 (stop 7); streets from OSM |
| Mills also drove hammers, fulled cloth, ground oak bark for tanning; cloth bleached and dried on drained land | label | source 1 |
| Guide opening: the Senne shaped Brussels (mills, quays, bridges) and was vaulted 1867-1871 | guide text | source 1 (port activity from the 11th c., mills from 1175, about ten main bridges, vaulting 1867-1871) |
| "One of about ten Senne bridges" | bridge notes | source 1 ("une dizaine de ponts principaux") |
| Old port quays, basins filled in | label; anchor Quai aux Briques (12.9, 28.1) | source 4; OSM way 30272973 |

## Illustrative reconstruction, not verified

Present these as reconstructions, not facts:
- **The Ruismolen's exact site.** Source 1 names the mill but does not say where it stood. The lens puts the
  wheel at Place Fontainas (Ile d'Overmolen, named after its mills), inside the documented mill district.
- **The wheel's form**: wheel type (undershot / breastshot / overshot), size, number of floats, the trestles
  and the small gabled mill house are generic.
- **The wheel's orientation**: chosen so it faces the start spot.
- **The bridge's form**: one semicircular stone arch with voussoirs, parapets and ramps. The number of arches,
  the material and the size are not documented in these sources.
- **Every form** (mill, bridges, sluice house, Manneken Pis, cathedral, town hall, Bourse): simplified line
  drawings. The cathedral's two flat-topped towers, the town hall's single tall spire, the Bourse's columned
  portico and the Manneken Pis niche follow the real buildings in outline only; proportions are free.
- **Orientations**: the landmarks are turned so their front faces the start spot (the cathedral's real west
  front faces the other way). Bridges keep the direction of their street.
- **New kinds (12/10)**: the barge, sail and quay of the old port; the cut-away tunnel, boulevard and street
  lamps of the vault; the basins, shed and fish of the fish basins; the fulling mill's hammers, trough and
  tenter frames. All generic, not drawn from a source.
- **Positions inside a documented area**: the vault's spot on the boulevard line, the fish basins' spot inside
  the block, and the fulling mill's spot (-40, 14) inside the mill district. No single fulling mill is located
  by these sources; the label names the kind of mill, not a historical one.
- **Pont Neuf exact crossing**: the OSM way is a 21 m segment of the street; the crossing point is not known.
- **Sizes**: every structure is drawn far larger than the 1:1500 map scale so it can be seen (the cathedral is
  about 18 cm tall, about 270 m at map scale).
- **The water under the structures, the fill and the streams**: simulated, artistic behaviour, not hydrology.

## Not in the map data (observation)

`SENNE_MAIN` (OSM relation 2430630), where the curtain threads stand, passes Porte de Ninove (3 cm away) and
stays 56 cm (about 850 m) from the Bourse. Source 1 places the historical main arm under Bd Lemonnier, Anspach
and Jacqmain, close to the Bourse. So the curtain does not stand on the historical central arm. The mill site
is 36 cm and the bridge 43 cm from SENNE_MAIN (in front of the curtain, towards the start spot), and no water
line is drawn under them on the floor map.

## Still to find (if time)

- A plan or view of the Ruismolen or the Overmolen mills (the "vers 1750" picture in source 1 may help).
- A view of the Pont de la Carpe (number of arches, material).
- Search terms: "Ruismolen", "Karperbrug" in erfgoed.brussels and the Brussels city archives.

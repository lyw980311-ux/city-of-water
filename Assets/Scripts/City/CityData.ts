// Historical structures and landmarks for "A City Made of Water", in the floor-map frame of FabricCurtain (its
// local frame: cm, 1:1500 so 1 cm = 15 m, x/z as in SenneData.ts, floor at y = -(eyeHeight + topAboveEye)).
// Positions: OpenStreetMap lat/lon (Nominatim / OSM API, 12/10/2026) converted with the projection of
// Tools/water_proc.py, fitted on the 23 PLACES of MapInfoData.ts (max error 0.06 cm = 1 m). Sources and what
// is verified vs. reconstructed: SOURCES.md.
//
// Verified: each anchor (an OSM object, or an address given by patrimoine.brussels "Circuit de la Senne").
// NOT verified (illustrative): every form (line drawings, far above map scale for legibility), the exact
// positions of individual mills and of the medieval bridges (approximated by the streets named after them),
// and orientations marked face = true (turned to the viewer so the front reads).

import {BuildKind} from "./CityMeshes"

export type StructureKind = BuildKind

export type StructureDef = {
  id: string
  kind: StructureKind
  label: string
  // one short line shown under the name (only what SOURCES.md supports)
  note: string
  // "landmark": shown from the start for orientation, takes no water (unless CityWater.landmarksTakeWater)
  role?: "water" | "landmark"
  // water places: said when complete (what the water does here again)
  restored?: string
  // anchor on the floor map, cm
  x: number
  z: number
  // the structure's local +X on the floor (a bridge's span = the street it carried). Ignored when face = true.
  ax: number
  az: number
  // turn the front (local +Z) to the viewer's start spot instead of using (ax, az)
  face: boolean
  // size at map placement (1 = the builder's size) and water units to fill it
  scale: number
  capacity: number
  provenance: string
}

const n = (x: number, z: number): number[] => {
  const l = Math.sqrt(x * x + z * z)
  return [x / l, z / l]
}
const carpe = n(-6.2 - -10.4, 33.1 - 33.7) // Rue du Pont de la Carpe, south end -> north end (OSM way 150205022)
const pontNeuf = n(38.2 - 38.4, 55.6 - 54.2) // Rue du Pont Neuf segment (OSM way 1199738937)

export const CITY_STRUCTURES: StructureDef[] = [
  {
    id: "ruismolen",
    kind: "watermill",
    label: "Overmolen mills",
    note: "The river turned mill wheels (from 1175)",
    role: "water",
    restored: "The wheel turns again",
    // Place Fontainas (OSM way 73993025) = the Ile d'Overmolen
    x: -32.8,
    z: 36.2,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.45,
    capacity: 8,
    provenance:
      "patrimoine.brussels 'Circuit de la Senne': mills on the Ile d'Overmolen (illustration c.1750); the early ducal mills (Moutmolen, Slachmolen, Ruismolen) stood mainly between Ile Saint-Gery and the Grande / Petite Ecluse. Anchor: Place Fontainas (OSM). Exact mill site and form illustrative",
  },
  {
    id: "manneken-pis",
    kind: "fountain",
    label: "Manneken Pis",
    note: "Fountain statue",
    role: "landmark",
    // OSM node 240866019, 50.84499 N 4.34999 E
    x: -28.9,
    z: 52.8,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.6,
    capacity: 5,
    provenance: "Fountain statue, OSM node 240866019 (Rue de l'Etuve / Rue du Chene). Form simplified",
  },
  {
    id: "pont-de-la-carpe",
    kind: "bridge",
    label: "Pont de la Carpe",
    note: "One of about ten Senne bridges",
    role: "water",
    restored: "Water flows under the bridge again",
    // middle of Rue du Pont de la Carpe (OSM way 150205022, 50.84847 N 4.34768 E)
    x: -8.4,
    z: 33.8,
    ax: carpe[0],
    az: carpe[1],
    face: false,
    scale: 0.5,
    capacity: 6,
    provenance:
      "One of the main Senne bridges (patrimoine.brussels 'Circuit de la Senne'); location = Rue du Pont de la Carpe (OSM); arch form illustrative",
  },
  {
    id: "bourse",
    kind: "bourse",
    label: "Bourse",
    note: "1867-1873, on the boulevard over the Senne",
    role: "landmark",
    // MapInfoData PLACES "Bourse" (OSM 50.84795 N 4.35043 E)
    x: -7.7,
    z: 47.3,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.7,
    capacity: 7,
    provenance: "patrimoine.brussels 'Circuit de la Senne': the vaulting (1867-1871) laid boulevards over the river, lined with buildings such as the Bourse (1867-1873). Position from MapInfoData (OSM). Form simplified",
  },
  {
    id: "hotel-de-ville",
    kind: "townhall",
    label: "Hotel de Ville",
    note: "Town Hall, Grand-Place",
    role: "landmark",
    // OSM way 1126164595 (amenity=townhall), 50.84652 N 4.35176 E
    x: -15.4,
    z: 56.7,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.62,
    capacity: 9,
    provenance: "Town Hall on the Grand-Place, OSM way 1126164595. Turned to face the viewer; form simplified",
  },
  {
    id: "cathedral",
    kind: "cathedral",
    label: "Cathedral",
    note: "Saints Michael and Gudula",
    role: "landmark",
    // OSM way 13431536, 50.84784 N 4.36006 E
    x: 6.9,
    z: 90.0,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.8,
    capacity: 10,
    provenance: "OSM way 13431536. The real west front faces away from the start spot: turned to face the viewer; form simplified",
  },
  {
    id: "pont-neuf",
    kind: "bridge",
    label: "Pont Neuf",
    note: "One of about ten Senne bridges",
    role: "water",
    restored: "Water flows under the bridge again",
    // Rue du Pont Neuf (OSM way 1199738937, 50.85346 N 4.35529 E)
    x: 38.3,
    z: 54.9,
    ax: pontNeuf[0],
    az: pontNeuf[1],
    face: false,
    scale: 0.6,
    capacity: 6,
    provenance:
      "One of the main Senne bridges (patrimoine.brussels 'Circuit de la Senne'); location = Rue du Pont Neuf (OSM, a short segment); arch form illustrative",
  },
  {
    id: "grande-ecluse",
    kind: "sluice",
    label: "Grande Ecluse",
    note: "Where the Senne entered the town",
    role: "water",
    restored: "The river enters the town again",
    // Boulevard Poincare 77 (OSM node 13038937998, 50.84029 N 4.33998 E)
    x: -77.4,
    z: 20.4,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.8,
    capacity: 6,
    provenance:
      "patrimoine.brussels 'Circuit de la Senne': the main arm of the Senne entered the town through the Grande Ecluse in the second wall; building rebuilt 1871 at Boulevard Poincare 77 (address geocoded with OSM). Form illustrative",
  },
  {
    id: "old-port",
    kind: "port",
    label: "Old port",
    note: "Boats moored here; basins filled in",
    role: "water",
    restored: "A barge floats at the quay again",
    // Quai aux Briques, OSM way 30272973 (50.85146 N 4.34809 E)
    x: 12.9,
    z: 28.1,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.65,
    capacity: 7,
    provenance:
      "The quays and filled-in basins of the old port of Brussels (visit.brussels 'Ancien port - Marche aux Poissons'; patrimoine.brussels BVAH 'Le quartier Sainte-Catherine et les anciens quais'). Anchor: Quai aux Briques (OSM). Barge and quay forms illustrative",
  },
  {
    id: "senne-vault",
    kind: "vault",
    label: "The Senne vaulted",
    note: "Covered 1867-1871: the river vanished",
    role: "water",
    restored: "The buried river flows again",
    // Place De Brouckere, OSM relation 11840571 (50.85146 N 4.35283 E), on the boulevards over the old course
    x: 20.5,
    z: 49.0,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.7,
    capacity: 8,
    provenance:
      "patrimoine.brussels 'Circuit de la Senne': the river inside the walls was vaulted in 1867-1871 (architect L. Suys) under boulevards M. Lemonnier, J. Anspach and E. Jacqmain; diverted out of the Pentagon in 1955. Anchor: Place De Brouckere on that line (OSM); exact spot and tunnel form illustrative",
  },
  {
    id: "fish-basins",
    kind: "fishbasins",
    label: "Fish basins",
    note: "River water kept fish alive (15th c.)",
    role: "water",
    restored: "Fish swim in the basins again",
    // inside the block of Rue des Poissonniers / Rue A. Orts / Rue P. Devaux (OSM ways 12357557, 411724192, 12359069)
    x: -4.0,
    z: 40.0,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.45,
    capacity: 5,
    provenance:
      "patrimoine.brussels 'Circuit de la Senne' (stop 7): 15th-century 'sauvoirs', basins fed by the river where fish were kept alive, excavated in 1999 between Rue des Poissonniers, Rue A. Orts and Rue P. Devaux (streets from OSM). Exact spot, basins, shed and fish illustrative",
  },
  {
    id: "fulling-mill",
    kind: "fullingmill",
    label: "Fulling mill",
    note: "The river drove hammers to full cloth",
    role: "water",
    restored: "The wheel turns again",
    // illustrative spot inside the documented mill district (between Saint-Gery, the Grande and Petite Ecluse)
    x: -40.0,
    z: 14.0,
    ax: 1,
    az: 0,
    face: true,
    scale: 0.38,
    capacity: 7,
    provenance:
      "patrimoine.brussels 'Circuit de la Senne': the town's mills stood mainly between Ile Saint-Gery, the Grande Ecluse and the Petite Ecluse, and also drove hammers, fulled cloth and ground oak bark for tanning; cloth was bleached and dried on land drained by side channels. Spot inside that district and all forms illustrative (no single mill located)",
  },
]

import json, math, sys
nomi, water, out_ts = sys.argv[1], sys.argv[2], sys.argv[3]
parts = json.load(open(nomi))[0]['geojson']['coordinates']
LAT0, LON0 = 50.8483, 4.3497          # Bourse
kx = math.cos(math.radians(LAT0)) * 111320.0; ky = 110540.0
def m(p): return ((p[0]-LON0)*kx, (p[1]-LAT0)*ky)
main = [m(p) for p in parts[1]]
HALF = 1300.0
cum=[0.0]
for a,b in zip(main,main[1:]): cum.append(cum[-1]+math.dist(a,b))
c = min(range(len(main)), key=lambda i: math.hypot(*main[i]))
crop=[p for p,s in zip(main,cum) if cum[c]-HALF<=s<=cum[c]+HALF]
ang=math.atan2(crop[-1][1]-crop[0][1], crop[-1][0]-crop[0][0])
ca,sa=math.cos(-ang),math.sin(-ang)
SCALE=1000.0/1500.0/10.0
def loc(p):
    x=p[0]*ca-p[1]*sa; y=p[0]*sa+p[1]*ca
    return (x*SCALE, -y*SCALE)
mc=[loc(p) for p in crop]
cx=(mc[0][0]+mc[-1][0])/2; cz=sum(p[1] for p in mc)/len(mc)
mc=[(x-cx,z-cz) for x,z in mc]
bx, bz = -cx, -cz                      # Bourse in local coords
R, FEATHER = 160.0, 30.0               # crop radius (cm) around the Bourse (2.4 km at 1:1500)
KIND = {'culvert':1}
lines=[]
for e in json.load(open(water))['elements']:
    t=e.get('tags',{}); ww=t.get('waterway')
    if ww not in ('river','stream','canal','ditch','drain'): continue
    under = t.get('tunnel') in ('culvert','yes') or t.get('location')=='underground'
    kind = 1 if under else 2
    if under: w = 3.5 if ww=='river' else 2.2 if ww=='stream' else 1.4
    else: w = 3.0 if ww=='canal' else 2.5 if ww=='river' else 1.0
    pts=[loc(m((g['lon'],g['lat']))) for g in e.get('geometry',[])]
    pts=[(x-cx,z-cz) for x,z in pts]
    seg=[]
    for x,z in pts:
        r=math.hypot(x-bx,z-bz)
        if r<=R:
            seg.append((x,z,max(0.0,min(1.0,(R-r)/FEATHER))))
        else:
            if len(seg)>1: lines.append((kind,w,seg))
            seg=[]
    if len(seg)>1: lines.append((kind,w,seg))
def flat(ps): return ", ".join(f"{x:.1f}, {z:.1f}" for x,z in ps)
def flat3(ps): return ", ".join(f"{x:.1f}, {z:.1f}, {f:.2f}" for x,z,f in ps)
with open(out_ts,"w") as f:
    f.write("// Water under and through central Brussels, from OpenStreetMap ((c) OpenStreetMap contributors, ODbL).\n")
    f.write("// Local floor coordinates in cm at 1:1500; x = left->right for the viewer, z = towards the viewer.\n")
    f.write("// OSM waterways are drawn in flow direction, so increasing index = downstream.\n")
    f.write("// SENNE_MAIN: the Senne course the threads stand on (relation 2430630), flat [x, z, ...].\n")
    f.write(f"export const SENNE_MAIN: number[] = [{flat(mc)}]\n")
    f.write("// WATER_LINES: every waterway within 1.7 km of the Bourse. kind 1 = underground (culvert), 2 = open water.\n")
    f.write("// w = drawn width in cm; pts = flat [x, z, edgeFade, ...].\n")
    f.write("export const WATER_LINES: {kind: number; w: number; pts: number[]}[] = [\n")
    for k,w,seg in lines: f.write(f"  {{kind: {k}, w: {w}, pts: [{flat3(seg)}]}},\n")
    f.write("]\n")
print("lines",len(lines),"underground",sum(1 for l in lines if l[0]==1),"open",sum(1 for l in lines if l[0]==2),"pts",sum(len(l[2]) for l in lines),"bourse",round(bx,1),round(bz,1))

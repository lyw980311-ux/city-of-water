"""Place historical sites on the FabricProto floor map (cm, 1:1500).

Fits lat/lon -> floor x, z on the 23 PLACES (Tools/mapinfo_proc.py lat/lon vs Assets/Scripts/MapInfoData.ts x, z),
i.e. the projection of Tools/water_proc.py (max error 0.06 cm), then converts the sites below.
Run from the project root: python3 -I Tools/city/place_sites.py
"""
import re, math, json, sys
src = open('Tools/mapinfo_proc.py').read()
ll = re.findall(r'\("([^"]+)", ([0-9.]+), ([0-9.]+)\)', src)
dat = open('Assets/Scripts/MapInfoData.ts').read()
xz = {m[0]: (float(m[1]), float(m[2])) for m in re.findall(r'name: "([^"]+)", x: (-?[0-9.]+), z: (-?[0-9.]+)', dat)}
LAT0, LON0 = 50.8483, 4.3497
kx = math.cos(math.radians(LAT0)) * 111320.0; ky = 110540.0
def m(lat, lon): return ((lon-LON0)*kx, (lat-LAT0)*ky)
rows=[]
for n, la, lo in ll:
    if n in xz: rows.append((m(float(la), float(lo)), xz[n]))
# fit x = a*e + b*n + c ; z = d*e + f*n + g  (least squares, 3x3 normal eqs)
def solve(A, y):
    import itertools
    n=len(A[0]); M=[[sum(r[i]*r[j] for r in A) for j in range(n)] for i in range(n)]; v=[sum(r[i]*yy for r,yy in zip(A,y)) for i in range(n)]
    for i in range(n):
        p=max(range(i,n),key=lambda k:abs(M[k][i])); M[i],M[p]=M[p],M[i]; v[i],v[p]=v[p],v[i]
        for k in range(n):
            if k!=i:
                f=M[k][i]/M[i][i]; M[k]=[a-f*b for a,b in zip(M[k],M[i])]; v[k]-=f*v[i]
    return [v[i]/M[i][i] for i in range(n)]
A=[[e,n_,1] for (e,n_),_ in rows]
cx=solve(A,[p[0] for _,p in rows]); cz=solve(A,[p[1] for _,p in rows])
err=max(math.hypot(cx[0]*e+cx[1]*n_+cx[2]-x, cz[0]*e+cz[1]*n_+cz[2]-z) for (e,n_),(x,z) in rows)
print('fit x',cx,'z',cz,'max err cm',round(err,3), 'n',len(rows))
def floor(lat,lon):
    e,n_=m(lat,lon); return (cx[0]*e+cx[1]*n_+cx[2], cz[0]*e+cz[1]*n_+cz[2])
SITES = [
    ('Rue du Pont de la Carpe, middle (OSM way 150205022)', 50.8484721, 4.3476819),
    ('Rue du Pont de la Carpe, south end', 50.8482269, 4.3475053),
    ('Rue du Pont de la Carpe, north end', 50.8487907, 4.3476892),
    ('Place Fontainas (Ile d Overmolen)', 50.84525, 4.34639),
]
for name, lat, lon in SITES:
    x,z=floor(lat,lon); print(name, round(x,1), round(z,1))

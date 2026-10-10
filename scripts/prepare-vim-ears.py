"""Extract only the ears from the supplied kitten+ghost OBJ. Usage: python3 scripts/prepare-vim-ears.py path.obj"""
import json,sys
from pathlib import Path
vertices=[];normals=[];positions=[];out_normals=[];obj=''
for line in open(sys.argv[1]):
 parts=line.split()
 if not parts:continue
 if parts[0]=='o':obj=' '.join(parts[1:])
 elif parts[0]=='v':vertices.append(tuple(map(float,parts[1:4])))
 elif parts[0]=='vn':normals.append(tuple(map(float,parts[1:4])))
 elif parts[0]=='f' and obj=='Roundcube':
  refs=[p.split('/') for p in parts[1:]]
  for j in range(1,len(refs)-1):
   tri=[refs[0],refs[j],refs[j+1]];pts=[vertices[int(r[0])-1] for r in tri]
   if not all(p[1]>3.30 for p in pts):continue
   for ref,(x,y,z) in zip(tri,pts):
    positions.extend([round(-z*.40,5),round(.40+(y-3.43)*.62,5),round((x+5.76045)*.40,5)])
    nx,ny,nz=normals[int(ref[2])-1];normal=(-nz/.40,ny/.62,nx/.40);length=sum(v*v for v in normal)**.5
    out_normals.extend(round(v/length,5) for v in normal)
unique={};indexed_positions=[];indexed_normals=[];indices=[]
for i in range(0,len(positions),3):
 key=tuple(positions[i:i+3]+out_normals[i:i+3])
 if key not in unique:
  unique[key]=len(unique)
  indexed_positions.extend(positions[i:i+3]);indexed_normals.extend(out_normals[i:i+3])
 indices.append(unique[key])
output=Path(__file__).resolve().parent.parent/'src/render/vimEars.json'
output.write_text(json.dumps({'positions':indexed_positions,'normals':indexed_normals,'indices':indices},separators=(',',':')))
print(f'Extracted {len(positions)//9} ear triangles to {output}')

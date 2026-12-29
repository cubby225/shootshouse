# One frame per (distance, angle, trial). Writes frames + truth for range_run.js
import sys; sys.path.insert(0,'tests')
from scenes import *
out='/tmp/range'; os.makedirs(out,exist_ok=True); rng=np.random.default_rng(1); truth=[]; frames=[]
for dist in [5,10,15,20,25,30,35,40,50]:
    for yaw in [0,30,45,60,70]:
        for k in range(6):
            i=int(rng.integers(0,50)); img=room(rng,rng.uniform(.5,1.1)); r=dist*12
            M=pose(dist,yaw*rng.choice([-1,1]),rng.uniform(-8,8),rng.uniform(-8,8),rng.uniform(-.25,.25)*r,rng.uniform(-.3,.3)*r)
            draw(img,i,M); frames.append(lens(img,rng)); truth.append(dict(id=i,dist=dist,yaw=yaw,H=M.flatten().tolist()))
# intra-coded so unrelated frames don't share information
enc=[cv2.imdecode(cv2.imencode('.jpg',f,[1,72])[1],1) for f in frames]
with open(out+'/f.rgba','wb') as fh:
    for f in enc: fh.write(rgba(f))
json.dump(truth,open(out+'/t.json','w'))
cv2.imwrite(out+'/s.png',np.hstack([enc[6],enc[60],enc[125]]))

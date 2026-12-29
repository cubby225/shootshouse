# A moving-head clip: 4 targets, laser pulses at known times, encoded like a glasses stream.
import sys; sys.path.insert(0,'tests')
from scenes import *
out='/tmp/laser'; os.makedirs(out,exist_ok=True); truth=[]; fh=open(out+'/f.rgba','wb'); fps=30
for clip,(dist,light,color,power) in enumerate([(8,.75,'red',12),(12,.9,'red',12),(15,.8,'red',8),(15,.8,'red',20),(12,.8,'green',12),(15,1.0,'red',12),(15,.8,'green',8)]):
    rng=np.random.default_rng(clip+5); wall=np.zeros((H*2,W*2,3)); 
    a=room(rng,1.0); wall=cv2.resize(a,(W*2,H*2)); sway=np.cumsum(rng.normal(0,.9,(240,2)),0); sway-=np.linspace(0,1,240)[:,None]*sway[-1]
    t=np.arange(240)/fps; pan=np.interp(t,[0,2,2.4,4,4.4,8],[0,0,40,40,-30,-30]); r=dist*12; ids=[3,17,28,44]; frames=[]
    shots=[]; T=.6
    while T<7.6: shots.append((T,int(rng.integers(0,4)),rng.uniform(-3.6,3.6),rng.uniform(-6,6))); T+=rng.uniform(.18,.7)
    pulse=.08
    for f in range(240):
        dx=sway[f,0]+pan[f]; dy=sway[f,1]*.7
        x0=int(W/2+dx); y0=int(H/2+dy); img=wall[y0:y0+H,x0:x0+W].copy().astype(float)
        # the red mug and the red tape: things that must never count
        cv2.rectangle(img,(int(300-dx),int(1050-dy)),(int(360-dx),int(1120-dy)),(40,40,190),-1); cv2.circle(img,(int(520-dx),int(200-dy)),9,(60,60,220),-1)
        Ms=[]
        for k,i in enumerate(ids):
            M=pose(dist,[20,-10,0,-35][k],0,0,(-.2+.4*(k%2))*r*.85,(-.16+.32*(k//2))*r); M=np.array([[1,0,-dx],[0,1,-dy],[0,0,1]])@M; draw(img,i,M,3); Ms.append(M)
        img*=light   # room and paper dim together, as exposure would
        for n,(ts,k,u,v) in enumerate(shots):
            ov=max(0,min(t[f]+1/60,ts+pulse)-max(t[f],ts))*60   # 1/60s exposure
            if ov>0.02:
                p=cv2.perspectiveTransform(np.float64([[[4.25+u,5.5+v]]]),Ms[k])[0,0]; dot(img,p[0],p[1],power*ov,color)
        frames.append(lens(img,rng))
    for f in codec(frames): fh.write(rgba(f))
    truth.append(dict(dist=dist,light=light,power=power,color=color,ids=ids,shots=[dict(t=s[0],target=ids[s[1]],inside=abs(s[2])<2.95 and abs(s[3])<5.25,u=4.25+s[2],v=5.5+s[3]) for s in shots]))
    if clip==1: cv2.imwrite(out+'/s.png',frames[int(shots[0][0]*fps)+1])
json.dump(truth,open(out+'/t.json','w'))

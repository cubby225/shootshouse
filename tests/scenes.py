"""Renders camera-like frames of the printed targets with known truth, for measuring the scorer.
Camera: 720x1280 portrait like Meta's top stream setting, ~66 deg across (an assumption)."""
import cv2, numpy as np, sys, json, os
W,H=720,1280; F=float(os.environ.get('F',560))
src=open('web/js/codes.js').read(); import re
CODES=re.findall(r'"([01]{16})"',src)
sh=open('web/js/sheet.js').read()
num=lambda k:float(re.search(k+r':\s*([\d.]+)',sh).group(1))
box=[num('x0'),num('y0'),num('x1'),num('y1')]; stroke=num('stroke')
m=re.search(r'tag: \{ x0: ([\d.]+), y0: ([\d.]+), size: ([\d.]+)',sh); TX,TY,TS=map(float,m.groups())
D=60
def sheet(i):
    a=np.full((int(11*D),int(8.5*D),3),235,np.uint8)
    r=lambda x0,y0,x1,y1,v:cv2.rectangle(a,(round(x0*D),round(y0*D)),(round(x1*D)-1,round(y1*D)-1),(v,)*3,-1)
    r(box[0],box[1],box[2],box[3],28); r(box[0]+stroke,box[1]+stroke,box[2]-stroke,box[3]-stroke,235)
    r(TX,TY,TX+TS,TY+TS,28); c=TS/6
    for k,b in enumerate(CODES[i]):
        if b=='1': x=TX+c*(k%4+1); y=TY+c*(k//4+1); r(x,y,x+c,y+c,235)
    return a
def pose(dist_ft,yaw,pitch=0,roll=0,ox=0,oy=0):
    y,p,r=np.radians([yaw,pitch,roll])
    R=cv2.Rodrigues(np.array([0,0,r]))[0]@cv2.Rodrigues(np.array([p,0,0]))[0]@cv2.Rodrigues(np.array([0,y,0]))[0]
    t=np.array([ox,oy,dist_ft*12.0])
    K=np.array([[F,0,W/2],[0,F,H/2],[0,0,1]])
    A=np.array([[1,0,-4.25],[0,1,-5.5],[0,0,0]],float)
    P=R@A; P[:,2]+=t
    M=K@P; return M/M[2,2]
def draw(img,i,M,ss=4):
    s=sheet(i); Sc=np.diag([1/D,1/D,1.0]); U=np.diag([ss,ss,1.0])
    c=cv2.perspectiveTransform(np.float64([[[0,0],[8.5,0],[8.5,11],[0,11]]]),M)[0]
    x0,y0=np.floor(c.min(0)-3).astype(int); x1,y1=np.ceil(c.max(0)+3).astype(int)
    x0,y0=max(0,x0),max(0,y0); x1,y1=min(W,x1),min(H,y1)
    if x1-x0<2 or y1-y0<2: return
    if x1-x0>500: ss=2; U=np.diag([ss,ss,1.0])
    T=np.array([[1,0,-x0],[0,1,-y0],[0,0,1.0]]); size=((x1-x0)*ss,(y1-y0)*ss)
    # shrink the sheet first so distant sheets don't alias
    k=max(1,int(D/(np.sqrt(cv2.contourArea(c.astype(np.float32))/93.5)*ss)))
    s2=cv2.resize(s,None,fx=1/k,fy=1/k,interpolation=cv2.INTER_AREA) if k>1 else s
    Sk=np.array([[8.5/s2.shape[1],0,.5*8.5/s2.shape[1]],[0,11/s2.shape[0],.5*11/s2.shape[0]],[0,0,1.0]]); half=np.array([[1,0,-.5],[0,1,-.5],[0,0,1.0]])
    w=cv2.warpPerspective(s2,half@U@T@M@Sk,size,flags=cv2.INTER_LINEAR); a=cv2.warpPerspective(np.full(s2.shape[:2],255,np.uint8),half@U@T@M@Sk,size)
    w=cv2.resize(w,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA).astype(float); a=cv2.resize(a,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)[...,None]/255.
    # warp of a masked edge is premultiplied by construction (black outside)
    img[y0:y1,x0:x1]=img[y0:y1,x0:x1]*(1-a)+w
def room(rng,light=1.0):
    img=np.zeros((H,W,3)); base=np.array([150,165,172])*light
    img[:]=base*(0.8+0.3*np.linspace(0,1,H)[:,None,None])
    for _ in range(40):
        x,y=rng.integers(0,W),rng.integers(0,H); w,h=rng.integers(8,160),rng.integers(8,220); c=rng.uniform(20,220,3)
        if rng.random()<.5: cv2.rectangle(img,(int(x),int(y)),(int(x+w),int(y+h)),c.tolist(),-1 if rng.random()<.6 else 3)
        else: cv2.line(img,(int(x),int(y)),(int(x+w),int(y+h)),c.tolist(),int(rng.integers(1,6)))
    return img
def lens(img,rng,blur=0.6,noise=3.0):
    img=cv2.GaussianBlur(img,(0,0),blur)+rng.normal(0,noise,img.shape); return np.clip(img,0,255).astype(np.uint8)
def dot(img,x,y,power,color='red',sigma=0.9):
    """Adds a laser spot in linear light. power = spot brightness relative to white paper, in the laser's own
    color. About 1 mW on a pixel-sized patch in a 300-lux room is ~40x; tests use 8-20x to stay pessimistic.
    Includes color-filter leakage and a faint lens-glare halo."""
    x0,x1=int(max(0,x-30)),int(min(W,x+31)); y0,y1=int(max(0,y-30)),int(min(H,y+31))
    if x1<=x0 or y1<=y0: return
    yy,xx=np.mgrid[y0:y1,x0:x1]; r2=(xx+.5-x)**2+(yy+.5-y)**2
    e=np.exp(-r2/(2*sigma**2))+.02*np.exp(-r2/(2*4.0**2)); leak=np.array([.015,.05,1.] if color=='red' else [.10,1.,.08])
    lin=(np.clip(img[y0:y1,x0:x1],0,255)/255)**2.2; lin+=power*e[...,None]*leak
    img[y0:y1,x0:x1]=255*np.minimum(lin,1.0)**(1/2.2)
def codec(frames,crf=26):
    import subprocess,tempfile
    d=tempfile.mkdtemp(); p=d+'/v.mp4'
    q=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx265','-x265-params','log-level=none','-preset','veryfast','-tune','zerolatency','-crf',str(crf),'-pix_fmt','yuv420p',p],stdin=subprocess.PIPE)
    for f in frames: q.stdin.write(f.tobytes())
    q.stdin.close(); q.wait()
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout
    return np.frombuffer(r,np.uint8).reshape(-1,H,W,3)
def rgba(f): return cv2.cvtColor(f,cv2.COLOR_BGR2RGBA).tobytes()

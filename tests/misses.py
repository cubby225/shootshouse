"""Fires known shots at the demo range and reports which are lost, by gap, spot and frame rate."""
import http.server,threading,functools,os,json,sys
from playwright.sync_api import sync_playwright
root=os.path.join(os.path.dirname(__file__),'..','web')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=root)); threading.Thread(target=srv.serve_forever,daemon=True).start()
JS='''async ([n,gap,targets])=>{
 const R=SH.round,S=SH.db.stage; S.targets={}; for(let i=0;i<targets;i++)S.targets[i]='shoot'; S.hits=2; await new Promise(k=>setTimeout(k,1500));
 const got=[],old=R.shot.bind(R); R.shot=(p,t,see)=>{const a=SH.placeHit(see,p.x,p.y);got.push({t:performance.now(),x:p.x,y:p.y,inside:!!(a&&a.inside)})};
 const fired=[]; let fr=0; const f0=R.frame; 
 for(let i=0;i<n;i++){ const L=[...R.list().values()]; if(!L.length){await new Promise(k=>setTimeout(k,100));continue}
  const o=L[i%L.length],spots=[[2.0,1.6,'white'],[4.25,5.5,'mark'],[2.0,5.5,'mark'],[6.3,9.2,'white'],[1.38,5,'line'],[4.25,2.2,'white'],[0.6,5,'MISS on paper'],[7.9,8,'MISS on paper'],[-1.2,4,'MISS on wall'],[4.25,-1.1,'MISS on wall']],s=spots[(Math.random()*10)|0],p=SH.math.apply(o.H,s[0],s[1]);
  fired.push({t:performance.now(),x:p[0],y:p[1],k:s[2],miss:s[2][0]=='M'}); R.src.tap(p[0],p[1]); await new Promise(k=>setTimeout(k,gap*(.9+.2*Math.random()))); }
 await new Promise(k=>setTimeout(k,300)); R.shot=old; const by={}; let seen=0,used=new Set();
 for(const f of fired){const k=got.findIndex((g,i)=>!used.has(i)&&g.t>=f.t-5&&g.t<f.t+400&&Math.hypot(g.x-f.x,g.y-f.y)<45&&g.inside!==f.miss); const b=by[f.k]||=[0,0]; b[1]++; if(k>=0){used.add(k);seen++;b[0]++}}
 return {gap,targets,seen:seen+'/'+fired.length,by,extra:got.length-used.size,fps:R.fps|0,ms:R.ms|0}; }'''
with sync_playwright() as p:
    b=p.chromium.launch(); 
    for slow in (1,4,8):
        for targets,gap in ((3,400),(3,220),(12,350)):
            g=b.new_page(); g.goto(f'http://localhost:{srv.server_port}/'); g.click('#s-demo'); g.wait_for_timeout(800); g.context.new_cdp_session(g).send('Emulation.setCPUThrottlingRate',{'rate':slow})
            print('slow x%d'%slow,json.dumps(g.evaluate(JS,[60,gap,targets])),flush=True); g.close()
    b.close()

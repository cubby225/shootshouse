"""Drives the real app in Chrome: demo round start to finish, video, print, then a fake camera feed."""
import sys,subprocess,time,json,os,http.server,threading,functools
from playwright.sync_api import sync_playwright
root=os.path.join(os.path.dirname(__file__),'..','web')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=root)); threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://localhost:{srv.server_port}/'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required','--use-gl=swiftshader'],executable_path=os.environ.get('CHROME') or None); c=b.new_context(viewport=dict(width=1200,height=950),accept_downloads=True); g=c.new_page(); errs=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and errs.append(m.text))
    g.goto(url); g.screenshot(path='/tmp/s0.png'); g.click('#s-demo'); g.wait_for_timeout(2500); print('status:',g.inner_text('#stat')); g.fill('#shooter','Test shooter')
    g.click('#free'); g.wait_for_timeout(600)
    for u,v in((4.25,5),(-1.2,4),(3,8),(0.6,5)):
        g.evaluate("([u,v])=>{const o=[...SH.round.list().values()][0],p=SH.math.apply(o.H,u,v);SH.round.src.tap(p[0],p[1])}",[u,v]); g.wait_for_timeout(350)
    print('free shoot:',g.evaluate("JSON.stringify(SH.round.free)")); g.screenshot(path='/tmp/free.png'); assert g.evaluate("SH.round.free.hits==2&&SH.round.free.misses==2"); g.click('#free')
    g.click('#auto'); g.wait_for_function("SH.round.state==='run'",timeout=20000); g.wait_for_timeout(1700); g.screenshot(path='/tmp/s1.png')
    g.wait_for_function("SH.round.state==='done'",timeout=40000); g.wait_for_timeout(1200); g.screenshot(path='/tmp/s2.png')
    print('round:',g.evaluate("JSON.stringify({s:SH.db.rounds[0].score.hf,a:SH.db.rounds[0].score.a,m:SH.db.rounds[0].score.m,wide:SH.db.rounds[0].score.wide,t:SH.db.rounds[0].score.time,shots:SH.db.rounds[0].shots.map(s=>[s.t,s.target,s.hit]),fps:SH.round.fps|0,ms:SH.round.ms|0})"))
    g.wait_for_function("SH.db.rounds[0].video",timeout=15000); g.click('text=Open score sheet'); g.wait_for_timeout(1500); g.screenshot(path='/tmp/s3.png')
    with g.expect_download() as d: g.click('text=Save video')
    d.value.save_as('/tmp/round'+os.path.splitext(d.value.suggested_filename)[1]); print('video:',d.value.suggested_filename)
    g.click('nav >> text=Stage'); g.fill('#st-n','7'); g.press('#st-n','Tab'); g.click('#grid button:nth-child(7)'); g.screenshot(path='/tmp/s4.png')
    with g.expect_download() as d: g.click('#p-stage')
    d.value.save_as('/tmp/stage.pdf'); g.click('nav >> text=Armory'); g.fill('#g-name','AR laser'); g.select_option('#g-kind','rifle'); g.select_option('#g-color','green'); g.click('#g-save'); g.screenshot(path='/tmp/s5.png'); g.click('nav >> text=Scores'); g.screenshot(path='/tmp/s6.png')
    g.set_viewport_size(dict(width=375,height=740)); 
    for v in('Shoot','Stage','Armory','Scores'):
        g.click(f'nav >> text={v}'); g.wait_for_timeout(200); g.screenshot(path=f'/tmp/m{v}.png'); w=g.evaluate('document.documentElement.scrollWidth'); print(v,'width',w) if w>375 else None
    b.close()
    # Same app, but the picture now arrives through the real camera path, from compressed test footage.
    if os.path.exists('/tmp/cam.y4m'):
        b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture=/tmp/cam.y4m'],executable_path=os.environ.get('CHROME') or None); g=b.new_page(); g.on('pageerror',lambda e:errs.append(str(e)))
        g.goto(url); g.evaluate("SH.db.stage={title:'Camera',hits:1,targets:{3:'shoot',28:'shoot',44:'shoot'}};SH.db.set.min=SH.db.set.max=1"); g.click('#s-camera'); g.wait_for_timeout(2500); print('camera:',g.inner_text('#stat'),g.evaluate("[SH.round.work.width,SH.round.work.height,SH.round.fps|0].join()")); g.click('#go')
        g.wait_for_function("SH.round.state==='done'",timeout=60000); g.screenshot(path='/tmp/cam.png'); print('camera round:',g.evaluate("JSON.stringify(SH.db.rounds[0].score)")); b.close()
    print('errors:',errs)
    if errs: sys.exit(1)

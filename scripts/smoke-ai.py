from playwright.sync_api import sync_playwright
from pathlib import Path
import zipfile,json,base64,re,os
root=Path(__file__).resolve().parents[1]
with zipfile.ZipFile(root/'examples/demo.kj') as z:
    m=json.loads(z.read('manifest.json')); s=json.loads(z.read('scene.json')); data=base64.b64encode(z.read(m['assets'][0]['path'])).decode()
model=json.dumps({'manifest':m,'scene':s,'path':'demo.kj'})
result={'segments':[{'words':[{'text':'Beautiful','start':1000,'end':1600},{'text':'world!','start':2000,'end':2500},{'text':'again','start':8000,'end':9000}]}], 'language':'en','duration':10000,'rhythm':{'bpm':120,'beats':[500,1000,1500]},'stems':[]}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);page=b.new_page(viewport={'width':1500,'height':1000});errors=[];page.on('pageerror',lambda e: errors.append(str(e)));page.set_default_timeout(10000)
    page.evaluate(f'''window.studio={{new:async()=>structuredClone({model}),hasRecovery:async()=>false,bytes:async()=>Uint8Array.from(atob('{data}'),c=>c.charCodeAt(0)),aiRun:async(m,id,o)=>{{window.lastOpts=o;return structuredClone({json.dumps(result)})}},aiDiscard:async()=>true,aiCommit:async()=>[],onAIProgress:()=>{{}},save:async(m)=>{{window.lastSaved=m;return {{path:'demo-ai.kj'}}}}}};''')
    html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',(root/'src/index.html').read_text());scripts=re.findall(r'<script src="([^"]+)"></script>',html);html=re.sub(r'<script src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet"[^>]*>','',html);page.set_content(html);page.add_style_tag(content=(root/'src/style.css').read_text())
    for script in scripts:page.add_script_tag(content=(root/'src'/script).read_text())
    page.wait_for_function("document.querySelector('#audio').readyState>=1")
    page.locator('#aiToggle').click();page.locator('#aiSeparate').uncheck();page.locator('#aiLanguage').select_option('en');page.locator('#aiReference').fill('Beautiful bright world!\nagain');page.locator('#aiRun').click();page.wait_for_selector('#aiResults');assert '75%' in page.locator('#aiSummary').inner_text();assert 'Beautiful bright world!' in page.locator('#aiTranscript').input_value();page.screenshot(path=str(root/'studio-ai-preview.png'));page.locator('#aiApply').click();page.wait_for_function("project.manifest.extensions.studioAI?.bpm===120");assert page.evaluate("current().lines[0].segments.map(x=>x.text).join('')")=='Beautiful bright world!';page.locator('#save').click();page.wait_for_function("window.lastSaved?.manifest.extensions.studioAI.bpm===120");page.locator('#undo').click();assert page.evaluate("!project.manifest.extensions.studioAI");assert not errors,errors;print('AI UI smoke passed with simulated ASR/IPC; errors:',errors);b.close()

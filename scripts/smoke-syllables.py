from playwright.sync_api import sync_playwright
from pathlib import Path
import zipfile,json,base64
import os
root=Path(__file__).resolve().parents[1]
with zipfile.ZipFile(root/'examples/demo.kj') as z:
    m=json.loads(z.read('manifest.json')); s=json.loads(z.read('scene.json')); data=base64.b64encode(z.read(m['assets'][0]['path'])).decode()
model=json.dumps({'manifest':m,'scene':s,'path':'demo.kj'})
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required'])
    page=b.new_page(viewport={'width':1440,'height':950}); errors=[];page.set_default_timeout(5000);page.on('pageerror',lambda e: errors.append(str(e)))
    # about:blank lacks a secure context and persistent storage; emulate these APIs for UI testing.
    page.evaluate("""() => {let n=0; if(!crypto.randomUUID) Object.defineProperty(crypto,'randomUUID',{value:()=>String(++n).padStart(8,'0')+'-0000-4000-8000-000000000000'});const storage=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}});} """)
    page.evaluate(f'''window.studio={{new:async()=>structuredClone({model}),open:async()=>structuredClone({model}),bytes:async()=>Uint8Array.from(atob('{data}'),c=>c.charCodeAt(0)),save:async(m)=>{{window.lastSaved=m;return {{path:'demo-edited.kj'}}}},asset:async()=>null}};''')
    import re
    html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',(root/'src/index.html').read_text());html=re.sub(r'<script src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet"[^>]*>','',html);page.set_content(html);page.add_style_tag(content=(root/'src/style.css').read_text());page.add_script_tag(content=(root/'src/tools.js').read_text());page.add_script_tag(content=(root/'src/upstream/browser.js').read_text());page.add_script_tag(content=(root/'src/preview.js').read_text());page.add_script_tag(content=(root/'src/effects.js').read_text());page.add_script_tag(content=(root/'src/editor.js').read_text());page.add_script_tag(content=(root/'src/effect-ui.js').read_text());page.wait_for_selector('#segments input');page.wait_for_function("document.querySelector('#audio').readyState>=1")
    page.evaluate("window.studio.subtitle=async()=>({kind:'lrc',text:'[00:01.00]Beautiful world!'})")
    page.locator('#paste').click();page.locator('#splitmode').select_option('syllables-en')
    assert page.locator('#subtitleSplitmode').input_value()=='syllables-en'
    assert page.evaluate("localStorage.getItem('kj-studio-splitmode')")=='syllables-en'
    page.locator('#pasted').fill("Beautiful world!");page.locator('button[value=replace]').click()
    page.wait_for_function("current().lines[0].segments.map(p=>p.text).join('|')==='Beau|ti|ful |world!'")
    page.locator('#subtitle').click()
    page.wait_for_function("current().lines[0].segments.map(p=>p.text).join('|')==='Beau|ti|ful |world!' && current().lines[0].start===1000")
    page.locator('#subtitleSplitmode').select_option('syllables');page.locator('#paste').click()
    assert page.locator('#splitmode').input_value()=='syllables'
    page.locator('#pasted').fill('muzyka');page.locator('button[value=replace]').click()
    page.wait_for_function("current().lines[0].segments.map(p=>p.text).join('|')==='mu|zy|ka'")
    assert not errors,errors
    print('PL/EN browser smoke test passed:',errors)
    b.close()

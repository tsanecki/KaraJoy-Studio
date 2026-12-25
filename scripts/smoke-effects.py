"""Browser integration tests; stub IPC, real browser rendering and native KJ assets."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import zipfile,json,base64,re,os
root=Path(__file__).resolve().parents[1]
with zipfile.ZipFile(root/'examples/effect-demo.kj') as z:
    m=json.loads(z.read('manifest.json')); s=json.loads(z.read('scene.json'))
    assets={a['path']:base64.b64encode(z.read(a['path'])).decode() for a in m['assets']}
model={'manifest':m,'scene':s,'path':'effect-demo.kj'}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    page=b.new_page(viewport={'width':1500,'height':1080});page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.evaluate(f"window.model={json.dumps(model)};window.assets={json.dumps(assets)};window.studio={{new:async()=>structuredClone(model),bytes:async(path)=>Uint8Array.from(atob(assets[path]),c=>c.charCodeAt(0)),save:async(m)=>{{window.lastSaved=m;return {{path:'effect-demo.kj'}}}}}}")
    html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',(root/'src/index.html').read_text());html=re.sub(r'<script src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet"[^>]*>','',html)
    page.set_content(html);page.add_style_tag(content=(root/'src/style.css').read_text())
    for script in ['tools.js','upstream/browser.js','preview.js','effects.js','editor.js','effect-ui.js']:page.add_script_tag(content=(root/'src'/script).read_text())
    page.wait_for_function("document.querySelector('#audio').readyState>=1")
    page.evaluate('seek(2500)');page.evaluate("runStudioCommand('effectsToggle')");page.wait_for_selector('.effectgraph')
    c=page.locator('.effectgraph');bb=c.bounding_box();x=bb['x']+(30+8000/10000*(760-42))*bb['width']/760;y=bb['y']+13*bb['height']/122
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x-40,y+30,steps=6);page.mouse.up()
    page.wait_for_function("current().animations[0].keys[1].t<8000 && current().animations[0].keys[1].value<1")
    page.evaluate("runStudioCommand('undo')");assert page.evaluate('current().animations[0].keys[1].t')==8000
    page.locator('#layers button').filter(has_text='spark').click();page.locator('#effecttabs [data-mode=sprite]').click()
    page.locator('#effectBody').get_by_label('Krzywa',exact=True).select_option('motion')
    page.locator('#effectBody').get_by_label('Czas (ms)',exact=True).fill('1400');page.locator('#effectBody').get_by_label('Czas (ms)',exact=True).press('Tab')
    assert page.evaluate('current().motion.duration')==1400
    page.locator('#layers button').filter(has_text='backdrop').click();page.locator('#effecttabs [data-mode=media]').click()
    page.get_by_role('button',name='Edytuj',exact=True).click();page.get_by_label('Przejście (ms)',exact=True).fill('900');page.get_by_role('button',name='Zapisz zdarzenie').click()
    assert page.evaluate('current().mediaEffects.events[0].duration')==900
    page.evaluate('seek(4800)');page.wait_for_timeout(200)
    assert page.evaluate("document.querySelector('#stage').getContext('2d').getImageData(10,10,1,1).data[3]")==255
    page.locator('#layers button').filter(has_text='lyrics').click();page.locator('#effecttabs [data-mode=keys]').click();page.evaluate('seek(2500)')
    page.evaluate("runStudioCommand('save')");page.wait_for_function('window.lastSaved!==undefined');assert page.evaluate('window.lastSaved.scene.layers.find(l=>l.id==="spark").motion.duration')==1400
    page.wait_for_timeout(250);assert not errors,errors
    page.screenshot(path=str(root/'studio-effects-preview.png'));print('Effect UI smoke passed: graph drag, undo, sprite duration, media event edit, renderer canvas and save')
    b.close()

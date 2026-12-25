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
    page.evaluate(f'''window.studio={{new:async()=>structuredClone({model}),open:async()=>structuredClone({model}),bytes:async()=>Uint8Array.from(atob('{data}'),c=>c.charCodeAt(0)),save:async(m)=>{{window.lastSaved=m;return {{path:'demo-edited.kj'}}}},asset:async()=>null}};''')
    import re
    html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',(root/'src/index.html').read_text());html=re.sub(r'<script src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet"[^>]*>','',html);page.set_content(html);page.add_style_tag(content=(root/'src/style.css').read_text());page.add_script_tag(content=(root/'src/tools.js').read_text());page.add_script_tag(content=(root/'src/upstream/browser.js').read_text());page.add_script_tag(content=(root/'src/preview.js').read_text());page.add_script_tag(content=(root/'src/effects.js').read_text());page.add_script_tag(content=(root/'src/editor.js').read_text());page.add_script_tag(content=(root/'src/effect-ui.js').read_text());page.wait_for_selector('#segments input');page.wait_for_function("document.querySelector('#audio').readyState>=1")
    page.locator('#title').fill('Test Studio');page.locator('#title').press('Tab');assert page.locator('#dirty').inner_text().startswith('●')
    page.locator('#segments input').first.fill('Hej');page.locator('#segments input').first.press('Tab');assert page.locator('#segments input').first.input_value()=='Hej'
    page.evaluate("runStudioCommand('undo')");assert page.locator('#segments input').first.input_value()=='Śpie'
    page.evaluate("runStudioCommand('redo')");assert page.locator('#segments input').first.input_value()=='Hej'
    page.locator('#paste').click();page.locator('#pasted').fill('Ka|ra|oke');page.locator('button[value=append]').click();page.wait_for_function("document.querySelectorAll('#segments tr').length===11")
    page.locator('#tap').click();page.evaluate("document.querySelector('#audio').currentTime=1.5");page.keyboard.press('Space');page.evaluate("document.querySelector('#audio').currentTime=2.0");page.keyboard.press('Space');page.locator('#tap').click()
    page.evaluate("runStudioCommand('save')");page.wait_for_function('window.lastSaved!==undefined');assert page.evaluate('window.lastSaved.manifest.title')=='Test Studio';assert page.evaluate('window.lastSaved.scene.layers[1].lines[0].segments[0].start')==1500
    page.evaluate("runStudioCommand('effectsToggle')")
    page.get_by_role('button',name='+ Dodaj / nadpisz').click()
    page.locator('#effectBody').get_by_label('Czas (ms)',exact=True).fill('3500')
    page.locator('#effectBody').get_by_label('Wartość',exact=True).first.fill('0.4')
    page.get_by_role('button',name='+ Dodaj / nadpisz').click()
    assert page.evaluate("current().animations.find(a=>a.property==='opacity').keys.length") == 2
    page.locator('#effecttabs [data-mode=text]').click()
    page.get_by_role('button',name='Włącz efekty tekstowe').click()
    page.locator('#effectBody').get_by_label('Preset',exact=True).select_option('bounce')
    page.get_by_role('button',name='Utwórz / zastąp').click()
    assert page.evaluate("current().textEffects.trajectory.points.length") == 4
    page.locator('#effectBody').get_by_label('Nowa faza').fill('0.5')
    page.get_by_role('button',name='+ Punkt',exact=True).click()
    assert page.evaluate("current().textEffects.trajectory.points.length") == 5
    page.get_by_role('button',name='+ Zdarzenie').click()
    assert page.evaluate("current().textEffects.events.length") == 1
    page.locator('#layers button').filter(has_text='panel').click()
    page.locator('#effecttabs [data-mode=media]').click()
    page.get_by_role('button',name='Włącz efekty multimedialne').click()
    page.get_by_role('button',name='+ Zdarzenie').click()
    assert page.evaluate("current().mediaEffects.events.length") == 1
    page.evaluate("runStudioCommand('undo')")
    assert page.evaluate("current().mediaEffects.events.length") == 0
    page.evaluate("runStudioCommand('redo')")
    assert page.evaluate("current().mediaEffects.events.length") == 1
    page.locator('#layers button').filter(has_text='lyrics').click()
    page.locator('#effecttabs [data-mode=keys]').click()
    page.evaluate("runStudioCommand('save')")
    page.wait_for_function("window.lastSaved.manifest.requiredFeatures.includes('media-effects-v1')")
    page.wait_for_timeout(300)
    assert not errors,errors
    page.screenshot(path=str(root/'studio-smoke-preview.png'));print('Browser smoke test passed: load, edit, undo, redo, paste, tap, save; JS errors:',errors)
    b.close()

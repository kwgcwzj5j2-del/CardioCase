"""raw.json (letöltve) + plan.json (címkék) → web/echo/index.json"""
import json, os, re
H = os.path.dirname(__file__); W = os.path.join(H, '..', '..', 'web', 'echo')
raw = {m['title']: m for m in json.load(open(os.path.join(W, 'raw.json')))}
plan = json.load(open(os.path.join(H, 'plan.json')))
VIEW = {'PLAX': 'parasternalis hossztengely', 'PSAX': 'parasternalis rövid tengely', 'A4CH': 'apicalis 4 üreg', 'A2CH': 'apicalis 2 üreg', 'A3CH': 'apicalis 3 üreg (hossztengely)', 'A5CH': 'apicalis 5 üreg', 'TEE': 'transoesophagealis (TEE)', 'Subcostal': 'subcostalis', 'Suprasternal': 'suprasternalis'}
items = []
for lab, lst in plan.items():
    for p in lst:
        m = raw.get(p['title'])
        if not m or not m.get('file'): continue
        v = next((hu for k, hu in VIEW.items() if p['cd'].upper().startswith(k.upper())), None)
        color = bool(re.search(r'Color|colour|Doppler', p['cd'], re.I))
        items.append({'id': re.sub(r'\W', '', m['file'])[-12:], 'file': m['file'], 'poster': m.get('poster'), 'kind': m['kind'], 'label': lab,
                      'view': (v or '') + (' + színes Doppler' if color and v else ''), 'en': f"{p['ct']} – {p['cd']}",
                      'title': m['title'], 'page': m['page'], 'artist': 'CardioNetworks ECHOpedia / AMC Echolab, Amsterdam', 'license': m['license']})
json.dump({'source': 'CardioNetworks echo-atlasz, Wikimedia Commons, CC BY-SA 3.0', 'items': items}, open(os.path.join(W, 'index.json'), 'w'), ensure_ascii=False)
import shutil; shutil.copy(os.path.join(H, 'labels.json'), os.path.join(W, 'labels.json'))
print('items', len(items))

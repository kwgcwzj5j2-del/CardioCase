"""CardioNetworks echo-atlasz (Wikimedia Commons, CC BY-SA 3.0) → címkézett válogatás.
Bemenet: web/echo/all.json; kimenet: tools/echo/pick.json + tools/echo/plan.json"""
import json, re, os, itertools
H = os.path.dirname(__file__)
A = json.load(open(os.path.join(H, '..', '..', 'web', 'echo', 'all.json')))
# címke: (eset-cím regex, leírás-szűrő regex vagy None, max)
PLAN = {
 'AS':   (r'^(Severe aortic valve stenosis|Aortic valve stenosis|Stenosis of aortic valve)$', r'stenos|PSAX|PLAX|A5CH|A3CH', 6),
 'AR':   (r'^(Severe aortic regurgitation|Excentric aortic valve regurgitation|Dilated ascending aorta, severe aortic regurgitation)$', r'regurg|Color|colour|A5CH', 6),
 'MS':   (r'^Severe mitral valve stenosis$', None, 6),
 'MVP':  (r'^(Prolaps of PMVL|Severe prolaps of PMVL|Flail of mitral valve|Prolaps of AMVL and PMVL)$', r'^(?!.*(Color|Doppler)).*$', 6),
 'MR':   (r'^(Flail of mitral valve|Severe prolaps of PMVL|Cleft of mitral valve)$', r'(Color|Doppler).*mitral regurg', 5),
 'TR':   (r'^Severe tricuspid regurgitation$', None, 5),
 'BAV':  (r'^Bicuspid aortic valve$', r'bicuspid|PSAX', 5),
 'IE':   (r'^(Endocarditis of aortic valve|Endocarditis of mitral valve|Aortic valve endocarditis with vegetation|Endocarditis of aortic valve and mitral valve)$', r'vegetation', 6),
 'HCM':  (r'^(HOCM with SAM|HCM, diastolic dysfunction|Severe Hypertrophic Cardiomyopathy \(HCM\)|Apical HCM)$', r'^(?!.*(TDI|Doppler signal|M-Mode)).*$', 6),
 'AMY':  (r'^(Amyloidosis|Amyloidosis with severe cardiac involvement)$', r'hypertroph|thicken', 5),
 'RCM':  (r'^Restrictive cardiomyopathy$', None, 4),
 'DCM':  (r'^(Dilated cardiomyopathy|Dilated left ventricle with poor function)$', r'^(?!.*(Color|Doppler)).*$', 5),
 'NCCM': (r'^(Non-compaction cardiomyopathy|Non-compaction cardiomyopathy of left and right venricle)$', None, 5),
 'LVT':  (r'^(Thrombus in the apex of left ventricle|Thrombus in the left ventricle)$', None, 6),
 'LVA':  (r'^(Apical aneurysm of LV|Large aneurysm of LV|Aneurysm of basal inferior wall|24 Cardiac aneurysm)$', r'aneur', 5),
 'PSEUDO': (r'^(Large pseudoaneurysm of posterior wall|Free wall rupture of left ventricle)$', r'pseudo|rupture|^(?!.*Color)', 4),
 'VSR':  (r'^Rupture of the ventricular septum$', None, 4),
 'PMR':  (r'^Papillary muscle rupture$', None, 4),
 'ARVC': (r'^(ARVC|ARVD)$', None, 5),
 'PEFF': (r'^(Pericardial effusion|Pericardial effusion, "swinging heart")$', None, 6),
 'TAMP': (r'^(Tamponade|Compression of right atrium)$', None, 5),
 'CONSTR': (r'^Pericarditis constrictiva$', None, 4),
 'ASD':  (r'^(ASD type II|ASD type I)$', None, 5),
 'VSD':  (r'^(Muscular VSD|Perimembraneous VSD|Apical VSD|Large VSD, syndrome of Eisenmenger)$', r'VSD|Color|A4CH|PSAX', 5),
 'EBST': (r'^Ebstein anomaly$', None, 4),
 'MYX':  (r'^(Myxoma in left atrium|Giant myxoma in left atrium|Giant myxoma in right atrium)$', r'^(?!.*dimension).*$', 6),
 'DISS': (r'^(Aortic dissection type A|Aortic dissection|30 Aortic dissection)$', r'flap|dissect|hematoma', 5),
 'ROOT': (r'^(Marfan Syndrome|Dilated aortic root and aortic regurgitation)$', r'dilat|root|PLAX', 4),
 'SUBM': (r'^(Subvalvular membrane|Subvalvular membrane in left ventricle outflow tract)$', None, 5),
 'PS':   (r'^Pulmonary valve stenosis$', None, 4),
}
st = []
for m in A:
    mt = re.match(r'Title:\s*(.+?)\s*Case Presentation:\s*(.*?)\s*Description:\s*(.*)$', m.get('desc') or '', re.S)
    if mt and (m.get('mime') or '').startswith(('video', 'application/ogg')) and re.match(r'CC BY', m.get('license') or ''):
        m['ct'], m['cd'] = mt.group(1).strip(), mt.group(3).strip(); st.append(m)
plan = {}; pick = []
for lab, (tre, dre, mx) in PLAN.items():
    c = [m for m in st if re.search(tre, m['ct']) and (dre is None or re.search(dre, m['cd'], re.I))]
    by = {}
    for m in c: by.setdefault(m['ct'], []).append(m)
    rr = [x for x in itertools.chain.from_iterable(itertools.zip_longest(*by.values())) if x][:mx]
    plan[lab] = [{'title': m['title'], 'ct': m['ct'], 'cd': m['cd']} for m in rr]
    pick += [m['title'] for m in rr]
    print(lab, len(c), '->', len(rr))
json.dump(sorted(set(pick)), open(os.path.join(H, 'pick.json'), 'w'), ensure_ascii=False, indent=0)
json.dump(plan, open(os.path.join(H, 'plan.json'), 'w'), ensure_ascii=False, indent=0)
print('total', len(set(pick)))

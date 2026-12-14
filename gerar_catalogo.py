from pathlib import Path
import json,re
root=Path(__file__).resolve().parent
items=[]
for p in sorted(root.glob('*.html')):
    match=re.search(r'<script id="learning-meta" type="application/json">(.*?)</script>',p.read_text(encoding='utf-8'),re.S)
    if match:
        meta=json.loads(match.group(1))
        if meta.get('id'):
            meta['file']=p.name
            items.append(meta)
(root/'catalogo.json').write_text(json.dumps(items,ensure_ascii=False,indent=2),encoding='utf-8')

from pathlib import Path
import json, shutil
import pymupdf
root=Path('artifacts/manual-refresh')
record=json.loads((root/'generation-record.json').read_text(encoding='utf-8'))
doc=pymupdf.open()
for item in record['images']:
 target=root/f"colorful-{item['page']}.png"
 shutil.copy2(item['path'],target)
 page=doc.new_page(width=1376,height=768)
 page.insert_image(page.rect,filename=str(target))
doc.set_metadata({'title':'AFSS Workload Dashboard Operations Manual - Colorful Edition','subject':'Refreshed five-slide operations guide with NotebookLM watermarks retained'})
target=root/'AFSS_Workload_Dashboard_Operations_Manual_Colorful.pdf'
doc.save(target,deflate=True)
doc.close()
check=pymupdf.open(target)
assert len(check)==5
assert all(len(page.get_images())==1 for page in check)
print(f'Validated {len(check)} pages; {target.stat().st_size:,} bytes; {target.resolve()}')

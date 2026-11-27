import fitz
from pathlib import Path
src=Path(r'C:\Users\Darlene Duran\Downloads\AFSS_Workload_Dashboard_Operations_Manual.pdf')
out=Path('artifacts/manual-refresh'); out.mkdir(parents=True,exist_ok=True)
doc=fitz.open(src)
print('Pages:',len(doc))
for i,p in enumerate(doc):
 print('PAGE',i+1,'size',p.rect,'images',len(p.get_images()),'drawings',len(p.get_drawings()),'text',p.get_text()[:900])
 p.get_pixmap(matrix=fitz.Matrix(0.85,0.85)).save(str(out/f'original-{i+1}.png'))

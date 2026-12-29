import pymupdf, cv2, numpy as np
doc = pymupdf.open('book-tpl1.pdf')
print('pages:', doc.page_count)
r = doc[0].rect
print('trim mm: %.1f x %.1f' % (r.width/72*25.4, r.height/72*25.4))
det = cv2.QRCodeDetector()
for i in [4, 8, 12, 16]:
    pix = doc[i].get_pixmap(dpi=200)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    img = cv2.cvtColor(img, cv2.COLOR_RGBA2BGR if pix.n == 4 else cv2.COLOR_RGB2BGR)
    ok, dec, pts, _ = det.detectAndDecodeMulti(img)
    print('page', i+1, 'decoded:', ok, (dec[0] if ok and len(dec) else ''))
doc.close()

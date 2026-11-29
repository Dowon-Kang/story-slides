# 테스트 자료 생성: python test/make_fixtures.py  →  test/fixtures.zip
# HWP(OLE 복합 문서, 압축 본문·미니 스트림·확장 크기 레코드·컨트롤 문자), DOCX/PPTX/XLSX(+그림),
# 텍스트 PDF, 스캔 PDF(그림만), ipynb 출력 그래프, CP949 한글 파일명, 제외 폴더
import io, json, math, random, struct, zipfile, zlib, base64, os

random.seed(7)
HERE = os.path.dirname(os.path.abspath(__file__))


def png(w, h, noise=True):
    rows = b''.join(b'\x00' + (bytes(random.randrange(256) for _ in range(w * 3)) if noise else bytes([40, 90, 200]) * w) for _ in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def raw_deflate(b):
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(b) + c.flush()


# ---------- HWP 5.0 ----------
def hwp_rec(tag, payload, level=0):
    n = len(payload)
    if n >= 0xFFF:
        return struct.pack('<I', tag | (level << 10) | (0xFFF << 20)) + struct.pack('<I', n) + payload
    return struct.pack('<I', tag | (level << 10) | (n << 20)) + payload


def hwp_para(parts):
    p = b''
    for x in parts:
        if isinstance(x, str):
            p += x.encode('utf-16-le')
        else:  # 인라인/확장 컨트롤: 8 wchar
            p += struct.pack('<H', x) + b'\x01\x00' * 6 + struct.pack('<H', x)
    p += struct.pack('<H', 13)
    return hwp_rec(66, b'\x00' * 22) + hwp_rec(67, p, 1) + hwp_rec(68, b'\x00' * 8, 1)


def make_cfb(entries, streams):
    """entries: [(name, type, left, right, child, stream_key)]  streams: {key: bytes}"""
    SS, MSS, CUT = 512, 64, 4096
    FREE, END, FATSECT, NOS = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFF
    mini, minifat, place = bytearray(), [], {}
    bigs = []
    for k, data in streams.items():
        if len(data) < CUT:
            start, n = len(mini) // MSS, max(1, math.ceil(len(data) / MSS))
            for i in range(n):
                minifat.append(start + i + 1 if i < n - 1 else END)
            mini += data + b'\x00' * (n * MSS - len(data))
            place[k] = ('mini', start, len(data))
        else:
            bigs.append(k)
    n_dir = math.ceil(len(entries) * 128 / SS)
    n_mf = math.ceil(len(minifat) * 4 / SS) if minifat else 0
    n_ms = math.ceil(len(mini) / SS)
    n_big = {k: math.ceil(len(streams[k]) / SS) for k in bigs}
    others = n_dir + n_mf + n_ms + sum(n_big.values())
    n_fat = 1
    while n_fat * (SS // 4) < n_fat + others:
        n_fat += 1
    fat, cur = [], 0
    def alloc(n, kind=None):
        nonlocal cur
        start = cur
        for i in range(n):
            fat.append(kind if kind is not None else (cur + 1 if i < n - 1 else END))
            cur += 1
        return start if n else END
    alloc(n_fat, FATSECT)
    dir_start = alloc(n_dir)
    mf_start = alloc(n_mf) if n_mf else END
    ms_start = alloc(n_ms) if n_ms else END
    for k in bigs:
        place[k] = ('big', alloc(n_big[k]), len(streams[k]))
    fat += [FREE] * (n_fat * (SS // 4) - len(fat))
    # 디렉터리
    d = bytearray()
    for name, typ, left, right, child, key in entries:
        b = bytearray(128)
        nm = (name + '\x00').encode('utf-16-le'); b[0:len(nm)] = nm
        struct.pack_into('<H', b, 0x40, len(nm)); b[0x42] = typ; b[0x43] = 1
        struct.pack_into('<III', b, 0x44, left, right, child)
        if typ == 5:
            struct.pack_into('<II', b, 0x74, ms_start, len(mini))
        elif typ == 2:
            _, st, size = place[key]
            struct.pack_into('<II', b, 0x74, st, size)
        d += b
    d += b'\x00' * (n_dir * SS - len(d))
    hdr = bytearray(512)
    hdr[0:8] = bytes.fromhex('D0CF11E0A1B11AE1')
    struct.pack_into('<HHHHH', hdr, 0x18, 0x3E, 3, 0xFFFE, 9, 6)
    struct.pack_into('<I', hdr, 0x2C, n_fat); struct.pack_into('<I', hdr, 0x30, dir_start)
    struct.pack_into('<I', hdr, 0x38, CUT); struct.pack_into('<I', hdr, 0x3C, mf_start); struct.pack_into('<I', hdr, 0x40, n_mf)
    struct.pack_into('<I', hdr, 0x44, END); struct.pack_into('<I', hdr, 0x48, 0)
    for i in range(109):
        struct.pack_into('<I', hdr, 0x4C + i * 4, i if i < n_fat else FREE)
    out = bytearray(hdr)
    out += b''.join(struct.pack('<I', x) for x in fat)
    out += d
    mfb = b''.join(struct.pack('<I', x) for x in minifat)
    out += mfb + b'\x00' * (n_mf * SS - len(mfb))
    out += bytes(mini) + b'\x00' * (n_ms * SS - len(mini))
    for k in bigs:
        data = streams[k]; out += data + b'\x00' * (n_big[k] * SS - len(data))
    return bytes(out)


def make_hwp():
    NOS = 0xFFFFFFFF
    fh = b'HWP Document File'.ljust(32, b'\x00') + bytes([0, 0, 1, 5]) + struct.pack('<I', 1)
    fh = fh.ljust(256, b'\x00')
    sec0 = hwp_para(['캡스톤 중간발표 안내', 9, '발표시간 5분']) + hwp_para(['표 안의 글자', 11, '셀 끝'])
    syl = ''.join(chr(0xAC00 + random.randrange(11172)) for _ in range(4000))
    sec1 = hwp_para(['관련연구 ' + syl + ' 끝문장'])
    streams = {
        'fh': fh, 's0': raw_deflate(sec0), 's1': raw_deflate(sec1),
        'pv': '캡스톤 미리보기'.encode('utf-16-le'), 'bin': raw_deflate(png(90, 90)),
    }
    assert len(streams['s1']) >= 4096, len(streams['s1'])
    entries = [
        ('Root Entry', 5, NOS, NOS, 1, None),
        ('FileHeader', 2, NOS, 2, NOS, 'fh'),
        ('BodyText', 1, NOS, 5, 3, None),
        ('Section0', 2, NOS, 4, NOS, 's0'),
        ('Section1', 2, NOS, NOS, NOS, 's1'),
        ('PrvText', 2, NOS, 6, NOS, 'pv'),
        ('BinData', 1, NOS, NOS, 7, None),
        ('BIN0001.png', 2, NOS, NOS, NOS, 'bin'),
    ]
    return make_cfb(entries, streams)


# ---------- OOXML ----------
def zbytes(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, d in files.items():
            z.writestr(n, d)
    return b.getvalue()


CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
DOCX = zbytes({
    '[Content_Types].xml': CT, '_rels/.rels': RELS,
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
    'word/document.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>최종 보고서: 정확도 96.1%</w:t></w:r></w:p></w:body></w:document>',
    'word/media/image1.png': png(90, 90), 'word/media/icon.png': png(4, 4, False),
})
A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
PPTX = zbytes({
    'ppt/slides/slide1.xml': f'<p:sld {A}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>기존 발표 </a:t></a:r><a:r><a:t>슬라이드 텍스트</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    'ppt/slides/slide2.xml': f'<p:sld {A}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>두번째 장</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    'ppt/notesSlides/notesSlide1.xml': f'<p:notes {A}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>발표자 노트 내용</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>',
    'ppt/media/image1.png': png(90, 90),
})
X = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
XLSX = zbytes({
    'xl/workbook.xml': f'<workbook {X}><sheets><sheet name="결과" sheetId="1"/></sheets></workbook>',
    'xl/sharedStrings.xml': f'<sst {X}><si><t>항목</t></si><si><t>정확도</t></si><si><t>주간</t></si></sst>',
    'xl/worksheets/sheet1.xml': f'<worksheet {X}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>0.961</v></c></row></sheetData></worksheet>',
})
HWPX = zbytes({'Contents/section0.xml': '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph"><hp:p><hp:run><hp:t>한글 HWPX 본문</hp:t></hp:run></hp:p></hs:sec>'})


# ---------- PDF ----------
def pdf(objs):
    out = bytearray(b'%PDF-1.4\n'); offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += f'{i} 0 obj\n'.encode() + o + b'\nendobj\n'
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010d} 00000 n \n'.encode() for o in offs)
    out += f'trailer <</Size {len(objs) + 1}/Root 1 0 R>>\nstartxref\n{x}\n%%EOF'.encode()
    return bytes(out)


def stream(d, extra=b''):
    return b'<<' + extra + f'/Length {len(d)}>>'.encode() + b'stream\n' + d + b'\nendstream'


txt = b'BT /F1 11 Tf 20 120 Td (Project report: detection accuracy 96.1 percent on 480 parking slots in daytime video.) Tj ET'
TEXT_PDF = pdf([b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>',
                b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 200]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>',
                b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', stream(txt)])
raw = b''.join(bytes([200, 60 + (x * 3) % 190, 90]) for y in range(25) for x in range(50))
SCAN_PDF = pdf([b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>',
                b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Resources<</XObject<</Im1 4 0 R>>>>/Contents 5 0 R>>',
                stream(zlib.compress(raw), b'/Type/XObject/Subtype/Image/Width 50/Height 25/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode'),
                stream(b'q 200 0 0 100 0 0 cm /Im1 Do Q')])

NB = json.dumps({'cells': [
    {'cell_type': 'markdown', 'source': ['# 실험 노트']},
    {'cell_type': 'code', 'source': ['plt.plot(acc)'], 'outputs': [{'output_type': 'display_data', 'data': {'image/png': base64.b64encode(png(90, 90)).decode(), 'text/plain': ['<Figure>']}}]},
]})

with zipfile.ZipFile(os.path.join(HERE, 'fixtures.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('proj/README.md', '# 스마트 주차\n카메라로 빈칸 검출. 정확도 96.1%')
    z.writestr('proj/src/main.py', 'import cv2\nprint("hi")\n')
    z.writestr('proj/results.csv', 'set,acc\nday,0.961\n')
    z.writestr('proj/figs/architecture.png', png(64, 40, False))
    z.writestr('proj/docs/report.docx', DOCX)
    z.writestr('proj/docs/old.pptx', PPTX)
    z.writestr('proj/docs/data.xlsx', XLSX)
    z.writestr('proj/docs/plan.hwpx', HWPX)
    z.writestr('proj/docs/notice.hwp', make_hwp())
    z.writestr('proj/docs/paper.pdf', TEXT_PDF)
    z.writestr('proj/docs/scan.pdf', SCAN_PDF)
    z.writestr('proj/exp.ipynb', NB)
    z.writestr('proj/node_modules/x.js', 'skip me')
    z.writestr('proj/model.pt', b'\x00' * 100)
    z.writestr('__MACOSX/._README.md', 'junk')
    # 윈도우 탐색기 방식: UTF-8 플래그 없이 CP949 바이트 파일명
    class CP949Info(zipfile.ZipInfo):
        def _encodeFilenameFlags(self):
            return self.filename.encode('cp949'), self.flag_bits & ~0x800
    z.writestr(CP949Info('proj/보고서.txt'), '한글 파일명 보고서 내용')
with open(os.path.join(HERE, 'notice.hwp'), 'wb') as f:
    f.write(make_hwp())
print('ok', os.path.getsize(os.path.join(HERE, 'fixtures.zip')))

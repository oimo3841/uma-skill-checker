# 結合画像の帯の右下にある QRコード（型番3・誤り訂正 M・英数字）を、画像の画素から読んで中身を出す。検査用。
# js/share-qr.js とは別に、規格から書いた読み取り。使い方: python -I share-server/read-qr.py <画像>
import sys
from PIL import Image

N = 29
AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
EXP, LOG, x = [0] * 512, [0] * 256, 1
for i in range(255):
    EXP[i] = x
    LOG[x] = i
    x <<= 1
    if x & 256:
        x ^= 0x11D
for i in range(255, 512):
    EXP[i] = EXP[i - 255]

img = Image.open(sys.argv[1]).convert('L')
W, H = img.size
px = img.load()
left = W - W // 7
dark = lambda x, y: px[x, y] < 128
# 下の端から上へ、暗い画素のある行をたどる（間が W/80 より開いたら QRコードの上の端の外）
rows, gap = [], 0
for y in range(H - 1, -1, -1):
    if any(dark(i, y) for i in range(left, W)):
        rows.append(y)
        gap = 0
    elif rows:
        gap += 1
        if gap > W // 80:
            break
y0, y1 = min(rows), max(rows) + 1
cols = [i for i in range(left, W) if any(dark(i, y) for y in range(y0, y1))]
x0, x1 = min(cols), max(cols) + 1
assert abs((x1 - x0) - (y1 - y0)) <= 1, ('四角でない', x0, x1, y0, y1)
cell = (x1 - x0) / N
m = [[1 if dark(int(x0 + (i + .5) * cell), int(y0 + (j + .5) * cell)) else 0 for i in range(N)] for j in range(N)]

def finder(cx, cy):
    return all(m[cy + dy][cx + dx] == (1 if max(abs(dx), abs(dy)) != 2 else 0) for dy in range(-3, 4) for dx in range(-3, 4))
assert finder(3, 3) and finder(N - 4, 3) and finder(3, N - 4), '位置の目印が無い'

# 形式情報（左上の写し）を 32 通りの正しい値と比べる
bits = [m[i][8] for i in range(6)] + [m[7][8], m[8][8], m[8][7]] + [m[8][14 - i] for i in range(9, 15)]
got = sum(b << i for i, b in enumerate(bits))
def fmt(d):
    r = d
    for _ in range(10):
        r = (r << 1) ^ ((r >> 9) * 0x537)
    return ((d << 10) | r) ^ 0x5412
d = min(range(32), key=lambda d: bin(fmt(d) ^ got).count('1'))
assert fmt(d) == got and d >> 3 == 0, ('形式情報が合わない', d)
mask = [lambda i, j: (i + j) % 2, lambda i, j: j % 2, lambda i, j: i % 3, lambda i, j: (i + j) % 3,
        lambda i, j: (i // 3 + j // 2) % 2, lambda i, j: i * j % 2 + i * j % 3,
        lambda i, j: (i * j % 2 + i * j % 3) % 2, lambda i, j: ((i + j) % 2 + i * j % 3) % 2][d & 7]

def reserved(i, j):
    if i <= 8 and j <= 8:
        return True
    if i >= N - 8 and j <= 8:
        return True
    if i <= 8 and j >= N - 8:
        return True
    if i == 6 or j == 6:
        return True
    return 20 <= i <= 24 and 20 <= j <= 24

out, up, right = [], True, N - 1
while right > 0:
    if right == 6:
        right -= 1
    for v in range(N):
        j = N - 1 - v if up else v
        for i in (right, right - 1):
            if not reserved(i, j):
                out.append(m[j][i] ^ (1 if mask(i, j) == 0 else 0))
    up = not up
    right -= 2
cw = [int(''.join(map(str, out[k:k + 8])), 2) for k in range(0, 70 * 8, 8)]
for k in range(26):  # 誤り訂正の符号が全部 0 なら、70 の語がそのまま正しく読めている
    s = 0
    for c in cw:
        s = (EXP[LOG[s] + k] if s else 0) ^ c
    assert s == 0, '誤り訂正の検算が合わない'
b = ''.join(format(c, '08b') for c in cw[:44])
assert int(b[:4], 2) == 2, '英数字モードでない'
n, p, text = int(b[4:13], 2), 13, ''
while len(text) + 1 < n:
    v = int(b[p:p + 11], 2)
    p += 11
    text += AL[v // 45] + AL[v % 45]
if len(text) < n:
    text += AL[int(b[p:p + 6], 2)]
print(text)

"""Generates the Fuzzy Times icons (icons/icon16.png, icon48.png, icon128.png).

No Pillow needed; the PNG files are written with plain Python (zlib + struct).
Run:  python tools/make_icons.py
"""
import os
import struct
import zlib

BG = (0x1F, 0x1F, 0x1F)
BAR = (0x8A, 0xB4, 0xF8)
SS = 4  # supersampling for smooth edges


def rounded_rect_cov(x, y, x0, y0, x1, y1, r):
    """1.0 if (x, y) is inside the rounded rect, else 0.0."""
    if x < x0 or x > x1 or y < y0 or y > y1:
        return 0.0
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return 1.0 if (x - cx) ** 2 + (y - cy) ** 2 <= r * r else 0.0


def render(size):
    s = float(size)
    # background rounded square
    bg_r = s * 0.22
    # event bar geometry
    bx0, bx1 = s * 0.34, s * 0.66
    by0, by1 = s * 0.16, s * 0.84
    br = s * 0.08
    fade_start = by0 + (by1 - by0) * 0.45

    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]  # premultiplied rgb + alpha
            for sy in range(SS):
                for sx in range(SS):
                    x = px + (sx + 0.5) / SS
                    y = py + (sy + 0.5) / SS
                    a_bg = rounded_rect_cov(x, y, 0, 0, s, s, bg_r)
                    if a_bg == 0:
                        continue
                    col = list(BG)
                    if rounded_rect_cov(x, y, bx0, by0, bx1, by1, br):
                        if y <= fade_start:
                            t = 1.0
                        else:
                            t = 1.0 - (y - fade_start) / (by1 - fade_start)
                            t = max(0.0, min(1.0, t)) ** 1.3
                        col = [BAR[i] * t + BG[i] * (1 - t) for i in range(3)]
                    for i in range(3):
                        acc[i] += col[i] * a_bg
                    acc[3] += a_bg
            n = SS * SS
            a = acc[3] / n
            if a > 0:
                rgb = [int(round(acc[i] / acc[3])) for i in range(3)]
            else:
                rgb = [0, 0, 0]
            row += bytes(rgb + [int(round(a * 255))])
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b''.join(b'\x00' + r for r in rows)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = os.path.join(root, 'icons')
    os.makedirs(out, exist_ok=True)
    for size in (16, 48, 128):
        p = os.path.join(out, 'icon%d.png' % size)
        write_png(p, size, render(size))
        print('yazildi:', p)


if __name__ == '__main__':
    main()

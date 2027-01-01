"""Sharp strip of sky for the background, from the 8K HDRI. blender -b -P sky_crop.py -- in.hdr out.png
Covers 220 degrees around the sun (u=.601) and 0 to 42 degrees up. Stored as sqrt(c/(c+1))."""
import bpy, sys, numpy as np
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
im = bpy.data.images.load(src); w, h = im.size
a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3]   # row 0 = bottom
a = a[h // 2: h // 2 + int(h * 42 / 180)]
c = int(.601 * w); half = int(w * 110 / 360); a = np.take(a, np.arange(c - half, c + half) % w, 1)
e = np.sqrt(a / (a + 1)); H, W = e.shape[:2]
o = bpy.data.images.new('o', W, H, alpha=False); o.colorspace_settings.name = 'Non-Color'
p = np.ones((H, W, 4), np.float32); p[..., :3] = e; o.pixels.foreach_set(p.ravel()); o.file_format = 'PNG'; o.filepath_raw = out; o.save(); print('SKY', W, H)

"""Shrinks the generated splash PNGs (256-colour, dithered): about 5x smaller with no visible change."""
import glob, os
from PIL import Image
files = ['assets/splash.png', 'assets/splash-dark.png'] + glob.glob('android/app/src/main/res/drawable*/splash.png') + glob.glob('ios/App/App/Assets.xcassets/Splash.imageset/*.png')
before = after = 0
for f in files:
    before += os.path.getsize(f)
    Image.open(f).convert('RGB').quantize(colors=256, dither=Image.Dither.FLOYDSTEINBERG).save(f, optimize=True)
    after += os.path.getsize(f)
print(f'{len(files)} files: {before/1e6:.1f} MB -> {after/1e6:.1f} MB')

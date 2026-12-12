"""Embed only the app's fonts in the rendered film. Generated instances stay in work/."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

for name,family,style,weight in [
    ("Plate","newsreader","normal",440),
    ("Emphasis","newsreader","italic",470),
    ("Label","dm-sans","normal",570),
    ("Letters","dm-sans","normal",730),
]:
    path=Path('node_modules/@fontsource-variable')/family/'files'/f'{family}-latin-standard-{style}.woff2'
    f=TTFont(path)
    params={a.axisTag:min(a.maxValue,max(a.minValue,weight if a.axisTag=='wght' else 38)) for a in f['fvar'].axes}
    f=instantiateVariableFont(f,params)
    f.flavor=None
    f.save(Path('work/screen/atlas')/(name+'.ttf'))

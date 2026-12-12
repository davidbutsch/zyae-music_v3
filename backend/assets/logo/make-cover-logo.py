# Makes the see-through logo for the mix covers from the colour logo (client/public/images/zm_logo.svg):
# all white, a thin outline around each piece and a faint fill, stronger where the
# colour logo is lighter. The two middle pieces (cls-5 and cls-6) read as one: same
# fill, and the line between them is left out.
import re, sys

# usage, from backend/:
#   python3 assets/logo/make-cover-logo.py ../client/public/images/zm_logo.svg assets/logo/cover-logo.svg
#   rsvg-convert -h 176 assets/logo/cover-logo.svg -o assets/logo/cover-logo.png
src, out = sys.argv[1], sys.argv[2]
fill = {"cls-2": .05, "cls-6": .08, "cls-5": .08, "cls-4": .13, "cls-3": .16, "cls-1": .16}
paths = re.findall(r'<path class="(cls-\d)" d="([^"]+)"/>', open(src).read())
stroke = 'fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="14" stroke-linejoin="round"'
svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 488 536">',
       # everything but the shared edge of the middle pieces (x = 167.73, y 158-471)
       '<clipPath id="no-middle-line"><path clip-rule="evenodd" d="M-20,-20H500V550H-20Z M158,165V464H178V165Z"/></clipPath>']
svg += [f'<path d="{d}" fill="#fff" fill-opacity="{fill[c]}"/>' for c, d in paths]
for c, d in paths:
    clip = ' clip-path="url(#no-middle-line)"' if c in ("cls-5", "cls-6") else ""
    svg.append(f'<path d="{d}" {stroke}{clip}/>')
svg.append('</svg>')
open(out, "w").write("\n".join(svg))

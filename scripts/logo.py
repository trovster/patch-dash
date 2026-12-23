"""The logo: stuffed letters in the fabrics of the four worlds, sewn to a cream backing, with Patch in a kennel for an A.
blender -b --factory-startup --python-exit-code 1 -P scripts/logo.py -- <Grandstander 700 as a .ttf> [width] -> brand/logo.png
docs/artwork.md says how to make the .ttf from the npm package."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
args = sys.argv[sys.argv.index('--') + 1:]
WIDTH = int(args[1]) if len(args) > 1 else 1200
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
font = bpy.data.fonts.load(args[0])


def rgb(h):
    return [((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))]


def felt(color, tile=0.55, kind='felt', bump=1.0):
    m = bpy.data.materials.new(kind + color)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Roughness'].default_value = 1
    b.inputs['Sheen Weight'].default_value = 0.35
    b.inputs['Sheen Roughness'].default_value = 0.5
    b.inputs['Specular IOR Level'].default_value = 0.1
    at, scale = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping')
    scale.inputs['Scale'].default_value = (tile,) * 3
    l.new(at.outputs['Object'], scale.inputs['Vector'])

    def image(suffix):
        i = n.new('ShaderNodeTexImage')
        i.image = bpy.data.images.load(str(ROOT / f'public/assets/textures/{kind}{suffix}.webp'), check_existing=True)
        if suffix:
            i.image.colorspace_settings.name = 'Non-Color'
        i.projection, i.projection_blend = 'BOX', 0.3
        l.new(scale.outputs['Vector'], i.inputs['Vector'])
        return i
    mix = n.new('ShaderNodeMix'); mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1
    mix.inputs[6].default_value = (*rgb(color), 1)
    l.new(image('').outputs['Color'], mix.inputs[7]); l.new(mix.outputs[2], b.inputs['Base Color'])
    fuzz, rough = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump')
    fuzz.inputs['Scale'].default_value, fuzz.inputs['Detail'].default_value = 38, 6
    rough.inputs['Strength'].default_value, rough.inputs['Distance'].default_value = 0.35 * bump, 0.03
    l.new(at.outputs['Object'], fuzz.inputs['Vector']); l.new(fuzz.outputs['Fac'], rough.inputs['Height']); l.new(rough.outputs['Normal'], b.inputs['Normal'])
    return m


def shiny(color, rough=0.25):
    m = bpy.data.materials.new('shiny' + color); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb(color), 1); b.inputs['Roughness'].default_value = rough
    return m


def text(body, size, offset=0.0, depth=0.0, bevel=0.0, spin=0.0, at=(0, 0, 0), material=None, spacing=1.0, shear=0.0):
    d = bpy.data.curves.new(body, 'FONT')
    d.body, d.font, d.size, d.align_x, d.space_character = body, font, size, 'CENTER', spacing
    d.shear = shear
    d.offset, d.extrude, d.bevel_depth, d.bevel_resolution, d.resolution_u = offset, depth, bevel, 6, 24
    o = bpy.data.objects.new(body, d); scene.collection.objects.link(o)
    o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(spin, 4, 'Z')
    if material:
        d.materials.append(material)
    return o


thread = None
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1)
BALL = bpy.context.object.data
BALL.shade_smooth()
bpy.data.objects.remove(bpy.context.object)


def ball(at, scale, material, turn=0.0):
    o = bpy.data.objects.new('ball', BALL)
    o.location, o.scale, o.rotation_euler = at, scale, (0, 0, turn)
    scene.collection.objects.link(o)
    if not BALL.materials:
        BALL.materials.append(None)
    o.material_slots[0].link = 'OBJECT'; o.material_slots[0].material = material


def stitches(points, z, long, gap, thick, closed=True):
    """Running stitches along a line of points."""
    pts = points + ([points[0]] if closed else [])
    lengths = [(b - a).length for a, b in zip(pts, pts[1:])]
    total = sum(lengths); count = max(3, round(total / (long + gap)))
    for s in ((i + 0.5) * total / count for i in range(count)):
        for (a, b), k in zip(zip(pts, pts[1:]), lengths):
            if s <= k:
                break
            s -= k
        p, way = a.lerp(b, s / max(k, 1e-6)), (b - a)
        ball((p.x, p.y, z), (long / 2, thick, thick * 0.9), thread, math.atan2(way.y, way.x))


def outline(o):
    """The outside line of a letter, as points in the scene. The holes are left plain."""
    bpy.context.view_layer.update()
    mesh = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    edges = {}
    for poly in mesh.polygons:
        for k in poly.edge_keys:
            edges[k] = edges.get(k, 0) + 1
    near = {}
    for a, b in (k for k, n in edges.items() if n == 1):
        near.setdefault(a, []).append(b); near.setdefault(b, []).append(a)
    loops, seen = [], set()
    for start in near:
        if start in seen:
            continue
        loop, at = [], start
        while at is not None and at not in seen:
            seen.add(at); loop.append(o.matrix_world @ mesh.vertices[at].co)
            at = next((v for v in near[at] if v not in seen), None)
        loops.append(loop)
    size = lambda loop: (max(p.x for p in loop) - min(p.x for p in loop)) * (max(p.y for p in loop) - min(p.y for p in loop))
    return max(loops, key=size)


CREAM, RED = '#fff0d2', '#ec2440'
thread = felt('#fffaf0', 2, bump=0.4)
backing = felt('#fffaf0', 0.5, bump=0.6)


def flat(points, z, depth, soft, material):
    d = bpy.data.curves.new('strip', 'CURVE'); d.dimensions, d.fill_mode = '2D', 'BOTH'
    s = d.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = True
    for p, (x, y) in zip(s.points, points):
        p.co = (x, y, 0, 1)
    d.extrude, d.bevel_depth, d.bevel_resolution = depth, soft, 5
    d.materials.append(material)
    o = bpy.data.objects.new('strip', d); o.location.z = z; scene.collection.objects.link(o)


def letter(char, size, x, y, spin, material, shear):
    at = Vector((x, y, 0))
    text(char, size, 0.14, 0.05, 0.07, spin, at + Vector((0, 0, -0.16)), backing, shear=shear)
    text(char, size, -0.045, 0.07, 0.1, spin, at + Vector((0, 0, 0.12)), material, shear=shear)
    line = text(char, size, -0.05, 0, 0, spin, at, shear=shear)
    points = outline(line); bpy.data.objects.remove(line)
    stitches(points, 0.3, 0.14, 0.1, 0.024)


def width(char, size):
    o = text(char, size); bpy.context.view_layer.update(); w = o.dimensions.x; bpy.data.objects.remove(o)
    return w


def row(name, size, middle, y, materials, gap, bend, shear=0.0):
    """Sets a word along a gentle arch."""
    wide = [width(c, size) for c in name]
    x = -(sum(wide) + gap * (len(name) - 1)) / 2
    for i, (c, w) in enumerate(zip(name, wide)):
        at = x + w / 2
        letter(c, size, middle + at, y - bend * at * at, -2 * bend * at + (0 if shear else 0.035 if i % 2 else -0.035), materials[i], shear)
        x += w + gap


def disc(at, r, deep, material, sx=1.0, sy=1.0, turn=0.0):
    ball(at, (r * sx, r * sy, deep), material, turn)


def wire(points, r, material):
    d = bpy.data.curves.new('wire', 'CURVE'); d.dimensions, d.bevel_depth, d.bevel_resolution, d.use_fill_caps = '3D', r, 8, True
    s = d.splines.new('NURBS'); s.points.add(len(points) - 1); s.use_endpoint_u, s.order_u, s.resolution_u = True, 4, 16
    for p, at in zip(s.points, points):
        p.co = (*at, 1)
    d.materials.append(material); scene.collection.objects.link(bpy.data.objects.new('wire', d))


red = felt(RED, 0.7)
row('DASH', 3.95, -0.28, -2.14, [red] * 4, 0.36, 0, 0.2)

# PATCH, with his kennel for its A.
SIZE, GAP, HOUSE = 3.05, 0.25, 3.1
colours = [felt('#6cbb3a'), None, felt('#4f93d8', 0.75, 'knit'), felt('#ff9f3c', 0.7, 'cord'), felt('#6cbb3a')]
wide = [HOUSE if c == 'A' else width(c, SIZE) for c in 'PATCH']
x = -(sum(wide) + GAP * 4) / 2
for i, (c, w) in enumerate(zip('PATCH', wide)):
    at = x + w / 2; x += w + GAP
    if c == 'A':
        X, Y = at, 0.82
    else:
        letter(c, SIZE, at, 0.86 - 0.01 * at * at, -0.02 * at + (0.035 if i % 2 else -0.035), colours[i], 0)

# The kennel: a dark doorway between two planks, which meet at the top, with a board across for the bar of the A.
wool, pale, tuft, brown, patch, ink, shine = felt('#e9d9b6', 1.2), felt('#f7edd6', 1.2), felt('#f2e6c9', 1.2), felt('#8a5230', 1.2), felt('#ff5a2c', 0.9), shiny('#0b0a10'), shiny('#ffffff')
H, W = 2.72, HOUSE / 2
flat([(X - W - 0.17, Y - 0.2), (X + W + 0.17, Y - 0.2), (X + W + 0.17, Y + 0.12), (X + 0.3, Y + H + 0.22), (X - 0.3, Y + H + 0.22), (X - W - 0.17, Y + 0.12)], -0.16, 0.05, 0.09, backing)
flat([(X - W + 0.3, Y + 0.02), (X + W - 0.3, Y + 0.02), (X, Y + H - 0.35)], -0.02, 0.03, 0.03, felt('#3a2018', 0.9))
roof = felt('#dc4a2c', 0.7, 'cord')
for k in (-1, 1):
    foot, top = Vector((k * (W - 0.25), 0.26, 0)), Vector((k * 0.02, H - 0.24, 0)); way = (top - foot).normalized(); out = Vector((way.y, -way.x, 0)) * 0.24
    flat([tuple((Vector((X, Y, 0)) + v)[:2]) for v in (foot - out, foot + out, top + out, top - out)], 0.12 + 0.02 * k, 0.07, 0.1, roof)
    for side in (-0.16, 0.16):
        o = out.normalized() * side; stitches([Vector((X, Y, 0)) + foot + o, Vector((X, Y, 0)) + top + o], 0.3 + 0.02 * k, 0.14, 0.1, 0.024, False)
flat([(X - 0.78, Y + 1.42), (X + 0.78, Y + 1.42), (X + 0.6, Y + 1.8), (X - 0.6, Y + 1.8)], 0.3, 0.04, 0.05, felt('#c98046', 0.4, 'wood'))

# Patch, looking out. F is how big he is.
F, Y = 0.71, Y + 0.68
def at(x, y, z):
    return (X + x * F, Y + y * F, 0.42 + z * F)


def bit(place, scale, material, turn=0.0):
    ball(at(*place), [k * F for k in scale], material, turn)


for i in range(34):  # scruffy all the way round
    a = i / 34 * math.tau; k = 1.04 + 0.06 * math.sin(i * 2.4)
    bit((math.cos(a) * k, math.sin(a) * k * 0.95, -0.02 + 0.05 * (i % 2)), (0.27, 0.1, 0.09), [wool, tuft, pale][i % 3], a - 0.5)
bit((0, 0, 0.1), (1.12, 1.064, 0.5), wool)
for x in (-0.24, 0.0, 0.24):
    bit((x, 1.08 - abs(x) * 0.3, 0.3), (0.3, 0.1, 0.1), tuft, math.pi / 2 - x * 1.6)
bit((0.78, 1.12, 0.2), (0.62, 0.26, 0.14), wool, 1.0); bit((0.8, 1.14, 0.31), (0.42, 0.14, 0.07), felt('#f3a593', 1), 1.0)
bit((-1.02, 0.42, 0.5), (0.66, 0.31, 0.16), brown, 1.0)
bit((-0.42, 0.18, 0.5), (0.47, 0.47, 0.14), patch)
for i in range(10):
    a = i / 10 * math.tau + 0.2
    bit((-0.42 + math.cos(a) * 0.45, 0.18 + math.sin(a) * 0.45, 0.6), (0.11, 0.028, 0.03), thread, a)
for x in (-0.4, 0.44):
    bit((x, 0.16, 0.66), (0.172, 0.23, 0.1), ink); bit((x + 0.06, 0.26, 0.755), (0.058, 0.058, 0.03), shine)
bit((0.03, -0.38, 0.62), (0.525, 0.4, 0.3), pale)
bit((0.03, -0.72, 0.8), (0.145, 0.23, 0.08), felt('#f0567c', 1))
wire([at(*p) for p in ((-0.3, -0.5, 0.88), (-0.16, -0.66, 0.92), (0.03, -0.5, 0.95), (0.22, -0.66, 0.92), (0.36, -0.5, 0.88))], 0.03 * F, ink)
bit((0.03, -0.17, 0.92), (0.252, 0.18, 0.13), ink); bit((-0.03, -0.1, 1.04), (0.075, 0.04, 0.02), shine)
# His paws, on the step.
for x in (-0.86, 0.9):
    bit((x, -0.98, 0.75), (0.34, 0.24, 0.24), pale if x < 0 else brown)
    for k in (-0.11, 0.11):
        bit((x + k, -1.06, 0.98), (0.022, 0.09, 0.03), ink)

# The rest of the name, on a strip of felt.
strip = [(-4.95, -2.26), (4.95, -2.26), (4.6, -2.73), (4.95, -3.2), (-4.95, -3.2), (-4.6, -2.73)]
flat(strip, 0.5, 0.03, 0.05, felt('#ffc02e'))
thread = felt('#1d3a30', 2, bump=0.4)
for y in (-2.36, -3.1):
    stitches([Vector((-4.6, y, 0)), Vector((4.6, y, 0))], 0.58, 0.15, 0.1, 0.022, False)
text('THE RUNAWAY STITCH', 0.72, 0.0, 0.02, 0.013, 0, (0, -2.98, 0.62), felt('#1d3a30', 2, bump=0.4), 1.06)

# One warm lamp, up and to the left, and a cool one to fill the shadows.
for kind, place, size, power, color in (('AREA', (-7, 9, 13), 5, 4300, '#ffe9c8'), ('AREA', (9, -3, 12), 9, 900, '#a9c4ff'), ('AREA', (0, -10, 7), 8, 380, '#ffc0d0')):
    light = bpy.data.lights.new('lamp', kind); light.size, light.energy, light.color = size, power, rgb(color)
    o = bpy.data.objects.new('lamp', light); o.location = place; scene.collection.objects.link(o)
    o.rotation_euler = (Vector((0, -0.4, 0)) - o.location).to_track_quat('-Z', 'Y').to_euler()
scene.world = bpy.data.worlds.new('room'); scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.32, 0.34, 0.45, 1); scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
cam = bpy.data.cameras.new('camera'); cam.type, cam.ortho_scale = 'ORTHO', 11.95
o = bpy.data.objects.new('camera', cam); o.location = (0, 0.31, 20); scene.collection.objects.link(o); scene.camera = o

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'; prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'GPU', 128 if WIDTH > 800 else 24, True
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x, scene.render.resolution_y = WIDTH, WIDTH * 3 // 5
scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGBA'
scene.render.filepath = str(ROOT / 'brand/logo.png')
bpy.ops.render.render(write_still=True)

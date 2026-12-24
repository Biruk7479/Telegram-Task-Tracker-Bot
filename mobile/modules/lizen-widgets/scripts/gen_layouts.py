#!/usr/bin/env python3
"""Writes the native widgets' layouts and the Kotlin list of their view ids.

Each widget layout holds the whole widget twice, a light copy (ids ending _l)
and a dark copy (_d). layout/ shows the light one and layout-night/ the dark
one, so with the "Match phone" theme the home screen switches by itself when
the phone goes dark, even on Android 11, without Lizen running. A chosen
theme hides the other copy from code.

Both copies sit in one top-level layout (rather than being added at run
time) because Android 11 only connects a scrolling list to its data when the
list is part of the widget's own layout. A chosen theme uses a layout with
just that copy (lz_today_light, lz_today_dark), so switching themes always
changes the layout and nothing from the old one is left behind.

Every layout also comes in a "_s" version whose text has a shadow, used when
the widget background is very see-through.

Run after changing a template; the output is committed:
    python3 modules/lizen-widgets/scripts/gen_layouts.py
"""
import math
import os
import random
import re

ROOT = os.path.join(os.path.dirname(__file__), '..', 'android', 'src', 'main')
RES = os.path.join(ROOT, 'res')
KT = os.path.join(ROOT, 'java', 'com', 'lizen', 'tracker', 'nativewidget', 'Ids.kt')

NS = 'xmlns:android="http://schemas.android.com/apk/res/android"'
MM = 'android:layout_width="match_parent" android:layout_height="match_parent"'
MW = 'android:layout_width="match_parent" android:layout_height="wrap_content"'
WW = 'android:layout_width="wrap_content" android:layout_height="wrap_content"'
LINE = 'android:maxLines="1" android:ellipsize="end" android:includeFontPadding="false"'
SHADOW = 'android:shadowColor="#73000000" android:shadowDx="0" android:shadowDy="1" android:shadowRadius="3"'


def text(id_, size, extra='', layout=MW):
    return f'<TextView android:id="@+id/{id_}" {layout} {LINE} android:textSize="{size}sp" {extra} {{S}} />'


def card_back(p, v):
    return f'''
        <ImageView android:id="@+id/{p}_bg_{v}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_round_fill" />
        <ImageView android:id="@+id/{p}_bgtop_{v}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_round_grad" />
        <ImageView android:id="@+id/{p}_border_{v}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_round_stroke" />'''


def header(p, v, chip):
    # Both children fill the chip: a FrameLayout only stretches its
    # match_parent children to its own size when there are two or more.
    chip_xml = f'''
                <FrameLayout android:id="@+id/{p}_chip_{v}" {WW} android:layout_marginStart="6dp">
                    <ImageView android:id="@+id/{p}_chipbg_{v}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_pill" />
                    <TextView android:id="@+id/{p}_chiptext_{v}" {MM} android:gravity="center" {LINE} android:paddingStart="9dp" android:paddingEnd="9dp" android:paddingTop="3dp" android:paddingBottom="3dp" android:textSize="12.5sp" android:textStyle="bold" />
                </FrameLayout>''' if chip else ''
    return f'''
            <LinearLayout {MW} android:gravity="center_vertical" android:orientation="horizontal">
                <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
                    {text(f"{p}_title_{v}", 18, 'android:textStyle="bold"')}
                    {text(f"{p}_sub_{v}", 12.5, 'android:layout_marginTop="1dp"')}
                </LinearLayout>{chip_xml}
                <FrameLayout android:id="@+id/{p}_refresh_{v}" android:layout_width="32dp" android:layout_height="34dp" android:layout_marginStart="2dp">
                    <ImageView android:id="@+id/{p}_refreshicon_{v}" android:layout_width="18dp" android:layout_height="18dp" android:layout_gravity="center" android:src="@drawable/lz_ic_refresh" />
                </FrameLayout>
                <FrameLayout android:id="@+id/{p}_add_{v}" android:layout_width="34dp" android:layout_height="34dp">
                    <ImageView android:id="@+id/{p}_adddisc_{v}" android:layout_width="26dp" android:layout_height="26dp" android:layout_gravity="center" android:src="@drawable/lz_disc" />
                    <ImageView android:id="@+id/{p}_addplus_{v}" android:layout_width="26dp" android:layout_height="26dp" android:layout_gravity="center" android:src="@drawable/lz_ic_plus" />
                </FrameLayout>
            </LinearLayout>'''


def bar(track, fill, height, extra=''):
    return f'''<FrameLayout android:layout_width="match_parent" android:layout_height="{height}dp" {extra}>
                    <ImageView android:id="@+id/{track}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_bar_shape" />
                    <ImageView android:id="@+id/{fill}" {MM} android:scaleType="fitXY" android:src="@drawable/lz_bar_clip" />
                </FrameLayout>'''


def notice(p, v):
    return f'''
        <LinearLayout android:id="@+id/{p}_notice_{v}" {MM} android:gravity="center" android:orientation="vertical" android:padding="16dp" android:visibility="gone">
            {text(f"{p}_noticetitle_{v}", 16, 'android:gravity="center" android:textStyle="bold"', WW)}
            <TextView android:id="@+id/{p}_noticebody_{v}" {WW} android:maxLines="2" android:ellipsize="end" android:gravity="center" android:layout_marginTop="2dp" android:textSize="13sp" {{S}} />
        </LinearLayout>'''


def today(v, vis):
    p = 'lz_t'
    return f'''
    <FrameLayout android:id="@+id/{p}_root_{v}" {MM} android:visibility="{vis}">{card_back(p, v)}
        <LinearLayout android:id="@+id/{p}_content_{v}" {MM} android:orientation="vertical" android:padding="13dp">{header(p, v, chip=True)}
            {bar(f"{p}_track_{v}", f"{p}_fill_{v}", 4, 'android:layout_marginTop="6dp" android:layout_marginBottom="4dp"')}
            <FrameLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1">
                <ListView android:id="@+id/{p}_list_{v}" {MM} android:divider="@null" android:dividerHeight="0dp" android:scrollbars="none" android:listSelector="@android:color/transparent" android:cacheColorHint="@android:color/transparent" />
                <LinearLayout android:id="@+id/{p}_empty_{v}" {MM} android:gravity="center" android:orientation="vertical" android:visibility="gone">
                    {text(f"{p}_emptytitle_{v}", 15, 'android:gravity="center" android:textStyle="bold"', WW)}
                    <TextView android:id="@+id/{p}_emptybody_{v}" {WW} android:maxLines="2" android:ellipsize="end" android:gravity="center" android:layout_marginTop="2dp" android:textSize="12.5sp" {{S}} />
                </LinearLayout>
            </FrameLayout>
        </LinearLayout>{notice(p, v)}
        {burst_spot(f"{p}_party_{v}", "lz_party", MM)}
    </FrameLayout>'''


def column_score(p, v, i):
    return f'''<LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
                    <LinearLayout {MW} android:gravity="center_vertical" android:orientation="horizontal">
                        {text(f"{p}_name{i}_{v}", 14, 'android:textStyle="bold"', 'android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1"')}
                        {text(f"{p}_pts{i}_{v}", 14, 'android:layout_marginStart="6dp" android:textStyle="bold"', WW)}
                    </LinearLayout>
                    {bar(f"{p}_track{i}_{v}", f"{p}_fill{i}_{v}", 6, 'android:layout_marginTop="4dp"')}
                </LinearLayout>'''


def column_list(p, v, i):
    return f'''<LinearLayout android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:orientation="vertical">
                    {text(f"{p}_label{i}_{v}", 12.5, 'android:textStyle="bold" android:layout_marginBottom="2dp"')}
                    <LinearLayout android:id="@+id/{p}_rows{i}_{v}" {MW} android:orientation="vertical" />
                    {text(f"{p}_more{i}_{v}", 12, 'android:layout_marginTop="2dp" android:visibility="gone"')}
                </LinearLayout>'''


GAP = '<FrameLayout android:layout_width="12dp" android:layout_height="1dp" />'


def board(v, vis):
    p = 'lz_b'
    cells = ''.join(f'''
                    <LinearLayout {WW} android:layout_marginEnd="3dp" android:gravity="center_horizontal" android:orientation="vertical">
                        <FrameLayout android:layout_width="24dp" android:layout_height="24dp">
                            <ImageView android:id="@+id/{p}_ca{i}_{v}" {MM} android:src="@drawable/lz_cell_a" />
                            <ImageView android:id="@+id/{p}_cb{i}_{v}" {MM} android:src="@drawable/lz_cell_b" />
                            <ImageView android:id="@+id/{p}_cr{i}_{v}" {MM} android:src="@drawable/lz_cell_ring" android:visibility="gone" />
                        </FrameLayout>
                        {text(f"{p}_cd{i}_{v}", 11, '', WW)}
                    </LinearLayout>''' for i in range(7))
    return f'''
    <FrameLayout android:id="@+id/{p}_root_{v}" {MM} android:visibility="{vis}">{card_back(p, v)}
        <LinearLayout android:id="@+id/{p}_content_{v}" {MM} android:orientation="vertical" android:padding="13dp">{header(p, v, chip=False)}
            <LinearLayout {MW} android:layout_marginTop="8dp" android:orientation="horizontal">
                {column_score(p, v, 0)}
                {GAP}
                {column_score(p, v, 1)}
            </LinearLayout>
            <LinearLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:layout_marginTop="10dp" android:orientation="horizontal">
                {column_list(p, v, 0)}
                {GAP}
                {column_list(p, v, 1)}
            </LinearLayout>
            <LinearLayout android:id="@+id/{p}_week_{v}" {MW} android:layout_marginTop="6dp" android:gravity="center_vertical" android:orientation="horizontal" android:visibility="gone">{cells}
                <LinearLayout android:id="@+id/{p}_streakbox_{v}" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:gravity="end|center_vertical" android:orientation="horizontal">
                    <ImageView android:id="@+id/{p}_flame_{v}" android:layout_width="12dp" android:layout_height="12dp" android:layout_marginEnd="4dp" android:src="@drawable/lz_ic_flame" />
                    {text(f"{p}_streak_{v}", 12.5, '', WW)}
                </LinearLayout>
            </LinearLayout>
            <LinearLayout android:id="@+id/{p}_footer_{v}" {MW} android:layout_marginTop="8dp" android:gravity="center_vertical" android:orientation="horizontal" android:visibility="gone">
                <LinearLayout android:id="@+id/{p}_goal_{v}" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
                    <LinearLayout {MW} android:orientation="horizontal">
                        {text(f"{p}_goalname_{v}", 12.5, '', 'android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1"')}
                        {text(f"{p}_goalval_{v}", 12.5, 'android:textStyle="bold"', WW)}
                    </LinearLayout>
                    {bar(f"{p}_goaltrack_{v}", f"{p}_goalfill_{v}", 6, 'android:layout_marginTop="4dp"')}
                </LinearLayout>
                {GAP}
                {text(f"{p}_deadline_{v}", 12.5, 'android:gravity="end"', 'android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1"')}
            </LinearLayout>
        </LinearLayout>{notice(p, v)}
        {burst_spot(f"{p}_party_{v}", "lz_party", MM)}
    </FrameLayout>'''


def tick_circle(p, v, n, box):
    """The round checkbox of the one-task widget, with room for "1/2" or "Fri" inside."""
    return f'''<FrameLayout {box}>
                <ImageView android:id="@+id/{p}_base{n}_{v}" {MM} android:scaleType="fitCenter" android:src="@drawable/lz_ck_ring" />
                <ImageView android:id="@+id/{p}_mark{n}_{v}" {MM} android:scaleType="fitCenter" />
                {text(f"{p}_inside{n}_{v}", 12, 'android:gravity="center" android:textStyle="bold"', MM)}
            </FrameLayout>'''


def habit(v, vis):
    """One task: a square with the tick, its name and streak; made wider, the streak graph too."""
    p = 'lz_h'
    return f'''
    <FrameLayout android:id="@+id/{p}_root_{v}" {MM} android:visibility="{vis}">{card_back(p, v)}
        <LinearLayout android:id="@+id/{p}_small_{v}" {MM} android:gravity="center_horizontal" android:orientation="vertical" android:paddingStart="5dp" android:paddingEnd="5dp" android:paddingTop="8dp" android:paddingBottom="7dp">
            {tick_circle(p, v, 0, 'android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1"')}
            {text(f"{p}_name0_{v}", 11, 'android:layout_marginTop="3dp" android:gravity="center" android:textStyle="bold"')}
            <LinearLayout {WW} android:layout_marginTop="1dp" android:gravity="center_vertical" android:orientation="horizontal">
                <ImageView android:id="@+id/{p}_flame0_{v}" android:layout_width="12dp" android:layout_height="12dp" android:layout_marginEnd="2dp" android:src="@drawable/lz_ic_fire" />
                {text(f"{p}_streak0_{v}", 12, 'android:textStyle="bold"', WW)}
            </LinearLayout>
        </LinearLayout>
        <LinearLayout android:id="@+id/{p}_large_{v}" {MM} android:gravity="center_vertical" android:orientation="vertical" android:padding="12dp" android:visibility="gone">
            <LinearLayout android:id="@+id/{p}_top_{v}" {MW} android:gravity="center_vertical" android:orientation="horizontal">
                {tick_circle(p, v, 1, 'android:layout_width="40dp" android:layout_height="40dp" android:layout_marginEnd="10dp"')}
                <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
                    {text(f"{p}_name1_{v}", 14, 'android:textStyle="bold"')}
                    <LinearLayout {MW} android:layout_marginTop="2dp" android:gravity="center_vertical" android:orientation="horizontal">
                        <ImageView android:id="@+id/{p}_flame1_{v}" android:layout_width="13dp" android:layout_height="13dp" android:layout_marginEnd="3dp" android:src="@drawable/lz_ic_fire" />
                        {text(f"{p}_streak1_{v}", 12.5, '', 'android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1"')}
                    </LinearLayout>
                </LinearLayout>
            </LinearLayout>
            <ImageView android:id="@+id/{p}_graph_{v}" android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:layout_marginTop="9dp" android:scaleType="fitStart" android:visibility="gone" />
        </LinearLayout>
        <LinearLayout android:id="@+id/{p}_notice_{v}" {MM} android:gravity="center" android:orientation="vertical" android:padding="7dp" android:visibility="gone">
            <TextView android:id="@+id/{p}_noticetitle_{v}" {WW} android:maxLines="2" android:ellipsize="end" android:includeFontPadding="false" android:gravity="center" android:textSize="13sp" android:textStyle="bold" {{S}} />
            <TextView android:id="@+id/{p}_noticebody_{v}" {WW} android:maxLines="3" android:ellipsize="end" android:includeFontPadding="false" android:gravity="center" android:layout_marginTop="3dp" android:textSize="11sp" {{S}} />
        </LinearLayout>
        {burst_spot(f"{p}_burst0_{v}", "lz_burst", 'android:layout_width="110dp" android:layout_height="110dp" android:layout_gravity="top|center_horizontal" android:layout_marginTop="-23dp"')}
        {burst_spot(f"{p}_burst1_{v}", "lz_burst", 'android:layout_width="120dp" android:layout_height="120dp" android:layout_gravity="start|center_vertical" android:layout_marginStart="-28dp"')}
        {burst_spot(f"{p}_burst2_{v}", "lz_burst", 'android:layout_width="120dp" android:layout_height="120dp" android:layout_gravity="start|top" android:layout_marginStart="-28dp" android:layout_marginTop="-28dp"')}
    </FrameLayout>'''


ROW = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by modules/lizen-widgets/scripts/gen_layouts.py. One task: round checkbox, name, time line. -->
<LinearLayout {NS} android:id="@+id/lz_r_root" {MW} android:orientation="vertical">
    <LinearLayout {MW} android:gravity="center_vertical" android:orientation="horizontal" android:paddingTop="6dp" android:paddingBottom="6dp">
        <FrameLayout android:layout_width="34dp" android:layout_height="26dp">
            <ImageView android:id="@+id/lz_r_base" android:layout_width="22dp" android:layout_height="22dp" android:layout_gravity="start|center_vertical" />
            <ImageView android:id="@+id/lz_r_mark" android:layout_width="22dp" android:layout_height="22dp" android:layout_gravity="start|center_vertical" />
        </FrameLayout>
        <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
            {text("lz_r_name", 15)}
            <LinearLayout android:id="@+id/lz_r_metarow" {MW} android:layout_marginTop="2dp" android:gravity="center_vertical" android:orientation="horizontal">
                <ImageView android:id="@+id/lz_r_clock" android:layout_width="11dp" android:layout_height="11dp" android:layout_marginEnd="4dp" android:src="@drawable/lz_ic_clock" />
                {text("lz_r_meta", 12, '', WW)}
            </LinearLayout>
        </LinearLayout>
    </LinearLayout>
    <FrameLayout android:id="@+id/lz_r_div" android:layout_width="match_parent" android:layout_height="1dp" />
</LinearLayout>
'''


def wrap(body, comment):
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by modules/lizen-widgets/scripts/gen_layouts.py. {comment} -->
<FrameLayout {NS} android:id="@android:id/background" {MM}>{body}
</FrameLayout>
'''


def with_shadow(xml, shadow):
    return xml.replace('{S}', SHADOW if shadow else '').replace('  />', ' />').replace('   />', ' />')


def write(rel, xml):
    path = os.path.join(RES, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        f.write(re.sub(r' +/>', ' />', xml))


def ids_of(xml):
    return re.findall(r'@\+id/(\w+)', xml)


def shape(body):
    return f'<?xml version="1.0" encoding="utf-8"?>\n<shape {NS} android:shape="rectangle">\n{body}\n</shape>\n'


def vector(paths, size=24):
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<vector {NS} android:width="{size}dp" android:height="{size}dp"'
            f' android:viewportWidth="{size}" android:viewportHeight="{size}">\n{paths}\n</vector>\n')


def stroke(d, w):
    return (f'    <path android:pathData="{d}" android:strokeColor="#FFFFFFFF" android:strokeWidth="{w}"'
            ' android:strokeLineCap="round" android:strokeLineJoin="round" android:fillColor="#00000000" />')


def fill(d, alpha=1):
    return f'    <path android:pathData="{d}" android:fillColor="#FFFFFFFF" android:fillAlpha="{alpha}" />'


def circle(cx, cy, r):
    return f'M{cx},{cy - r} A{r},{r} 0 1,1 {cx},{cy + r} A{r},{r} 0 1,1 {cx},{cy - r} Z'


def arc(fraction, cx=12, cy=12, r=10, start=0.0):
    """Clockwise from 12 o'clock (plus `start` turns) for `fraction` of a turn."""
    import math
    a0 = 2 * math.pi * start
    a1 = 2 * math.pi * (start + fraction)
    x0, y0 = cx + r * math.sin(a0), cy - r * math.cos(a0)
    x1, y1 = cx + r * math.sin(a1), cy - r * math.cos(a1)
    large = 1 if fraction > 0.5 else 0
    return f'M{x0:.3f},{y0:.3f} A{r},{r} 0 {large},1 {x1:.3f},{y1:.3f}'


def rounded_rect(x0, y0, x1, y1, r):
    return (f'M{x0 + r},{y0} H{x1 - r} A{r},{r} 0 0,1 {x1},{y0 + r} V{y1 - r} A{r},{r} 0 0,1 {x1 - r},{y1}'
            f' H{x0 + r} A{r},{r} 0 0,1 {x0},{y1 - r} V{y0 + r} A{r},{r} 0 0,1 {x0 + r},{y0} Z')


PAPER = ['#FF3B6FE0', '#FFFFC83D', '#FF2F9E6A', '#FFF0812B', '#FF4FB3F6', '#FFF26D9B', '#FF8C6FF0']


def burst(pieces, near, far, drop, ms, big):
    """Confetti thrown out from the middle, as an animated vector: Android plays it
    by itself inside a widget (see BURST), no app code runs while it moves."""
    rnd = random.Random(7)  # the same file every time
    parts, moves = [], []
    ease = 'android:interpolator="@android:interpolator/{}"'

    def move(name, prop, a, b, start, dur, kind):
        return (f'<objectAnimator android:propertyName="{prop}" android:valueFrom="{a:.4g}" android:valueTo="{b:.4g}" '
                f'android:valueType="floatType" android:startOffset="{int(start)}" android:duration="{int(dur)}" {ease.format(kind)} />')

    def target(name, anims):
        body = '\n                '.join(anims)
        moves.append(f'''    <target android:name="{name}">
        <aapt:attr name="android:animation">
            <set>
                {body}
            </set>
        </aapt:attr>
    </target>''')

    parts.append(f'            <group android:name="ring" android:pivotX="50" android:pivotY="50" android:scaleX="0" android:scaleY="0">\n'
                 f'                <path android:name="ringline" android:pathData="{circle(50, 50, far * 0.62)}" android:strokeColor="#FFFFC83D" android:strokeWidth="{2.4 if big else 4}" />\n'
                 '            </group>')
    target('ring', [move('ring', ax, 0.3, 1, 0, ms * 0.4, 'decelerate_cubic') for ax in ('scaleX', 'scaleY')])
    target('ringline', [move('ringline', 'strokeAlpha', 0.9, 0, 0, ms * 0.4, 'linear')])
    for i in range(pieces):
        a = 2 * math.pi * i / pieces + rnd.uniform(-0.12, 0.12)
        r = rnd.uniform(near, far)
        x, y = math.cos(a) * r, math.sin(a) * r
        w = rnd.uniform(2.6, 3.6) if big else rnd.uniform(5, 7)
        shape_ = circle(50, 50, w / 2) if i % 3 == 0 else rounded_rect(50 - w / 2, 50 - w * 0.8, 50 + w / 2, 50 + w * 0.8, w * 0.2)
        parts.append(f'            <group android:name="g{i}" android:pivotX="50" android:pivotY="50">\n'
                     f'                <path android:name="p{i}" android:pathData="{shape_}" android:fillColor="{PAPER[i % len(PAPER)]}" />\n'
                     '            </group>')
        target(f'g{i}', [
            move('', 'translateX', 0, x, 0, ms * 0.9, 'decelerate_cubic'),
            move('', 'translateY', 0, y, 0, ms * 0.45, 'decelerate_cubic'),
            move('', 'translateY', y, y + drop, ms * 0.45, ms * 0.55, 'accelerate_quad'),
            move('', 'rotation', 0, rnd.uniform(-400, 400), 0, ms, 'linear'),
        ])
        target(f'p{i}', [move('', 'fillAlpha', 1, 0, ms * 0.62, ms * 0.38, 'linear')])
    size = 200 if big else 110
    inner = re.sub(r'\d+\.\d{3,}', lambda m: f'{float(m[0]):.2f}', '\n'.join(parts))
    joined = '\n'.join(moves)
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by modules/lizen-widgets/scripts/gen_layouts.py. -->
<animated-vector {NS} xmlns:aapt="http://schemas.android.com/aapt">
    <aapt:attr name="android:drawable">
        <vector android:width="{size}dp" android:height="{size}dp" android:viewportWidth="100" android:viewportHeight="100">
{inner}
        </vector>
    </aapt:attr>
{joined}
</animated-vector>
'''


# A progress spinner is the one widget view that starts an animation by itself when it is shown.
BURST = """<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by modules/lizen-widgets/scripts/gen_layouts.py. Confetti, shown for a second after a tick. -->
<ProgressBar {NS} {MM} android:importantForAccessibility="no" android:indeterminate="true" android:indeterminateOnly="true" android:indeterminateDrawable="@drawable/{name}" android:indeterminateTint="@null" />
"""


def burst_spot(id_, layout, box):
    """Where confetti can appear; empty (and free) until it is first shown."""
    return f'<ViewStub android:id="@+id/{id_}" android:inflatedId="@id/{id_}" {box} android:layout="@layout/{layout}" android:visibility="gone" />'


def drawables():
    d = {}
    corners = '    <corners android:radius="24dp" />'
    d['lz_round_fill'] = shape(f'    <solid android:color="#FFFFFFFF" />\n{corners}')
    d['lz_round_grad'] = shape(f'    <gradient android:angle="315" android:startColor="#FFFFFFFF" android:endColor="#00FFFFFF" />\n{corners}')
    d['lz_round_stroke'] = shape(f'    <solid android:color="#00000000" />\n    <stroke android:width="1dp" android:color="#FFFFFFFF" />\n{corners}')
    d['lz_pill'] = shape('    <solid android:color="#FFFFFFFF" />\n    <corners android:radius="12dp" />')
    d['lz_bar_shape'] = shape('    <solid android:color="#FFFFFFFF" />\n    <corners android:radius="3dp" />')
    d['lz_bar_clip'] = (f'<?xml version="1.0" encoding="utf-8"?>\n<clip {NS} android:drawable="@drawable/lz_bar_shape"'
                        ' android:clipOrientation="horizontal" android:gravity="left" />\n')
    d['lz_disc'] = vector(fill(circle(12, 12, 12)))
    d['lz_ic_plus'] = vector(stroke('M12,7 L12,17 M7,12 L17,12', 2.2))
    d['lz_ic_refresh'] = vector(stroke('M19,12 a7,7 0 1,1 -2.05,-4.95', 2) + '\n' + stroke('M19,4.5 V8 h-3.5', 2))
    d['lz_ic_clock'] = vector(stroke(circle(12, 12, 9), 2.4) + '\n' + stroke('M12,7.5 V12 l3,2', 2.4))
    d['lz_ic_flame'] = vector(
        fill('M12,2.5c0.6,3.2 4.8,5.6 4.8,10.3A4.8,4.8 0 0,1 12,17.6a4.8,4.8 0 0,1 -4.8,-4.8c0,-2.2 1.1,-3.6 2.2,-4.8 0.2,1.6 0.9,2.6 2,3.1 -0.3,-2.8 0.1,-5.6 0.6,-8.6z')
        + '\n' + fill('M12,21.5a3.4,3.4 0 0,1 -3.4,-3.4c0,-1.6 1.6,-2.9 3.4,-4.6 1.8,1.7 3.4,3 3.4,4.6a3.4,3.4 0 0,1 -3.4,3.4z', 0.55))
    d['lz_ic_fire'] = vector(fill(
        'M13.5,0.67s0.74,2.65 0.74,4.8c0,2.06 -1.35,3.73 -3.41,3.73 -2.07,0 -3.63,-1.67 -3.63,-3.73l0.03,-0.36C5.21,7.51 4,10.62 4,14'
        'c0,4.42 3.58,8 8,8s8,-3.58 8,-8C20,8.61 17.41,3.8 13.5,0.67zM11.71,19c-1.78,0 -3.22,-1.4 -3.22,-3.14 0,-1.62 1.05,-2.76 2.81,-3.12'
        ' 1.77,-0.36 3.6,-1.21 4.62,-2.58 0.39,1.29 0.59,2.65 0.59,4.04 0,2.65 -2.15,4.8 -4.8,4.8z'))
    # Checkbox states (see svg.ts checkSvg): each drawn white and tinted from code.
    d['lz_ck_ring'] = vector(stroke(circle(12, 12, 10), 2))
    d['lz_ck_disc'] = vector(fill(circle(12, 12, 11)))
    d['lz_ck_tick'] = vector(stroke('M7.2,12.4 l3.1,3.1 6.6,-6.8', 2.4))
    d['lz_ck_missed'] = vector(stroke(circle(12, 12, 10), 2) + '\n' + stroke('M8.6,8.6 l6.8,6.8 M15.4,8.6 l-6.8,6.8', 2.2))
    dashes = ' '.join(arc(0.048, start=i / 11) for i in range(11))
    d['lz_ck_excused'] = vector(stroke(dashes, 2) + '\n' + stroke('M8,12 h8', 2.2))
    for k in range(1, 9):
        path = arc(k / 8) if k < 8 else circle(12, 12, 10)
        d[f'lz_ck_arc_{k}'] = vector(stroke(path, 2.6))
    items = '\n'.join(f'    <item android:maxLevel="{k}" android:drawable="@drawable/lz_ck_arc_{k}" />' for k in range(1, 9))
    d['lz_ck_arcs'] = f'<?xml version="1.0" encoding="utf-8"?>\n<level-list {NS}>\n{items}\n</level-list>\n'
    # Week cells: top-left triangle is the first member, bottom-right the second.
    clip = f'        <clip-path android:pathData="{rounded_rect(0, 0, 24, 24, 6.2)}" />'
    d['lz_cell_a'] = vector(f'    <group>\n{clip}\n    {fill("M0,0 L24,0 L0,24 Z")}\n    </group>')
    d['lz_cell_b'] = vector(f'    <group>\n{clip}\n    {fill("M24,0 L24,24 L0,24 Z")}\n    </group>')
    d['lz_cell_ring'] = vector(stroke(rounded_rect(1, 1, 23, 23, 5.4), 2))
    d['lz_burst'] = burst(16, 26, 44, 12, 850, big=False)
    d['lz_party'] = burst(40, 16, 47, 16, 1500, big=True)
    for name, xml in d.items():
        write(f'drawable/{name}.xml', xml)
    for name in ('lz_burst', 'lz_party'):
        write(f'layout/{name}.xml', BURST.format(NS=NS, MM=MM, name=name))


def main():
    drawables()
    widgets = {'lz_today': (today, 'TodayIds', 'lz_t_'), 'lz_board': (board, 'BoardIds', 'lz_b_'), 'lz_habit': (habit, 'HabitIds', 'lz_h_')}
    kt_classes = []
    for name, (fn, cls, prefix) in widgets.items():
        for shadow in (False, True):
            suffix = '_s' if shadow else ''
            # "Match phone": both copies, Android shows the right one.
            day = wrap(fn('l', 'visible') + fn('d', 'gone'), 'Light copy shown by day.')
            night = wrap(fn('l', 'gone') + fn('d', 'visible'), 'Dark copy shown at night.')
            write(f'layout/{name}{suffix}.xml', with_shadow(day, shadow))
            write(f'layout-night/{name}{suffix}.xml', with_shadow(night, shadow))
            # A chosen theme: only that copy (half the views to draw).
            write(f'layout/{name}_light{suffix}.xml', with_shadow(wrap(fn('l', 'visible'), 'Light theme.'), shadow))
            write(f'layout/{name}_dark{suffix}.xml', with_shadow(wrap(fn('d', 'visible'), 'Dark theme.'), shadow))
        kt_classes.append((cls, prefix, ids_of(fn('l', 'visible'))))
    write('layout/lz_row.xml', with_shadow(ROW, False))
    write('layout/lz_row_s.xml', with_shadow(ROW, True))

    # Kotlin: one object per widget copy, holding that copy's view ids.
    out = ['// Generated by modules/lizen-widgets/scripts/gen_layouts.py: the view ids of',
           '// each copy (light _l, dark _d) of the native widgets\' layouts.',
           'package com.lizen.tracker.nativewidget', '', '@Suppress("PropertyName", "unused")']
    for cls, prefix, ids in kt_classes:
        fields = [i[len(prefix):-2] for i in ids]
        out.append(f'internal class {cls}(')
        out += [f'  val {f}: Int,' for f in fields]
        out.append(') {')
        out.append('  companion object {')
        for v in ('l', 'd'):
            args = ', '.join(f'R.id.{prefix}{f}_{v}' for f in fields)
            out.append(f'    val {v.upper()} = {cls}({args})')
        out.append('  }')
        out.append('}')
        out.append('')
    with open(KT, 'w') as f:
        f.write('\n'.join(out))


if __name__ == '__main__':
    main()

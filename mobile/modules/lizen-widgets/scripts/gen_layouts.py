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
import os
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
    for name, xml in d.items():
        write(f'drawable/{name}.xml', xml)


def main():
    drawables()
    widgets = {'lz_today': today, 'lz_board': board}
    kt_classes = []
    for name, fn in widgets.items():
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
        kt_classes.append((name, ids_of(fn('l', 'visible'))))
    write('layout/lz_row.xml', with_shadow(ROW, False))
    write('layout/lz_row_s.xml', with_shadow(ROW, True))

    # Kotlin: one object per widget copy, holding that copy's view ids.
    out = ['// Generated by modules/lizen-widgets/scripts/gen_layouts.py: the view ids of',
           '// each copy (light _l, dark _d) of the native widgets\' layouts.',
           'package com.lizen.tracker.nativewidget', '', '@Suppress("PropertyName", "unused")']
    for name, ids in kt_classes:
        cls = 'TodayIds' if name == 'lz_today' else 'BoardIds'
        prefix = 'lz_t_' if name == 'lz_today' else 'lz_b_'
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

'use strict';
const SCALE = 1.365 / 96.7, HEIGHT = 2.4, DOOR_HEIGHT = 2;
const $ = s => document.querySelector(s), svgNS = 'http://www.w3.org/2000/svg';
const num = x => typeof x === 'number' && Number.isFinite(x);
const points = c => Array.isArray(c.vertices) && c.vertices.every(p => p && num(p.x) && num(p.y)) ? c.vertices : [];
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
function ringArea(p) {
    return Math.abs(p.reduce((s, a, i) => {
        const b = p[(i + 1) % p.length];
        return s + a.x * b.y - b.x * a.y;
    }, 0)) / 2;
}
function ringPerimeter(p) {
    return p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);
}
function rings(c) {
    const p = points(c);
    const hs = Array.isArray(c.holes) ? c.holes : [];
    return [p, ...hs.map(h => Array.isArray(h) ? h : (h && Array.isArray(h.vertices) ? h.vertices : [])).filter(h => h.length >= 3 && h.every(q => q && num(q.x) && num(q.y)))];
}
function merge(intervals) {
    const a = intervals.filter(v => v[1] > v[0]).sort((x, y) => x[0] - y[0]), out = [];
    for (const v of a) {
        const last = out[out.length - 1];
        if (last && v[0] <= last[1])
            last[1] = Math.max(last[1], v[1]);
        else
            out.push(v.slice());
    }
    return out;
}
const total = a => a.reduce((s, v) => s + v[1] - v[0], 0);
function intersect(a, b) {
    const out = [];
    for (const x of a)
        for (const y of b) {
            const lo = Math.max(x[0], y[0]), hi = Math.min(x[1], y[1]);
            if (hi > lo)
                out.push([lo, hi]);
        }
    return merge(out);
}
// 輪郭辺の始点を 0 とし、近くてほぼ平行な線分を辺上の区間に変換する。
function intervalsFor(a, b, lines) {
    const len = dist(a, b);
    if (!len)
        return [];
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, result = [];
    for (const c of lines) {
        const p = points(c);
        for (let i = 1; i < p.length; i++) {
            const q = p[i - 1], r = p[i], sl = dist(q, r);
            if (!sl)
                continue;
            const vx = (r.x - q.x) / sl, vy = (r.y - q.y) / sl;
            if (Math.abs(ux * vy - uy * vx) > .12)
                continue;
            const tolerance = Math.max(5, Math.min(20, (num(c.lineWidth) ? c.lineWidth : 0) / 2 + 3));
            const perp = t => Math.abs((t.x - a.x) * uy - (t.y - a.y) * ux);
            const proj = t => (t.x - a.x) * ux + (t.y - a.y) * uy;
            const x = proj(q), y = proj(r), lo = Math.max(0, Math.min(x, y)), hi = Math.min(len, Math.max(x, y));
            if (hi <= lo || x === y)
                continue;
            const at = z => ({ x: q.x + (r.x - q.x) * (z - x) / (y - x), y: q.y + (r.y - q.y) * (z - x) / (y - x) });
            if (Math.max(perp(at(lo)), perp(at(hi))) > tolerance)
                continue;
            result.push([lo, hi]);
        }
    }
    return merge(result);
}
function calculate(room, walls, doors) {
    const rs = rings(room);
    let wall = 0, door = 0;
    for (const p of rs)
        for (let i = 0; i < p.length; i++) {
            const a = p[i], b = p[(i + 1) % p.length], w = intervalsFor(a, b, walls), d = intervalsFor(a, b, doors);
            wall += total(w);
            // 壁のない区間ではドアを控除しない。
            door += total(intersect(w, d));
        }
    const fallbackArea = ringArea(rs[0]) - rs.slice(1).reduce((s, r) => s + ringArea(r), 0), fallbackPerimeter = rs.reduce((s, r) => s + ringPerimeter(r), 0);
    const area = (num(room.area) && room.area >= 0 ? room.area : fallbackArea) * SCALE * SCALE;
    const perimeter = (num(room.perimeter) && room.perimeter >= 0 ? room.perimeter : fallbackPerimeter) * SCALE;
    wall *= SCALE;
    door *= SCALE;
    return { area, perimeter, wall, door, wallArea: wall * HEIGHT - door * DOOR_HEIGHT };
}
function node(name, attrs) {
    const e = document.createElementNS(svgNS, name);
    for (const [k, v] of Object.entries(attrs))
        e.setAttribute(k, v);
    return e;
}
function labelAnchor(room) {
    const rs = rings(room), outer = rs[0];
    const xs = outer.map(p => p.x), ys = outer.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    function inside(p, ring) {
        let hit = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i], b = ring[j];
            if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
        }
        return hit;
    }
    function distance(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
        return Math.hypot(p.x-a.x-t*dx, p.y-a.y-t*dy);
    }
    let best = null;
    for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
        const p = {x:minX+(x+.5)*(maxX-minX)/25, y:minY+(y+.5)*(maxY-minY)/25};
        if (!inside(p, outer) || rs.slice(1).some(r => inside(p, r))) continue;
        let clearance = Infinity;
        for (const r of rs) for (let i = 0; i < r.length; i++) clearance = Math.min(clearance, distance(p,r[i],r[(i+1)%r.length]));
        if (!best || clearance > best.clearance) best = {...p, clearance};
    }
    return best;
}
function addRoomLabel(svg, room, name, area) {
    const anchor = labelAnchor(room);
    if (!anchor) return;
    const size = Math.min(18, anchor.clearance * 1.1, anchor.clearance * 3 / Math.max(name.length, 7));
    if (size < 3) return;
    const text = node('text', {x:anchor.x, y:anchor.y, class:'room-label', 'text-anchor':'middle', 'font-size':size, 'aria-hidden':'true'});
    for (const [index, line] of [name, area.toFixed(2) + ' m²'].entries()) {
        const part = node('tspan', {x:anchor.x, dy:index ? '1.2em' : '-0.1em'});
        part.textContent = line;
        text.append(part);
    }
    svg.append(text);
}
function render(data) {
    if (!data || !Array.isArray(data.contours))
        throw Error('contours 配列がありません。');
    const all = data.contours.filter(c => c && typeof c === 'object');
    const rooms = all.filter(c => String(c.label_id) === '1' && !c.isLine && points(c).length >= 3), walls = all.filter(c => String(c.label_id) === '2' && points(c).length >= 2), doors = all.filter(c => String(c.label_id) === '3' && points(c).length >= 2);
    if (!rooms.length)
        throw Error('表示できる部屋（label_id 1 の頂点3点以上）がありません。');
    let maxX = 0, maxY = 0;
    for (const c of all)
        for (const p of points(c)) {
            maxX = Math.max(maxX, p.x);
            maxY = Math.max(maxY, p.y);
        }
    const width = num(data.image_width) && data.image_width > 0 ? data.image_width : Math.max(maxX, 1), height = num(data.image_height) && data.image_height > 0 ? data.image_height : Math.max(maxY, 1);
    const svg = $('#plan');
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    const image = data.image_data;
    if (image && typeof image.base64 === 'string' && /^image\/(png|jpeg|webp|gif)$/.test(image.mime_type || ''))
        svg.append(node('image', { href: 'data:' + image.mime_type + ';base64,' + image.base64, width, height }));
    const tbody = $('#rows');
    tbody.replaceChildren();
    const roomEls = [], rowEls = [];
    const results = rooms.map(room => calculate(room, walls, doors));
    const nameOf = i => rooms[i].room_name || '名称未設定 ' + (i + 1);
    function select(i) {
        roomEls.forEach((e, j) => {
            e.classList.toggle('active', i === j);
            e.setAttribute('aria-pressed', String(i === j));
        });
        rowEls.forEach((e, j) => e.classList.toggle('active', i === j));
        const v = results[i];
        $('#selection').textContent = nameOf(i) + '　床 ' + v.area.toFixed(2) + ' m² ｜ 壁 ' + v.wallArea.toFixed(2) + ' m²';
        $('#breakdown').textContent = '壁長 ' + v.wall.toFixed(3) + ' m × ' + HEIGHT +
            ' m − ドア幅 ' + v.door.toFixed(3) + ' m × ' + DOOR_HEIGHT + ' m（丸め前の値で計算）';
    }
    rooms.forEach((c, i) => {
        const el = node('path', { d: rings(c).map(r => 'M ' + r.map(q => q.x + ',' + q.y).join(' L ') + ' Z').join(' '), 'fill-rule': 'evenodd', class: 'room', tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': nameOf(i) });
        el.addEventListener('click', () => select(i));
        el.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                select(i);
            }
        });
        svg.append(el);
        roomEls.push(el);
        const v = results[i], tr = document.createElement('tr');
        tr.tabIndex = 0;
        [nameOf(i), v.area, v.perimeter, v.wall, v.door, v.wallArea].forEach((x, j) => {
            const td = document.createElement('td');
            td.textContent = j === 0 ? x : x.toFixed(2);
            tr.append(td);
        });
        tr.addEventListener('click', () => select(i));
        tr.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                select(i);
            }
        });
        tbody.append(tr);
        rowEls.push(tr);
    });

    for (const [list, cls] of [[walls, 'wall'], [doors, 'door']])
        for (const c of list)
            svg.append(node('polyline', { points: points(c).map(q => q.x + ',' + q.y).join(' '), class: cls }));
    $('#status').textContent = rooms.length + ' 部屋、壁 ' + walls.length + ' 本、ドア ' + doors.length + ' 本を読み込みました。';
    rooms.forEach((room, i) => addRoomLabel(svg, room, nameOf(i), results[i].area));
    select(0);
}
const demo = {
    image_width: 600, image_height: 350, contours: [
        { id: 1, label_id: 1, room_name: 'リビング', vertices: [{ x: 40, y: 40 }, { x: 300, y: 40 }, { x: 300, y: 300 }, { x: 40, y: 300 }] },
        { id: 2, label_id: 1, room_name: '寝室', vertices: [{ x: 300, y: 40 }, { x: 560, y: 40 }, { x: 560, y: 300 }, { x: 300, y: 300 }] },
        ...[[40, 40, 560, 40], [560, 40, 560, 300], [560, 300, 40, 300], [40, 300, 40, 220], [40, 120, 40, 40], [300, 40, 300, 300]].map((p, i) => ({ id: 10 + i, label_id: 2, isLine: true, vertices: [{ x: p[0], y: p[1] }, { x: p[2], y: p[3] }] })),
        { id: 20, label_id: 3, isLine: true, vertices: [{ x: 300, y: 160 }, { x: 300, y: 220 }] }
    ]
};
$('#demo').addEventListener('click', () => render(demo));
$('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file)
        return;
    try {
        render(JSON.parse(await file.text()));
    }
    catch (err) {
        $('#status').textContent = '読み込みエラー: ' + err.message;
    }
    finally {
        e.target.value = '';
    }
});
render(demo);

// ASCII scenes for the homepage box.
// Each scene paints a brightness field (0..1 per character cell) and the runner
// turns it into glyphs. AsciiScenes.run(container, 'jelly') starts one.
// Land mask in the globe scene: Natural Earth 110m land (public domain), 2.5 degree cells.
window.AsciiScenes = (() => {
    const RAMP = ' .·:;~+=*o%#&@'.split('');
    const TAU = Math.PI * 2;
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

    // ---------- runner ----------
    function run(container, name) {
        const scene = scenes[name];
        if (!scene) return null;
        const canvas = document.createElement('canvas');
        canvas.style.display = 'block';
        container.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        const [charW, charH] = scene.cell || [4, 7];
        const font = scene.font || '6px Courier New';

        const S = {
            w: 0, h: 0, cols: 0, rows: 0, charW, charH, t: 0,
            field: null, sym: null, d: {},
            mouse: { x: -9999, y: -9999, inside: false, at: -999 },
        };
        // Brightest value wins a cell; ch pins a glyph instead of using the ramp.
        S.put = (cx, cy, val, ch) => {
            if (cx < 0 || cy < 0 || cx >= S.cols || cy >= S.rows) return;
            const idx = cy * S.cols + cx;
            if (val >= S.field[idx]) { S.field[idx] = val; S.sym[idx] = ch || null; }
        };
        S.dot = (px, py, val, ch) => S.put(Math.floor(px / charW), Math.floor(py / charH), val, ch);
        S.blob = (px, py, r, val) => {
            const x0 = Math.max(0, Math.floor((px - r * 1.8) / charW));
            const x1 = Math.min(S.cols - 1, Math.ceil((px + r * 1.8) / charW));
            const y0 = Math.max(0, Math.floor((py - r * 1.8) / charH));
            const y1 = Math.min(S.rows - 1, Math.ceil((py + r * 1.8) / charH));
            for (let cy = y0; cy <= y1; cy++) {
                for (let cx = x0; cx <= x1; cx++) {
                    const dx = (cx + 0.5) * charW - px;
                    const dy = (cy + 0.5) * charH - py;
                    const v = val * Math.exp(-(dx * dx + dy * dy) / (r * r));
                    const idx = cy * S.cols + cx;
                    if (v > S.field[idx]) { S.field[idx] = v; S.sym[idx] = null; }
                }
            }
        };

        function size() {
            const w = container.clientWidth;
            const h = container.clientHeight;
            const cols = Math.floor(w / charW);
            const rows = Math.floor(h / charH);
            if (cols === S.cols && rows === S.rows) return;  // mobile fires resize on scroll
            if (cols < 4 || rows < 4) return;
            const dpr = window.devicePixelRatio || 1;
            S.w = cols * charW; S.h = rows * charH; S.cols = cols; S.rows = rows;
            canvas.width = S.w * dpr;
            canvas.height = S.h * dpr;
            canvas.style.width = S.w + 'px';
            canvas.style.height = S.h + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.font = font;
            ctx.textBaseline = 'top';
            S.field = new Float32Array(cols * rows);
            S.sym = new Array(cols * rows).fill(null);
            S.d = {};
            scene.setup(S);
        }

        document.addEventListener('mousemove', (e) => {
            const r = canvas.getBoundingClientRect();
            S.mouse.x = e.clientX - r.left;
            S.mouse.y = e.clientY - r.top;
            S.mouse.inside = S.mouse.x >= 0 && S.mouse.y >= 0 && S.mouse.x <= r.width && S.mouse.y <= r.height;
            if (S.mouse.inside) S.mouse.at = S.t;
        });

        let last = performance.now();
        let raf = 0;
        let visible = true;

        // One simulation step and a redraw.
        function advance(dt) {
            if (!S.field) return;
            S.t += dt;
            S.field.fill(0);
            S.sym.fill(null);
            scene.frame(S, dt, S.t);
            ctx.fillStyle = '#111111';
            ctx.fillRect(0, 0, S.w, S.h);
            const n = S.cols * S.rows;
            for (let idx = 0; idx < n; idx++) {
                const v = S.field[idx];
                if (v <= 0) continue;
                const c = v > 1 ? 1 : v;
                const glyph = S.sym[idx] || RAMP[Math.floor(c * (RAMP.length - 1))];
                if (glyph === ' ') continue;
                const shade = Math.floor(100 + c * 155);
                ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.08 + c * 0.9})`;
                ctx.fillText(glyph, (idx % S.cols) * charW, Math.floor(idx / S.cols) * charH);
            }
        }
        S.advance = advance;

        function frame(now) {
            raf = 0;
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            advance(dt);
            if (visible) raf = requestAnimationFrame(frame);
        }

        // Only animate while the box is on screen.
        if ('IntersectionObserver' in window) {
            new IntersectionObserver((entries) => {
                visible = entries[entries.length - 1].isIntersecting;
                if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
            }).observe(container);
        }

        size();
        window.addEventListener('resize', size);
        raf = requestAnimationFrame(frame);
        return S;
    }

    // Faint drifting water with the odd speck, under anything dimmer than 0.2.
    function makeWater(S) {
        const n = S.cols * S.rows;
        const grain = new Float32Array(n);
        const speck = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
            grain[i] = rand(-0.03, 0.05);
            speck[i] = Math.random() < 0.004 ? 1 : 0;
        }
        return { grain, speck };
    }
    function drawWater(S, t, water) {
        const { cols, rows, field } = S;
        for (let y = 0; y < rows; y++) {
            const ny = y / rows;
            for (let x = 0; x < cols; x++) {
                const idx = y * cols + x;
                if (field[idx] >= 0.2) continue;
                const nx = x / cols;
                const flow = Math.sin(nx * 5 + t * 0.15) * Math.cos(ny * 3 - t * 0.1)
                    + Math.sin((nx * 2 + ny) * 4 - t * 0.2) * 0.5;
                let v = 0.05 + flow * 0.035 + water.grain[idx];
                if (water.speck[idx]) v = 0.22 + 0.16 * Math.sin(t * 2 + idx);
                if (v > field[idx]) field[idx] = v;
            }
        }
    }

    const scenes = {};

    // ---------- visitors that swim through behind the jellyfish ----------
    // Each one is drawn in its own coordinates: u runs forward along the body, w runs
    // down, both in units of v.s pixels. shape() returns the brightness at (u, w).
    // They stay dimmer than the jellyfish so they read as further away.

    // A tapering flipper from (ru, rw) at angle th (0 is forward, PI/2 is down).
    function blade(u, w, ru, rw, th, len, wid) {
        const dx = Math.cos(th), dy = Math.sin(th);
        const pu = u - ru, pw = w - rw;
        const a = pu * dx + pw * dy;
        if (a < 0 || a > len) return 0;
        return Math.abs(pu * dy - pw * dx) < wid * (1 - 0.75 * a / len) ? 1 : 0;
    }

    // Where a point of the body (u forward, w down) is on screen.
    function local(v, u, w) {
        const ca = Math.cos(v.tilt), sa = Math.sin(v.tilt);
        return [v.x + v.dir * (u * ca - w * sa) * v.s, v.y + (u * sa + w * ca) * v.s];
    }

    const VISITORS = {
        // Seen from above: a wide diamond with two horns and a whip tail.
        manta: {
            label: 'Manta ray',
            spawn: (S) => ({ s: S.h * rand(0.29, 0.34), speed: rand(34, 44), y: rand(0.44, 0.56) * S.h, front: 0.9, reach: 2.2 }),
            step(v, dt, t) {
                v.ph += dt * 1.8;
                v.tilt = 0.16 * Math.sin(t * 0.35 + v.seed);

                // Trail: a glowing ribbon off each wingtip and sparks shed along the back edge and tail.
                v.trail = v.trail || [];
                v.emit = (v.emit || 0) + dt;
                const f = 0.8 + 0.2 * Math.cos(v.ph);
                const tipU = -0.3 - 0.14 * Math.sin(v.ph - 1.1) * f * f;
                while (v.emit > 0.03) {
                    v.emit -= 0.03;
                    for (let side = -1; side <= 1; side += 2) {
                        const [x, y] = local(v, tipU, side * f);
                        v.trail.push({ x, y, born: t, life: 3.6, vx: 0, vy: side * 2.5, ribbon: true, tw: 0 });
                    }
                    if (Math.random() < 0.8) {
                        const tail = Math.random() < 0.35;
                        const w = tail ? rand(-0.06, 0.06) : rand(-0.9, 0.9) * f;
                        const u = tail ? rand(-2.0, -1.2) : -0.75 + 0.45 * Math.pow(Math.max(0, (Math.abs(w) / f - 0.06) / 0.94), 0.45);
                        const [x, y] = local(v, u, w);
                        v.trail.push({ x, y, born: t, life: rand(1.2, 3.4), vx: rand(-5, 5), vy: rand(-6, 6), ribbon: false, tw: rand(0, TAU) });
                    }
                }
                while (v.trail.length && t - v.trail[0].born > 3.6) v.trail.shift();
            },
            extra(S, v, t, dt) {
                for (const p of v.trail) {
                    const age = t - p.born;
                    if (age > p.life) continue;
                    const k = 1 - age / p.life;
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    if (p.ribbon) S.dot(p.x, p.y + Math.sin(age * 2.2 + p.x * 0.03) * age * 1.5, 0.85 * Math.pow(k, 1.5));
                    else S.dot(p.x, p.y, 0.85 * k * (0.55 + 0.45 * Math.sin(p.tw + t * 9)), k > 0.5 ? '*' : '·');
                }
            },
            shape(u, w, v, t) {
                const aw = Math.abs(w);
                const ww = aw / (0.8 + 0.2 * Math.cos(v.ph));           // wings look shorter mid-stroke
                const uu = u + 0.14 * Math.sin(v.ph - 1.1) * aw * aw;   // and the tips trail behind
                let h = 0;
                // wide shoulders in front, tips swept back, hollow trailing edge
                if (uu <= 0.62 && uu > 0.55) h = 0.18;
                else if (uu <= 0.55 && uu >= -0.3) h = 0.18 + 0.82 * Math.pow((0.55 - uu) / 0.85, 0.6);
                else if (uu < -0.3 && uu >= -0.75) h = 0.06 + 0.94 * Math.pow((uu + 0.75) / 0.45, 2.2);
                let val = 0;
                if (h > 0 && ww < h) {
                    const e = ww / h;
                    val = 0.24 + 0.3 * e * e * e + 0.04 * Math.sin(aw * 16 - uu * 7);  // bright rim, faint ribs across the wings
                    if (aw < 0.13) val = Math.max(val, 0.42);                          // thick body down the middle
                    if (aw < 0.045 && uu < 0.3) val = 0.52;                            // spine
                    if (aw > 0.13 && aw < 0.66 && Math.abs(uu - 0.3 + 0.5 * aw) < 0.075) val = 0.62;  // pale shoulder blaze
                    if (uu > 0.5 && aw < 0.1) val = 0.1;                               // mouth
                    if (Math.hypot(uu - 0.47, aw - 0.19) < 0.065) val = 0.85;          // eyes
                }
                if (u > 0.55 && u < 0.9 && aw > 0.09 && aw < 0.21 - (u - 0.55) * 0.2) val = Math.max(val, 0.5);  // horns
                if (u < -0.7 && u > -2.1) {
                    const a = -0.7 - u;
                    const q = (w - 0.07 * a * Math.sin(a * 3.5 - t * 1.6)) / v.thin;
                    val = Math.max(val, 0.45 * Math.exp(-q * q) * (1 - 0.4 * a));
                }
                return val;
            },
        },

        // Side on and far too big for the box: flat head, spotted back, pale belly, tall tail.
        shark: {
            label: 'Whale shark',
            spawn: (S) => ({ s: S.h * rand(0.2, 0.23), speed: rand(32, 38), y: rand(0.46, 0.54) * S.h, front: 4.6, reach: 5.4 }),
            step(v, dt, t) {
                v.ph += dt * 1.5;
                // It comes up out of the deep: small and faint at first, full size about 14 s in.
                v.s0 = v.s0 || v.s;
                v.far = v.far === undefined ? 1 : Math.max(0, v.far - dt / 14);
                const near = 1 - v.far * v.far;
                v.s = v.s0 * (0.6 + 0.4 * near);
                v.gain = 0.4 + 0.6 * near;
                v.tilt = 0.1 * Math.sin(t * 0.22 + v.seed) - 0.12 * v.far;  // slow dives and climbs
                if (!v.pilots) {
                    v.pilots = [[5.0, 0.35], [3.3, 1.3], [2.7, 1.6], [1.5, 1.35], [0.4, 1.2], [-1.2, -0.95], [3.9, -0.95]]
                        .map(([u, w]) => ({ u, w, ph: rand(0, TAU) }));
                }
            },
            extra(S, v, t) {
                // little pilot fish keeping station around it
                const head = v.dir > 0 ? '>' : '<', body = v.dir > 0 ? '<' : '>';
                for (const f of v.pilots) {
                    const [x, y] = local(v, f.u + 0.14 * Math.sin(t * 1.3 + f.ph), f.w + 0.09 * Math.sin(t * 2.1 + f.ph * 2));
                    const cx = Math.floor(x / S.charW), cy = Math.floor(y / S.charH);
                    S.put(cx, cy, 0.8 * v.gain, head);
                    S.put(cx - v.dir, cy, 0.6 * v.gain, body);
                    S.put(cx - 2 * v.dir, cy, 0.45 * v.gain, head);
                }
            },
            shape(u, w0, v, t) {
                if (u > 4.6 || u < -5.3) return 0;
                const xx = (4.6 - u) / 8.2;  // 0 at the snout, 1 where the tail fin starts
                const w = w0 - 0.3 * Math.pow(xx, 1.8) * Math.sin(v.ph - xx * 3.2);  // a ripple runs down the body to the tail
                let val = 0;
                if (xx <= 1) {
                    let r = xx < 0.35
                        ? 0.5 + 0.5 * Math.pow(Math.sin((xx / 0.35) * Math.PI / 2), 0.8)
                        : 0.12 + 0.88 * Math.pow(1 - (xx - 0.35) / 0.65, 1.3);
                    if (xx < 0.03) r *= 0.55 + 0.45 * Math.sqrt(xx / 0.03);  // blunt snout
                    const top = r * 0.78;
                    if (w > -top && w < r) {
                        const wn = w < 0 ? w / top : w / r;  // -1 along the back, 1 along the belly
                        if (wn > 0.4) {
                            val = 0.42 + 0.1 * wn;  // pale belly
                        } else {
                            val = wn < -0.8 ? 0.36 : 0.24;
                            // staggered rows of pale spots
                            const row = Math.round(w / 0.25);
                            const fu = (((u / 0.36 + (row & 1) * 0.5) % 1) + 1) % 1;
                            if (xx > 0.05 && Math.abs(w / 0.25 - row) < 0.32 && Math.abs(fu - 0.5) < 0.16) val = 0.6;
                        }
                        if (u < 2.95 && u > 2.2 && wn > -0.45 && wn < 0.55 && ((2.95 - u) / 0.15) % 1 < 0.5) val = 0.1;  // gill slits
                        if (xx < 0.045 && wn > 0 && wn < 0.3) val = 0.06;      // wide mouth
                        if (Math.hypot(u - 3.94, w + 0.05) < 0.085) val = 0.85;  // eye
                    }
                }
                const f = 0.82 + 0.18 * Math.cos(v.ph);  // the tail sweeps side to side, so side on it shortens and lengthens
                const fins =
                    blade(u, w, 0.4, -0.45, -2.25, 1.25, 0.55)                               // big dorsal
                    || blade(u, w, -1.75, -0.22, -2.25, 0.55, 0.25)                          // second dorsal
                    || blade(u, w, 2.1, 0.55, 2.3 + 0.15 * Math.sin(t * 0.7), 1.6, 0.42)     // pectoral
                    || blade(u, w, -1.3, 0.38, 2.3, 0.45, 0.2)
                    || blade(u, w, -2.4, 0.22, 2.3, 0.4, 0.18)
                    || blade(u, w, -3.45, 0, -2.5, 2.1 * f, 0.4)                             // tail, tall upper lobe
                    || blade(u, w, -3.45, 0, 2.25, 1.15 * f, 0.36);
                if (fins) val = Math.max(val, 0.34);
                return val;
            },
        },

        // Mostly a black shape with one light. The light stutters, then flares and shows the teeth.
        // It also goes for the cursor.
        angler: {
            label: 'Anglerfish',
            rare: 0.03,  // comes up about 1 time in 33; the others share the rest
            spawn: (S) => ({
                s: S.h * rand(0.2, 0.24), speed: rand(30, 36), y: rand(0.54, 0.62) * S.h, front: 2.0, reach: 2.6,
                stalk: [], flare: 0, fl: 0.2, g: -0.1, flareAt: -99, nextFlare: S.t + rand(3, 5), lx: 1.8, ly: -0.95,
            }),
            step(v, dt, t, S) {
                const [mx, my] = local(v, 0.9, 0.05);  // the mouth, to tell how close the cursor is
                const dx = (S.mouse.x - mx) * v.dir, dy = S.mouse.y - my;
                const dist = Math.hypot(dx, dy);
                const near = S.mouse.inside && dx > -30 && dist < 190 ? 1 - dist / 190 : 0;

                if (t > v.nextFlare) { v.flareAt = t; v.nextFlare = t + rand(5, 8); }
                const fa = t - v.flareAt;
                const want = Math.max(fa < 1.8 ? Math.pow(Math.sin(Math.PI * fa / 1.8), 0.6) : 0, Math.sqrt(near));
                v.flare += (want - v.flare) * Math.min(1, dt * 6);
                v.fl = 0.2 + 0.8 * v.flare;
                if (Math.sin(t * 23) + Math.sin(t * 37.7) > 1.5) v.fl *= 0.4;  // the light stutters like a dying bulb
                v.g = -0.1 + 0.22 * v.flare;                                   // the jaw drops as the light comes up

                v.boost = 0.7 + 0.3 * Math.sin(t * 0.7 + v.seed) + 2.2 * near;  // lurks, then lunges
                const aim = near > 0
                    ? clamp(Math.atan2(dy, Math.max(20, dx)), -0.45, 0.45)
                    : 0.06 * Math.sin(t * 0.5 + v.seed);
                v.tilt += (aim - v.tilt) * Math.min(1, dt * 2);

                v.lx = 1.8 + 0.08 * Math.sin(t * 0.9 + v.seed);
                v.ly = -0.95 + 0.12 * Math.sin(t * 1.4 + v.seed);
                v.stalk.length = 0;
                for (let i = 0; i <= 16; i++) {  // curved rod from the forehead to the lure
                    const k = i / 16, m = 1 - k;
                    v.stalk.push(m * m * 0.5 + 2 * m * k * 1.15 + k * k * v.lx, m * m * -0.86 + 2 * m * k * -1.95 + k * k * v.ly);
                }
                [v.lsx, v.lsy] = local(v, v.lx, v.ly);
            },
            // Returns -1 for parts of the body the light does not reach: those are drawn as a black hole in the water.
            shape(u, w, v, t) {
                const fl = v.fl;
                const dl2 = (u - v.lx) ** 2 + (w - v.ly) ** 2;
                const glow = Math.max((0.5 + 0.5 * fl) * Math.exp(-dl2 / 0.03), 0.45 * fl * Math.exp(-dl2 / 0.4));
                const lit = (0.05 + 0.55 * fl) * Math.exp(-dl2 / 2.4);
                let body = 0, inside = false;

                // fins, each with rays
                if (u < -1.3 && u > -2.3) {
                    const k = (-1.3 - u) / 1.0;
                    const wc = (w - 0.05 - 0.22 * k * Math.sin(t * 2.2 + v.seed)) / (0.18 + 0.62 * k);
                    if (Math.abs(wc) < 1 && k < 0.86 + 0.14 * Math.cos(wc * 14)) {
                        inside = true;
                        body = Math.cos(wc * 14) > 0 ? 0.1 + lit : 0.04 + lit * 0.5;
                    }
                }
                if (u < -0.45 && u > -1.35) {
                    const arch = 0.62 * Math.sqrt(Math.max(0, 1 - (u + 0.55) ** 2));
                    const fin = Math.sin(Math.PI * (u + 1.35) / 0.9);
                    if (w < 0.1 && w > 0.05 - arch - 0.42 * fin) {
                        inside = true;
                        body = Math.max(body, Math.sin((u - w * 0.7) * 24) > 0 ? 0.1 + lit : 0.04 + lit * 0.5);
                    }
                    if (u < -0.7 && w > 0 && w < 0.05 + arch + 0.32 * fin) {
                        inside = true;
                        body = Math.max(body, Math.sin((u + w * 0.7) * 24) > 0 ? 0.1 + lit : 0.04 + lit * 0.5);
                    }
                }

                // big round head, smaller body behind it, lower jaw sticking out in front
                const bh = ((u - 0.2) ** 2 + (w * 1.05) ** 2) / 0.9025;
                const br = (u + 0.55) ** 2 + ((w - 0.05) / 0.62) ** 2;
                if (bh < 1 || br < 1 || blade(u, w, 0.1, 0.62, -0.2 + v.g, 1.3, 0.34)) {
                    inside = true;
                    body = 0.03 + 0.17 * Math.min(bh, br, 1) ** 3 + lit * 0.9;
                    if (Math.sin(u * 19 + 1) * Math.sin(w * 23) > 0.72) body += 0.4 * lit;  // warty skin
                }

                // open mouth: a black wedge with long teeth from both jaws
                const au = u - 0.25, av = w - 0.2;
                const rho = Math.hypot(au, av);
                if (au > 0 && rho < 1.25) {
                    const ang = Math.atan2(av, au), low = 0.09 + v.g;
                    if (ang > -0.49 && ang < low) {
                        inside = true;
                        body = 0;
                        if (rho > 0.3 && rho < 1.0 && rho * Math.sin(ang + 0.49) < 0.32 && (rho / 0.17) % 1 < 0.4) body = 0.2 + lit * 1.7;
                        else if (rho > 0.38 && rho < 1.2 && rho * Math.sin(low - ang) < 0.36 && (rho / 0.17 + 0.5) % 1 < 0.4) body = 0.2 + lit * 1.7;
                    }
                }

                const de = Math.hypot(u - 0.62, w + 0.42);  // a pale eye that never goes out
                if (de < 0.075) body = 0.85;
                else if (de < 0.16 && inside) body = 0;

                if (blade(u, w, -0.3, 0.3, 2.6 + 0.35 * Math.sin(t * 3 + v.seed), 0.8, 0.3)) {
                    inside = true;
                    body = Math.max(body, Math.sin((u + w) * 26) > 0 ? 0.12 + lit : 0.05 + lit * 0.5);  // side fin, paddling
                }

                const near = (v.thin * 1.6) ** 2;
                for (let i = 0; i < v.stalk.length; i += 2) {
                    if ((u - v.stalk[i]) ** 2 + (w - v.stalk[i + 1]) ** 2 < near) { body = Math.max(body, 0.12 + lit); break; }
                }
                const out = Math.max(glow, body);
                return inside && out < 0.1 ? -1 : out;
            },
        },
    };

    function paintVisitor(S, v, kind, t) {
        const { cols, rows, charW, charH, field, sym, mouse } = S;
        const R = v.reach * v.s;
        const x0 = Math.max(0, Math.floor((v.x - R) / charW));
        const x1 = Math.min(cols - 1, Math.ceil((v.x + R) / charW));
        const y0 = Math.max(0, Math.floor((v.y - R) / charH));
        const y1 = Math.min(rows - 1, Math.ceil((v.y + R) / charH));
        const ca = Math.cos(v.tilt), sa = Math.sin(v.tilt), inv = 1 / v.s;
        const gain = 1.3 * (v.gain === undefined ? 1 : v.gain);
        for (let cy = y0; cy <= y1; cy++) {
            const py = (cy + 0.5) * charH;
            const dy = py - v.y;
            for (let cx = x0; cx <= x1; cx++) {
                const px = (cx + 0.5) * charW;
                const mx = (px - v.x) * v.dir;  // mirrored when swimming left
                let val = kind.shape((mx * ca + dy * sa) * inv, (dy * ca - mx * sa) * inv, v, t) * gain;
                if (val < 0) { S.d.hole[cy * cols + cx] = 1; S.d.holed = true; continue; }  // unlit body: blacked out later
                if (val <= 0.01) continue;
                if (val > 0.88) val = 0.88;
                const m = 1 - Math.hypot(px - mouse.x, py - mouse.y) / 150;
                if (m > 0) val *= 1 + 0.35 * m;
                const idx = cy * cols + cx;
                if (val > field[idx]) { field[idx] = val; sym[idx] = null; }
            }
        }
    }

    // ---------- jellyfish ----------
    scenes.jelly = {
        label: 'Jellyfish',
        note: 'They drift away from the cursor and glow near it. Once they have all floated out of the top, something bigger swims through, then a new group rises.',
        visitors: Object.keys(VISITORS).map((name) => ({ name, label: VISITORS[name].label })),
        setup(S) {
            const d = S.d;
            d.water = makeWater(S);

            // The jellyfish and the visitors take turns: jellyfish, they clear out, one visitor, jellyfish again.
            d.visitors = [];
            d.queue = [];     // visitors waiting for the jellyfish to clear out
            d.leaving = -1;   // when the jellyfish started clearing out, or -1
            d.hole = new Uint8Array(S.cols * S.rows);
            d.holed = false;
            d.dark = 0;       // how far the lights have gone down for the anglerfish
            d.lamp = null;    // where its lure is
            d.bag = [];
            d.summon = (name) => { if (VISITORS[name]) d.queue.push(name); };
            d.enter = (name) => {
                const kind = VISITORS[name];
                const dir = Math.random() < 0.5 ? 1 : -1;
                const v = Object.assign(
                    { name, dir, tilt: 0, boost: 1, ph: rand(0, TAU), seed: rand(0, TAU) },
                    kind.spawn(S));
                v.thin = 0.55 * S.charH / v.s;
                v.x = dir > 0 ? -v.front * v.s : S.w + v.front * v.s;  // nose just at the faded edge
                d.visitors.push(v);
            };

            // Fade toward every edge so the box has no visible border and jellies ease in and out.
            const smooth = (x) => (x >= 1 ? 1 : x <= 0 ? 0 : x * x * (3 - 2 * x));
            const fw = Math.min(70, S.w * 0.12);
            const fh = Math.min(64, S.h * 0.24);
            d.fadeX = new Float32Array(S.cols);
            d.fadeY = new Float32Array(S.rows);
            for (let c = 0; c < S.cols; c++) d.fadeX[c] = smooth(Math.min(c + 0.5, S.cols - c - 0.5) * S.charW / fw);
            for (let r = 0; r < S.rows; r++) d.fadeY[r] = smooth(Math.min(r + 0.5, S.rows - r - 0.5) * S.charH / fh);

            d.make = (x, y, small = 0.13) => {
                const s = S.h * rand(small, 0.22);  // bell radius in px
                const strands = [];
                const thin = 6 + Math.floor(Math.random() * 3);
                for (let i = 0; i < thin; i++) {
                    strands.push({
                        u0: -0.85 + 1.7 * (i / (thin - 1)) + rand(-0.05, 0.05),
                        len: rand(1.5, 2.6), ph: rand(0, TAU), thick: 1, bright: rand(0.7, 0.9), frill: false,
                    });
                }
                for (let i = 0; i < 3; i++) {
                    strands.push({
                        u0: -0.25 + 0.25 * i + rand(-0.04, 0.04),
                        len: rand(0.9, 1.5), ph: rand(0, TAU), thick: 2.2, bright: 0.95, frill: true,
                    });
                }
                return { x, y, s, vx: 0, vy: 0, phase: rand(0, TAU), rate: rand(1.5, 2.3), sway: rand(0, TAU), strands };
            };
            const n = clamp(Math.round(S.w / 260), 2, 6);
            d.jellies = [];
            for (let i = 0; i < n; i++) {
                d.jellies.push(d.make((i + rand(0.25, 0.75)) * S.w / n, rand(0.25, 1.0) * S.h));
            }
            // A fresh group rising in from under the box, for after a visitor has gone.
            // No tiny ones here: the smallest are the slowest and would hold up the next visitor.
            d.wave = () => {
                d.jellies = [];
                for (let i = 0; i < n; i++) {
                    const j = d.make((i + rand(0.25, 0.75)) * S.w / n, 0, 0.16);
                    j.y = S.h + j.s * rand(0.3, 1.0);
                    d.jellies.push(j);
                }
            };
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field, mouse } = S;

            // Taking turns. The jellyfish drift up and out of the top at their own pace, and only when the
            // last one has gone does the next visitor come in. Nothing is hurried or faded.
            const allOut = d.jellies.every((j) => j.y < -j.s * 2);  // bell gone, tentacle tips lost in the fade
            if (!d.queue.length && !d.visitors.length && allOut) {
                let pick = Object.keys(VISITORS).find((k) => VISITORS[k].rare && Math.random() < VISITORS[k].rare);
                if (!pick) {
                    if (!d.bag.length) d.bag = Object.keys(VISITORS).filter((k) => !VISITORS[k].rare).sort(() => Math.random() - 0.5);
                    pick = d.bag.pop();
                }
                d.enter(pick);
            }
            // A visitor asked for by hand (the preview buttons) does not wait: the jellyfish fade out quickly first.
            let jellyFade = 1;
            if (d.queue.length) {
                if (d.visitors.length || allOut) {
                    while (d.queue.length) d.enter(d.queue.shift());
                    d.leaving = -1;
                } else if (d.leaving < 0) {
                    d.leaving = t;
                }
            }
            if (d.leaving >= 0) {
                jellyFade = clamp(1 - (t - d.leaving) / 1.5, 0, 1);
                if (jellyFade <= 0) { d.jellies = []; d.leaving = -1; }
            }

            for (let i = d.visitors.length - 1; i >= 0; i--) {
                const v = d.visitors[i];
                const kind = VISITORS[v.name];
                kind.step(v, dt, t, S);
                const sp = v.speed * v.boost;
                v.x += v.dir * Math.cos(v.tilt) * sp * dt;
                v.y += Math.sin(v.tilt) * sp * dt;
                const R = v.reach * (v.s0 || v.s);
                if (v.x < -R || v.x > S.w + R || v.y < -R || v.y > S.h + R) {
                    d.visitors.splice(i, 1);
                    if (!d.visitors.length && !d.queue.length) d.wave();  // the jellyfish come back
                    continue;
                }
                paintVisitor(S, v, kind, t);
                if (kind.extra) kind.extra(S, v, t, dt);
            }

            for (const j of d.jellies) {
                // Each pulse of the bell pushes the jelly up; drag and a slow sink pull it back.
                j.phase += j.rate * dt;
                const thrust = Math.max(0, Math.cos(j.phase));
                j.vy += (-45 * thrust * (j.s / 40) + 2 - 1.5 * j.vy) * dt;
                let ax = (Math.sin(t * 0.2 + j.sway) * 5 - j.vx) * 0.8;
                const mdx = j.x - mouse.x;
                const mdy = (j.y - j.s * 0.3) - mouse.y;
                const dist = Math.hypot(mdx, mdy);
                if (dist < 130 && dist > 0.01) ax += (mdx / dist) * (1 - dist / 130) * 70;  // shy of the cursor
                j.vx += ax * dt;
                j.x += j.vx * dt;
                j.y += j.vy * dt;
                if (j.y < -j.s * 3) continue;  // out of the top; it waits there until the next group
                if (j.x < -j.s * 1.5) j.x = S.w + j.s * 1.5;
                else if (j.x > S.w + j.s * 1.5) j.x = -j.s * 1.5;

                const s = j.s;
                const c = 0.5 + 0.5 * Math.sin(j.phase);  // 0 relaxed, 1 contracted
                const wB = 1.08 - 0.22 * c;
                const hB = 0.78 + 0.16 * c;
                const lean = clamp(j.vx * 0.03, -0.35, 0.35);
                const thick = Math.max(0.055, 0.6 * charW / s);
                const x0 = Math.max(0, Math.floor((j.x - 1.9 * s) / charW));
                const x1 = Math.min(cols - 1, Math.ceil((j.x + 1.9 * s) / charW));
                const y0 = Math.max(0, Math.floor((j.y - 1.15 * s) / charH));
                const y1 = Math.min(rows - 1, Math.ceil((j.y + 2.8 * s) / charH));
                for (let cy = y0; cy <= y1; cy++) {
                    const py = (cy + 0.5) * charH;
                    const v = (py - j.y) / s;
                    for (let cx = x0; cx <= x1; cx++) {
                        const px = (cx + 0.5) * charW;
                        const u = (px - j.x) / s + v * lean;
                        let val = 0;
                        if (v <= 0) {
                            // bell: bright rim, see-through middle, soft halo outside
                            const dd = Math.hypot(u / wB, v / hB);
                            if (dd < 1) {
                                const ring = Math.exp(-(((dd - 0.45) / 0.14) ** 2));
                                val = 0.16 + 0.8 * dd ** 4 + 0.16 * ring;
                            } else {
                                val = 0.45 * Math.exp(-(dd - 1) * 9);
                            }
                        } else {
                            if (v < 0.16 && Math.abs(u) < wB) {
                                const scallop = 0.5 + 0.5 * Math.cos((u / wB) * Math.PI * 7);
                                val = (0.85 - v * 3) * (0.55 + 0.45 * scallop);
                            }
                            for (const k of j.strands) {
                                if (v >= k.len) continue;
                                const along = v / k.len;
                                const xk = k.u0 * wB * (1 - 0.25 * along)
                                    + (0.04 + 0.17 * along) * Math.sin(v * 3.2 - t * 1.8 + k.ph);
                                const q = (u - xk) / (thick * k.thick);
                                if (q > 3 || q < -3) continue;
                                let g = Math.exp(-q * q) * Math.pow(1 - along, 0.6) * k.bright;
                                if (k.frill) g *= 0.75 + 0.25 * Math.sin(v * 13 + k.ph);
                                if (g > val) val = g;
                            }
                        }
                        if (val <= 0.01) continue;
                        const m = 1 - Math.hypot(px - mouse.x, py - mouse.y) / 150;
                        if (m > 0) val *= 1 + 0.35 * m;  // glow near the cursor
                        val *= jellyFade;
                        const idx = cy * cols + cx;
                        if (val > field[idx]) { field[idx] = val; S.sym[idx] = null; }
                    }
                }
            }
            drawWater(S, t, d.water);

            // The unlit parts of the anglerfish are a black shape in the water.
            if (d.holed) {
                for (let i = 0; i < d.hole.length; i++) {
                    if (d.hole[i]) { if (field[i] < 0.2) field[i] = 0; d.hole[i] = 0; }
                }
                d.holed = false;
            }

            // While it is in the box the lights go down everywhere except around its lure.
            const ang = d.visitors.find((v) => v.name === 'angler' && v.lsx !== undefined);
            if (ang) d.lamp = { x: ang.lsx, y: ang.lsy, r: ang.s * (1.9 + 0.9 * ang.fl) };
            const lampOn = ang && ang.x > -ang.s * 2 && ang.x < S.w + ang.s * 2;
            d.dark += ((lampOn ? 1 : 0) - d.dark) * Math.min(1, dt * 0.8);
            const dim = d.dark > 0.01 && d.lamp ? 0.68 * d.dark : 0;

            for (let r = 0; r < rows; r++) {
                const fy = d.fadeY[r];
                for (let cx = 0; cx < cols; cx++) {
                    let f = fy * d.fadeX[cx];
                    if (dim) {
                        const lx = (cx + 0.5) * charW - d.lamp.x, ly = (r + 0.5) * charH - d.lamp.y;
                        f *= 1 - dim * (1 - Math.exp(-(lx * lx + ly * ly) / (d.lamp.r * d.lamp.r)));
                    }
                    field[r * cols + cx] *= f;
                }
            }
        },
    };

    // ---------- snowfall on a ridge ----------
    scenes.snow = {
        label: 'Snowfall on a ridge',
        note: 'Snow piles up on the peaks and a rider carves down. The cursor steers the wind.',
        setup(S) {
            const d = S.d;
            const p0 = rand(0, TAU);
            const ridge = (base, depth, count) => {
                const peaks = [];
                for (let i = 0; i < count; i++) {
                    peaks.push({ x: (i + rand(0.2, 0.8)) / count, a: rand(0.55, 1), w: rand(0.14, 0.26) });
                }
                const p1 = rand(0, TAU), p2 = rand(0, TAU);
                const out = new Float32Array(S.cols);
                for (let c = 0; c < S.cols; c++) {
                    const xn = c / S.cols;
                    let tri = 0;
                    for (const p of peaks) tri = Math.max(tri, p.a * Math.max(0, 1 - Math.abs(xn - p.x) / p.w));
                    const rough = 0.025 * Math.sin(xn * 40 + p1) + 0.015 * Math.sin(xn * 95 + p2);
                    out[c] = S.h * (base - depth * tri - rough);
                }
                return out;
            };
            d.far = ridge(0.62, 0.36, 4);
            d.near = ridge(0.84, 0.56, 3);
            d.depth = new Float32Array(S.cols);  // fresh snow per column, px
            d.jag = new Float32Array(S.cols);    // ragged lower edge of the snow cap
            for (let c = 0; c < S.cols; c++) d.jag[c] = 0.5 + 0.5 * Math.sin(c * 0.55 + p0) * Math.sin(c * 0.21);
            d.grain = new Float32Array(S.cols * S.rows);
            for (let i = 0; i < d.grain.length; i++) d.grain[i] = rand(0, 0.06);
            d.flakes = [];
            const n = Math.round(S.cols * S.rows / 55);
            for (let i = 0; i < n; i++) {
                d.flakes.push({ x: rand(0, S.w), y: rand(0, S.h), z: rand(0.35, 1), ph: rand(0, TAU) });
            }
            d.rider = { on: false, wait: 0.5, x: 0, y: 0, phase: 0, y0: 0 };
            d.trail = [];
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field } = S;
            const wind = S.mouse.inside ? (S.mouse.x / S.w - 0.5) * 70 : Math.sin(t * 0.1) * 14;
            const surface = (c) => d.near[clamp(c, 0, cols - 1)] - d.depth[clamp(c, 0, cols - 1)];

            for (let c = 0; c < cols; c++) {
                d.depth[c] *= 1 - 0.008 * dt;  // slow melt so it never saturates
                const top = surface(c);
                const nearRow = Math.floor(top / charH);
                // far ridge, only where the near one does not cover it
                const farRow = Math.floor(d.far[c] / charH);
                for (let r = Math.max(0, farRow); r < Math.min(rows, nearRow); r++) {
                    field[r * cols + c] = r === farRow ? 0.27 : 0.1;
                }
                // near ridge: lit from the left, snow on top
                const slope = d.near[Math.min(cols - 1, c + 8)] - d.near[Math.max(0, c - 8)];
                const rock = slope < 0 ? 0.25 : 0.13;
                const cap = Math.max(0, S.h * 0.62 - d.near[c]) * (0.3 + 0.35 * d.jag[c]) + d.depth[c];
                for (let r = Math.max(0, nearRow); r < rows; r++) {
                    const idx = r * cols + c;
                    const below = (r + 0.5) * charH - top;
                    let v = rock + d.grain[idx];
                    if (r === nearRow) v = 0.92;
                    else if (below < cap) v = 0.56 + d.grain[idx] * 3;
                    field[idx] = v;
                }
            }

            for (const f of d.flakes) {
                f.y += (14 + 22 * f.z) * dt;
                f.x += (wind * f.z + Math.sin(t * 1.5 + f.ph) * 6) * dt;
                if (f.x < 0) f.x += S.w; else if (f.x >= S.w) f.x -= S.w;
                const c = Math.floor(f.x / charW);
                if (f.y >= surface(c) || f.y >= S.h) {
                    if (f.z > 0.75 && d.depth[c] < 11) d.depth[c] += 0.6;
                    f.y = rand(-20, 0);
                    f.x = rand(0, S.w);
                    continue;
                }
                S.dot(f.x, f.y, 0.22 + 0.6 * f.z, f.z > 0.8 ? '*' : f.z > 0.58 ? '·' : '.');
            }

            // rider: S-turns down the face of the near ridge, leaving a track
            const r = d.rider;
            if (!r.on) {
                r.wait -= dt;
                if (r.wait <= 0) {
                    const tops = [];
                    for (let c = 6; c < cols - 6; c++) {
                        let isTop = d.near[c] < S.h * 0.55;
                        for (let k = -6; k <= 6 && isTop; k++) if (d.near[c + k] < d.near[c]) isTop = false;
                        if (isTop) tops.push(c);
                    }
                    if (tops.length) {
                        const c = tops[Math.floor(Math.random() * tops.length)];
                        Object.assign(r, { on: true, x: (c + 0.5) * charW, y: d.near[c] + charH, y0: d.near[c], phase: rand(0, TAU) });
                    } else {
                        r.wait = 3;
                    }
                }
            } else {
                const fall = r.y - r.y0;
                r.y += (20 + fall * 0.12) * dt;
                r.phase += dt * 2.4;
                // stay on the face: find how wide the mountain is at this height
                const c0 = Math.floor(r.x / charW);
                let L = c0, R = c0;
                while (L > 0 && c0 - L < 16 && d.near[L - 1] < r.y - 4) L--;
                while (R < cols - 1 && R - c0 < 16 && d.near[R + 1] < r.y - 4) R++;
                const mid = (L + R + 1) * 0.5 * charW;
                const half = (R - L) * 0.5 * charW;
                const target = mid + Math.sin(r.phase) * Math.min(half * 0.6, 22);
                r.x += (target - r.x) * Math.min(1, dt * 3.5);
                const lastPt = d.trail[d.trail.length - 1];
                if (!lastPt || Math.hypot(lastPt.x - r.x, lastPt.y - r.y) > 2.5) d.trail.push({ x: r.x, y: r.y, t });
                if (r.y > S.h - 3) { r.on = false; r.wait = rand(2, 5); }
            }
            while (d.trail.length && t - d.trail[0].t > 8) d.trail.shift();
            for (const p of d.trail) S.dot(p.x, p.y, 0.95 * (1 - (t - p.t) / 8), null);
            if (r.on) S.dot(r.x, r.y, 1, '@');
        },
    };

    // ---------- spinning globe ----------
    const LAND_W = 144, LAND_H = 72;
    const LAND = (() => {
        const rowsHex = `
            000000000000000000000000000000000000 000000000000000000000000000000000000 000000000000000000000000000000000000
            000000000ff9ffffe0000000000000000000 000000133fcfffff000700000000c0000000 00000129900fffff00000000e001f8000000
            000003c034003fff00000006007ff8008000 8040007c6fe01ffe000000061dfffff7f800 07ffffd43b381ff80001fe05ebffffffffff
            f3fffffffc3e1fc04007fd3fffffffffffff 00fffffff51c1f00800f7ffffffffffffffe 03ffffffc0600e00003e7ffffffffffffef8
            01e07fffe07a0000003e7fffffffffff8080 00801ffff87e00000214fffffffffffe0380 00000ffffeff80000d1fffffffffffff0300
            000007ffffffc00003ffffffffffffff0000 000003fffff4e00003ffffffffffffff0000 000003fffffc000001fff5f7fffffffe0000
            000003fffff0000001ebe0effffffffc4000 000003ffffe000000f86f6f3fffffff08000 000001ffffc000000f029ff3fffffe208000
            000001ffffc0000000f007ffffffff130000 0000007fff80000007f003ffffffff040000 0000005ffe0000000ffeebffffffff800000
            0000003fc10000000fffffefffffff800000 0000000f810000003ffffdf3ffffff000000 00000007800000003ffffdfe1ffffe800000
            00000003880000007ffffeff0fe7e0000000 00000003d81800003ffffefe07c3d0000000 00000000780000007fffff780781e0800000
            000000000e0000007fffffe00301f0c00000 00000000002800003fffff90030160000000 00000000017f00001ffffff0000100200000
            00000000007f80000fbffff0008080000000 00000000007ff000000fffe0000186000000 0000000000fff000000fffc00000ce000000
            0000000000fffc00000fff800000ce8c0000 0000000000ffff80000fff0000004083c000 0000000000ffffc00007ff0000002001e000
            0000000000ffffc00007ff00000001a08000 00000000007fff800007ff00000000000000 00000000007fff000007ff100000000c0000
            00000000001fff000007ff300000007e4000 00000000000fff000007fc300000007fe000 00000000000fff000007fc60000003fff000
            00000000000ffc000003fc60000007fff000 00000000000ff8000003f800000007fff800 00000000001ff0000001f800000003fff800
            00000000001ff0000001f000000003fff800 00000000001fe0000001c000000003c3f800 00000000001f80000000000000000000f000
            00000000001f000000000000000000002002 00000000003c000000000000000000002004 00000000001c000000000000000000000008
            000000000038000000000000000000000010 000000000038000000000000000000000000 000000000030800000000000000000000000
            000000000018000000000000000000000000 000000000000000000000000000000000000 000000000000000000000000000000000000
            000000000000000000000000000000000000 000000000000800000000000000000000000 000000000002000000000006000044000000
            00000000000400000000047ff1fffffff800 00000000003e000005ffffffe7fffffffff0 00000101ffbf00007fffffffffffffffffe0
            0003fffffff00003ffffffffffffffffff80 013fffffff800e3fffffffffffffffffffe0 003ffffffff8007fffffffffffffffffff00
            001ffffffffffffffffffffffffffffffff0 ffffffffffffffffffffffffffffffffffff ffffffffffffffffffffffffffffffffffff
        `.trim().split(/\s+/);
        const out = new Uint8Array(LAND_W * LAND_H);
        rowsHex.forEach((hex, r) => {
            for (let i = 0; i < hex.length; i++) {
                const nib = parseInt(hex[i], 16);
                for (let b = 0; b < 4; b++) out[r * LAND_W + i * 4 + b] = (nib >> (3 - b)) & 1;
            }
        });
        return out;
    })();

    function travelPins() {
        const out = [];
        const walk = (n) => {
            if (!n) return;
            if (Array.isArray(n)) { n.forEach(walk); return; }
            if (n.coordinates) out.push({ lon: n.coordinates[0], lat: n.coordinates[1], big: !!n.familiar });
            else if (n.center && !n.places) out.push({ lon: n.center[0], lat: n.center[1], big: false });
            if (n.places) walk(n.places);
        };
        walk(window.travelPlaces);  // from places-data.js, when the page loads it
        return out;
    }

    scenes.globe = {
        label: 'Spinning globe',
        note: 'Visited places are lit. Cursor left or right changes the spin.',
        setup(S) {
            const d = S.d;
            d.rot = 74 * Math.PI / 180;  // start facing New York
            d.pins = travelPins();
            d.stars = [];
            const n = Math.round(S.cols * S.rows / 90);
            for (let i = 0; i < n; i++) d.stars.push({ x: rand(0, S.w), y: rand(0, S.h), ph: rand(0, TAU), b: rand(0.12, 0.4) });
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field } = S;
            const R = Math.min(S.h * 0.45, S.w * 0.32);
            const cx = S.w / 2, cy = S.h / 2;
            d.rot += (0.2 + (S.mouse.inside ? (S.mouse.x / S.w - 0.5) * 1.4 : 0)) * dt;
            const tilt = 0.38;
            const ct = Math.cos(tilt), st = Math.sin(tilt);
            const Lx = -0.5, Ly = 0.38, Lz = 0.78;

            for (const s of d.stars) {
                if (Math.hypot(s.x - cx, s.y - cy) < R * 1.12) continue;
                S.dot(s.x, s.y, s.b * (0.7 + 0.3 * Math.sin(t * 1.3 + s.ph)), null);
            }

            const x0 = Math.max(0, Math.floor((cx - R * 1.25) / charW));
            const x1 = Math.min(cols - 1, Math.ceil((cx + R * 1.25) / charW));
            const y0 = Math.max(0, Math.floor((cy - R * 1.25) / charH));
            const y1 = Math.min(rows - 1, Math.ceil((cy + R * 1.25) / charH));
            for (let gy = y0; gy <= y1; gy++) {
                const y = -(((gy + 0.5) * charH - cy) / R);  // up is positive
                for (let gx = x0; gx <= x1; gx++) {
                    const x = ((gx + 0.5) * charW - cx) / R;
                    const r2 = x * x + y * y;
                    const idx = gy * cols + gx;
                    if (r2 > 1) {
                        field[idx] = Math.max(field[idx], 0.24 * Math.exp(-(Math.sqrt(r2) - 1) * 14));
                        continue;
                    }
                    const z = Math.sqrt(1 - r2);
                    // undo the tilt, then the spin, to find latitude and longitude
                    const yy = y * ct + z * st;
                    const zz = -y * st + z * ct;
                    const lat = Math.asin(clamp(yy, -1, 1));
                    let lon = Math.atan2(x, zz) - d.rot;
                    lon = ((lon + Math.PI) % TAU + TAU) % TAU;  // 0..TAU, 0 at 180 W
                    const mc = Math.min(LAND_W - 1, Math.floor(lon / TAU * LAND_W));
                    const mr = clamp(Math.floor((Math.PI / 2 - lat) / Math.PI * LAND_H), 0, LAND_H - 1);
                    const light = 0.3 + 0.7 * Math.max(0, x * Lx + y * Ly + z * Lz);
                    let v = LAND[mr * LAND_W + mc] ? 0.8 * light : 0.25 * light;
                    v += 0.14 * (1 - z) ** 3;
                    field[idx] = v;
                    S.sym[idx] = null;
                }
            }

            d.pins.forEach((p, i) => {
                const la = p.lat * Math.PI / 180;
                const lo = p.lon * Math.PI / 180 + d.rot;
                const gx = Math.cos(la) * Math.sin(lo);
                const gy = Math.sin(la);
                const gz = Math.cos(la) * Math.cos(lo);
                const vy = gy * ct - gz * st;
                const vz = gy * st + gz * ct;
                if (vz < 0.08) return;
                S.dot(cx + gx * R, cy - vy * R, 0.86 + 0.14 * Math.sin(t * 3 + i), p.big ? '@' : '*');
            });
        },
    };

    // ---------- starling murmuration ----------
    scenes.flock = {
        label: 'Starling murmuration',
        note: 'The flock swirls and splits around the cursor.',
        setup(S) {
            const d = S.d;
            d.n = clamp(Math.round(S.w * S.h / 900), 70, 260);
            d.x = new Float32Array(d.n); d.y = new Float32Array(d.n);
            d.vx = new Float32Array(d.n); d.vy = new Float32Array(d.n);
            for (let i = 0; i < d.n; i++) {
                d.x[i] = S.w / 2 + rand(-60, 60);
                d.y[i] = S.h / 2 + rand(-40, 40);
                const a = rand(-0.5, 0.5);
                d.vx[i] = Math.cos(a) * 60;
                d.vy[i] = Math.sin(a) * 60;
            }
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field, mouse } = S;
            const n = d.n;
            // a roost point wanders the box and keeps the flock turning
            const ax = S.w / 2 + Math.cos(t * 0.23) * S.w * 0.32;
            const ay = S.h / 2 + Math.sin(t * 0.37) * S.h * 0.17;
            for (let i = 0; i < n; i++) {
                let sx = 0, sy = 0, avx = 0, avy = 0, cxs = 0, cys = 0, k = 0;
                const xi = d.x[i], yi = d.y[i];
                for (let j = 0; j < n; j++) {
                    if (j === i) continue;
                    const dx = d.x[j] - xi, dy = d.y[j] - yi;
                    const q = dx * dx + dy * dy;
                    if (q > 1600) continue;  // 40px
                    k++;
                    avx += d.vx[j]; avy += d.vy[j];
                    cxs += dx; cys += dy;
                    if (q < 144 && q > 0.0001) { sx -= dx / q; sy -= dy / q; }
                }
                let fx = sx * 480, fy = sy * 480;
                if (k) {
                    fx += (avx / k - d.vx[i]) * 2.6 + (cxs / k) * 0.22;
                    fy += (avy / k - d.vy[i]) * 2.6 + (cys / k) * 0.22;
                }
                const rdx = ax - xi, rdy = ay - yi;
                const rd = Math.hypot(rdx, rdy) + 0.001;
                const pull = 30 + Math.min(70, rd * 0.35);
                fx += (rdx / rd) * pull;
                fy += (rdy / rd) * pull;
                if (mouse.inside) {
                    const mdx = xi - mouse.x, mdy = yi - mouse.y;
                    const md = Math.hypot(mdx, mdy) + 0.001;
                    if (md < 95) { fx += (mdx / md) * (1 - md / 95) * 420; fy += (mdy / md) * (1 - md / 95) * 420; }
                }
                // soft walls that push harder the closer a bird gets to an edge
                if (xi < 40) fx += (40 - xi) * 14; else if (xi > S.w - 40) fx -= (xi - S.w + 40) * 14;
                if (yi < 34) fy += (34 - yi) * 16; else if (yi > S.h - 34) fy -= (yi - S.h + 34) * 16;
                let vx = d.vx[i] + fx * dt, vy = d.vy[i] + fy * dt;
                const sp = Math.hypot(vx, vy) + 0.001;
                const lim = clamp(sp, 52, 90);
                d.vx[i] = vx = vx / sp * lim;
                d.vy[i] = vy = vy / sp * lim;
            }
            for (let i = 0; i < n; i++) {
                d.x[i] = clamp(d.x[i] + d.vx[i] * dt, 0, S.w - 1);
                d.y[i] = clamp(d.y[i] + d.vy[i] * dt, 0, S.h - 1);
                const c = Math.floor(d.x[i] / charW), r = Math.floor(d.y[i] / charH);
                const idx = r * cols + c;
                field[idx] += 0.4;
                if (c > 0) field[idx - 1] += 0.09;
                if (c < cols - 1) field[idx + 1] += 0.09;
                if (r > 0) field[idx - cols] += 0.05;
                if (r < rows - 1) field[idx + cols] += 0.05;
            }
        },
    };

    // ---------- rain on a window ----------
    scenes.rain = {
        label: 'Rain on a window',
        note: 'Drops run down and merge over a blurred skyline. The cursor wipes the glass.',
        setup(S) {
            const d = S.d;
            const n = S.cols * S.rows;
            d.city = new Float32Array(n);
            d.light = new Uint8Array(n);
            let c = 0;
            while (c < S.cols) {
                const bw = 5 + Math.floor(Math.random() * 9);
                const top = Math.floor(S.rows * rand(0.22, 0.74));
                for (let x = c; x < Math.min(S.cols, c + bw - 1); x++) {
                    for (let y = top; y < S.rows; y++) {
                        const idx = y * S.cols + x;
                        d.city[idx] = 0.09;
                        if ((x - c) % 2 === 1 && (y - top) % 2 === 1 && Math.random() < 0.22) d.light[idx] = 1;
                    }
                }
                c += bw;
            }
            d.mist = new Float32Array(n);
            for (let i = 0; i < n; i++) if (Math.random() < 0.07) d.mist[i] = rand(0.14, 0.34);
            d.trail = new Float32Array(n);
            d.drops = [];
            d.spawn = 0;
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field, sym, mouse } = S;
            const n = cols * rows;

            // new mist settles on the glass, new drops form near the top
            for (let k = 0; k < 3; k++) {
                const i = Math.floor(Math.random() * n);
                if (d.mist[i] === 0 && Math.random() < 0.5) d.mist[i] = rand(0.14, 0.34);
            }
            d.spawn += dt * S.w / 190;
            while (d.spawn >= 1) {
                d.spawn -= 1;
                d.drops.push({ c: Math.floor(rand(0, cols)), y: rand(0, S.h * 0.35), m: rand(1, 2.2), ph: rand(0, TAU) });
            }

            const decay = Math.exp(-dt / 1.3);
            for (let i = 0; i < n; i++) d.trail[i] *= decay;

            if (mouse.inside) {
                const mc = Math.floor(mouse.x / charW), mr = Math.floor(mouse.y / charH);
                for (let r = Math.max(0, mr - 4); r <= Math.min(rows - 1, mr + 4); r++) {
                    for (let c = Math.max(0, mc - 7); c <= Math.min(cols - 1, mc + 7); c++) {
                        if (Math.hypot((c - mc) * charW, (r - mr) * charH) < 28) { d.mist[r * cols + c] = 0; d.trail[r * cols + c] = 0; }
                    }
                }
                d.drops = d.drops.filter(p => Math.hypot((p.c + 0.5) * charW - mouse.x, p.y - mouse.y) > 28);
            }

            for (let i = 0; i < n; i++) {
                let v = d.city[i];
                if (d.light[i]) { v = 0.2 + 0.05 * Math.sin(t * 0.8 + i); sym[i] = 'o'; }
                if (d.mist[i] > v) { v = d.mist[i]; sym[i] = null; }
                const tr = d.trail[i];
                if (tr > v && tr > 0.08) { v = tr; sym[i] = tr > 0.34 ? '|' : ':'; }
                field[i] = v;
            }

            for (const p of d.drops) {
                const stick = 0.55 + 0.45 * Math.sin(t * 2.6 + p.ph) ** 2;  // stick, then slip
                p.y += (10 + 24 * p.m) * stick * dt;
                if (Math.random() < dt * 0.7) p.c = clamp(p.c + (Math.random() < 0.5 ? -1 : 1), 0, cols - 1);
                const r = Math.floor(p.y / charH);
                if (r >= 0 && r < rows) {
                    const idx = r * cols + p.c;
                    if (d.mist[idx] > 0) { p.m = Math.min(4, p.m + d.mist[idx]); d.mist[idx] = 0; }
                    d.trail[idx] = 0.72;
                    field[idx] = 0.97;
                    sym[idx] = p.m > 2.6 ? 'O' : 'o';
                }
            }
            d.drops = d.drops.filter(p => p.y < S.h);
        },
    };

    // ---------- koi pond ----------
    const KOI_PROFILE = [2.6, 3.4, 3.8, 3.7, 3.3, 2.8, 2.2, 1.7, 1.3, 1.0];
    scenes.koi = {
        label: 'Koi pond',
        note: 'The fish follow the cursor and leave ripples.',
        setup(S) {
            const d = S.d;
            d.water = makeWater(S);
            d.fish = [];
            const n = clamp(Math.round(S.w / 210), 2, 4);
            for (let i = 0; i < n; i++) {
                const sc = rand(1.5, 2.3);
                const x = rand(0.15, 0.85) * S.w, y = rand(0.25, 0.75) * S.h;
                const f = {
                    x, y, a: rand(0, TAU), sc, ph: rand(0, TAU), tx: x, ty: y, next: 0, orbit: rand(0, TAU),
                    segs: KOI_PROFILE.map(() => ({ x, y })),
                    spots: KOI_PROFILE.map(() => (Math.random() < 0.45 ? 0.5 : 0.95)),
                };
                f.spots[0] = 0.95;
                d.fish.push(f);
            }
            d.pads = [];
            for (let i = 0; i < 3; i++) {
                d.pads.push({ x: rand(0.08, 0.92) * S.w, y: rand(0.15, 0.85) * S.h, r: rand(13, 21), notch: rand(0, TAU) });
            }
            d.ripples = [];
            d.lastRipple = -9;
            d.lastMouse = { x: -9999, y: -9999 };
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, rows, charW, charH, field, mouse } = S;
            const chasing = mouse.inside && t - mouse.at < 4;

            if (chasing && t - d.lastRipple > 0.55
                && Math.hypot(mouse.x - d.lastMouse.x, mouse.y - d.lastMouse.y) > 12) {
                d.ripples.push({ x: mouse.x, y: mouse.y, age: 0 });
                d.lastRipple = t;
                d.lastMouse = { x: mouse.x, y: mouse.y };
            }
            if (Math.random() < dt * 0.35) {
                const f = d.fish[Math.floor(Math.random() * d.fish.length)];
                d.ripples.push({ x: f.x, y: f.y, age: 0 });  // a fish breaks the surface
            }

            for (const p of d.pads) {
                const x0 = Math.max(0, Math.floor((p.x - p.r) / charW)), x1 = Math.min(cols - 1, Math.ceil((p.x + p.r) / charW));
                const y0 = Math.max(0, Math.floor((p.y - p.r) / charH)), y1 = Math.min(rows - 1, Math.ceil((p.y + p.r) / charH));
                for (let cy = y0; cy <= y1; cy++) {
                    for (let cx = x0; cx <= x1; cx++) {
                        const dx = (cx + 0.5) * charW - p.x, dy = (cy + 0.5) * charH - p.y;
                        const q = Math.hypot(dx, dy) / p.r;
                        if (q > 1) continue;
                        let ang = Math.atan2(dy, dx) - p.notch;
                        ang = Math.abs(((ang + Math.PI) % TAU + TAU) % TAU - Math.PI);
                        if (ang < 0.3 && q > 0.15) continue;  // the notch
                        field[cy * cols + cx] = q > 0.8 ? 0.44 : 0.27;
                    }
                }
            }

            d.fish.forEach((f, i) => {
                if (chasing) {
                    f.orbit += dt * 0.6;
                    f.tx = mouse.x + Math.cos(f.orbit + i * 2.1) * 26;
                    f.ty = mouse.y + Math.sin(f.orbit + i * 2.1) * 16;
                } else if (t > f.next || Math.hypot(f.tx - f.x, f.ty - f.y) < 14) {
                    f.tx = rand(0.08, 0.92) * S.w;
                    f.ty = rand(0.15, 0.85) * S.h;
                    f.next = t + rand(4, 9);
                }
                const dist = Math.hypot(f.tx - f.x, f.ty - f.y);
                let diff = Math.atan2(f.ty - f.y, f.tx - f.x) - f.a;
                diff = ((diff + Math.PI) % TAU + TAU) % TAU - Math.PI;
                f.a += clamp(diff, -1, 1) * 2.1 * dt;
                const speed = 20 + Math.min(34, dist * 0.22);
                const dir = f.a + Math.sin(t * 5.5 + f.ph) * 0.3;  // the swimming wiggle
                f.x += Math.cos(dir) * speed * dt;
                f.y += Math.sin(dir) * speed * dt;
                f.segs[0].x = f.x; f.segs[0].y = f.y;
                const gap = 3.6 * f.sc;
                for (let k = 1; k < f.segs.length; k++) {
                    const a = f.segs[k - 1], b = f.segs[k];
                    let dx = b.x - a.x, dy = b.y - a.y;
                    const len = Math.hypot(dx, dy) || 1;
                    b.x = a.x + dx / len * gap;
                    b.y = a.y + dy / len * gap;
                }
                for (let k = f.segs.length - 1; k >= 0; k--) {
                    S.blob(f.segs[k].x, f.segs[k].y, KOI_PROFILE[k] * f.sc * 1.1, f.spots[k]);
                }
                // side fins and a wagging tail fin
                const s2 = f.segs[2], s3 = f.segs[3];
                const bx = s2.x - s3.x, by = s2.y - s3.y, bl = Math.hypot(bx, by) || 1;
                const nxp = -by / bl, nyp = bx / bl;
                const reach = KOI_PROFILE[2] * f.sc + 2.5;
                S.blob(s2.x + nxp * reach, s2.y + nyp * reach, 2.2 * f.sc * 0.7, 0.42);
                S.blob(s2.x - nxp * reach, s2.y - nyp * reach, 2.2 * f.sc * 0.7, 0.42);
                const e1 = f.segs[f.segs.length - 1], e0 = f.segs[f.segs.length - 2];
                const ta = Math.atan2(e1.y - e0.y, e1.x - e0.x) + Math.sin(t * 5.5 + f.ph + 1.5) * 0.5;
                for (const off of [-0.45, 0.45]) {
                    S.blob(e1.x + Math.cos(ta + off) * 4.5 * f.sc, e1.y + Math.sin(ta + off) * 4.5 * f.sc, 1.9 * f.sc, 0.5);
                }
            });

            d.ripples = d.ripples.filter(r => (r.age += dt) < 3.2);
            for (const r of d.ripples) {
                const rad = 6 + r.age * 26;
                const amp = 0.34 * (1 - r.age / 3.2);
                const x0 = Math.max(0, Math.floor((r.x - rad - 8) / charW)), x1 = Math.min(cols - 1, Math.ceil((r.x + rad + 8) / charW));
                const y0 = Math.max(0, Math.floor((r.y - rad - 8) / charH)), y1 = Math.min(rows - 1, Math.ceil((r.y + rad + 8) / charH));
                for (let cy = y0; cy <= y1; cy++) {
                    for (let cx = x0; cx <= x1; cx++) {
                        const q = (Math.hypot((cx + 0.5) * charW - r.x, (cy + 0.5) * charH - r.y) - rad) / 3.5;
                        if (q > 2.5 || q < -2.5) continue;
                        field[cy * cols + cx] += amp * Math.exp(-q * q);
                    }
                }
            }
            drawWater(S, t, d.water);
        },
    };

    // ---------- tennis rally ----------
    scenes.tennis = {
        label: 'Tennis rally',
        note: 'A rally that never ends. Bounce marks fade on the court.',
        setup(S) {
            const d = S.d;
            d.gy = S.h - 3 * S.charH;            // court surface, px
            d.g = S.h * 1.0;                     // gravity, px/s^2
            d.netH = Math.max(3 * S.charH, S.h * 0.1);
            d.players = [
                { x: S.w * 0.12, home: S.w * 0.12, tx: S.w * 0.12, side: -1, swing: -9 },
                { x: S.w * 0.88, home: S.w * 0.88, tx: S.w * 0.88, side: 1, swing: -9 },
            ];
            d.marks = [];
            d.trail = [];
            d.ball = { x: S.w * 0.14, y: d.gy - S.h * 0.25, vx: 0, vy: 0 };
            d.phase = 'fly';
            d.hitAt = 0;
            d.receiver = 1;
            d.hit = (from) => {
                const b = d.ball;
                const dir = from === 0 ? 1 : -1;
                for (let tries = 0, T = rand(1.35, 2.2); tries < 8; tries++, T += 0.25) {
                    const land = S.w / 2 + dir * S.w * rand(0.1, 0.24);
                    b.vx = (land - b.x) / T;
                    b.vy = (d.gy - b.y - 0.5 * d.g * T * T) / T;
                    const tn = (S.w / 2 - b.x) / b.vx;
                    const yn = b.y + b.vy * tn + 0.5 * d.g * tn * tn;
                    if (yn < d.gy - d.netH - 8) break;
                }
                d.players[from].swing = S.t;
                d.players[from].tx = d.players[from].home;
                d.receiver = 1 - from;
                d.phase = 'fly';
            };
            d.hit(0);
        },
        frame(S, dt, t) {
            const d = S.d;
            const { cols, charW, charH } = S;
            const b = d.ball;

            b.vy += d.g * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (d.phase === 'fly' && b.y >= d.gy) {
                b.y = d.gy;
                b.vy = -Math.abs(b.vy) * 0.72;
                b.vx *= 0.78;
                d.marks.push({ x: b.x, t });
                let tau = 0.62 * (2 * Math.abs(b.vy) / d.g);  // just past the top of the bounce
                const edge = b.vx > 0 ? S.w * 0.96 : S.w * 0.04;
                tau = Math.min(tau, Math.abs((edge - b.x) / b.vx));
                d.hitAt = t + tau;
                d.players[d.receiver].tx = b.x + b.vx * tau;
                d.phase = 'rise';
            } else if (d.phase === 'rise' && t >= d.hitAt) {
                d.hit(d.receiver);
            }
            d.trail.push({ x: b.x, y: b.y, t });
            while (d.trail.length && t - d.trail[0].t > 0.8) d.trail.shift();
            while (d.marks.length && t - d.marks[0].t > 7) d.marks.shift();

            // court, net
            const gr = Math.floor(d.gy / charH) + 1;
            for (let c = 0; c < cols; c++) {
                const xn = c / cols;
                if (xn > 0.08 && xn < 0.92) S.put(c, gr, 0.34, '_'); else S.put(c, gr, 0.14, '.');
            }
            const nc = Math.floor(S.w / 2 / charW);
            const netTop = Math.floor((d.gy - d.netH) / charH) + 1;
            for (let r = netTop; r <= gr; r++) S.put(nc, r, 0.5, r === netTop ? '+' : '|');

            for (const m of d.marks) {
                const age = t - m.t;
                S.put(Math.floor(m.x / charW), gr, 0.9 * (1 - age / 7), age < 0.35 ? '*' : '·');
            }
            for (const p of d.trail) S.dot(p.x, p.y - charH * 0.5, 0.55 * (1 - (t - p.t) / 0.8), '·');
            S.dot(b.x, b.y - charH * 0.5, 1, 'o');

            // players: four rows of stick figure, legs move while running
            d.players.forEach((p) => {
                const running = Math.abs(p.tx - p.x) > 3;
                p.x += (p.tx - p.x) * Math.min(1, dt * 6);
                const c = Math.floor(p.x / charW);
                const stride = running && Math.floor(t * 9) % 2 === 0;
                const v = 0.78;
                S.put(c, gr - 4, v, 'o');
                S.put(c - 1, gr - 3, v, '/'); S.put(c, gr - 3, v, '|'); S.put(c + 1, gr - 3, v, '\\');
                S.put(c, gr - 2, v, '|');
                if (stride) { S.put(c - 1, gr - 1, v, '<'); S.put(c + 1, gr - 1, v, '>'); }
                else { S.put(c - 1, gr - 1, v, '/'); S.put(c + 1, gr - 1, v, '\\'); }
                const toward = -p.side;  // the side the net is on
                const swung = t - p.swing;
                if (swung < 0.22) {
                    S.put(c + toward * 2, gr - 5, 0.95, toward > 0 ? '/' : '\\');
                    S.put(c + toward * 3, gr - 6, 0.95, 'O');
                } else {
                    S.put(c + toward * 2, gr - 3, v, '-');
                    S.put(c + toward * 3, gr - 3, v, 'O');
                }
            });
        },
    };

    return { run, scenes };
})();

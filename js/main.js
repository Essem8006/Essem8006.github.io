import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

// Add ?debug to the URL (e.g. index.html?debug) to show the animation panel.
// Visitors never see it.
var DEBUG = new URLSearchParams(window.location.search).has("debug");

/* * * * * * * */
/* Page depth */
/* * * * * * */

var MAX_DEPTH = 30;
var depthElement = document.getElementById("depth");
var markerElement = document.getElementById("marker");
var marks = Array.prototype.slice.call(document.querySelectorAll(".track a"));
var markFractions = [];
function scrollMax() {
    return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}
function progress() {
    return Math.min(1, Math.max(0, window.scrollY / scrollMax()));
}
function layoutGauge() {
    var max = scrollMax();
    markFractions = marks.map(function (m) {
        var sec = document.getElementById(m.dataset.target);
        var top = sec.getBoundingClientRect().top + window.scrollY - 80;
        var f = Math.min(1, Math.max(0, top / max));
        if (m.dataset.target === "surface") f = 0;
        m.style.top = (f * 100) + "%";
        m.querySelector(".d").textContent = Math.round(f * MAX_DEPTH) + " m";
        return f;
    });
    updateGauge();
}
function updateGauge() {
    var p = progress();
    depthElement.textContent = (p * MAX_DEPTH).toFixed(1);
    markerElement.style.top = (p * 100) + "%";
    var active = 0;
    markFractions.forEach(function (f, i) { if (p >= f - 0.02) active = i; });
    marks.forEach(function (m, i) {
        if (i === active) m.setAttribute("aria-current", "true");
        else m.removeAttribute("aria-current");
    });
}
window.addEventListener("scroll", updateGauge, { passive: true });
window.addEventListener("resize", layoutGauge);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutGauge);
window.addEventListener("load", layoutGauge);
layoutGauge();

document.getElementById("toTop").addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: "smooth" });
});

/* * * * * * */
/* Three js */
/* * * * * */

(async function () {
    "use strict";

    var rand = function (a, b) { return a + Math.random() * (b - a); };
    var TAU = Math.PI * 2;
    var FLOOR_Y = -52;

    var canvas = document.getElementById("aquarium");
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

    var scene = new THREE.Scene();
    scene.background = new THREE.Color();
    scene.fog = new THREE.FogExp2(0x000000, 0.026);

    var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
    camera.position.set(0, 0, 14);

    // light
    var hemisphere = new THREE.HemisphereLight(0xffffff, 0x335566, 0.9);
    scene.add(hemisphere);
    var sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(6, 30, 12);
    scene.add(sun);
    var fill = new THREE.DirectionalLight(0xffffff, 0.25);
    fill.position.set(-5, -4, 10);
    scene.add(fill);

    // canvas textures
    function bubbleTexture() {
        var c = document.createElement("canvas");
        c.width = c.height = 64;
        var x = c.getContext("2d");
        var g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
        g.addColorStop(0, "rgba(255,255,255,0.06)");
        g.addColorStop(0.65, "rgba(255,255,255,0.22)");
        g.addColorStop(0.9, "rgba(255,255,255,0.95)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g;
        x.beginPath(); x.arc(32, 32, 30, 0, TAU); x.fill();
        x.fillStyle = "rgba(255,255,255,0.95)";
        x.beginPath(); x.arc(23, 22, 5, 0, TAU); x.fill();
        return new THREE.CanvasTexture(c);
    }
    function rayTexture() {
        var c = document.createElement("canvas");
        c.width = 64; c.height = 256;
        var x = c.getContext("2d");
        var h = x.createLinearGradient(0, 0, 64, 0);
        h.addColorStop(0, "rgba(255,255,255,0)");
        h.addColorStop(0.5, "rgba(255,255,255,1)");
        h.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = h; x.fillRect(0, 0, 64, 256);
        x.globalCompositeOperation = "destination-in";
        var v = x.createLinearGradient(0, 0, 0, 256);
        v.addColorStop(0, "rgba(0,0,0,1)");
        v.addColorStop(1, "rgba(0,0,0,0)");
        x.fillStyle = v; x.fillRect(0, 0, 64, 256);
        return new THREE.CanvasTexture(c);
    }
    function surfaceTexture() {
        var s = 256, c = document.createElement("canvas");
        c.width = c.height = s;
        var x = c.getContext("2d");
        for (var i = 0; i < 70; i++) {
            var px = Math.random() * s, py = Math.random() * s, r = rand(8, 30);
            for (var ox = -s; ox <= s; ox += s) {
                for (var oy = -s; oy <= s; oy += s) {
                    var g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
                    g.addColorStop(0, "rgba(255,255,255,0.6)");
                    g.addColorStop(1, "rgba(255,255,255,0)");
                    x.fillStyle = g;
                    x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
                }
            }
        }
        var t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    }

    // water surface
    var surfTexA = surfaceTexture();
    var surfTexB = surfTexA.clone(); surfTexB.needsUpdate = true;
    surfTexA.repeat.set(6, 3); surfTexB.repeat.set(4, 2);
    var surfaceMats = [surfTexA, surfTexB].map(function (tex, i) {
        var m = new THREE.MeshBasicMaterial({
            map: tex, transparent: true, opacity: i ? 0.35 : 0.45,
            depthWrite: false, side: THREE.DoubleSide
        });
        var mesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 80), m);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(0, 11 + i * 0.4, -20);
        scene.add(mesh);
        return m;
    });

    // light rays
    var rayTex = rayTexture();
    var rays = [];
    for (var r = 0; r < 9; r++) {
        var rm = new THREE.MeshBasicMaterial({
            map: rayTex, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide
        });
        var ray = new THREE.Mesh(new THREE.PlaneGeometry(rand(2.5, 6), 56), rm);
        ray.position.set(rand(-26, 26), -15, rand(-24, -6));
        ray.rotation.z = rand(0.18, 0.32);
        ray.rotation.y = rand(-0.3, 0.3);
        scene.add(ray);
        rays.push({ mat: rm, phase: rand(0, TAU), speed: rand(0.2, 0.45) });
    }

    // sea bed
    const texture_loader = new THREE.TextureLoader();
    const sand_texture = await texture_loader.loadAsync( 'assets/sand.jpg' );
    const rock_texture = await texture_loader.loadAsync( 'assets/sand.jpg' );

    var sandMat = new THREE.MeshBasicMaterial( { map:sand_texture } );
    var floorGeo = new THREE.PlaneGeometry(170, 90, 85, 45);
    floorGeo.rotateX(-Math.PI / 2);
    var fp = floorGeo.attributes.position;
    for (var fi = 0; fi < fp.count; fi++) {
        var fx = fp.getX(fi), fz = fp.getZ(fi);
        fp.setY(fi, Math.sin(fx * 0.3) * Math.cos(fz * 0.25) * 0.6 + Math.sin(fx * 0.07 + fz * 0.1) * 1.2 + Math.random() * 0.12);
    }
    floorGeo.computeVertexNormals();
    var floor = new THREE.Mesh(floorGeo, sandMat);
    floor.position.set(0, FLOOR_Y, -25);
    scene.add(floor);

    var rockMat = new THREE.MeshBasicMaterial( { map:rock_texture, roughness: 0.95 } );
    for (var k = 0; k < 14; k++) {
        var rock = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(0.8, 2.6), 0), rockMat);
        rock.scale.y = rand(0.45, 0.8);
        rock.position.set(rand(-24, 24), FLOOR_Y + 0.2, rand(-28, 2));
        rock.rotation.set(rand(0, 1), rand(0, TAU), rand(0, 1));
        scene.add(rock);
    }

    var weedMat = new THREE.MeshLambertMaterial({ color: 0x3E8C58, side: THREE.DoubleSide });
    var weeds = [];
    for (var w = 0; w < 24; w++) {
        var h = rand(6, 17);
        var wg = new THREE.PlaneGeometry(rand(0.4, 0.75), h, 1, 24);
        wg.translate(0, h / 2, 0);
        var wp = wg.attributes.position;
        for (var wi = 0; wi < wp.count; wi++) {
            var taper = 1 - (wp.getY(wi) / h) * 0.75;
            wp.setX(wi, wp.getX(wi) * taper);
        }
        var base = new Float32Array(wp.array);
        var wm = new THREE.Mesh(wg, weedMat);
        var side = Math.random() < 0.5 ? -1 : 1;
        wm.position.set(side * rand(4, 26), FLOOR_Y, rand(-26, 0));
        wm.rotation.y = rand(0, TAU);
        scene.add(wm);
        weeds.push({ geo: wg, base: base, h: h, phase: rand(0, TAU), amp: rand(0.4, 0.9) });
    }

    // fish
    function makeFish(bodyMat, finMat) {
        var root = new THREE.Group();
        var yaw = new THREE.Group(); root.add(yaw);
        var pitch = new THREE.Group(); yaw.add(pitch);

        var body = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), bodyMat);
        body.scale.set(1.45, 0.8, 0.4);//1.45, 0.95, 0.62
        pitch.add(body);

        var tailPivot = new THREE.Group();
        tailPivot.position.set(-1.25, 0, 0);
        pitch.add(tailPivot);
        var ts = new THREE.Shape();
        ts.moveTo(0.2, 0);
        ts.lineTo(-0.95, 0.85);
        ts.quadraticCurveTo(-0.6, 0, -0.95, -0.85);
        ts.lineTo(0.2, 0);
        tailPivot.add(new THREE.Mesh(new THREE.ShapeGeometry(ts, 12), finMat));

        var ds = new THREE.Shape();
        ds.moveTo(-0.75, -0.15);
        ds.quadraticCurveTo(-0.45, 0.75, 0.4, 0);
        ds.lineTo(-0.75, -0.15);
        var dorsal = new THREE.Mesh(new THREE.ShapeGeometry(ds, 10), finMat);
        dorsal.position.set(0, 0.8, 0);
        pitch.add(dorsal);

        var pects = [];
        [1, -1].forEach(function (s) {
            var ps = new THREE.Shape();
            ps.absellipse(-0.3, 0, 0.36, 0.17, 0, TAU, false, 0);
            var pivot = new THREE.Group();
            pivot.position.set(0.25, -0.3, 0.55 * s);
            pivot.rotation.set(0, -0.5 * s, -0.5);
            pivot.add(new THREE.Mesh(new THREE.ShapeGeometry(ps, 12), finMat));
            pitch.add(pivot);
            pects.push(pivot);

            var eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), eyeWhite);
            eye.position.set(0.88, 0.22, 0.20 * s);//0.88, 0.22, 0.43 * s
            pitch.add(eye);
            var pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), eyeBlack);
            pupil.position.set(0.95, 0.24, 0.29 * s);//0.95, 0.24, 0.52 * s
            pitch.add(pupil);
        });
        return { root: root, yaw: yaw, pitch: pitch, tail: tailPivot, pects: pects };
    }
    var eyeWhite = new THREE.MeshStandardMaterial({ color: 0xDEDA85, roughness: 0.3 });
    var eyeBlack = new THREE.MeshStandardMaterial({ color: 0x0A2A33, roughness: 0.2 });

    // hero fish
    var hero;
    let mixer, clip, turnAction, swimAction, restAction;

    // The Blender action holds both animations back to back (times in seconds):
    //   0 -> 1        turn: full right (0), straight (0.5), full left (1)
    //   1.08 -> 2.3   swim cycle, straight at both ends (and at 1.9)
    // Tweak these with ?debug, then click "Log values" and paste the result here.
    var animConfig = {
        right: 0,
        straight: 0.5,
        left: 1,
        swimStart: 1.08,
        swimEnd: 2.3,
        swimSpeed: 1,         // 1 = the speed it was animated at
        swimFullSpeed: 3,     // fish speed (units/s) at which the cycle plays at full speed
        swimMinPace: 0.15,    // slowest the cycle gets when the fish is nearly still
        maxTurnRate: 2.5,     // rad/s of yaw that counts as a full bend
        turnBlend: 2,         // how quickly the turn pose takes over from swimming
        turnStrength: 0.6,    // 0 = stays straight, 1 = full turn pose as animated
        swimStrength: 0.6,    // 0 = no tail movement, 1 = full swim as animated
        override: false,      // debug: show manualTime directly
        manualTime: 0,
        freezePosition: false // debug: hold the fish still where it is
    };
    // Read-only values shown in the debug panel
    var animDebug = { bend: 0, turnWeight: 0, turnTime: 0, swimTime: 0 };
    var swimTime = animConfig.swimStart;

    function buildAnimGui(duration, bandUniforms) {
        var gui = new GUI({ title: "Hero fish animation" });

        // The clip time that's mostly on screen right now
        function currentTime() {
            return animDebug.turnWeight > 0.5 ? animDebug.turnTime : animDebug.swimTime;
        }
        // Start manual control from the pose currently showing, so it doesn't snap
        function takeManualControl() {
            if (!animConfig.override) animConfig.manualTime = currentTime();
            animConfig.override = true;
        }
        function useAs(key) {
            return { fn: function () { animConfig[key] = animConfig.manualTime; } };
        }

        // Freezing hands the clip time to the slider; unfreezing gives it back
        gui.add(animConfig, "freezePosition").name("Freeze position").onChange(function (frozen) {
            if (frozen) takeManualControl();
            else animConfig.override = false;
        });

        var scrub = gui.addFolder("Manual scrub");
        scrub.add(animConfig, "override").name("Override animation").listen().onChange(function (on) {
            if (on) animConfig.manualTime = currentTime();
        });
        // Dragging the slider takes control too, so it always does something
        scrub.add(animConfig, "manualTime", 0, duration, 0.001).name("Time (s)").listen().onChange(function () {
            animConfig.override = true;
        });
        scrub.add(useAs("right"), "fn").name("Use as full right");
        scrub.add(useAs("straight"), "fn").name("Use as straight");
        scrub.add(useAs("left"), "fn").name("Use as full left");
        scrub.add(useAs("swimStart"), "fn").name("Use as swim start");
        scrub.add(useAs("swimEnd"), "fn").name("Use as swim end");

        // .listen() so these update when the buttons above change them
        var turning = gui.addFolder("Turning");
        turning.add(animConfig, "right", 0, duration, 0.001).name("Full right (s)").listen();
        turning.add(animConfig, "straight", 0, duration, 0.001).name("Straight (s)").listen();
        turning.add(animConfig, "left", 0, duration, 0.001).name("Full left (s)").listen();
        turning.add(animConfig, "maxTurnRate", 0.5, 8, 0.1).name("Max turn rate");
        turning.add(animConfig, "turnBlend", 0.5, 5, 0.1).name("Turn takeover");
        turning.add(animConfig, "turnStrength", 0, 1, 0.01).name("Strength");

        var swimming = gui.addFolder("Swimming");
        swimming.add(animConfig, "swimStart", 0, duration, 0.001).name("Cycle start (s)").listen();
        swimming.add(animConfig, "swimEnd", 0, duration, 0.001).name("Cycle end (s)").listen();
        swimming.add(animConfig, "swimSpeed", 0, 3, 0.05).name("Speed");
        swimming.add(animConfig, "swimFullSpeed", 0.5, 10, 0.1).name("Full speed at");
        swimming.add(animConfig, "swimMinPace", 0, 1, 0.01).name("Slowest pace");
        swimming.add(animConfig, "swimStrength", 0, 1, 0.01).name("Strength");

        var live = gui.addFolder("Live");
        live.add(animDebug, "bend", -1, 1).name("Bend").listen().disable();
        live.add(animDebug, "turnWeight", 0, 1).name("Turn weight").listen().disable();
        live.add(animDebug, "turnTime", 0, duration).name("Turn time (s)").listen().disable();
        live.add(animDebug, "swimTime", 0, duration).name("Swim time (s)").listen().disable();

        gui.add({ fn: function () {
            var out = {};
            ["right", "straight", "left", "swimStart", "swimEnd", "swimSpeed",
             "swimFullSpeed", "swimMinPace", "maxTurnRate", "turnBlend", "turnStrength", "swimStrength"]
                .forEach(function (k) { out[k] = +animConfig[k].toFixed(3); });
            console.log(JSON.stringify(out, null, 4));
        } }, "fn").name("Log values");
    }

    var bands = {
        axis: "x",
        up: "y",

        // Orange body that turns yellow toward the edges of the fish
        body: "#F07A1A",
        edge: "#F5C518",
        edgeCentre: { x: 0.55, y: 0.5 },  // where the orange is deepest (0..1 along / up the fish)
        edgeFrom: 0.55,     // distance from that centre where yellow starts (1 = edge of the bounds)
        edgeTo: 0.9,        // ...and where it's fully yellow
        edgeNose: 0.5,      // 0 = no yellow at the nose, 1 = as much as at the other edges
        wobble: 0.03,       // irregularity of the orange/yellow boundary (0 = smooth)
        wobbleScale: 1.0,   // bigger = tighter, more frequent wiggles
        edgeTop: 1.4,       // 1 = same as the other edges, higher = yellow reaches further down from the top

        // Scales: subtle per-scale colour variety. Size is a fraction of the fish's length.
        scaleSize: 0.02,
        scaleVariety: 0.08, // random brightness difference between scales
        scaleTint: 0.15,    // how far some scales drift toward the edge colour
        scaleShade: 0.12,   // darkening along each scale's rear edge
        scaleOnFins: 0.3,   // how much of the pattern remains where the fish is fully yellow

        eye: {
            x: 0.816,              // 0 = tail end, 1 = nose end
            y: 0.486,
            pupil: 0.012,
            iris: 0.025,
            ring: 0.03,
            ringColor: "#3A2410",
            irisColor: "#f5bc20",
            pupilColor: "#000000"
        }
    };

    // Plain number settings and the shader uniforms they drive
    var bandUniformNames = {
        edgeFrom: "uEdgeFrom", edgeTo: "uEdgeTo", edgeNose: "uEdgeNose", edgeTop: "uEdgeTop",
        wobble: "uWobble", wobbleScale: "uWobbleScale",
        scaleSize: "uScaleSize", scaleVariety: "uScaleVariety", scaleTint: "uScaleTint",
        scaleShade: "uScaleShade", scaleOnFins: "uScaleOnFins"
    };

    function makeBandMaterial(geometry) {
        geometry.computeBoundingBox();
        var box = geometry.boundingBox;
        console.log("fish bounds:", box.min, box.max);
        var b = bands, e = bands.eye;
        function col(c) { return new THREE.Color(c); }

        var uniforms = {
            uMin:        { value: box.min[b.axis] },
            uMax:        { value: box.max[b.axis] },
            uUpMin:      { value: box.min[b.up] },
            uUpMax:      { value: box.max[b.up] },
            uBody:       { value: col(b.body) },
            uEdge:       { value: col(b.edge) },
            uEdgeCentre: { value: new THREE.Vector2(b.edgeCentre.x, b.edgeCentre.y) },
            uEyePos:     { value: new THREE.Vector2(e.x, e.y) },
            uEyeRadii:   { value: new THREE.Vector3(e.pupil, e.iris, e.ring) },
            uEyeRing:    { value: col(e.ringColor) },
            uEyeIris:    { value: col(e.irisColor) },
            uEyePupil:   { value: col(e.pupilColor) }
        };
        Object.keys(bandUniformNames).forEach(function (k) {
            uniforms[bandUniformNames[k]] = { value: b[k] };
        });

        var header = [
            "uniform float uMin, uMax, uUpMin, uUpMax;",
            "uniform vec3 uBody, uEdge;",
            "uniform vec2 uEdgeCentre;",
            "uniform float uEdgeFrom, uEdgeTo, uEdgeNose, uEdgeTop, uWobble, uWobbleScale;",
            "uniform float uScaleSize, uScaleVariety, uScaleTint, uScaleShade, uScaleOnFins;",
            "uniform vec2 uEyePos;",
            "uniform vec3 uEyeRadii;",
            "uniform vec3 uEyeRing, uEyeIris, uEyePupil;",
            "varying vec2 vSide;",

            // Hand-painted wobble from three sine waves, so the colour change isn't a perfect oval
            "float edgeWobble(vec2 uv) {",
            "    float w = sin(uv.y * 9.0 * uWobbleScale + uv.x * 3.0)",
            "            + 0.6 * sin(uv.y * 17.0 * uWobbleScale - uv.x * 7.0 + 1.7)",
            "            + 0.3 * sin(uv.x * 23.0 * uWobbleScale + uv.y * 5.0 + 4.1);",
            "    return w * uWobble;",
            "}",
            // A stable random number per scale
            "float scaleHash(vec2 p) {",
            "    p = fract(p * vec2(123.34, 456.21));",
            "    p += dot(p, p + 45.32);",
            "    return fract(p.x * p.y);",
            "}"
        ].join("\n");

        var paint = [
            // Where this point sits on the fish's side: x 0 = tail, 1 = nose; y 0 = bottom, 1 = top
            "vec2 fishUV = vec2((vSide.x - uMin) / (uMax - uMin), (vSide.y - uUpMin) / (uUpMax - uUpMin));",

            // Distance from the orange centre, scaled so each edge of the bounds sits at 1.
            // The nose side is stretched by edgeNose so less yellow reaches the face.
            "vec2 fromCentre = fishUV - uEdgeCentre;",
            "float spanX = fromCentre.x < 0.0 ? uEdgeCentre.x : (1.0 - uEdgeCentre.x) / max(uEdgeNose, 0.001);",
            "float spanY = fromCentre.y < 0.0 ? uEdgeCentre.y : (1.0 - uEdgeCentre.y) / max(uEdgeTop, 0.001);",
            "float edgeD = length(fromCentre / max(vec2(spanX, spanY), vec2(0.001)));",
            "float edgeMask = smoothstep(uEdgeFrom, uEdgeTo, edgeD + edgeWobble(fishUV));",
            "vec3 band = mix(uBody, uEdge, edgeMask);",
            // Scales: rows of overlapping scales, every other row offset by half a scale.
            // Measured in model units both ways so they stay round on a tall or long fish.
            "vec2 scaleP = vSide / ((uMax - uMin) * uScaleSize);",
            // Fade the pattern out once scales shrink to a couple of pixels, so it doesn't shimmer
            "float scaleFade = 1.0 - smoothstep(0.35, 0.7, max(fwidth(scaleP.x), fwidth(scaleP.y)));",
            "scaleP.x += mod(floor(scaleP.y), 2.0) * 0.5;",
            "vec2 scaleCell = floor(scaleP);",
            "vec2 scaleF = fract(scaleP);",
            "float scaleRnd = scaleHash(scaleCell);",
            // Each scale is anchored on its head side; its rounded free edge faces the tail
            "float scaleArc = length(vec2(1.0 - scaleF.x, (scaleF.y - 0.5) * 1.3));",
            "float scaleRim = smoothstep(0.55, 1.0, scaleArc);",
            "float scaleAmt = scaleFade * mix(1.0, uScaleOnFins, edgeMask);",
            "band = mix(band, uEdge, scaleRnd * scaleRnd * uScaleTint * scaleAmt);",
            "band *= 1.0 + (scaleRnd - 0.5) * 2.0 * uScaleVariety * scaleAmt;",
            "band *= 1.0 - scaleRim * uScaleShade * scaleAmt;",

            // Eye: ring, then iris, then pupil (unchanged)
            "vec2 eyeAt = vec2(mix(uMin, uMax, uEyePos.x), mix(uUpMin, uUpMax, uEyePos.y));",
            "float eyeD = distance(vSide, eyeAt) / (uMax - uMin);",
            "float eyeAA = fwidth(eyeD);",
            "band = mix(band, uEyeRing,  1.0 - smoothstep(uEyeRadii.z - eyeAA, uEyeRadii.z + eyeAA, eyeD));",
            "band = mix(band, uEyeIris,  1.0 - smoothstep(uEyeRadii.y - eyeAA, uEyeRadii.y + eyeAA, eyeD));",
            "band = mix(band, uEyePupil, 1.0 - smoothstep(uEyeRadii.x - eyeAA, uEyeRadii.x + eyeAA, eyeD));",

            "diffuseColor.rgb *= band;"
        ].join("\n");

        var mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 });
        mat.onBeforeCompile = function (shader) {
            Object.assign(shader.uniforms, uniforms);

            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec2 vSide;")
                .replace("#include <begin_vertex>",
                    "#include <begin_vertex>\nvSide = vec2(position." + b.axis + ", position." + b.up + ");");

            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", "#include <common>\n" + header)
                .replace("#include <color_fragment>", "#include <color_fragment>\n" + paint);
        };
        mat.userData.bandUniforms = uniforms;
        return mat;
    }

    var heroBands;
    new GLTFLoader().load('CurrentAngelFish.glb', (gltf) => {
        hero = gltf.scene;
        hero.scale.setScalar(0.05);
        hero.traverse((child) => {
            if (child.isMesh) {
                console.log('mesh:', child.name);   // see what parts the model has
                child.material = makeBandMaterial(child.geometry);
                heroBands = child.material.userData.bandUniforms;
            }
        });
        scene.add(hero);
        mixer = new THREE.AnimationMixer(hero);

        // If the action was renamed in Blender, fall back to the first one
        console.log('animations:', gltf.animations.map(function (a) { return a.name; }));
        clip = THREE.AnimationClip.findByName(gltf.animations, 'ArmatureAction') || gltf.animations[0];
        animConfig.manualTime = animConfig.straight;

        // Three actions play the same clip, each parked at its own time, and the
        // mixer blends them by weight: the turn pose, the swim cycle, and a
        // straight "rest" pose that waters the other two down. clipAction()
        // hands back the same action for the same clip, so each gets its own copy.
        turnAction = mixer.clipAction(clip);
        swimAction = mixer.clipAction(clip.clone());
        restAction = mixer.clipAction(clip.clone());
        [turnAction, swimAction, restAction].forEach(function (action) {
            action.setLoop(THREE.LoopOnce);
            action.clampWhenFinished = true;
            action.play();
            action.paused = true;                  // we drive .time ourselves
        });
        turnAction.time = animConfig.straight;
        swimAction.time = swimTime;
        restAction.time = animConfig.straight;
        turnAction.setEffectiveWeight(0);
        swimAction.setEffectiveWeight(1);
        restAction.setEffectiveWeight(0);
        mixer.update(0);

        if (DEBUG) buildAnimGui(clip.duration, heroBands);
    });

    // scattered fish
    var schoolMat = new THREE.MeshStandardMaterial({ color: 0xCFE3E8, roughness: 0.35, metalness: 0.2 });
    var schoolFinMat = new THREE.MeshStandardMaterial({ color: 0xCFE3E8, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
    var school = [];
    for (var s = 0; s < 18; s++) {
        var f = makeFish(schoolMat, schoolFinMat);
        f.root.scale.setScalar(rand(0.24, 0.4));
        scene.add(f.root);
        school.push({
            fish: f,
            cx: rand(-22, 22), cy: rand(-48, 5), cz: rand(-26, -8),
            rx: rand(5, 13), rz: rand(2, 5),
            w: rand(0.07, 0.16) * (Math.random() < 0.5 ? -1 : 1),
            ph: rand(0, TAU)
        });
    }

    // bubbles
    var bubTex = bubbleTexture();
    function bubbleField(count, size) {
        var pos = new Float32Array(count * 3);
        var meta = [];
        for (var i = 0; i < count; i++) {
            pos[i * 3] = rand(-32, 32);
            pos[i * 3 + 1] = rand(FLOOR_Y - 4, 11);
            pos[i * 3 + 2] = rand(-26, 8);
            meta.push({ speed: rand(0.6, 1.8), ph: rand(0, TAU) });
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        var mat = new THREE.PointsMaterial({
            map: bubTex, size: size, transparent: true, depthWrite: false, opacity: 0.8, sizeAttenuation: true
        });
        var pts = new THREE.Points(geo, mat);
        pts.frustumCulled = false;
        scene.add(pts);
        return { geo: geo, meta: meta, mat: mat };
    }
    var bubbleFields = [bubbleField(260, 0.2), bubbleField(70, 0.42)];

    // hero fish bubbles
    var BREATH = 30;
    var breathPos = new Float32Array(BREATH * 3);
    var breath = [];
    for (var b = 0; b < BREATH; b++) { breathPos[b * 3 + 1] = -999; breath.push({ alive: false, vy: 0, ph: 0, life: 0 }); }
    var breathGeo = new THREE.BufferGeometry();
    breathGeo.setAttribute("position", new THREE.BufferAttribute(breathPos, 3));
    var breathPts = new THREE.Points(breathGeo, new THREE.PointsMaterial({
        map: bubTex, size: 0.22, transparent: true, depthWrite: false, opacity: 0.9
    }));
    breathPts.frustumCulled = false;
    scene.add(breathPts);
    var nextBreath = 2;
    function emitBreath(origin) {
        var n = 3;
        for (var i = 0; i < BREATH && n > 0; i++) {
            if (breath[i].alive) continue;
            breath[i].alive = true;
            breath[i].vy = rand(1.4, 2.2);
            breath[i].ph = rand(0, TAU);
            breath[i].life = 0;
            breathPos[i * 3] = origin.x + rand(-0.08, 0.08);
            breathPos[i * 3 + 1] = origin.y - n * 0.18;
            breathPos[i * 3 + 2] = origin.z + rand(-0.08, 0.08);
            n--;
        }
    }

    // theme
    var theme = {
        top: new THREE.Color(), deep: new THREE.Color(), ray: new THREE.Color(), light: 1
    };
    function cssColor(cs, name, fallback) {
        var v = cs.getPropertyValue(name).trim();
        return new THREE.Color(v || fallback);
    }
    function readTheme() {
        var cs = getComputedStyle(document.documentElement);
        theme.top.copy(cssColor(cs, "--water-top", "#A8E4DC"));
        theme.deep.copy(cssColor(cs, "--water-deep", "#2A7A88"));
        theme.ray.copy(cssColor(cs, "--ray", "#ffffff"));
        theme.light = parseFloat(cs.getPropertyValue("--light-intensity")) || 1;

        var surf = cssColor(cs, "--surface", "#ffffff");
        surfaceMats.forEach(function (m) { m.color.copy(surf); });
        rays.forEach(function (r) { r.mat.color.copy(theme.ray); });
        sandMat.color.copy(cssColor(cs, "--sand", "#E2CC98"));
        weedMat.color.copy(cssColor(cs, "--weed", "#3E8C58"));
        rockMat.color.copy(cssColor(cs, "--rock", "#8FA3A0"));
        var sc = cssColor(cs, "--school", "#CFE3E8");
        schoolMat.color.copy(sc);
        schoolFinMat.color.copy(sc);

        hemisphere.color.copy(theme.top).lerp(new THREE.Color(0xffffff), 0.5);
        hemisphere.groundColor.copy(theme.deep);
        hemisphere.intensity = 0.45 + 0.45 * theme.light;
        sun.intensity = 0.45 + 0.45 * theme.light;
        bubbleFields.forEach(function (f) { f.mat.opacity = 0.45 + 0.35 * theme.light; });
    }
    readTheme();
    var schemeMQ = window.matchMedia("(prefers-color-scheme: dark)");
    if (schemeMQ.addEventListener) schemeMQ.addEventListener("change", readTheme);
    else if (schemeMQ.addListener) schemeMQ.addListener(readTheme);
    new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    /* ---------- Pointer ---------- */
    var pointer = { ndc: new THREE.Vector2(), last: -1e9 };
    function onPointer(e) {
        pointer.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
        pointer.last = performance.now();
    }
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });

    var tmpV = new THREE.Vector3();
    function pointerWorld(out) {
        tmpV.set(pointer.ndc.x, pointer.ndc.y, 0.5).unproject(camera);
        tmpV.sub(camera.position).normalize();
        var dist = -camera.position.z / tmpV.z;
        return out.copy(camera.position).addScaledVector(tmpV, dist);
    }

    /* ---------- Resize ---------- */
    var halfH = 1, halfW = 1;
    function resize() {
        var w = canvas.clientWidth || window.innerWidth;
        var h = canvas.clientHeight || window.innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        halfW = halfH * camera.aspect;
    }
    window.addEventListener("resize", resize);
    resize();

    /* ---------- Hero fish state ---------- */
    var heroPos = new THREE.Vector3(-halfW - 5, 0.6, 0);
    var heroVel = new THREE.Vector3(4, 0, 0);
    var heroYaw = 0, heroPitch = 0;
    var target = new THREE.Vector3();
    var desired = new THREE.Vector3();
    var prevYaw = 0, bend = 0, turnDir = 1;

    function wrapAngle(a) {
        while (a > Math.PI) a -= TAU;
        while (a < -Math.PI) a += TAU;
        return a;
    }

    /* ---------- Loop ---------- */
    var clock = new THREE.Clock();
    var t = 0;
    var pSmooth = progress();
    var bg = new THREE.Color();

    function frame() {
        requestAnimationFrame(frame);
        if (document.hidden) return;
        var rawDt = Math.min(clock.getDelta(), 0.05);
        var dt = rawDt;
        t += dt;

        // Camera dives with scroll
        var p = progress();
        pSmooth += (p - pSmooth) * (1 - Math.exp(-rawDt * 6));
        camera.position.y = -pSmooth * 44;
        camera.position.x = Math.sin(t * 0.12) * 0.35;
        var tilt = Math.max(0, (pSmooth - 0.72) / 0.28);
        camera.rotation.x = -0.16 * tilt * tilt * (3 - 2 * tilt);

        // Water darkens with depth
        bg.copy(theme.top).lerp(theme.deep, Math.min(1, pSmooth * 1.15));
        scene.background.copy(bg);
        scene.fog.color.copy(bg);
        scene.fog.density = 0.022 + 0.01 * pSmooth;

        // Surface shimmer + rays
        surfTexA.offset.set(t * 0.012, t * 0.008);
        surfTexB.offset.set(-t * 0.009, t * 0.011);
        for (var i = 0; i < rays.length; i++) {
            var rr = rays[i];
            rr.mat.opacity = (0.06 + 0.1 * theme.light) * (0.55 + 0.45 * Math.sin(t * rr.speed + rr.phase));
        }

        // Seaweed sway
        for (var wI = 0; wI < weeds.length; wI++) {
            var wd = weeds[wI], pos = wd.geo.attributes.position, arr = pos.array, bs = wd.base;
            for (var v = 0; v < pos.count; v++) {
                var y = bs[v * 3 + 1], kk = y / wd.h, k2 = kk * kk;
                arr[v * 3] = bs[v * 3] + Math.sin(t * 0.9 + y * 0.35 + wd.phase) * wd.amp * k2;
                arr[v * 3 + 2] = bs[v * 3 + 2] + Math.cos(t * 0.7 + y * 0.3 + wd.phase) * 0.35 * k2;
            }
            pos.needsUpdate = true;
        }

        // Bubbles rise and wrap
        for (var bf = 0; bf < bubbleFields.length; bf++) {
            var field = bubbleFields[bf], bp = field.geo.attributes.position, ba = bp.array;
            for (var j = 0; j < field.meta.length; j++) {
                var m = field.meta[j];
                ba[j * 3 + 1] += m.speed * dt;
                ba[j * 3] += Math.sin(t * 1.6 + m.ph) * 0.12 * dt;
                if (ba[j * 3 + 1] > 11) {
                    ba[j * 3 + 1] = FLOOR_Y - 2;
                    ba[j * 3] = rand(-32, 32);
                    ba[j * 3 + 2] = rand(-26, 8);
                }
            }
            bp.needsUpdate = true;
        }

        // School swims in lazy loops
        for (var si = 0; si < school.length; si++) {
            var sc = school[si], a = t * sc.w + sc.ph;
            var fr = sc.fish.root;
            fr.position.set(
                sc.cx + sc.rx * Math.cos(a),
                sc.cy + Math.sin(t * 0.5 + sc.ph) * 0.6,
                sc.cz + sc.rz * Math.sin(a)
            );
            var vx = -sc.rx * sc.w * Math.sin(a), vz = sc.rz * sc.w * Math.cos(a);
            sc.fish.yaw.rotation.y = Math.atan2(-vz, vx);
            sc.fish.tail.rotation.y = Math.sin(t * 7 + sc.ph) * 0.4;
        }

        // Hero fish: follow the pointer, otherwise wander on the right
        var pointerActive = performance.now() - pointer.last < 3500;
        if (pointerActive) {
            pointerWorld(target);
            target.z = 0;
        } else {
            var wanderX = camera.aspect < 0.9 ? halfW * 0.15 : halfW * 0.5;
            target.set(
                wanderX + Math.cos(t * 0.27) * halfW * 0.25,
                camera.position.y + Math.sin(t * 0.4) * halfH * 0.3,
                Math.sin(t * 0.2) * 2
            );
        }
        // While frozen, position, velocity, yaw and pitch are left untouched,
        // so unfreezing carries on smoothly from where it stopped
        var frozen = animConfig.freezePosition;
        if (!frozen) {
            desired.copy(target).sub(heroPos);
            var dist = desired.length();
            var maxSpeed = Math.max(pointerActive ? 7 : 3.2, dist * 1.1);
            if (dist > 0.0001) desired.multiplyScalar(Math.min(maxSpeed, dist * 1.4) / dist);
            heroVel.lerp(desired, 1 - Math.exp(-dt * 2.2));
            heroPos.addScaledVector(heroVel, dt);
            var hs = Math.sqrt(heroVel.x * heroVel.x + heroVel.z * heroVel.z);
            if (hs > 0.3) {
                var targetYaw = Math.atan2(-heroVel.z * 0.6, heroVel.x);
                var dYaw = wrapAngle(targetYaw - heroYaw);
                if (Math.abs(dYaw) > 2.6 && dYaw * turnDir < 0) dYaw += turnDir * TAU;
                turnDir = Math.sign(dYaw) || turnDir;
                heroYaw += dYaw * (1 - Math.exp(-dt * 4));
            }

            var targetPitch = Math.max(-0.6, Math.min(0.6, Math.atan2(heroVel.y, Math.max(hs, 0.6))));
            heroPitch += (targetPitch - heroPitch) * (1 - Math.exp(-dt * 4));
        }
        if (hero && turnAction) {
            var idle = frozen ? 0 : 1;   // also stop the bob and wiggle so it's truly still
            hero.position.copy(heroPos);
            hero.position.y += Math.sin(t * 1.3) * 0.08 * idle;
            hero.rotation.z = heroPitch;
            hero.rotation.y = heroYaw + Math.sin(t * 6) * 0.04 * idle; // wiggle is visual only

            // turn rate from the clean yaw, in rad/s
            var yawRate = dt > 0 ? (heroYaw - prevYaw) / dt : 0;
            var targetBend = THREE.MathUtils.clamp(yawRate / animConfig.maxTurnRate, -1, 1);
            bend += (targetBend - bend) * (1 - Math.exp(-dt * 6)); // smooth it

            // Swim cycle always runs underneath. It plays at its animated speed once the
            // fish reaches swimFullSpeed and slows in proportion below that, never faster.
            var swimLen = animConfig.swimEnd - animConfig.swimStart;
            var pace = THREE.MathUtils.clamp(heroVel.length() / animConfig.swimFullSpeed, animConfig.swimMinPace, 1);
            swimTime += dt * animConfig.swimSpeed * pace;
            if (swimLen <= 0) {
                swimTime = animConfig.swimStart;
            } else if (swimTime >= animConfig.swimEnd || swimTime < animConfig.swimStart) {
                // wrap back into the cycle (also catches the range being edited in the panel)
                swimTime = animConfig.swimStart + (((swimTime - animConfig.swimStart) % swimLen) + swimLen) % swimLen;
            }

            // bend > 0 = yaw increasing = turning left. Move from the straight
            // pose toward whichever end matches the turn direction.
            var turnTime = bend >= 0
                ? THREE.MathUtils.lerp(animConfig.straight, animConfig.left, bend)
                : THREE.MathUtils.lerp(animConfig.straight, animConfig.right, -bend);

            // Going straight = all swimming, hard turn = all turn pose, blended between
            var turnWeight = Math.min(1, Math.abs(bend) * animConfig.turnBlend);

            if (animConfig.override) {
                // Debug: show exactly the scrubbed time, nothing blended in
                turnAction.time = animConfig.manualTime;
                turnAction.setEffectiveWeight(1);
                swimAction.setEffectiveWeight(0);
                restAction.setEffectiveWeight(0);
            } else {
                // Each strength scales its animation's share; whatever's left over
                // goes to the straight pose, which pulls the movement back toward rest
                var turnShare = turnWeight * animConfig.turnStrength;
                var swimShare = (1 - turnWeight) * animConfig.swimStrength;
                turnAction.time = turnTime;
                swimAction.time = swimTime;
                restAction.time = animConfig.straight;
                turnAction.setEffectiveWeight(turnShare);
                swimAction.setEffectiveWeight(swimShare);
                restAction.setEffectiveWeight(1 - turnShare - swimShare);
            }
            mixer.update(0);

            animDebug.bend = bend;
            animDebug.turnWeight = turnWeight;
            animDebug.turnTime = turnTime;
            animDebug.swimTime = swimTime;
        }
        prevYaw = heroYaw;

        // Breath bubbles (wait for the model, which loads after the loop starts)
        nextBreath -= dt;
        if (nextBreath <= 0 && hero) {
            var s0 = hero.scale.x;
            tmpV.set(Math.cos(heroYaw) * 33 * s0, 0.1, -Math.sin(heroYaw) * 33 * s0).add(heroPos);
            emitBreath(tmpV);
            nextBreath = rand(1.6, 3.2);
        }
        for (var q = 0; q < BREATH; q++) {
            var bb = breath[q];
            if (!bb.alive) continue;
            bb.life += dt;
            breathPos[q * 3 + 1] += bb.vy * dt;
            breathPos[q * 3] += Math.sin(t * 3 + bb.ph) * 0.2 * dt;
            if (bb.life > 5) { bb.alive = false; breathPos[q * 3 + 1] = -999; }
        }
        breathGeo.attributes.position.needsUpdate = true;

        renderer.render(scene, camera);
    }
    frame();
})();
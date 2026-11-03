import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

(async function () {
  "use strict";

  /* ================= Page: depth gauge + back to top ================= */
  var MAX_DEPTH = 30; // metres at the very bottom of the page
  var depthEl = document.getElementById("depth");
  var markerEl = document.getElementById("marker");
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
    depthEl.textContent = (p * MAX_DEPTH).toFixed(1);
    markerEl.style.top = (p * 100) + "%";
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

  var reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.getElementById("toTop").addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: reduceMQ.matches ? "auto" : "smooth" });
  });

  /* ================= Scene ================= */
  if (!window.THREE) return; // CSS gradient remains as a fallback
  var canvas = document.getElementById("tank");
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  } catch (e) {
    canvas.remove();
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

  var motion = reduceMQ.matches ? 0.25 : 1;
  var onReduce = function (e) { motion = e.matches ? 0.25 : 1; };
  if (reduceMQ.addEventListener) reduceMQ.addEventListener("change", onReduce);
  else if (reduceMQ.addListener) reduceMQ.addListener(onReduce);

  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var TAU = Math.PI * 2;
  var FLOOR_Y = -52;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.FogExp2(0x000000, 0.026);

  var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
  camera.position.set(0, 0, 14);

  var hemi = new THREE.HemisphereLight(0xffffff, 0x335566, 0.9);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(6, 30, 12);
  scene.add(sun);
  var fill = new THREE.DirectionalLight(0xffffff, 0.25);
  fill.position.set(-5, -4, 10);
  scene.add(fill);

  /* ---------- Canvas textures ---------- */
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

  /* Temp fish */
  let mixers=[];
  let school2 = [];
  let mixer, fish;
  new GLTFLoader().load('assets/free.glb', (gltf) => {
      //scene.add(gltf.scene);
      /*mixer = new THREE.AnimationMixer(gltf.scene);
      console.log(gltf.animations.map(clip => clip.name));
      const clip = THREE.AnimationClip.findByName(gltf.animations, 'ArmatureAction');
      mixer.clipAction(clip).play();*/

      for (var s = 0; s < 18; s++) {
          fish = SkeletonUtils.clone(gltf.scene);
          const tint = new THREE.Color().setHSL(Math.random(), 0.7, 0.6);
          fish.traverse((child) => {
              if (child.isMesh && !child.name.includes('Eye')) {
                  child.material = child.material.clone();
                  child.material.color.copy(tint);
              }
          });
          fish.scale.setScalar(rand(0.6, 0.8));
          fish.rotation.y = -Math.PI/2
          scene.add(fish);
          /*const mixer2 = new THREE.AnimationMixer(fish);
          const action = mixer2.clipAction(clip);
          action.time = Math.random() * clip.duration;
          action.timeScale = 3 + Math.random() * 0.4;
          action.play();
          mixers.push(mixer2);*/
          school2.push({
              fish: fish,
              cx: rand(-22, 22), cy: rand(-48, 5), cz: rand(-26, -8),
              rx: rand(5, 13), rz: rand(2, 5),
              w: rand(0.07, 0.16) * (Math.random() < 0.5 ? -1 : 1),
              ph: rand(0, TAU)
          });
      }
  });

  /* ---------- Water surface, seen from below ---------- */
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

  /* ---------- Light rays ---------- */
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

  /* ---------- Sea floor, rocks, seaweed ---------- */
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

  var rockMat = new THREE.MeshBasicMaterial( { map:rock_texture, roughness: 0.95 } );//new THREE.MeshStandardMaterial({ color: 0x8FA3A0, roughness: 0.95, flatShading: true });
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

  /* ---------- Fish ---------- */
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
    ds.moveTo(-0.75, 0);
    ds.quadraticCurveTo(-0.45, 0.75, 0.4, 0);
    ds.lineTo(-0.75, 0);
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

  // The orange star of the show (matches the logo)
  const test_texture = await texture_loader.loadAsync( 'assets/ai_fish2.png' );
  var heroBodyMat = new THREE.MeshStandardMaterial( { map:test_texture, roughness: 0.42, metalness: 0.05 } );//new THREE.MeshStandardMaterial({ color: 0xF5821F, roughness: 0.42, metalness: 0.05 });
  var heroFinMat = new THREE.MeshStandardMaterial({ color: 0xE5680F, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
  var hero = makeFish(heroBodyMat, heroFinMat);
  hero.root.scale.setScalar(0.85);
  scene.add(hero.root);

  // A quiet school of silver fish in the background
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

  /* ---------- Bubbles ---------- */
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

  // Little breath bubbles from the orange fish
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

  /* ---------- Theme ---------- */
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

    hemi.color.copy(theme.top).lerp(new THREE.Color(0xffffff), 0.5);
    hemi.groundColor.copy(theme.deep);
    hemi.intensity = 0.45 + 0.45 * theme.light;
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
  if (reduceMQ.matches) heroPos.set(halfW * 0.5, 0, 0);
  var target = new THREE.Vector3();
  var desired = new THREE.Vector3();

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

  hero.root.position.set(-10,-10,-100);

  function frame() {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    var rawDt = Math.min(clock.getDelta(), 0.05);
    var dt = rawDt * motion;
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
    for (var si = 0; si < school2.length; si++) {
      var sc = school2[si], a = t * sc.w + sc.ph;
      var fr = sc.fish;
      fr.position.set(
        sc.cx + sc.rx * Math.cos(a),
        sc.cy + Math.sin(t * 0.5 + sc.ph) * 0.6,
        sc.cz + sc.rz * Math.sin(a)
      );
      sc.fish.rotation.y = Math.atan2(-vz, vx);
    }

    // Orange fish: follow the pointer, otherwise wander on the right
    /*var pointerActive = performance.now() - pointer.last < 3500;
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
    desired.copy(target).sub(heroPos);
    var dist = desired.length();
    var maxSpeed = Math.max(pointerActive ? 7 : 3.2, dist * 1.1);
    if (dist > 0.0001) desired.multiplyScalar(Math.min(maxSpeed, dist * 1.4) / dist);
    heroVel.lerp(desired, 1 - Math.exp(-dt * 2.2));
    heroPos.addScaledVector(heroVel, dt);
    hero.root.position.copy(heroPos);
    hero.root.position.y += Math.sin(t * 1.3) * 0.08;*/

    var hs = Math.sqrt(heroVel.x * heroVel.x + heroVel.z * heroVel.z);
    var speed = heroVel.length();
    if (hs > 0.3) {
      var targetYaw = Math.atan2(-heroVel.z * 0.6, heroVel.x);
      heroYaw += wrapAngle(targetYaw - heroYaw) * (1 - Math.exp(-dt * 4));
    }
    var targetPitch = Math.max(-0.6, Math.min(0.6, Math.atan2(heroVel.y, Math.max(hs, 0.6))));
    heroPitch += (targetPitch - heroPitch) * (1 - Math.exp(-dt * 4));
    hero.yaw.rotation.y = heroYaw + Math.sin(t * 6) * 0.04;
    hero.pitch.rotation.z = heroPitch;
    hero.tail.rotation.y = Math.sin(t * (5 + speed * 2.2)) * (0.32 + Math.min(speed, 6) * 0.05);
    hero.pects[0].rotation.x = Math.sin(t * 4) * 0.35;
    hero.pects[1].rotation.x = -Math.sin(t * 4) * 0.35;

    // Breath bubbles
    nextBreath -= dt;
    if (nextBreath <= 0) {
      var s0 = hero.root.scale.x;
      tmpV.set(Math.cos(heroYaw) * 1.4 * s0, 0.1, -Math.sin(heroYaw) * 1.4 * s0).add(heroPos);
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
  /*mixer._root.rotation.set(1,1,1)
  const clock2 = new THREE.Clock();
  renderer.setAnimationLoop(() => {
        mixer?.update(2*clock2.getDelta());
        //renderer.render(scene, camera);
        const dt = clock.getDelta();
        mixers.forEach((m) => m.update(dt));
  });*/
})();
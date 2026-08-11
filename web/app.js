/* Task Galaxy — 3D-карта задач.
   Планета = задача, спутник = подзадача, цвет = статус.
   Цвет самой планеты интерполируется по доле выполненных подзадач. */
(function () {
  'use strict';

  /* ================================================================ данные */

  var STATUS_ORDER = ['todo', 'progress', 'done'];

  var STATUS = {
    done:     { color: '#4ade80', emissive: 0.60 },
    progress: { color: '#fbbf24', emissive: 0.50 },
    todo:     { color: '#64748b', emissive: 0.08 }
  };

  var tasks = [
    {
      name: 'Редизайн сайта', radius: 16, size: 2.6,
      subtasks: [
        { name: 'Провести исследование пользователей', status: 'done' },
        { name: 'Нарисовать вайрфреймы', status: 'done' },
        { name: 'Собрать UI-кит', status: 'progress' },
        { name: 'Сверстать главную страницу', status: 'progress' },
        { name: 'Протестировать на пользователях', status: 'todo' }
      ]
    },
    {
      name: 'Запуск мобильного приложения', radius: 24, size: 2.2,
      subtasks: [
        { name: 'Финализировать API', status: 'done' },
        { name: 'Пройти проверку в App Store', status: 'progress' },
        { name: 'Настроить push-уведомления', status: 'todo' },
        { name: 'Провести нагрузочное тестирование', status: 'todo' },
        { name: 'Подготовить пресс-релиз', status: 'todo' }
      ]
    },
    {
      name: 'Маркетинговая кампания Q3', radius: 32, size: 2.8,
      subtasks: [
        { name: 'Утвердить бюджет', status: 'done' },
        { name: 'Снять рекламный ролик', status: 'done' },
        { name: 'Запустить таргетированную рекламу', status: 'done' },
        { name: 'Собрать отзывы блогеров', status: 'progress' },
        { name: 'Проанализировать результаты', status: 'todo' }
      ]
    },
    {
      name: 'Миграция инфраструктуры', radius: 40, size: 2.4,
      subtasks: [
        { name: 'Выбрать облачного провайдера', status: 'done' },
        { name: 'Перенести базы данных', status: 'progress' },
        { name: 'Настроить мониторинг', status: 'progress' },
        { name: 'Обновить документацию', status: 'todo' },
        { name: 'Провести аварийное тестирование', status: 'todo' }
      ]
    },
    {
      name: 'Онбординг клиентов', radius: 48, size: 2.5,
      subtasks: [
        { name: 'Написать сценарии писем', status: 'done' },
        { name: 'Собрать базу знаний', status: 'done' },
        { name: 'Настроить чат-бота', status: 'done' },
        { name: 'Запустить приветственные вебинары', status: 'done' },
        { name: 'Собрать метрики удержания', status: 'progress' }
      ]
    },
    {
      name: 'Планирование Q4', radius: 56, size: 2.3,
      subtasks: [
        { name: 'Определить ключевые цели', status: 'done' },
        { name: 'Согласовать с командами', status: 'progress' },
        { name: 'Составить дорожную карту', status: 'todo' },
        { name: 'Оценить риски', status: 'todo' },
        { name: 'Презентовать руководству', status: 'todo' }
      ]
    }
  ];

  function doneCount(task) {
    var n = 0;
    for (var i = 0; i < task.subtasks.length; i++) {
      if (task.subtasks[i].status === 'done') n++;
    }
    return n;
  }

  function ratioOf(task) {
    return task.subtasks.length ? doneCount(task) / task.subtasks.length : 0;
  }

  /* ================================================================= сцена */

  var FLIGHT_SECONDS = 0.67;
  var OVERVIEW_POS = new THREE.Vector3(0, 46, 96);
  var OVERVIEW_TARGET = new THREE.Vector3(0, 0, 0);

  var stage = document.getElementById('stage');
  var scene, camera, renderer, controls, raycaster;
  var bodies = [];        // сценические объекты, индекс в индекс с tasks
  var pickTargets = [];   // меши планет — по ним идёт raycast
  var angleStep = (Math.PI * 2) / tasks.length;

  var selected = null;                       // индекс выбранной задачи
  var flight = null;                         // активный перелёт камеры
  var followOffset = new THREE.Vector3();    // смещение камеры от планеты
  var elapsed = 0;
  var raf = 0;

  var ndc = new THREE.Vector2();
  var livePos = new THREE.Vector3();
  var flightTo = new THREE.Vector3();

  function ratioColor(ratio) {
    var grey = new THREE.Color(0x64748b);
    var amber = new THREE.Color(0xfbbf24);
    var green = new THREE.Color(0x4ade80);
    var c = new THREE.Color();
    if (ratio < 0.5) c.copy(grey).lerp(amber, ratio * 2);
    else c.copy(amber).lerp(green, (ratio - 0.5) * 2);
    return c;
  }

  /* Полосатая поверхность с крапом — генерится в canvas, без внешних текстур. */
  function makeSurfaceTexture(baseColor) {
    var c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    var ctx = c.getContext('2d');
    var hsl = { h: 0, s: 0, l: 0 };
    baseColor.getHSL(hsl);

    for (var y = 0; y < 256; y++) {
      var bandShift = Math.sin(y * 0.09) * 0.06 + Math.sin(y * 0.02) * 0.04;
      var l = Math.max(0.08, Math.min(0.85, hsl.l + bandShift));
      var bc = new THREE.Color().setHSL(hsl.h, hsl.s, l);
      ctx.fillStyle = 'rgb(' + bc.r * 255 + ',' + bc.g * 255 + ',' + bc.b * 255 + ')';
      ctx.fillRect(0, y, 256, 1);
    }

    ctx.globalAlpha = 0.12;
    for (var i = 0; i < 900; i++) {
      var sl = Math.max(0, Math.min(1, hsl.l + (Math.random() - 0.5) * 0.5));
      var sc = new THREE.Color().setHSL(hsl.h, hsl.s, sl);
      ctx.fillStyle = 'rgb(' + sc.r * 255 + ',' + sc.g * 255 + ',' + sc.b * 255 + ')';
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, Math.random() * 1.6 + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }

  /* Подпись планеты. Шрифт ужимается, чтобы длинное имя не обрезалось. */
  function makeLabelSprite(text) {
    var scale = 2;
    var c = document.createElement('canvas');
    c.width = 512 * scale;
    c.height = 96 * scale;

    var ctx = c.getContext('2d');
    var fontSize = 34 * scale;
    var maxWidth = c.width - 24 * scale;
    ctx.font = '600 ' + fontSize + "px 'Space Grotesk', 'Inter', sans-serif";
    var measured = ctx.measureText(text).width;
    if (measured > maxWidth) {
      fontSize = Math.max(16 * scale, fontSize * (maxWidth / measured));
      ctx.font = '600 ' + fontSize + "px 'Space Grotesk', 'Inter', sans-serif";
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 12 * scale;
    ctx.fillStyle = '#f1f3fa';
    ctx.fillText(text, c.width / 2, c.height / 2);

    var tex = new THREE.CanvasTexture(c);
    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sprite.scale.set(14, 14 * (c.height / c.width), 1);
    return sprite;
  }

  function makeStarfield() {
    var count = 4500;
    var pos = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      var r = 120 + Math.random() * 280;
      var th = Math.random() * Math.PI * 2;
      var ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) * 0.5;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(220,230,255,0.8)');
    grad.addColorStop(1, 'rgba(220,230,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    var mat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(canvas),
      color: 0xdce6ff,
      size: 1.6,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  /* Разреженная пыль двух спиральных рукавов: тёплая внутри, холодная снаружи. */
  function makeSpiralArms() {
    var count = 900;
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var warm = new THREE.Color(0xffd9a0);
    var cool = new THREE.Color(0x8b7cf6);

    for (var i = 0; i < count; i++) {
      var arm = i % 2;
      var t = Math.random();
      var radius = 10 + t * 82;
      var angle = radius * 0.1 + arm * Math.PI + (Math.random() - 0.5) * 0.35;
      var spread = (Math.random() - 0.5) * (2.5 + t * 4);
      pos[i * 3] = Math.cos(angle) * radius + Math.cos(angle + 1.6) * spread;
      pos[i * 3 + 1] = (Math.random() - 0.5) * (1 + t * 1.5);
      pos[i * 3 + 2] = Math.sin(angle) * radius + Math.sin(angle + 1.6) * spread;

      var mix = warm.clone().lerp(cool, t);
      col[i * 3] = mix.r;
      col[i * 3 + 1] = mix.g;
      col[i * 3 + 2] = mix.b;
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    var mat = new THREE.PointsMaterial({
      size: 0.32,
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  function makeCoreGlow() {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,244,220,1)');
    grad.addColorStop(0.35, 'rgba(255,214,160,0.55)');
    grad.addColorStop(1, 'rgba(139,124,246,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true
    }));
    sprite.scale.set(22, 22, 1);
    return sprite;
  }

  function createMoon(planetMesh, subtask, index, planetSize) {
    var orbit = new THREE.Object3D();
    orbit.rotation.y = index * 1.3;
    orbit.rotation.x = (index % 2) * 0.25;
    planetMesh.add(orbit);

    var pivot = new THREE.Object3D();
    pivot.position.set(planetSize * 1.9 + index * 0.85, 0, 0);
    orbit.add(pivot);

    var rock = new THREE.Color(0x8a7d6c);
    rock.offsetHSL((Math.random() - 0.5) * 0.03, -0.05, (Math.random() - 0.5) * 0.08);

    var mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.36 + Math.random() * 0.1, 20, 20),
      new THREE.MeshStandardMaterial({ color: rock, roughness: 0.9, metalness: 0.04 })
    );
    pivot.add(mesh);

    var moon = {
      orbit: orbit,
      pivot: pivot,
      mesh: mesh,
      subtask: subtask,
      speed: 0.006 + index * 0.0025,
      spinX: (Math.random() - 0.5) * 0.01,
      spinY: (Math.random() - 0.5) * 0.012
    };
    refreshMoon(moon);
    return moon;
  }

  function refreshMoon(moon) {
    var status = STATUS[moon.subtask.status];
    moon.mesh.material.emissive.set(status.color);
    moon.mesh.material.emissiveIntensity = status.emissive;
  }

  function createBody(task, index) {
    var color = ratioColor(ratioOf(task));

    var orbit = new THREE.Object3D();
    orbit.rotation.y = index * angleStep + index * 0.35;
    scene.add(orbit);

    var curve = new THREE.EllipseCurve(0, 0, task.radius, task.radius, 0, Math.PI * 2, false, 0);
    var points = curve.getPoints(128).map(function (p) { return new THREE.Vector3(p.x, 0, p.y); });
    var ring = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0x2c3350, transparent: true, opacity: 0.5 })
    );
    scene.add(ring);

    var pivot = new THREE.Object3D();
    pivot.position.set(task.radius, 0, 0);
    orbit.add(pivot);

    var mesh = new THREE.Mesh(
      new THREE.SphereGeometry(task.size, 48, 48),
      new THREE.MeshStandardMaterial({
        map: makeSurfaceTexture(color),
        roughness: 0.75,
        metalness: 0.05,
        emissive: color.clone(),
        emissiveIntensity: 0.12
      })
    );
    mesh.userData.index = index;
    pivot.add(mesh);
    pickTargets.push(mesh);

    var label = makeLabelSprite(task.name);
    label.position.set(0, task.size * 2.1, 0);
    mesh.add(label);

    var moons = task.subtasks.map(function (sub, i) {
      return createMoon(mesh, sub, i, task.size);
    });

    var body = {
      task: task,
      orbit: orbit,
      ring: ring,
      mesh: mesh,
      moons: moons,
      orbitSpeed: 0.0016 + index * 0.00018
    };
    bodies.push(body);
    return body;
  }

  /* Планета перекрашивается, когда меняется доля выполненных подзадач. */
  function refreshBodyColor(index) {
    var body = bodies[index];
    if (!body) return;
    var color = ratioColor(ratioOf(body.task));
    var material = body.mesh.material;
    if (material.map) material.map.dispose();
    material.map = makeSurfaceTexture(color);
    material.emissive.copy(color);
    material.needsUpdate = true;
  }

  function buildScene() {
    var w = stage.clientWidth;
    var h = stage.clientHeight;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05060a, 0.0022);

    camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 2000);
    camera.position.copy(OVERVIEW_POS);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x05060a);
    stage.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 220;
    controls.target.copy(OVERVIEW_TARGET);

    scene.add(new THREE.AmbientLight(0x30304a, 0.55));
    scene.add(new THREE.PointLight(0xfff2e0, 3.2, 400, 2));

    scene.add(makeStarfield());
    scene.add(makeSpiralArms());
    scene.add(makeCoreGlow());

    tasks.forEach(createBody);

    raycaster = new THREE.Raycaster();
  }

  /* ============================================================== анимация */

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function startFlight(toPos) {
    flight = {
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: toPos.clone(),
      t: 0
    };
    controls.enabled = false;
  }

  var lastFrame = 0;

  function animate(now) {
    raf = requestAnimationFrame(animate);

    var dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 1 / 60;
    lastFrame = now;
    elapsed += dt;
    var f = dt * 60; // приращения заданы «на кадр при 60 fps»

    bodies.forEach(function (body) {
      body.orbit.rotation.y += body.orbitSpeed * f;
      body.mesh.rotation.y += 0.006 * f;
      body.moons.forEach(function (moon) {
        moon.orbit.rotation.y += moon.speed * f;
        moon.mesh.rotation.x += moon.spinX * f;
        moon.mesh.rotation.y += moon.spinY * f;
        if (moon.subtask.status === 'progress') {
          moon.mesh.material.emissiveIntensity = 0.35 + Math.sin(elapsed * 3 + moon.speed * 200) * 0.2;
        }
      });
    });

    var target = OVERVIEW_TARGET;
    if (selected !== null && bodies[selected]) {
      bodies[selected].mesh.getWorldPosition(livePos);
      target = livePos;
    }

    if (flight) {
      flight.t = Math.min(1, flight.t + dt / FLIGHT_SECONDS);
      var e = easeInOutCubic(flight.t);
      // при выборе планеты цель живая — она продолжает лететь по орбите
      var to = selected !== null ? flightTo.copy(target).add(followOffset) : flight.toPos;
      camera.position.lerpVectors(flight.fromPos, to, e);
      controls.target.lerpVectors(flight.fromTarget, target, e);
      camera.lookAt(controls.target);
      if (flight.t >= 1) {
        flight = null;
        controls.enabled = true;
      }
    } else if (selected !== null) {
      // камера едет вместе с планетой, вращение/зум мышью меняют смещение
      controls.target.copy(target);
      camera.position.copy(target).add(followOffset);
      controls.update();
      followOffset.copy(camera.position).sub(controls.target);
    } else {
      controls.update();
    }

    renderer.render(scene, camera);
  }

  function onResize() {
    if (!renderer) return;
    var w = stage.clientWidth;
    var h = stage.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
  }

  /* =========================================================== выбор планеты */

  function pick(clientX, clientY) {
    var rect = stage.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(pickTargets);
    return hits.length ? hits[0].object.userData.index : null;
  }

  function selectTask(index) {
    var body = bodies[index];
    if (!body) return;

    cancelDelete();

    var world = new THREE.Vector3();
    body.mesh.getWorldPosition(world);

    var dir = world.clone().normalize();
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);

    var dist = body.task.size * 7 + 5;
    var pos = world.clone()
      .add(dir.multiplyScalar(dist))
      .add(new THREE.Vector3(0, body.task.size * 1.6, 0));

    selected = index;
    followOffset.copy(pos).sub(world);
    startFlight(pos);
    renderPanels();
  }

  function clearSelection() {
    cancelDelete();
    if (selected === null) return;
    selected = null;
    startFlight(OVERVIEW_POS);
    renderPanels();
  }

  /* ============================================================= изменения */

  function addTask(name) {
    // орбиту берём за самой дальней из существующих: после удалений
    // счётчик задач уже не годится — новая планета села бы на чужое кольцо
    var outer = 8;
    tasks.forEach(function (t) { outer = Math.max(outer, t.radius); });

    var task = {
      name: name,
      radius: outer + 8,
      size: 2.3 + Math.random() * 0.5,
      subtasks: []
    };
    tasks.push(task);
    createBody(task, tasks.length - 1);
    renderPanels();
  }

  function disposeTree(root) {
    root.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      var material = obj.material;
      if (!material) return;
      (Array.isArray(material) ? material : [material]).forEach(function (m) {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    });
  }

  function removeTask(index) {
    var body = bodies[index];
    if (!body) return;

    cancelDelete();
    if (selected === index) clearSelection();
    else if (selected !== null && selected > index) selected--;

    scene.remove(body.orbit);
    scene.remove(body.ring);
    disposeTree(body.orbit);
    disposeTree(body.ring);

    var picked = pickTargets.indexOf(body.mesh);
    if (picked !== -1) pickTargets.splice(picked, 1);

    tasks.splice(index, 1);
    bodies.splice(index, 1);
    // индексы съехали — raycast возвращает userData.index, его надо поправить
    bodies.forEach(function (b, i) { b.mesh.userData.index = i; });

    renderPanels();
  }

  function removeSubtask(taskIndex, subIndex) {
    var task = tasks[taskIndex];
    var body = bodies[taskIndex];
    if (!task || !body) return;

    var moon = body.moons[subIndex];
    body.mesh.remove(moon.orbit);
    disposeTree(moon.orbit);

    task.subtasks.splice(subIndex, 1);
    body.moons.splice(subIndex, 1);

    // подтягиваем оставшиеся спутники, чтобы не зияла пустая орбита
    body.moons.forEach(function (m, i) {
      m.pivot.position.x = task.size * 1.9 + i * 0.85;
      m.speed = 0.006 + i * 0.0025;
    });

    refreshBodyColor(taskIndex);
    renderPanels();
  }

  function addSubtask(taskIndex, name) {
    var task = tasks[taskIndex];
    var body = bodies[taskIndex];
    if (!task || !body) return;

    var subtask = { name: name, status: 'todo' };
    task.subtasks.push(subtask);
    body.moons.push(createMoon(body.mesh, subtask, body.moons.length, task.size));
    refreshBodyColor(taskIndex);
    renderPanels();
  }

  function cycleStatus(taskIndex, subIndex) {
    var subtask = tasks[taskIndex].subtasks[subIndex];
    subtask.status = STATUS_ORDER[(STATUS_ORDER.indexOf(subtask.status) + 1) % STATUS_ORDER.length];
    refreshMoon(bodies[taskIndex].moons[subIndex]);
    refreshBodyColor(taskIndex);
    renderPanels();
  }

  /* ================================================================ панели */

  var listPanel = document.getElementById('listPanel');
  var detailPanel = document.getElementById('detailPanel');
  var taskRows = document.getElementById('taskRows');
  var subtaskRows = document.getElementById('subtaskRows');
  var detailTitle = document.getElementById('detailTitle');
  var detailCount = document.getElementById('detailCount');
  var progressFill = document.getElementById('progressFill');
  var newTaskInput = document.getElementById('newTaskInput');
  var newSubtaskInput = document.getElementById('newSubtaskInput');
  var deleteTaskBtn = document.getElementById('deleteTaskBtn');

  function renderPanels() {
    var open = selected !== null;
    listPanel.hidden = open;
    detailPanel.hidden = !open;
    if (open) renderDetail(tasks[selected]);
    else renderTaskList();
  }

  // удаление задачи спрашивает подтверждение вторым нажатием: диалогами
  // пользоваться нельзя — в WebView без WebChromeClient confirm() молча вернёт false
  var pendingDelete = null;
  var pendingTimer = 0;

  function armDelete(index) {
    pendingDelete = index;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(function () {
      pendingDelete = null;
      renderPanels();
    }, 3000);
    renderPanels();
  }

  function cancelDelete() {
    if (pendingDelete === null) return;
    pendingDelete = null;
    clearTimeout(pendingTimer);
  }

  function buildRow(extraClass) {
    var row = document.createElement('div');
    row.className = 'tg-row' + (extraClass ? ' ' + extraClass : '');
    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'tg-row-main';
    row.appendChild(main);
    return { row: row, main: main };
  }

  function buildDeleteButton(label, onClick) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'tg-row-del';
    button.textContent = '×';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
  }

  function renderTaskList() {
    taskRows.textContent = '';
    tasks.forEach(function (task, index) {
      var parts = buildRow();

      var name = document.createElement('span');
      name.className = 'tg-row-name';
      name.textContent = task.name;

      var meta = document.createElement('span');
      meta.className = 'tg-row-meta';
      meta.textContent = task.subtasks.length
        ? doneCount(task) + ' из ' + task.subtasks.length + ' подзадач'
        : 'нет подзадач';

      parts.main.appendChild(name);
      parts.main.appendChild(meta);
      parts.main.addEventListener('click', function () { selectTask(index); });

      var armed = pendingDelete === index;
      var del = buildDeleteButton('Удалить задачу «' + task.name + '»', function () {
        if (armed) removeTask(index);
        else armDelete(index);
      });
      if (armed) {
        del.classList.add('is-armed');
        del.textContent = 'точно?';
      }

      parts.row.appendChild(del);
      taskRows.appendChild(parts.row);
    });
  }

  function renderDetail(task) {
    var total = task.subtasks.length;
    var done = doneCount(task);

    detailTitle.textContent = task.name;
    detailCount.textContent = done + ' из ' + total + ' подзадач выполнено';
    progressFill.style.width = (total ? Math.round((done / total) * 100) : 0) + '%';

    subtaskRows.textContent = '';
    task.subtasks.forEach(function (subtask, index) {
      var parts = buildRow('tg-row--subtask');
      parts.main.classList.add('tg-row-main--inline');

      var dot = document.createElement('span');
      dot.className = 'tg-dot';
      dot.style.background = STATUS[subtask.status].color;

      var name = document.createElement('span');
      name.className = 'tg-row-name' + (subtask.status === 'done' ? ' tg-row-name--done' : '');
      name.textContent = subtask.name;

      parts.main.appendChild(dot);
      parts.main.appendChild(name);
      parts.main.addEventListener('click', function () { cycleStatus(selected, index); });

      parts.row.appendChild(buildDeleteButton(
        'Удалить подзадачу «' + subtask.name + '»',
        function () { removeSubtask(selected, index); }
      ));

      subtaskRows.appendChild(parts.row);
    });

    var armed = pendingDelete === selected;
    deleteTaskBtn.textContent = armed ? 'Нажмите ещё раз — задача удалится' : 'Удалить задачу';
    deleteTaskBtn.classList.toggle('is-armed', armed);
  }

  /* ================================================================ события */

  var down = null;

  function bindEvents() {
    stage.addEventListener('pointerdown', function (e) {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now() };
    });

    stage.addEventListener('pointerup', function (e) {
      if (!down || down.id !== e.pointerId) return;
      var moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      var held = performance.now() - down.time;
      var slop = e.pointerType === 'touch' ? 12 : 6; // палец дрожит сильнее мыши
      down = null;
      // тащили — значит вращали сцену, а не кликали по планете
      if (moved > slop || held > 500) return;

      var index = pick(e.clientX, e.clientY);
      if (index !== null) selectTask(index);
      else clearSelection();
    });

    stage.addEventListener('pointercancel', function () { down = null; });

    stage.addEventListener('pointermove', function (e) {
      if (down || e.pointerType === 'touch') return;
      stage.classList.toggle('is-hot', pick(e.clientX, e.clientY) !== null);
    });

    document.getElementById('closeBtn').addEventListener('click', clearSelection);

    deleteTaskBtn.addEventListener('click', function () {
      if (selected === null) return;
      if (pendingDelete === selected) removeTask(selected);
      else armDelete(selected);
    });

    document.getElementById('addTaskBtn').addEventListener('click', submitTask);
    newTaskInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submitTask();
    });

    document.getElementById('addSubtaskBtn').addEventListener('click', submitSubtask);
    newSubtaskInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submitSubtask();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && selected !== null && document.activeElement !== newSubtaskInput) {
        clearSelection();
      }
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
  }

  function submitTask() {
    var name = newTaskInput.value.trim();
    if (!name) return;
    newTaskInput.value = '';
    addTask(name);
  }

  function submitSubtask() {
    var name = newSubtaskInput.value.trim();
    if (!name || selected === null) return;
    newSubtaskInput.value = '';
    addSubtask(selected, name);
    newSubtaskInput.focus();
  }

  /* =============================================================== старт */

  function fail(message) {
    var box = document.createElement('div');
    box.className = 'tg-fallback';
    box.textContent = message;
    stage.appendChild(box);
  }

  var started = false;

  function start() {
    if (started) return;
    started = true;

    if (!window.THREE || !THREE.OrbitControls) {
      fail('Не удалось загрузить three.js — проверьте подключение к сети.');
      return;
    }

    try {
      buildScene();
    } catch (err) {
      console.error(err);
      fail('Сцена не запустилась: браузер не поддерживает WebGL или он отключён.');
      return;
    }

    bindEvents();
    renderPanels();
    raf = requestAnimationFrame(animate);
  }

  // аппаратная кнопка «Назад» в Android-обёртке: сначала закрываем карточку
  window.taskGalaxy = {
    back: function () {
      if (selected === null) return false;
      clearSelection();
      return true;
    }
  };

  // подписи планет рисуются в canvas — ждём шрифты, иначе они подменятся системными
  // (в Space Grotesk нет кириллицы, русские названия рисуются Inter)
  var fontReady = (document.fonts && document.fonts.load)
    ? Promise.all([
        document.fonts.load("600 34px 'Space Grotesk'"),
        document.fonts.load("600 34px 'Inter'")
      ]).catch(function () {})
    : Promise.resolve();

  var timeout = new Promise(function (resolve) { setTimeout(resolve, 1500); });

  Promise.race([fontReady, timeout]).then(start, start);

  window.addEventListener('beforeunload', function () {
    cancelAnimationFrame(raf);
    if (renderer) renderer.dispose();
  });
})();

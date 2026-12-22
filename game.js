const GAME_CONFIG = {
  techMessages: new Array(
    "+250 PTS: API REST ASEGURADA",
    "+250 PTS: FRONTEND OPTIMIZADO",
    "+250 PTS: BASE DE DATOS SQL LISTA",
    "+250 PTS: DESPLIEGUE CI/CD EXITOSO"
  )
};

const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    } catch (e) {
      this.ctx = null;
    }
  },
  play(freq, type, duration, vol = 0.1) {
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  },
  shoot() { this.play(520, "square", 0.12); },
  jump() { this.play(260, "sine", 0.15); },
  door() {
    this.play(680, "triangle", 0.25);
    setTimeout(() => this.play(920, "triangle", 0.25), 100);
  },
  hit() { this.play(130, "sawtooth", 0.25, 0.15); },
  lamp() { this.play(180, "square", 0.3, 0.15); }
};

const canvas = document.getElementById("gameCanvas");
const ctx = canvas ? canvas.getContext("2d") : null;

const WIDTH = 360;
const HEIGHT = 520;
if (canvas) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
}

const FLOOR_COUNT = 6;
const FLOOR_HEIGHT = 110;
const SHAFT_X = 152;
const SHAFT_W = 56;

const STAND_HEIGHT = 34;
const CROUCH_HEIGHT = 18;

let gameState = "START";
let score = 0;
let lives = 3;
let filesCollected = 0;
const TOTAL_FILES = 4;
let cameraY = 0;

let player = {};
let elevator = {};
let doors = new Array();
let lamps = new Array();
let enemies = new Array();
let bullets = new Array();
let floatingTexts = new Array();
const keys = {};

function resetGame() {
  score = 0;
  lives = 3;
  filesCollected = 0;
  bullets = new Array();
  enemies = new Array();
  floatingTexts = new Array();
  cameraY = 0;

  player = {
    x: 70,
    y: FLOOR_HEIGHT - 8 - STAND_HEIGHT,
    w: 18,
    h: STAND_HEIGHT,
    vx: 0,
    vy: 0,
    dir: 1,
    onGround: true,
    inElevator: false,
    isCrouching: false,
    shootCooldown: 0,
    invulnerable: 0
  };

  elevator = { x: SHAFT_X, y: FLOOR_HEIGHT - 8, w: SHAFT_W, h: 8, speed: 2.2 };

  doors = new Array();
  const redFloors = new Array(1, 2, 3, 4);
  for (let f = 0; f < FLOOR_COUNT; f++) {
    const y = (f + 1) * FLOOR_HEIGHT - 44;
    doors.push({
      x: 42, y: y, w: 26, h: 44, floor: f,
      isRed: redFloors.includes(f) && f % 2 === 0,
      opened: false, spawnTimer: 90 + f * 30
    });
    doors.push({
      x: 292, y: y, w: 26, h: 44, floor: f,
      isRed: redFloors.includes(f) && f % 2 !== 0,
      opened: false, spawnTimer: 120 + f * 25
    });
  }

  lamps = new Array();
  for (let f = 0; f < FLOOR_COUNT; f++) {
    const ceilingY = f * FLOOR_HEIGHT + 8;
    lamps.push({ x: 95, y: ceilingY, w: 14, h: 8, falling: false, vy: 0, active: true });
    lamps.push({ x: 250, y: ceilingY, w: 14, h: 8, falling: false, vy: 0, active: true });
  }

  updateHUD();
}

function updateHUD() {
  const scoreEl = document.getElementById("score");
  const filesEl = document.getElementById("files");
  const livesEl = document.getElementById("lives");
  if (scoreEl) scoreEl.textContent = score;
  if (filesEl) filesEl.textContent = `${filesCollected}/${TOTAL_FILES}`;
  if (livesEl) livesEl.textContent = lives;
}

function addFloatingText(text, x, y, color = "#00e5ff") {
  floatingTexts.push({ text, x, y, color, life: 75 });
}

window.addEventListener("keydown", e => {
  keys[e.code] = true;
  const navKeys = new Array("ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space");
  if (navKeys.includes(e.code)) {
    e.preventDefault();
  }
});

window.addEventListener("keyup", e => {
  keys[e.code] = false;
});

document.querySelectorAll(".ctrl-btn").forEach(btn => {
  const code = btn.dataset.key;
  const press = e => {
    e.preventDefault();
    keys[code] = true;
    btn.classList.add("active");
  };
  const release = e => {
    e.preventDefault();
    keys[code] = false;
    btn.classList.remove("active");
  };
  btn.addEventListener("touchstart", press, { passive: false });
  btn.addEventListener("touchend", release, { passive: false });
  btn.addEventListener("mousedown", press);
  btn.addEventListener("mouseup", release);
  btn.addEventListener("mouseleave", release);
});

function update() {
  if (gameState !== "PLAYING") return;

  const downPressed = Boolean(keys.ArrowDown || keys.KeyS);
  const upPressed = Boolean(keys.ArrowUp || keys.KeyW);

  const onElevatorX = player.x + player.w > elevator.x && player.x < elevator.x + elevator.w;
  const onElevatorY = Math.abs((player.y + player.h) - elevator.y) <= 6;
  player.inElevator = onElevatorX && onElevatorY && player.vy >= 0;

  const shouldCrouch = downPressed && player.onGround && !player.inElevator;
  if (shouldCrouch && !player.isCrouching) {
    player.isCrouching = true;
    player.y += (STAND_HEIGHT - CROUCH_HEIGHT);
    player.h = CROUCH_HEIGHT;
  } else if (!shouldCrouch && player.isCrouching) {
    player.isCrouching = false;
    player.y -= (STAND_HEIGHT - CROUCH_HEIGHT);
    player.h = STAND_HEIGHT;
  }

  player.vx = 0;
  const moveSpeed = player.isCrouching ? 1.1 : 2.6;
  if (keys.ArrowLeft || keys.KeyA) { player.vx = -moveSpeed; player.dir = -1; }
  if (keys.ArrowRight || keys.KeyD) { player.vx = moveSpeed; player.dir = 1; }

  if (player.inElevator) {
    player.y = elevator.y - player.h;
    player.vy = 0;
    player.onGround = true;
    if (upPressed) {
      elevator.y = Math.max(FLOOR_HEIGHT - 8, elevator.y - elevator.speed);
      player.y = elevator.y - player.h;
    }
    if (downPressed) {
      elevator.y = Math.min(FLOOR_COUNT * FLOOR_HEIGHT - 8, elevator.y + elevator.speed);
      player.y = elevator.y - player.h;
    }
  } else {
    if (upPressed && onElevatorX && elevator.y > player.y + player.h) {
      elevator.y -= elevator.speed;
    }
    if (downPressed && onElevatorX && elevator.y < player.y + player.h) {
      elevator.y += elevator.speed;
    }
  }

  if ((keys.KeyZ || keys.KeyW) && player.onGround && !player.isCrouching && !isNearRedDoor()) {
    player.vy = -6.2;
    player.onGround = false;
    player.inElevator = false;
    AudioSys.jump();
  }

  if (upPressed && !player.isCrouching) {
    doors.forEach(d => {
      if (
        d.isRed &&
        !d.opened &&
        Math.abs((player.x + player.w / 2) - (d.x + d.w / 2)) < 16 &&
        Math.abs((player.y + player.h) - (d.y + d.h)) < 10
      ) {
        d.opened = true;
        d.isRed = false;
        const msg = GAME_CONFIG.techMessages.at(filesCollected % GAME_CONFIG.techMessages.length);
        filesCollected++;
        score += 250;
        AudioSys.door();
        addFloatingText(msg, WIDTH / 2, player.y - 16, "#ff3b5c");
        updateHUD();
      }
    });
  }

  if (player.shootCooldown > 0) player.shootCooldown--;
  if (keys.Space && player.shootCooldown === 0) {
    const bulletOffsetY = player.isCrouching ? 7 : 13;
    bullets.push({
      x: player.dir === 1 ? player.x + player.w : player.x - 6,
      y: player.y + bulletOffsetY,
      vx: player.dir * 6.5,
      fromPlayer: true
    });
    player.shootCooldown = 18;
    AudioSys.shoot();
  }

  if (!player.inElevator) {
    player.vy += 0.35;
    player.y += player.vy;
    player.onGround = false;
    for (let f = 1; f <= FLOOR_COUNT; f++) {
      const floorY = f * FLOOR_HEIGHT - 8;
      const overShaft = (player.x + player.w > SHAFT_X + 4) && (player.x < SHAFT_X + SHAFT_W - 4) && f < FLOOR_COUNT;
      if (!overShaft && player.y + player.h >= floorY && player.y + player.h - player.vy <= floorY + 8 && player.vy >= 0) {
        player.y = floorY - player.h;
        player.vy = 0;
        player.onGround = true;
      }
    }
  }

  player.x = Math.max(10, Math.min(WIDTH - 10 - player.w, player.x + player.vx));

  if (player.y + player.h >= FLOOR_COUNT * FLOOR_HEIGHT - 10 && filesCollected >= TOTAL_FILES) {
    score += 500;
    updateHUD();
    endGame(true);
    return;
  }

  if (player.invulnerable > 0) player.invulnerable--;

  doors.forEach(d => {
    if (!d.isRed && enemies.length < 5) {
      d.spawnTimer--;
      if (d.spawnTimer <= 0) {
        d.spawnTimer = 240 + Math.random() * 180;
        if (Math.abs(d.y - player.y) < 260) {
          enemies.push({
            x: d.x + 4, y: d.y + 10, w: 18, h: 34,
            dir: player.x > d.x ? 1 : -1, shootTimer: 70 + Math.random() * 60
          });
        }
      }
    }
  });

  enemies.forEach(en => {
    en.x += en.dir * 1.1;
    if (
      en.x <= 12 ||
      en.x + en.w >= WIDTH - 12 ||
      (en.dir === 1 && en.x + en.w >= SHAFT_X && en.x < SHAFT_X) ||
      (en.dir === -1 && en.x <= SHAFT_X + SHAFT_W && en.x + en.w > SHAFT_X + SHAFT_W)
    ) {
      en.dir *= -1;
    }

    en.shootTimer--;
    if (en.shootTimer <= 0 && Math.abs((en.y + en.h) - (player.y + player.h)) < 25) {
      en.dir = player.x > en.x ? 1 : -1;
      bullets.push({
        x: en.dir === 1 ? en.x + en.w : en.x - 6,
        y: en.y + 13, vx: en.dir * 4.2, fromPlayer: false
      });
      en.shootTimer = 110;
    }

    if (rectIntersect(player, en)) damagePlayer();
  });

  for (let bIdx = bullets.length - 1; bIdx >= 0; bIdx--) {
    const b = bullets.at(bIdx);
    b.x += b.vx;
    if (b.x < 0 || b.x > WIDTH) { bullets.splice(bIdx, 1); continue; }

    if (b.fromPlayer) {
      let hit = false;
      for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
        const en = enemies.at(eIdx);
        if (rectIntersect({ x: b.x, y: b.y, w: 6, h: 3 }, en)) {
          enemies.splice(eIdx, 1);
          bullets.splice(bIdx, 1);
          score += 100;
          AudioSys.hit();
          addFloatingText("+100", en.x, en.y, "#00e5ff");
          updateHUD();
          hit = true;
          break;
        }
      }
      if (hit) continue;

      for (let i = 0; i < lamps.length; i++) {
        const l = lamps.at(i);
        if (l.active && !l.falling && rectIntersect({ x: b.x, y: b.y, w: 6, h: 3 }, l)) {
          l.falling = true;
          bullets.splice(bIdx, 1);
          AudioSys.lamp();
          break;
        }
      }
    } else if (rectIntersect({ x: b.x, y: b.y, w: 6, h: 3 }, player)) {
      bullets.splice(bIdx, 1);
      damagePlayer();
    }
  }

  lamps.forEach(l => {
    if (l.active && l.falling) {
      l.vy += 0.4;
      l.y += l.vy;
      for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
        const en = enemies.at(eIdx);
        if (rectIntersect(l, en)) {
          enemies.splice(eIdx, 1);
          score += 200;
          AudioSys.hit();
          addFloatingText("+200 CRASH!", en.x, en.y, "#ffea00");
          updateHUD();
        }
      }
      if (l.y % FLOOR_HEIGHT > FLOOR_HEIGHT - 16) l.active = false;
    }
  });

  for (let idx = floatingTexts.length - 1; idx >= 0; idx--) {
    const ft = floatingTexts.at(idx);
    ft.y -= 0.5;
    ft.life--;
    if (ft.life <= 0) floatingTexts.splice(idx, 1);
  }

  const targetCam = Math.max(0, Math.min(FLOOR_COUNT * FLOOR_HEIGHT - HEIGHT + 20, player.y - HEIGHT * 0.42));
  cameraY += (targetCam - cameraY) * 0.12;
}

function isNearRedDoor() {
  return doors.some(
    d =>
      d.isRed &&
      Math.abs((player.x + player.w / 2) - (d.x + d.w / 2)) < 16 &&
      Math.abs((player.y + player.h) - (d.y + d.h)) < 10
  );
}

function damagePlayer() {
  if (player.invulnerable > 0) return;
  lives--;
  player.invulnerable = 90;
  AudioSys.hit();
  updateHUD();
  if (lives <= 0) endGame(false);
}

function rectIntersect(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function endGame(victory) {
  gameState = "END";
  const endScreen = document.getElementById("end-screen");
  const title = document.getElementById("end-title");
  const desc = document.getElementById("end-desc");
  const finalScoreEl = document.getElementById("final-score");
  if (finalScoreEl) finalScoreEl.textContent = score;

  if (victory) {
    title.textContent = "¡DESPLIEGUE EXITOSO!";
    title.style.color = "#00e5ff";
    desc.textContent = "Recogiste todos los archivos secretos y escapaste con éxito.";
  } else {
    title.textContent = "CONEXIÓN PERDIDA";
    title.style.color = "#ff3b5c";
    desc.textContent = "Los bugs te atraparon esta vez. ¡Inténtalo de nuevo!";
  }
  if (endScreen) endScreen.classList.remove("hidden");
}

function draw() {
  if (!ctx) return;
  ctx.fillStyle = "#2b2b36";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.save();
  ctx.translate(0, -cameraY);

  ctx.fillStyle = "#111118";
  ctx.fillRect(SHAFT_X, 0, SHAFT_W, FLOOR_COUNT * FLOOR_HEIGHT);

  ctx.fillStyle = "#555568";
  ctx.fillRect(SHAFT_X + SHAFT_W / 2 - 1, 0, 2, FLOOR_COUNT * FLOOR_HEIGHT);

  for (let f = 1; f <= FLOOR_COUNT; f++) {
    const y = f * FLOOR_HEIGHT - 8;
    ctx.fillStyle = "#68687a";
    if (f < FLOOR_COUNT) {
      ctx.fillRect(0, y, SHAFT_X, 8);
      ctx.fillRect(SHAFT_X + SHAFT_W, y, WIDTH - (SHAFT_X + SHAFT_W), 8);
    } else {
      ctx.fillRect(0, y, WIDTH, 8);
      ctx.fillStyle = filesCollected >= TOTAL_FILES ? "#00e5ff" : "#555";
      ctx.font = "bold 11px Courier New";
      ctx.textAlign = "center";
      ctx.fillText(
        filesCollected >= TOTAL_FILES ? "▼ SALIDA ABIERTA ▼" : "RECOGE LAS 4 PUERTAS ROJAS",
        WIDTH / 2,
        y - 12
      );
    }
  }

  doors.forEach(d => {
    ctx.fillStyle = d.isRed ? "#ff3b5c" : (d.opened ? "#181822" : "#2948ff");
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.strokeRect(d.x, d.y, d.w, d.h);
    ctx.fillStyle = "#ffea00";
    ctx.fillRect(d.x + d.w - 6, d.y + 22, 3, 3);
  });

  lamps.forEach(l => {
    if (!l.active) return;
    ctx.fillStyle = "#ffea00";
    ctx.fillRect(l.x, l.y, l.w, l.h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(l.x + 3, l.y + l.h, l.w - 6, 3);
  });

  ctx.fillStyle = "#00e5ff";
  ctx.fillRect(elevator.x, elevator.y, elevator.w, elevator.h);
  ctx.fillStyle = "rgba(0, 229, 255, 0.18)";
  ctx.fillRect(elevator.x + 2, elevator.y - 46, elevator.w - 4, 46);

  enemies.forEach(en => {
    ctx.fillStyle = "#0a0a0e";
    ctx.fillRect(en.x + 2, en.y + 10, en.w - 4, 24);
    ctx.fillStyle = "#ffccaa";
    ctx.fillRect(en.x + 4, en.y + 3, 10, 8);
    ctx.fillStyle = "#0a0a0e";
    ctx.fillRect(en.x, en.y + 2, en.w, 3);
    ctx.fillRect(en.x + 3, en.y - 2, en.w - 6, 4);
  });

  if (player.invulnerable % 10 < 5) {
    const gunX = player.dir === 1 ? player.x + 14 : player.x - 4;
    if (player.isCrouching) {
      ctx.fillStyle = "#5c3317";
      ctx.fillRect(player.x + 2, player.y + 13, 14, 5);
      ctx.fillStyle = "#b82535";
      ctx.fillRect(player.x + 2, player.y + 6, 14, 8);
      ctx.fillStyle = "#ffccaa";
      ctx.fillRect(player.x + 4, player.y + 1, 10, 6);
      ctx.fillStyle = "#8b4513";
      ctx.fillRect(player.x + 3, player.y, 12, 3);
      ctx.fillStyle = "#cccccc";
      ctx.fillRect(gunX, player.y + 7, 8, 3);
    } else {
      ctx.fillStyle = "#5c3317";
      ctx.fillRect(player.x + 4, player.y + 22, 10, 12);
      ctx.fillStyle = "#b82535";
      ctx.fillRect(player.x + 2, player.y + 10, 14, 13);
      ctx.fillStyle = "#ffccaa";
      ctx.fillRect(player.x + 4, player.y + 2, 10, 8);
      ctx.fillStyle = "#8b4513";
      ctx.fillRect(player.x + 3, player.y, 12, 4);
      ctx.fillStyle = "#cccccc";
      ctx.fillRect(gunX, player.y + 13, 8, 3);
    }
  }

  ctx.fillStyle = "#ffea00";
  bullets.forEach(b => ctx.fillRect(b.x, b.y, 6, 3));

  floatingTexts.forEach(ft => {
    ctx.fillStyle = ft.color;
    ctx.font = "bold 11px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(ft.text, ft.x, ft.y);
  });

  ctx.restore();
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

function handleStartGame(e) {
  if (e) e.preventDefault();
  AudioSys.init();
  const startScreen = document.getElementById("start-screen");
  const endScreen = document.getElementById("end-screen");
  if (startScreen) startScreen.classList.add("hidden");
  if (endScreen) endScreen.classList.add("hidden");
  resetGame();
  gameState = "PLAYING";
}

async function registerVisit() {
  const countEl = document.getElementById("visitor-count");
  if (!countEl) return;

  const namespace = "matheusmay7-elevatoraction";
  const key = "jugadores";
  const alreadyCounted = sessionStorage.getItem("ea_visit_counted");
  const action = alreadyCounted ? "get" : "hit";

  try {
    const response = await fetch(`https://abacus.jasoncameron.dev/${action}/${namespace}/${key}`);
    if (!response.ok) throw new Error("Error en contador");
    const data = await response.json();

    if (typeof data.value === "number") {
      countEl.textContent = data.value.toLocaleString("es-CO");
      if (!alreadyCounted) {
        sessionStorage.setItem("ea_visit_counted", "1");
      }
    }
  } catch (error) {
    countEl.textContent = "ONLINE";
  }
}

const btnStart = document.getElementById("btn-start");
const btnRestart = document.getElementById("btn-restart");
if (btnStart) btnStart.addEventListener("click", handleStartGame);
if (btnRestart) btnRestart.addEventListener("click", handleStartGame);

resetGame();
loop();
registerVisit();

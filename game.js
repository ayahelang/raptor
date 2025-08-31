// game.js
(() => {
  // Basic setup
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const waveEl = document.getElementById('wave');
  const livesEl = document.getElementById('lives');
  const btnStart = document.getElementById('btn-start');
  const toggleSoundEl = document.getElementById('toggleSound');

  let W = 800, H = 500;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    // set logical size for crisp rendering
    W = Math.max(320, Math.floor(rect.width));
    H = Math.max(240, Math.floor(rect.height));
    canvas.width = W * devicePixelRatio;
    canvas.height = H * devicePixelRatio;
    canvas.style.height = rect.height + 'px';
    ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
  }
  // initial sizing - make canvas fill available width
  function fitCanvas() {
    const parent = canvas.parentElement;
    const w = parent.clientWidth;
    canvas.style.width = '100%';
    canvas.style.height = (Math.min(window.innerHeight * 0.72, 700)) + 'px';
    resize();
  }
  window.addEventListener('resize', () => { fitCanvas(); resize(); });
  fitCanvas();

  // Audio (WebAudio)
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) audioCtx = new AudioCtx();
    return audioCtx;
  }
  function playShot() {
    if (!toggleSoundEl.checked) return;
    const ctxA = ensureAudio();
    const o = ctxA.createOscillator();
    const g = ctxA.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 900;
    g.gain.value = 0.0001;
    o.connect(g);
    g.connect(ctxA.destination);
    const now = ctxA.currentTime;
    g.gain.setTargetAtTime(0.12, now, 0.01);
    o.start(now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    o.stop(now + 0.14);
  }
  function playExplosion() {
    if (!toggleSoundEl.checked) return;
    const ctxA = ensureAudio();
    const b = ctxA.createBufferSource();
    // white-noise like explosion using noise buffer
    const buf = ctxA.createBuffer(1, ctxA.sampleRate * 0.4, ctxA.sampleRate);
    const data = buf.getChannelData(0);
    for (let i=0;i<data.length;i++) data[i] = (Math.random()*2-1) * (1 - i/data.length);
    b.buffer = buf;
    const g = ctxA.createGain();
    g.gain.value = 0.6;
    b.connect(g);
    g.connect(ctxA.destination);
    b.start();
  }

  // Input
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); }
    if (e.key.toLowerCase() === 'p') paused = !paused;
    if (e.key.toLowerCase() === 'q') wingman.enabled = !wingman.enabled;
  });
  window.addEventListener('keyup', (e)=> keys[e.key.toLowerCase()] = false);

  // Entities
  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }

  const player = {
    x: 80, y: 0, w: 28, h: 18, speed: 4.8, bullets: [], fireCooldown: 0
  };

  const wingman = {
    enabled: true,
    x: 40, y: 0, w: 24, h: 16, bullets: [], cooldown: 0
  };

  let enemies = [];
  let enemyBullets = [];
  let particles = [];
  let score = 0, lives = 3, wave = 1;
  let paused = false;
  let lastTS = 0;

  // Spawning
  function spawnWave(n) {
    enemies = [];
    const cols = Math.min(10, Math.max(4, Math.floor(n/2) + 4));
    const rows = Math.min(6, Math.max(2, Math.floor(n/3)));
    const ew = 34, eh = 22;
    const gap = 10;
    const totalW = cols*ew + (cols-1)*gap;
    let startX = (W - totalW)/2;
    for (let r=0; r<rows; r++){
      for (let c=0; c<cols; c++){
        enemies.push({
          x: startX + c*(ew+gap),
          y: 40 + r*(eh+gap),
          w: ew, h: eh,
          hp: 1 + Math.floor(wave/3),
          vx: (Math.random() * 0.6 + 0.2) * (Math.random()<0.5?1:-1),
          vy: 0,
          type: 'basic',
          shootClock: 20 + Math.floor(Math.random()*80)
        });
      }
    }
  }
  spawnWave(1);

  // Particles for explosions
  function spawnExplosion(x,y,color="#ffcd4d",n=22) {
    for (let i=0;i<n;i++){
      const speed = Math.random()*3 + 0.6;
      const angle = Math.random()*Math.PI*2;
      particles.push({
        x,y,
        vx: Math.cos(angle)*speed,
        vy: Math.sin(angle)*speed,
        life: 40 + Math.floor(Math.random()*30),
        col: color,
        r: 1 + Math.random()*2
      });
    }
    playExplosion();
  }

  // Update & render
  function update(dt) {
    if (paused) return;

    // Player movement
    const moveLeft = keys['arrowleft'] || keys['a'];
    const moveRight = keys['arrowright'] || keys['d'];
    const moveUp = keys['arrowup'] || keys['w'];
    const moveDown = keys['arrowdown'] || keys['s'];

    if (moveLeft) player.x -= player.speed;
    if (moveRight) player.x += player.speed;
    if (moveUp) player.y -= player.speed;
    if (moveDown) player.y += player.speed;

    player.x = clamp(player.x, 8, W - player.w - 8);
    player.y = clamp(player.y, H*0.45, H - player.h - 8);

    // Auto-fire
    player.fireCooldown--;
    if ((keys[' '] || keys['space']) && player.fireCooldown <= 0) {
      player.fireCooldown = 8;
      player.bullets.push({x: player.x + player.w/2 - 3, y: player.y - 10, w:4, h:10, speed:8});
      playShot();
    }
    // update bullets
    player.bullets.forEach(b=> b.y -= b.speed);
    player.bullets = player.bullets.filter(b => b.y + b.h > -20);

    // Wingman behavior (follows near player and auto-shoots)
    if (wingman.enabled) {
      wingman.x += (player.x + 60 - wingman.x) * 0.08;
      wingman.y += (player.y - 40 - wingman.y) * 0.08;
      wingman.cooldown--;
      if (wingman.cooldown <= 0) {
        wingman.cooldown = 28;
        wingman.bullets.push({x: wingman.x + wingman.w/2 - 3, y: wingman.y - 8, w:4, h:10, speed:7.5});
        playShot();
      }
      wingman.bullets.forEach(b=> b.y -= b.speed);
      wingman.bullets = wingman.bullets.filter(b => b.y + b.h > -20);
    } else {
      wingman.bullets = [];
    }

    // Enemies movement & shooting
    enemies.forEach(en => {
      en.x += en.vx * (1 + wave*0.06);
      // bounce edges
      if (en.x < 6 || en.x + en.w > W - 6) en.vx *= -1;
      en.shootClock--;
      if (en.shootClock <= 0) {
        en.shootClock = 80 + Math.floor(Math.random()*140) - wave*6;
        enemyBullets.push({x: en.x + en.w/2 - 3, y: en.y + en.h + 6, w:4, h:10, speed: 3 + Math.random()*1.8});
      }
    });

    enemyBullets.forEach(b => b.y += b.speed);
    enemyBullets = enemyBullets.filter(b => b.y < H + 20);

    // Collisions: player bullets -> enemies
    for (let i = player.bullets.length-1; i>=0; i--) {
      const b = player.bullets[i];
      for (let j = enemies.length-1; j>=0; j--) {
        const en = enemies[j];
        if (b.x < en.x+en.w && b.x+b.w > en.x && b.y < en.y+en.h && b.y+b.h > en.y) {
          // hit
          player.bullets.splice(i,1);
          en.hp--;
          spawnExplosion(b.x, b.y, '#ffd6a5', 8);
          if (en.hp <= 0) {
            // enemy destroyed
            spawnExplosion(en.x + en.w/2, en.y + en.h/2, '#ff9aa2', 22);
            score += 10;
            enemies.splice(j,1);
          }
          break;
        }
      }
    }

    // wingman bullets collisions
    for (let i=wingman.bullets.length-1;i>=0;i--){
      const b = wingman.bullets[i];
      for (let j = enemies.length-1; j>=0; j--) {
        const en = enemies[j];
        if (b.x < en.x+en.w && b.x+b.w > en.x && b.y < en.y+en.h && b.y+b.h > en.y) {
          wingman.bullets.splice(i,1);
          en.hp--;
          spawnExplosion(b.x,b.y,'#d5f4e6',6);
          if (en.hp <= 0) {
            spawnExplosion(en.x + en.w/2, en.y + en.h/2, '#ffb3e6', 20);
            score += 10;
            enemies.splice(j,1);
          }
          break;
        }
      }
    }

    // enemy bullets -> player
    for (let i = enemyBullets.length-1;i>=0;i--){
      const b = enemyBullets[i];
      if (b.x < player.x+player.w && b.x+b.w > player.x && b.y < player.y+player.h && b.y+b.h > player.y) {
        enemyBullets.splice(i,1);
        lives--;
        spawnExplosion(player.x + player.w/2, player.y + player.h/2, '#ff6b6b', 28);
        if (lives <= 0) {
          // game over => restart wave but reset
          resetGame();
        }
      }
    }

    // particles
    for (let i = particles.length-1;i>=0;i--){
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12; // gravity
      p.vx *= 0.995;
      p.life--;
      if (p.life <= 0) particles.splice(i,1);
    }

    // wave progression
    if (enemies.length === 0) {
      wave++;
      spawnWave(1 + Math.floor(wave*0.8));
      // small bonus
      score += Math.floor(wave*5);
    }

    // HUD update
    scoreEl.textContent = score;
    waveEl.textContent = wave;
    livesEl.textContent = lives;
  }

  function render() {
    // background
    ctx.clearRect(0,0,W,H);
    // subtle grid
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    for (let gx = 0; gx < W; gx += 28) ctx.fillRect(gx,0,0.6,H);

    // draw player ship
    drawShip(player.x, player.y, player.w, player.h, '#9be7d4');

    // wingman
    if (wingman.enabled) {
      drawShip(wingman.x, wingman.y, wingman.w, wingman.h, '#b5e7ff');
    }

    // bullets
    ctx.fillStyle = '#fff';
    player.bullets.forEach(b => roundRectFill(b.x, b.y, b.w, b.h, 2));
    wingman.bullets.forEach(b => roundRectFill(b.x, b.y, b.w, b.h, 2));
    ctx.fillStyle = '#ffd6a5';
    enemyBullets.forEach(b => roundRectFill(b.x, b.y, b.w, b.h, 2));

    // enemies
    enemies.forEach(en => {
      // base rect
      ctx.save();
      ctx.translate(en.x + en.w/2, en.y + en.h/2);
      // simple oscillation for life
      ctx.rotate(Math.sin((en.x+en.y+Date.now()/120)/50) * 0.04);
      ctx.fillStyle = '#ff9aa2';
      roundRectFill(-en.w/2, -en.h/2, en.w, en.h, 6);
      ctx.fillStyle = '#ffe7d6';
      ctx.font = '11px Inter';
      ctx.fillText('HP:'+en.hp, -en.w/2 + 6, -en.h/2 + 12);
      ctx.restore();
    });

    // particles
    particles.forEach(p => {
      ctx.globalAlpha = Math.max(0.06, p.life/60);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    // overlays
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, H - 28, W, 28);
  }

  function drawShip(x,y,w,h,color) {
    ctx.save();
    ctx.translate(x,y);
    // body
    ctx.fillStyle = color;
    roundRectFill(0,0,w,h,4);
    // cockpit
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(x + w*0.5 - 6, y + 2, 12, 6);
    ctx.restore();
  }

  function roundRectFill(x,y,w,h,r){
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  // main loop
  function loop(ts) {
    if (!lastTS) lastTS = ts;
    const dt = Math.min(40, ts - lastTS);
    lastTS = ts;
    update(dt/16);
    render();
    requestAnimationFrame(loop);
  }

  // start / reset
  function resetGame() {
    score = 0;
    lives = 3;
    wave = 1;
    enemies = [];
    player.bullets = [];
    wingman.bullets = [];
    enemyBullets = [];
    particles = [];
    player.x = Math.max(60, W * 0.12);
    player.y = H - 80;
    wingman.x = player.x - 60;
    wingman.y = player.y - 40;
    spawnWave(wave);
  }

  // button
  btnStart.addEventListener('click', () => {
    // allow audio resume if needed
    try{ if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch(e){}
    resetGame();
  });

  // init positions
  resetGame();
  requestAnimationFrame(loop);

  // friendly note: preload audio ctx on first user interaction for some browsers
  window.addEventListener('pointerdown', () => {
    try { if (!audioCtx) audioCtx = new AudioCtx(); } catch(e){}
  }, {once:true});

})();

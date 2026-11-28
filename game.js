import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const canvas = document.getElementById('worldCanvas');
const homeScreen = document.getElementById('homeScreen');
const gameScreen = document.getElementById('gameScreen');
const lockNotice = document.getElementById('lockNotice');
const toast = document.getElementById('toast');
const worldTitle = document.getElementById('worldTitle');
const worldSubtitle = document.getElementById('worldSubtitle');
const objectiveText = document.getElementById('objectiveText');
const viewLabel = document.getElementById('viewLabel');
const viewHint = document.getElementById('viewHint');
const helpPanel = document.getElementById('helpPanel');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bbce8);
scene.fog = new THREE.Fog(0x9bbce8, 42, 145);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 260);
camera.position.set(20, 16, 23);

const hemi = new THREE.HemisphereLight(0xdceaff, 0x647184, 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4d9, 2.3);
sun.position.set(-24, 35, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -55;
sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55;
sun.shadow.camera.bottom = -55;
scene.add(sun);

const materials = {};
function mat(color, roughness = 0.88, extra = {}) {
  const key = String(color) + roughness + JSON.stringify(extra);
  if (!materials[key]) materials[key] = new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  return materials[key];
}
const colliders = [];
let worldGroup = new THREE.Group();
scene.add(worldGroup);
let activeWorld = null;
let playing = false;
let firstPerson = false;
let pointerLocked = false;
let lastToast = 0;
const keys = Object.create(null);
const touchKeys = Object.create(null);
const player = { x: 0, y: 0, z: 8, vy: 0, grounded: true, yaw: 0, pitch: -0.08, speed: 8.2 };
let avatar = null;
let previewTime = 0;
let obbyComplete = false;
let lastFrame = performance.now();

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(lastToast);
  lastToast = window.setTimeout(() => toast.classList.remove('show'), 2100);
}
function clearWorld() {
  scene.remove(worldGroup);
  worldGroup.traverse(obj => {
    if (obj.geometry) obj.geometry.dispose();
  });
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  colliders.length = 0;
  avatar = null;
}
function addBox(x, y, z, w, h, d, color, solid = false, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, options.roughness ?? 0.9, options.material ?? {}));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  worldGroup.add(mesh);
  if (solid) colliders.push({ x, z, halfW: w / 2, halfD: d / 2, top: y + h / 2 });
  return mesh;
}
function addSphere(x, y, z, radius, color, options = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), mat(color, options.roughness ?? 0.88, options.material ?? {}));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  worldGroup.add(mesh);
  return mesh;
}
function addCylinder(x, y, z, radiusTop, radiusBottom, height, color, sides = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  worldGroup.add(mesh);
  return mesh;
}
function addCrystal(x, z, height, color, rotation = 0) {
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.15, emissive: color, emissiveIntensity: 0.24 })
  );
  crystal.scale.set(0.8, height, 0.8);
  crystal.position.set(x, height, z);
  crystal.rotation.y = rotation;
  crystal.castShadow = true;
  worldGroup.add(crystal);
  const light = new THREE.PointLight(color, 0.75, 8);
  light.position.set(x, height * 0.7, z);
  worldGroup.add(light);
}
function addTree(x, z, size = 1) {
  addCylinder(x, size * 1.15, z, size * 0.23, size * 0.28, size * 2.3, 0x936a4e, 7);
  const crown = addSphere(x, size * 2.45, z, size * 1.18, 0x58a987);
  crown.scale.set(1, 0.9, 1);
  addSphere(x - size * 0.45, size * 2.25, z + size * 0.15, size * 0.75, 0x70c49d);
}
function addCloud(x, y, z, scale = 1) {
  const group = new THREE.Group();
  const white = mat(0xeaf4ff, 1);
  for (const p of [[0,0,0,1.5],[1.2,0.2,0.2,1.1],[-1.05,0.12,-0.1,1.0],[0.1,0.55,0.08,1.0]]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(p[3], 12, 10), white);
    ball.position.set(p[0], p[1], p[2]);
    group.add(ball);
  }
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  worldGroup.add(group);
}
function addLamp(x, z) {
  addCylinder(x, 2.1, z, 0.08, 0.11, 4.2, 0x394c65, 8);
  addSphere(x, 4.25, z, 0.35, 0xffe5a3, { material: { emissive: 0xffbd68, emissiveIntensity: 0.6 } });
  const light = new THREE.PointLight(0xffd69a, 0.55, 10);
  light.position.set(x, 4.25, z);
  worldGroup.add(light);
}
function buildTown() {
  scene.background.set(0x9bbce8);
  scene.fog.color.set(0x9bbce8);
  const grass = addBox(0, -0.6, 0, 150, 1.2, 150, 0x7cb795, true);
  addBox(0, 0.015, 0, 18, 0.08, 62, 0xb6b6ae);
  addBox(0, 0.02, 0, 62, 0.08, 18, 0xb6b6ae);
  addBox(0, 0.07, 0, 9, 0.08, 9, 0xe6d7b5);
  addCylinder(0, 0.55, 0, 1.8, 1.8, 0.9, 0x8bbed0, 16);
  addCylinder(0, 1.12, 0, 0.75, 0.75, 0.24, 0xd7f0f0, 16);
  const buildings = [
    [-20,-20,9,17,10,0xe9a97d],[-31,-5,8,13,9,0xcbd5e6],
    [19,-19,11,20,12,0x9cb5e8],[31,-5,8,14,9,0xf0d18b],
    [-20,22,10,15,11,0xa9d6be],[20,23,9,16,10,0xd6a9c7]
  ];
  for (const b of buildings) {
    addBox(b[0], b[3]/2, b[1], b[2], b[3], b[4], b[5]);
    addBox(b[0], b[3]+0.25, b[1], b[2]+0.5, 0.5, b[4]+0.5, 0x53647c);
    for (let y=3;y<b[3]-1;y+=4) {
      for (let x=-b[2]/2+2;x<b[2]/2-1;x+=3) addBox(b[0]+x,y,b[1]+b[4]/2+0.06,1.15,1.5,0.12,0x769ab9);
    }
  }
  for (const p of [[-12,-13],[-12,13],[13,-13],[13,13],[-36,13],[36,13],[-37,-22],[36,-22]]) addTree(p[0],p[1],0.8);
  for (const p of [[-8,-4],[8,-4],[-8,5],[8,5],[-28,0],[28,0]]) addLamp(p[0],p[1]);
  for (let i=0;i<8;i++) addCloud(-42+i*12, 18+(i%3)*3, -32-(i%2)*12, 0.8+(i%2)*0.25);
  addBox(-5,0.5,14,4,1,2,0xe6a56e);
  addBox(5,0.5,14,4,1,2,0x8fb3df);
  addBox(-5,1.3,14,0.4,0.7,0.4,0x46546b);
  addBox(5,1.3,14,0.4,0.7,0.4,0x46546b);
  return { x: 0, y: 0, z: 9 };
}
function buildObby() {
  scene.background.set(0x9bc8ed);
  scene.fog.color.set(0x9bc8ed);
  addBox(0,-19,0,230,2,230,0x637a9f,false);
  for (let i=0;i<7;i++) addCloud(-27+i*10, 9+(i%3)*4, -18-(i%2)*12, 1.35);
  const path = [
    [0,0,15,9,8,0xf4a36e],[0,1,4,7,7,0x86d9c1],
    [5,2,-6,7,7,0x8daaff],[-4,1,-16,7,7,0xf3a6cf],
    [4,3,-27,7,7,0xffdf8c],[-5,4,-39,7,7,0x90e0d0],
    [2,5,-51,9,9,0xa8b7ff],[2,5.5,-51,2.5,0.2,0xfff0ad]
  ];
  path.forEach((p,i) => {
    addBox(p[0],p[1]-0.55,p[2],p[3],1.1,p[4],p[5],true);
    if (i>0 && i<7) addBox(p[0],p[1]+0.06,p[2],p[3]*0.6,0.13,p[4]*0.6,0xffffff);
  });
  for (const p of [[-13,-11],[14,-23],[-15,-34],[14,-45]]) {
    addCylinder(p[0],p[1]*0+2,p[1],0.45,0.55,4,0x64799c,8);
    addSphere(p[0],4.5,p[1],0.65,0xffe5a1);
  }
  addCloud(3,13,-56,1.4);
  return { x: 0, y: 0, z: 15 };
}
function buildCave() {
  scene.background.set(0x172b43);
  scene.fog.color.set(0x172b43);
  addBox(0,-0.6,0,150,1.2,150,0x263b4b,true);
  addBox(0,11,-54,150,5,5,0x182a3c);
  addBox(0,11,54,150,5,5,0x182a3c);
  addBox(-54,11,0,5,5,150,0x1b3042);
  addBox(54,11,0,5,5,150,0x1b3042);
  const stalagmites = [
    [-30,-21,9],[-22,18,6],[26,-27,10],[32,13,7],[-38,5,8],[39,36,9],
    [-7,-35,5],[11,32,6],[-17,39,7],[18,-2,8],[0,-45,6]
  ];
  for (const p of stalagmites) {
    addCylinder(p[0],p[2]/2,p[1],0.1,1.15,p[2],0x405364,7);
    addCylinder(p[0],p[2]*0.36,p[1],0.5,0.6,p[2]*0.55,0x536477,7);
  }
  const crystals = [
    [-8,-12,5,0x5cf0d6],[-18,3,7,0x9c8dff],[12,-21,8,0x71d8ff],
    [23,5,6,0x75efc0],[5,25,5,0xc49aff],[-29,-30,4,0x6cebd5],
    [34,-32,7,0xa69aff],[-33,31,6,0x70dfff],[0,0,4,0x8df0cd],
    [28,30,5,0x8c9bff]
  ];
  crystals.forEach((p,i)=>addCrystal(p[0],p[1],p[2],p[3],i*0.7));
  for (const p of [[-37,-36],[35,-33],[-38,34],[38,32],[0,-42],[0,40]]) {
    const light = new THREE.PointLight(0x66cfff, 1.1, 25);
    light.position.set(p[0],4,p[1]);
    worldGroup.add(light);
  }
  return { x: 0, y: 0, z: 10 };
}
function makeAvatar() {
  const group = new THREE.Group();
  const blue = mat(0x5e84db);
  const yellow = mat(0xf0c58d);
  const dark = mat(0x27354e);
  const white = mat(0xf4f5f7);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95,1.05,0.48),blue);
  torso.position.y=1.35; torso.castShadow=true; group.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.78,0.76,0.76),yellow);
  head.position.y=2.28; head.castShadow=true; group.add(head);
  const eyeMat=mat(0x202a3e);
  for (const x of [-0.19,0.19]) {
    const eye=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.08,0.035),eyeMat);
    eye.position.set(x,2.34,0.395); group.add(eye);
  }
  const smile=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.035,0.035),mat(0x9c5c57));
  smile.position.set(0,2.15,0.4);group.add(smile);
  for(const x of [-0.64,0.64]){
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.29,0.92,0.34),yellow);
    arm.position.set(x,1.4,0);arm.castShadow=true;group.add(arm);
  }
  for(const x of [-0.25,0.25]){
    const leg=new THREE.Mesh(new THREE.BoxGeometry(0.36,0.85,0.4),dark);
    leg.position.set(x,0.43,0);leg.castShadow=true;group.add(leg);
    const shoe=new THREE.Mesh(new THREE.BoxGeometry(0.4,0.18,0.52),white);
    shoe.position.set(x,0.08,-0.04);shoe.castShadow=true;group.add(shoe);
  }
  group.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  worldGroup.add(group);
  return group;
}
function buildWorld(name) {
  clearWorld();
  obbyComplete = false;
  let spawn;
  if(name==='town') spawn=buildTown();
  else if(name==='obby') spawn=buildObby();
  else spawn=buildCave();
  avatar=makeAvatar();
  player.x=spawn.x;player.y=spawn.y;player.z=spawn.z;
  player.vy=0;player.grounded=true;player.yaw=0;player.pitch=-0.08;
  firstPerson=false;
  updateViewUI();
}
function getGroundHeight(x,z,feetY) {
  let best = -Infinity;
  for (const c of colliders) {
    if (Math.abs(x-c.x) <= c.halfW+0.1 && Math.abs(z-c.z) <= c.halfD+0.1) {
      if (feetY <= c.top+0.28 && feetY >= c.top-1.15) best=Math.max(best,c.top);
    }
  }
  return best;
}
function respawn() {
  if(activeWorld==='obby'){player.x=0;player.y=0;player.z=15;}
  else if(activeWorld==='cave'){player.x=0;player.y=0;player.z=10;}
  else {player.x=0;player.y=0;player.z=9;}
  player.vy=0;player.grounded=true;
  showToast('Back at the starting point!');
}
function updateViewUI() {
  viewLabel.textContent=firstPerson?'First person':'Third person';
  viewHint.textContent=firstPerson?'FIRST PERSON VIEW':'THIRD PERSON VIEW';
  if(avatar) avatar.visible=!firstPerson;
}
function toggleHud(force) {
  if (!playing) return;
  const shouldHide = typeof force === 'boolean' ? force : !gameScreen.classList.contains('hud-hidden');
  gameScreen.classList.toggle('hud-hidden', shouldHide);
  const button = document.getElementById('hudToggle');
  button.setAttribute('aria-expanded', String(!shouldHide));
  button.setAttribute('aria-label', shouldHide ? 'Show game interface' : 'Hide game interface');
  button.innerHTML = shouldHide ? '☰ <span>UI</span>' : '× <span>Hide UI</span>';
}

function toggleView() {
  if(!playing)return;
  firstPerson=!firstPerson;
  updateViewUI();
  showToast(firstPerson?'First person view':'Third person view');
}
function setPlayingWorld(name) {
  const data={
    town:{title:'Blocktown Hangout',sub:'A little place to explore',objective:'Explore the neighborhood'},
    obby:{title:'Cloudstep Obby',sub:'Jump your way through the clouds',objective:'Reach the golden platform'},
    cave:{title:'Crystal Cove',sub:'Find your way through the glow',objective:'Explore the crystal cavern'}
  }[name];
  activeWorld=name;
  playing=true;
  buildWorld(name);
  worldTitle.textContent=data.title;
  worldSubtitle.textContent=data.sub;
  objectiveText.textContent=data.objective;
  homeScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameScreen.classList.add('clean-mode');
  gameScreen.classList.add('hud-hidden');
  toggleHud(true);
  helpPanel.classList.add('hidden');
  updateViewUI();
  updateLockNotice();
  requestMouseLock();
}
function backToHome() {
  playing=false;activeWorld=null;
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  gameScreen.classList.add('hidden');
  gameScreen.classList.remove('clean-mode');
  gameScreen.classList.remove('hud-hidden');
  homeScreen.classList.remove('hidden');
  helpPanel.classList.add('hidden');
  lockNotice.classList.remove('visible');
  showToast('Pick another world!');
}
function requestMouseLock() {
  if(!playing)return;
  if(canvas.requestPointerLock) {
    try{const result=canvas.requestPointerLock();if(result&&result.catch)result.catch(()=>{});}catch(e){}
  }
  updateLockNotice();
}
function updateLockNotice() {
  pointerLocked=document.pointerLockElement===canvas;
  if(playing&&!pointerLocked)lockNotice.classList.add('visible');
  else lockNotice.classList.remove('visible');
}
document.addEventListener('pointerlockchange',updateLockNotice);
canvas.addEventListener('click',()=>{if(playing&&!pointerLocked)requestMouseLock();});
document.getElementById('backHome').addEventListener('click',backToHome);
document.getElementById('viewToggle').addEventListener('click',toggleView);
document.getElementById('hudToggle').addEventListener('click',()=>toggleHud());
document.getElementById('helpButton').addEventListener('click',()=>helpPanel.classList.toggle('hidden'));
document.getElementById('closeHelp').addEventListener('click',()=>helpPanel.classList.add('hidden'));
document.querySelectorAll('[data-world]').forEach(button=>button.addEventListener('click',()=>setPlayingWorld(button.dataset.world)));
document.querySelectorAll('.filter-chip').forEach(button=>{
  button.addEventListener('click',()=>{
    document.querySelectorAll('.filter-chip').forEach(b=>b.classList.remove('selected'));
    button.classList.add('selected');
    const filter=button.dataset.filter;
    document.querySelectorAll('.game-card').forEach(card=>{
      card.classList.toggle('filtered-out',filter!=='all'&&card.dataset.category!==filter);
    });
  });
});
document.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(key))event.preventDefault();
  keys[key]=true;
  if(key==='v'&&!event.repeat)toggleView();
  if(key==='h'&&!event.repeat&&playing)toggleHud();
});
document.addEventListener('keyup',event=>{keys[event.key.toLowerCase()]=false;});
window.addEventListener('blur',()=>{for(const k of Object.keys(keys))keys[k]=false;for(const k of Object.keys(touchKeys))touchKeys[k]=false;});
document.addEventListener('mousemove',event=>{
  if(!playing||!pointerLocked)return;
  player.yaw-=event.movementX*0.0023;
  player.pitch-=event.movementY*0.0019;
  player.pitch=Math.max(-1.25,Math.min(1.1,player.pitch));
});
let dragPoint=null;
canvas.addEventListener('pointerdown',event=>{
  if(!playing||event.pointerType==='mouse'||pointerLocked)return;
  dragPoint={x:event.clientX,y:event.clientY};
});
canvas.addEventListener('pointermove',event=>{
  if(!playing||!dragPoint||pointerLocked)return;
  const dx=event.clientX-dragPoint.x,dy=event.clientY-dragPoint.y;
  player.yaw-=dx*0.006;player.pitch=Math.max(-1.1,Math.min(0.7,player.pitch-dy*0.005));
  dragPoint={x:event.clientX,y:event.clientY};
});
canvas.addEventListener('pointerup',()=>{dragPoint=null;});
document.querySelectorAll('[data-touch]').forEach(button=>{
  const name=button.dataset.touch;
  const down=e=>{e.preventDefault();touchKeys[name]=true;};
  const up=e=>{e.preventDefault();touchKeys[name]=false;};
  button.addEventListener('pointerdown',down);
  button.addEventListener('pointerup',up);
  button.addEventListener('pointerleave',up);
  button.addEventListener('pointercancel',up);
});
function pressed(...names){return names.some(name=>keys[name]||touchKeys[name]);}
function updatePlayer(dt) {
  const forward=(pressed('w','arrowup','forward')?1:0)-(pressed('s','arrowdown','back')?1:0);
  const side=(pressed('d','arrowright','right')?1:0)-(pressed('a','arrowleft','left')?1:0);
  const length=Math.hypot(forward,side)||1;
  const f=forward/length,s=side/length;
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw);
  const speed=pressed('shift')?12.5:8.2;
  player.x+=(fx*f+rx*s)*speed*dt;
  player.z+=(fz*f+rz*s)*speed*dt;

  if(player.grounded&&(pressed(' ','jump'))){player.vy=10.8;player.grounded=false;}
  player.vy-=27*dt;
  player.y+=player.vy*dt;
  const ground=getGroundHeight(player.x,player.z,player.y);
  if(ground!==-Infinity&&player.vy<=0){
    player.y=ground;player.vy=0;player.grounded=true;
  }else player.grounded=false;
  if(player.y < -23)respawn();
  if(activeWorld==='obby'&&!obbyComplete&&Math.abs(player.x-2)<4.5&&Math.abs(player.z+51)<4.5&&player.y>=4.5){
    obbyComplete=true;
    objectiveText.textContent='You finished the obby!';
    showToast('Cloudstep complete! Nice jumping.');
  }

  if(avatar){
    avatar.position.set(player.x,player.y,player.z);
    avatar.rotation.y=player.yaw;
    avatar.visible=!firstPerson;
  }
}
function updateCamera() {
  if(!playing){
    previewTime+=0.0016;
    camera.position.set(Math.cos(previewTime)*24,13+Math.sin(previewTime*1.8)*2,Math.sin(previewTime)*25);
    camera.lookAt(0,4,0);
    return;
  }
  if(firstPerson){
    camera.position.set(player.x,player.y+1.58,player.z);
    camera.rotation.order='YXZ';
    camera.rotation.y=player.yaw;
    camera.rotation.x=player.pitch;
    camera.rotation.z=0;
  }else{
    const distance=5.8;
    const height=2.8+Math.max(0,player.pitch)*1.2;
    camera.position.set(
      player.x+Math.sin(player.yaw)*distance,
      player.y+height,
      player.z+Math.cos(player.yaw)*distance
    );
    const lookDistance=7;
    const target=new THREE.Vector3(
      player.x-Math.sin(player.yaw)*lookDistance,
      player.y+1.4+Math.sin(player.pitch)*2.5,
      player.z-Math.cos(player.yaw)*lookDistance
    );
    camera.lookAt(target);
  }
}
function animate(now) {
  requestAnimationFrame(animate);
  const dt=Math.min((now-lastFrame)/1000,0.045);
  lastFrame=now;
  if(playing)updatePlayer(dt);
  updateCamera();
  renderer.render(scene,camera);
}
requestAnimationFrame(animate);

window.addEventListener('resize',()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));
});

// The menu opens with a small Blocktown preview behind the game cards.
activeWorld='town';
buildWorld('town');
activeWorld=null;
if(avatar)avatar.visible=false;

import * as THREE from "three";

export function createRunnerGame(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x91d9f4);
  scene.fog = new THREE.Fog(0x91d9f4, 25, 95);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 150);
  camera.position.set(0, 5.3, 10.5);
  camera.lookAt(0, 1.1, -5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a668a, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-5, 12, 7); sun.castShadow = true; scene.add(sun);

  const mat = (color, roughness=.75) => new THREE.MeshStandardMaterial({ color, roughness });
  const grassMat = mat(0x3aaf86), roadMat = mat(0x303c59), lineMat = mat(0xf5f5ff);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), grassMat);
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.08; ground.position.z = -45; ground.receiveShadow = true; scene.add(ground);
  const road = new THREE.Mesh(new THREE.BoxGeometry(9, .16, 130), roadMat);
  road.position.set(0, 0, -48); road.receiveShadow = true; scene.add(road);

  const laneMarkers = [];
  for (let z=8; z>-112; z-=5) {
    for (const x of [-1.5,1.5]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(.07,.025,2.2), lineMat);
      m.position.set(x,.095,z); scene.add(m); laneMarkers.push(m);
    }
  }
  const sideBlocks=[];
  for(let z=5;z>-110;z-=9) for(const x of [-6,6]) {
    const block=new THREE.Mesh(new THREE.BoxGeometry(1.3,THREE.MathUtils.randFloat(1.3,3.2),1.5),mat(x<0?0x5b8bd9:0xf5a65b));
    block.position.set(x,block.geometry.parameters.height/2,z); block.castShadow=true; scene.add(block); sideBlocks.push(block);
  }

  // Avatar estilizado feito com primitivas, sem baixar modelos externos.
  const avatar = new THREE.Group(); scene.add(avatar);
  const skin=mat(0xffc89b), shirt=mat(0x8b5cf6), pants=mat(0x172554), shoe=mat(0x22d3ee), dark=mat(0x25304b);
  function capsule(radius,length,material) {
    const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(radius,length,4,8),material);
    mesh.castShadow=true; return mesh;
  }
  const torso=capsule(.34,.62,shirt); torso.position.y=1.28; avatar.add(torso);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.25,20,16),skin); head.position.y=2.05; head.castShadow=true; avatar.add(head);
  const hair=new THREE.Mesh(new THREE.SphereGeometry(.255,16,10,0,Math.PI*2,0,Math.PI*.55),dark); hair.position.y=2.12; avatar.add(hair);
  const arms=[], legs=[];
  for(const side of [-1,1]) {
    const arm=capsule(.105,.48,skin); arm.position.set(side*.43,1.34,0); arm.rotation.z=side*-.45; avatar.add(arm); arms.push(arm);
    const leg=capsule(.14,.55,pants); leg.position.set(side*.18,.59,0); avatar.add(leg);
    const foot=new THREE.Mesh(new THREE.BoxGeometry(.25,.13,.42),shoe); foot.position.set(side*.18,.13,.1); foot.castShadow=true; avatar.add(foot);
    legs.push({leg,foot,side});
  }
  avatar.position.set(0,0,2.5);

  const obstacles=[];
  const obstacleColors=[0xff5f6d,0xffc857,0x4cc9f0];
  function makeObstacle(z) {
    const lane=THREE.MathUtils.randInt(-1,1);
    const height=Math.random()>.45?1.05:.55;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(.85,height,.7),mat(obstacleColors[THREE.MathUtils.randInt(0,2)]));
    mesh.position.set(lane*3,height/2+.1,z); mesh.castShadow=true; mesh.receiveShadow=true; scene.add(mesh);
    obstacles.push({mesh,lane,hit:false});
  }
  for(let i=0;i<8;i++) makeObstacle(-18-i*13);

  const clock=new THREE.Clock();
  let controls={run:0,lane:0,jump:false}, started=false, paused=false, distance=0, score=0, speed=0, jumpY=0, jumpVelocity=0;
  let lastSpawn=-25;
  const $=id=>document.getElementById(id);

  function resize() {
    const w=container.clientWidth||800, h=container.clientHeight||500;
    camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.setSize(w,h,false);
  }
  new ResizeObserver(resize).observe(container); resize();

  function setControls(value) { controls={...controls,...value}; }
  function start(){started=true;paused=false;}
  function pause(){paused=true;}
  function togglePause(){paused=!paused; return paused;}

  function update(dt) {
    if(started && !paused) {
      const targetSpeed=4+controls.run*17;
      speed=THREE.MathUtils.damp(speed,targetSpeed,2.8,dt);
      distance+=speed*dt*.75;
      score=Math.floor(distance*2);
      $("distance").textContent=Math.floor(distance)+" m";
      $("speed").textContent=Math.round(speed*1.7)+" km/h";
      $("score").textContent=score.toString();

      const targetX=controls.lane*3;
      avatar.position.x=THREE.MathUtils.damp(avatar.position.x,targetX,7,dt);
      const runningPhase=performance.now()*.012*Math.max(.35,speed/7);
      legs.forEach(({leg,foot,side})=>{
        const swing=Math.sin(runningPhase+(side===-1?Math.PI:0))*Math.min(1,speed/7)*.72;
        leg.rotation.x=swing; foot.rotation.x=swing;
      });
      arms.forEach((arm,i)=>{arm.rotation.x=-Math.sin(runningPhase+(i?Math.PI:0))*.48;});
      avatar.position.y=jumpY;
      if(controls.jump && jumpY===0) jumpVelocity=6.3;
      if(jumpVelocity!==0 || jumpY>0) {
        jumpY=Math.max(0,jumpY+jumpVelocity*dt);
        jumpVelocity-=17*dt;
        if(jumpY===0) jumpVelocity=0;
      }
      avatar.position.y=jumpY;
      avatar.rotation.z=THREE.MathUtils.damp(avatar.rotation.z,-controls.lane*.06,5,dt);

      const travel=speed*dt;
      laneMarkers.forEach(m=>{m.position.z+=travel;if(m.position.z>10)m.position.z-=120;});
      sideBlocks.forEach(m=>{m.position.z+=travel;if(m.position.z>10)m.position.z-=117;});
      obstacles.forEach(o=>{
        o.mesh.position.z+=travel;
        if(!o.hit && o.mesh.position.z>1.8 && o.mesh.position.z<3.1) {
          const sameLane=Math.abs(avatar.position.x-o.mesh.position.x)<1.25;
          const jumped=jumpY>.8;
          if(sameLane&&!jumped){o.hit=true;speed*=.45;showHit();}
          else if(sameLane&&jumped){o.hit=true;score+=100;}
        }
        if(o.mesh.position.z>12){scene.remove(o.mesh);o.mesh.geometry.dispose();o.mesh.material.dispose();o.remove=true;}
      });
      for(let i=obstacles.length-1;i>=0;i--) if(obstacles[i].remove) obstacles.splice(i,1);
      if(obstacles.length<8) makeObstacle(-105);
    } else if(!started) {
      avatar.position.y=Math.sin(performance.now()*.0015)*.035;
    }
    camera.position.x=THREE.MathUtils.damp(camera.position.x,avatar.position.x*.24,2,dt);
    camera.lookAt(avatar.position.x*.18,1,-5);
    renderer.render(scene,camera);
  }
  let hitUntil=0;
  function showHit(){hitUntil=performance.now()+450; const msg=document.querySelector("#message");msg.textContent="Ops! Obstáculo!";msg.classList.add("show");setTimeout(()=>msg.classList.remove("show"),500);}
  return {setControls,start,pause,togglePause,update};
}

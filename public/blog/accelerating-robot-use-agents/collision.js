import * as THREE from "./vendor/three/three.module.min.js";
import { OrbitControls } from "./vendor/three/OrbitControls.js";

export async function showApproaches(figure) {
  const response = await fetch("media/collision-scene.json");
  if (!response.ok) throw new Error("Could not load arm geometry");
  const data = await response.json();
  const pair = figure.querySelector(".approach-pair");
  const toggle = figure.querySelector(".approach-toggle");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const panes = [...figure.querySelectorAll(".approach-view")];
  const stages = [];
  const frameCount = Math.min(...data.tracks.map(track => track.length));
  let wantsPlayback = !preference.matches, visible = false, request = 0, previous, progress = 0;
  function geometry(part) {
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.Float32BufferAttribute(part.vertices, 3));
    mesh.setIndex(part.faces);
    mesh.computeVertexNormals();
    return mesh;
  }
  const shapes = data.parts.map(geometry);
  const fruit = geometry(data.banana);
  const cube = new THREE.BoxGeometry(.0595,.0595,.0595);
  const add = (scene, shape, color) => {
    const mesh = new THREE.Mesh(shape,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide}));
    scene.add(mesh);
    return mesh;
  };

  for (const pane of panes) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f4ef);
    const renderer = new THREE.WebGLRenderer({antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    pane.append(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(34,1,.01,6);
    camera.up.set(0,0,1);
    // Z is the height above the tabletop. A slight Y offset keeps the top view oriented with +X to the right.
    camera.position.set(.245, .009, 1.19);
    const controls = new OrbitControls(camera,renderer.domElement);
    controls.target.set(.245,.01,.14);
    controls.enablePan = false;
    controls.minDistance = .42;
    controls.maxDistance = 1.8;
    controls.maxPolarAngle = Math.PI*.49;
    controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff,0x969786,2.3));
    const key = new THREE.DirectionalLight(0xffffff,2.2);
    key.position.set(-.3,.5,1.5);
    scene.add(key);
    const floor = new THREE.GridHelper(2,20,0xc1c7ba,0xd3d9ce);
    floor.rotation.x = Math.PI/2;
    scene.add(floor);
    add(scene,fruit,0xe7b621);
    for (let i=0;i<6;i++) {
      add(scene,cube,i%2 ? 0xb58957 : 0xe3bf89).position.set(...data.tower,.03+.06*i);
    }
    const arm = data.parts.map((part,i)=>add(scene,shapes[i],part.name.startsWith("tip") ? 0x238575 : 0x647880));
    stages.push({scene,renderer,camera,controls,arm,pane});
  }
  function draw() {
    const frame = Math.floor(progress);
    stages.forEach(({scene,renderer,camera,arm,pane},i)=>{
      const {pose,hits} = data.tracks[i][frame];
      arm.forEach((part,j)=>{
        part.position.fromArray(pose[j]);
        part.quaternion.fromArray(pose[j],3);
        part.material.emissive.setHex(hits.includes(data.parts[j].name) ? 0xbc291c : 0);
      });
      pane.nextElementSibling.textContent = hits.length ? "Tower contact · " + hits.map(s=>s.replace("link","link ")).join(", ") : "Clear of tower";
      renderer.render(scene,camera);
    });
  }
  for (const stage of stages) {
    stage.controls.addEventListener("change",()=>{
      for (const other of stages.filter(s=>s!==stage)){
        other.camera.position.copy(stage.camera.position);
        other.camera.quaternion.copy(stage.camera.quaternion);
      }
      draw();
    });
    new ResizeObserver(()=>{
      const {width,height} = stage.pane.getBoundingClientRect();
      const firstPane = panes[0].getBoundingClientRect();
      toggle.style.top = `${firstPane.top - pair.getBoundingClientRect().top + firstPane.height / 2}px`;
      stage.renderer.setSize(width,height,false);
      stage.camera.aspect=width/height;
      stage.camera.updateProjectionMatrix();
      draw();
    }).observe(stage.pane);
  }
  function tick(now) {
    progress=(progress+(now-(previous??now))*.018)%frameCount;
    previous=now;
    draw();
    request=requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(request);
    previous=undefined;
    const playing = wantsPlayback && visible && !document.hidden;
    const label = playing ? "Pause approach" : "Play approach";
    toggle.dataset.playing = String(playing);
    toggle.setAttribute("aria-pressed", String(playing));
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    if(playing) request=requestAnimationFrame(tick);
  }
  toggle.addEventListener("pointerdown", event => event.stopPropagation());
  toggle.addEventListener("click",event=>{
    event.stopPropagation();
    wantsPlayback=!wantsPlayback;
    update();
  });
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();}).observe(figure);
  document.addEventListener("visibilitychange",update);
  preference.addEventListener("change",()=>{
    if(preference.matches) wantsPlayback=false;
    update();
  });
  figure.classList.add("interactive");
  toggle.hidden=false;
  update();
  draw();
}

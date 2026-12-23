import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

export const HUB_APPS = [
  {
    id: 'mri',
    title: 'MRI Prep Sim',
    category: 'Medical Prep',
    devices: 'Meta Quest VR • iPad',
    desc: 'First-person MRI experience: lay back, slide into the starry tunnel, hear realistic sounds, and practice holding still.',
    url: 'https://rileytechstudio.github.io/mri-sim-webxr/',
    accent: '#38bdf8'
  },
  {
    id: 'portal',
    title: 'Main Studio Portal',
    category: 'Portal',
    devices: 'All Devices',
    desc: 'Return to the Riley Tech Studio main homepage and tools.',
    url: '../index.html',
    accent: '#a78bfa'
  }
];

export class BeatSaberVRHub {
  constructor(container, { onSelectApp, onLaunchApp, onFilterChange, onVRChange } = {}) {
    this.container = container;
    this.onSelectApp = onSelectApp;
    this.onLaunchApp = onLaunchApp;
    this.onFilterChange = onFilterChange;
    this.onVRChange = onVRChange;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090714);
    this.scene.fog = new THREE.FogExp2(0x090714, 0.045);

    this.camera = new THREE.PerspectiveCamera(65, container.clientWidth / container.clientHeight, 0.05, 60);
    this.camera.position.set(0, 1.5, 0);

    this.rig = new THREE.Group();
    this.rig.add(this.camera);
    this.scene.add(this.rig);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.xr.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.raycaster = new THREE.Raycaster();
    this.interactiveMeshes = [];
    this.currentFilter = 'All';
    this.filteredApps = [...HUB_APPS];
    this.selectedIndex = 0;
    this.stagingOnly = false;

    this._buildStage();
    this._buildFloatingPanels();
    this._buildStagingSign();
    this._buildVRControllers();
    this._buildFadeSphere();
    this._bindEvents();

    this.refreshPanels();
    this.resumeLoop();
  }

  pauseLoop() {
    this.renderer.setAnimationLoop(null);
  }

  resumeLoop() {
    this.renderer.setAnimationLoop((t) => this._animate(t));
  }

  _buildStage() {
    const hemi = new THREE.HemisphereLight(0x818cf8, 0x0f172a, 0.9);
    this.scene.add(hemi);

    // Clean horizon grid floor
    const grid = new THREE.GridHelper(40, 40, 0x38bdf8, 0x1e1b4b);
    grid.position.y = 0;
    this.scene.add(grid);

    // 360-degree Rainbow Bamboo Forest of slender glowing vertical pillars
    const rainbow = [0x38bdf8, 0x34d399, 0xa3e635, 0xfacc15, 0xfb923c, 0xf472b6, 0xa78bfa];
    const ringGeo = new THREE.TorusGeometry(0.11, 0.015, 6, 16);

    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2 + (i % 3) * 0.08;
      const radius = 4.2 + (i % 5) * 1.9 + ((i * 7) % 10) * 0.15;
      const height = 4.5 + ((i * 13) % 7) * 1.1;
      const color = rainbow[i % rainbow.length];

      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.095, height, 10),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.48 })
      );
      stalk.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
      this.scene.add(stalk);

      // Subtle bamboo node rings along each stalk
      for (let y = 1.2; y < height - 0.5; y += 1.4) {
        const node = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 })
        );
        node.rotation.x = Math.PI / 2;
        node.position.set(stalk.position.x, y, stalk.position.z);
        this.scene.add(node);
      }
    }

    // Drifting ambient stars
    const starGeo = new THREE.BufferGeometry();
    const verts = [];
    for (let i = 0; i < 240; i++) {
      verts.push((Math.random() - 0.5) * 28, 0.8 + Math.random() * 10, -2 - Math.random() * 24);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.06 }));
    this.scene.add(this.stars);
  }

  _makeButtonPlane(w, h, drawFn, action) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * 512);
    canvas.height = Math.round(h * 512);
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    mesh.userData = { canvas, ctx, tex, drawFn, action };
    drawFn(ctx, canvas.width, canvas.height);
    tex.needsUpdate = true;
    this.interactiveMeshes.push(mesh);
    return mesh;
  }

  _buildFloatingPanels() {
    this.menuGroup = new THREE.Group();
    this.menuGroup.position.set(0, 1.48, -2.15);
    this.menuGroup.visible = false; // Shown inside WebXR VR sessions; 2D DOM handles touch/desktop
    this.scene.add(this.menuGroup);

    // Left Wing: Category Filters
    this.leftWing = new THREE.Group();
    this.leftWing.position.set(-1.32, 0, 0.25);
    this.leftWing.rotation.y = 0.38;
    this.menuGroup.add(this.leftWing);

    this.filterButtons = [];
    const filters = ['All', 'Medical Prep', 'Games'];
    filters.forEach((f, idx) => {
      const btn = this._makeButtonPlane(
        0.72,
        0.18,
        (ctx, w, h) => this._drawPill(ctx, w, h, f === 'All' ? 'All Apps' : f, this.currentFilter === f, '#38bdf8'),
        { type: 'filter', value: f }
      );
      btn.position.set(0, 0.24 - idx * 0.22, 0);
      this.leftWing.add(btn);
      this.filterButtons.push(btn);
    });

    // Center Wing: App Carousel List (up to 5 visible tiles)
    this.centerWing = new THREE.Group();
    this.menuGroup.add(this.centerWing);
    this.appButtons = [];

    for (let i = 0; i < 5; i++) {
      const btn = this._makeButtonPlane(
        1.15,
        0.19,
        () => {},
        { type: 'select', index: i }
      );
      btn.position.set(0, 0.42 - i * 0.21, 0);
      this.centerWing.add(btn);
      this.appButtons.push(btn);
    }

    // Right Wing: Selected App Preview + LAUNCH button
    this.rightWing = new THREE.Group();
    this.rightWing.position.set(1.32, 0, 0.25);
    this.rightWing.rotation.y = -0.38;
    this.menuGroup.add(this.rightWing);

    this.detailPlane = this._makeButtonPlane(0.92, 0.62, () => {}, null);
    this.detailPlane.position.set(0, 0.14, 0);
    this.rightWing.add(this.detailPlane);

    this.launchBtn = this._makeButtonPlane(
      0.92,
      0.22,
      (ctx, w, h) => this._drawPill(ctx, w, h, 'LAUNCH EXPERIENCE', true, '#06d6a0'),
      { type: 'launch' }
    );
    this.launchBtn.position.set(0, -0.34, 0.02);
    this.rightWing.add(this.launchBtn);
  }

  _buildStagingSign() {
    this.stagingCanvas = document.createElement('canvas');
    this.stagingCanvas.width = 640;
    this.stagingCanvas.height = 180;
    this.stagingCtx = this.stagingCanvas.getContext('2d');
    this.stagingTex = new THREE.CanvasTexture(this.stagingCanvas);

    this.stagingSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.39),
      new THREE.MeshBasicMaterial({ map: this.stagingTex, transparent: true })
    );
    this.stagingSign.position.set(0, 1.5, -2.4);
    this.stagingSign.visible = false;
    this.scene.add(this.stagingSign);
    this.setStagingStatus('Paired with iPad (v1.5)', 'Waiting for your specialist to start...');
  }

  setStagingOnly(enabled) {
    this.stagingOnly = Boolean(enabled);
    this.menuGroup.visible = !this.stagingOnly;
    this.stagingSign.visible = this.stagingOnly;
    if (this._controllers) {
      this._controllers.forEach((c) => { c.visible = !this.stagingOnly; });
    }
  }

  setStagingStatus(title, sub) {
    const ctx = this.stagingCtx;
    const w = this.stagingCanvas.width;
    const h = this.stagingCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 26);
    ctx.fill();
    ctx.strokeStyle = '#06d6a0';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 76);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(sub, w / 2, 126);
    this.stagingTex.needsUpdate = true;
  }

  _drawPill(ctx, w, h, label, active, color) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = active ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 18);
    ctx.fill();
    ctx.strokeStyle = active ? color : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = active ? 6 : 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2);
  }

  _drawAppRow(ctx, w, h, app, selected) {
    ctx.clearRect(0, 0, w, h);
    if (!app) return;
    ctx.fillStyle = selected ? 'rgba(22, 34, 62, 0.96)' : 'rgba(15, 23, 42, 0.76)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 18);
    ctx.fill();
    ctx.strokeStyle = selected ? app.accent : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = selected ? 6 : 2;
    ctx.stroke();

    ctx.fillStyle = app.accent;
    ctx.fillRect(16, 18, 10, h - 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(app.title, 40, 42);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`${app.category}  •  ${app.devices}`, 40, 74);
  }

  _drawDetail(ctx, w, h, app) {
    ctx.clearRect(0, 0, w, h);
    if (!app) return;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 22);
    ctx.fill();
    ctx.strokeStyle = app.accent;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = app.accent;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(app.category.toUpperCase(), 28, 46);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.fillText(app.title, 28, 92);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px system-ui, sans-serif';
    this._wrapText(ctx, app.desc, 28, 142, w - 56, 30);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(app.devices, 28, h - 28);
  }

  _wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    for (const word of words) {
      const test = line + word + ' ';
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = word + ' ';
        y += lineHeight;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, x, y);
  }

  setFilter(filter) {
    this.currentFilter = filter;
    this.filteredApps = filter === 'All' ? [...HUB_APPS] : HUB_APPS.filter((a) => a.category === filter);
    this.selectedIndex = 0;
    this.refreshPanels();
    this.onFilterChange?.(filter, this.filteredApps);
  }

  selectIndex(idx) {
    if (idx < 0 || idx >= this.filteredApps.length) return;
    this.selectedIndex = idx;
    this.refreshPanels();
    this.onSelectApp?.(this.filteredApps[idx]);
  }

  refreshPanels() {
    for (const btn of this.filterButtons) {
      const { ctx, canvas, tex, drawFn } = btn.userData;
      drawFn(ctx, canvas.width, canvas.height);
      tex.needsUpdate = true;
    }

    this.appButtons.forEach((btn, i) => {
      const app = this.filteredApps[i] || null;
      btn.visible = Boolean(app);
      const { ctx, canvas, tex } = btn.userData;
      this._drawAppRow(ctx, canvas.width, canvas.height, app, i === this.selectedIndex);
      tex.needsUpdate = true;
    });

    const selectedApp = this.filteredApps[this.selectedIndex];
    const { ctx, canvas, tex } = this.detailPlane.userData;
    this._drawDetail(ctx, canvas.width, canvas.height, selectedApp);
    tex.needsUpdate = true;
  }

  _buildVRControllers() {
    const factory = new XRControllerModelFactory();
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -5)
    ]);
    const rayMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
    this._controllers = [];

    for (let i = 0; i < 2; i++) {
      const c = this.renderer.xr.getController(i);
      c.add(new THREE.Line(rayGeo, rayMat));
      c.addEventListener('selectstart', () => {
        if (!this.stagingOnly) this._onVRSelect(c);
      });
      this.rig.add(c);
      this._controllers.push(c);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(factory.createControllerModel(grip));
      this.rig.add(grip);
    }
  }

  _onVRSelect(controller) {
    const mat = new THREE.Matrix4().identity().extractRotation(controller.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(mat);

    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
    if (!hits.length) return;
    const action = hits[0].object.userData.action;
    if (!action) return;

    if (action.type === 'filter') this.setFilter(action.value);
    else if (action.type === 'select') this.selectIndex(action.index);
    else if (action.type === 'launch') {
      const app = this.filteredApps[this.selectedIndex];
      if (app) this.onLaunchApp?.(app);
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });

    this.renderer.xr.addEventListener('sessionstart', () => {
      this.menuGroup.visible = !this.stagingOnly;
      this.stagingSign.visible = this.stagingOnly;
      this.onVRChange?.(true);
    });
    this.renderer.xr.addEventListener('sessionend', () => {
      this.menuGroup.visible = false;
      this.stagingSign.visible = false;
      this.onVRChange?.(false);
    });
  }

  _buildFadeSphere() {
    this._fadeAlpha = 0;
    this._fadeTarget = 0;
    this._fadeResolve = null;
    this._fadeMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), this._fadeMat);
    sphere.renderOrder = 9999;
    this.camera.add(sphere);
  }

  fadeTo(targetAlpha) {
    this._fadeTarget = targetAlpha;
    return new Promise((resolve) => {
      this._fadeResolve = resolve;
      setTimeout(() => {
        if (this._fadeResolve === resolve) {
          this._fadeAlpha = targetAlpha;
          this._fadeMat.opacity = targetAlpha;
          this._fadeResolve = null;
          resolve();
        }
      }, 420);
    });
  }

  _animate(time) {
    const t = time * 0.001;
    if (this.stars) {
      this.stars.rotation.z = Math.sin(t * 0.05) * 0.05;
    }
    this.menuGroup.position.y = 1.48 + Math.sin(t * 1.2) * 0.018;

    if (Math.abs(this._fadeTarget - this._fadeAlpha) > 0.005) {
      this._fadeAlpha += (this._fadeTarget - this._fadeAlpha) * 0.16;
      this._fadeMat.opacity = this._fadeAlpha;
    } else if (this._fadeResolve) {
      this._fadeAlpha = this._fadeTarget;
      this._fadeMat.opacity = this._fadeAlpha;
      const r = this._fadeResolve;
      this._fadeResolve = null;
      r();
    }

    this.renderer.render(this.scene, this.camera);
  }
}

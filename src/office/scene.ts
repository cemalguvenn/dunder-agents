import * as THREE from "three";
import { AgentKey, AGENT_PROFILES } from "../types";
import { CharacterRig, createCharacterRig, updateCharacterRig } from "./characters";
import { PrankFX } from "./pranks";

export const OFFICE_SPOTS = {
  serverRack: new THREE.Vector3(4.2, 0, -0.2),
  coffeeBar: new THREE.Vector3(-4.2, 0, -0.3),
  napCouch: new THREE.Vector3(-4.1, 0, -2.1),
  whiteboard: new THREE.Vector3(0, 0, -3.1),
};

export class OfficeScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly characters = new Map<AgentKey, CharacterRig>();
  readonly pranks: PrankFX;

  private host: HTMLElement;
  private clock = new THREE.Clock();
  private serverLedMat!: THREE.MeshStandardMaterial;
  private baseZoom = 1.0;
  private targetZoom = 1.0;
  private cameraTarget = new THREE.Vector3(0, 0.4, 0.2);
  private desiredLookTarget = new THREE.Vector3(0, 0.4, 0.2);
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private onSelectAgent: (key: AgentKey | null) => void;
  private onFrameCallback?: () => void;
  private frustumSize = 10.6;
  private paused = false;
  private rafId: number | null = null;
  private tickFn: (() => void) | null = null;

  constructor(host: HTMLElement, onSelectAgent: (key: AgentKey | null) => void) {
    this.host = host;
    this.onSelectAgent = onSelectAgent;

    const w = host.clientWidth || 760;
    const h = host.clientHeight || 520;
    const aspect = w / h;

    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      60
    );
    // Classic 2.5D Isometric angle
    this.camera.position.set(11, 10.5, 11);
    this.camera.lookAt(this.cameraTarget);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0); // Transparent desktop overlay!
    host.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildOfficeDiorama();
    this.pranks = new PrankFX(this.scene, OFFICE_SPOTS.serverRack);

    // Spawn all 8 Dunder Agents characters
    (Object.keys(AGENT_PROFILES) as AgentKey[]).forEach((key) => {
      const rig = createCharacterRig(key);
      this.characters.set(key, rig);
      this.scene.add(rig.root);
    });

    window.addEventListener("resize", this.handleResize);
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("wheel", this.handleWheel, { passive: true });
  }

  private setupLights() {
    const hemi = new THREE.HemisphereLight(0xfff7ed, 0x334155, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.15);
    sun.position.set(8, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 35;
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const warmFill = new THREE.PointLight(0xfde68a, 0.45, 14);
    warmFill.position.set(-3, 3.5, -2);
    this.scene.add(warmFill);
  }

  private buildOfficeDiorama() {
    const diorama = new THREE.Group();
    this.scene.add(diorama);

    // Floating diorama base slab (warm Dunder Mifflin carpet + dark wood rim)
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.42, 8.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    rim.position.y = -0.22;
    rim.receiveShadow = true;
    diorama.add(rim);

    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 0.06, 7.8),
      new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.95 })
    );
    carpet.position.y = -0.02;
    carpet.receiveShadow = true;
    diorama.add(carpet);

    // Subtle carpet rug under the open bullpen
    const bullpenRug = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.02, 3.8),
      new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 0.98 })
    );
    bullpenRug.position.set(0.1, 0.015, 1.5);
    bullpenRug.receiveShadow = true;
    diorama.add(bullpenRug);

    // Two back diorama cutaway walls (North & West)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xebe4d6, roughness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.4, 2.35, 0.2), wallMat);
    backWall.position.set(0, 1.15, -3.95);
    backWall.receiveShadow = true;
    diorama.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.35, 8.0), wallMat);
    leftWall.position.set(-5.15, 1.15, 0);
    leftWall.receiveShadow = true;
    diorama.add(leftWall);

    // Glass partition separating Regional Manager offices (Opus & Neon)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.25,
      roughness: 0.1,
    });
    const divider = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.4, 0.06), glassMat);
    divider.position.set(0, 0.72, -1.05);
    diorama.add(divider);

    const dividerTop = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.06, 0.08), trimMat);
    dividerTop.position.set(0, 1.42, -1.05);
    diorama.add(dividerTop);

    // Whiteboard on back wall (with colorful sticky notes!)
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.05, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    board.position.set(0, 1.35, -3.82);
    diorama.add(board);

    const stickyColors = [0xfef08a, 0xfca5a5, 0x86efac, 0x93c5fd, 0xfdba74];
    for (let i = 0; i < 7; i++) {
      const sticky = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 0.02),
        new THREE.MeshStandardMaterial({ color: stickyColors[i % stickyColors.length] })
      );
      sticky.position.set(-0.85 + (i % 4) * 0.45, 1.55 - Math.floor(i / 4) * 0.35, -3.78);
      diorama.add(sticky);
    }

    // Venetian-blind window on left wall
    const winFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.15, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.25 })
    );
    winFrame.position.set(-5.02, 1.35, 1.1);
    diorama.add(winFrame);

    // Build desks & design easels for every character
    (Object.values(AGENT_PROFILES)).forEach((p) => {
      if (p.key === "banana" || p.key === "luna") {
        this.buildDesignEasel(diorama, p.deskPos[0], p.deskPos[1], p.accentHex);
      } else {
        this.buildDesk(diorama, p.deskPos[0], p.deskPos[1], p.accentHex, p.key === "opus" || p.key === "neon");
      }
    });

    // Server / Verify CI Test Rack (East side)
    this.buildServerRack(diorama, OFFICE_SPOTS.serverRack.x, OFFICE_SPOTS.serverRack.z);

    // Coffee Bar & Nap Couch (West side)
    this.buildCoffeeBar(diorama, OFFICE_SPOTS.coffeeBar.x, OFFICE_SPOTS.coffeeBar.z);
    this.buildNapCouch(diorama, OFFICE_SPOTS.napCouch.x, OFFICE_SPOTS.napCouch.z);

    // Potted office plants (for cozy Scranton vibes)
    this.buildPlant(diorama, -4.5, 3.2);
    this.buildPlant(diorama, 4.4, -3.2);
    this.buildPlant(diorama, 4.4, 3.1);
  }

  private buildDesk(
    parent: THREE.Group,
    x: number,
    z: number,
    accentHex: string,
    isManager: boolean
  ) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const woodMat = new THREE.MeshStandardMaterial({
      color: isManager ? 0x7c4a27 : 0xb08968,
      roughness: 0.72,
    });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(isManager ? 1.55 : 1.3, 0.08, 0.76),
      woodMat
    );
    top.position.y = 0.72;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const legGeo = new THREE.BoxGeometry(0.07, 0.7, 0.07);
    const lx = isManager ? 0.68 : 0.56;
    [
      [-lx, 0.35, -0.3],
      [lx, 0.35, -0.3],
      [-lx, 0.35, 0.3],
      [lx, 0.35, 0.3],
    ].forEach(([px, py, pz]) => {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(px, py, pz);
      g.add(leg);
    });

    // Monitor with subtle family-colored screen glow
    const monitorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.34, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
    );
    monitorFrame.position.set(0, 1.0, -0.14);
    monitorFrame.castShadow = true;
    g.add(monitorFrame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.28),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(accentHex),
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 0.42,
      })
    );
    screen.position.set(0, 1.0, -0.11);
    g.add(screen);

    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.14, 0.08),
      legMat
    );
    stand.position.set(0, 0.82, -0.14);
    g.add(stand);

    // Keyboard
    const kb = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.025, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    kb.position.set(0, 0.77, 0.12);
    g.add(kb);

    parent.add(g);
  }

  private buildDesignEasel(parent: THREE.Group, x: number, z: number, accentHex: string) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const wood = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.72, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.6 })
    );
    canvas.position.set(-0.2, 1.05, 0);
    canvas.rotation.z = -0.15;
    g.add(canvas);

    // Paint swatch on the easel facing the artist (+X side)
    const swatch = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(accentHex),
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 0.25,
      })
    );
    swatch.position.set(-0.15, 1.06, 0);
    swatch.rotation.y = Math.PI / 2;
    g.add(swatch);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.07), wood);
    leg.position.set(-0.28, 0.57, 0);
    g.add(leg);
    parent.add(g);
  }

  private buildServerRack(parent: THREE.Group, x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 1.75, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.35 })
    );
    body.position.y = 0.88;
    body.castShadow = true;
    g.add(body);

    this.serverLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.9,
    });
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.18), this.serverLedMat);
    ledStrip.position.set(-0.43, 0.95, 0);
    g.add(ledStrip);

    parent.add(g);
  }

  private buildCoffeeBar(parent: THREE.Group, x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.78, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 })
    );
    counter.position.y = 0.39;
    counter.castShadow = true;
    g.add(counter);

    const machine = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.42, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 })
    );
    machine.position.set(-0.08, 0.98, -0.2);
    g.add(machine);

    const carafe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.2 })
    );
    carafe.position.set(0.05, 0.88, 0.25);
    g.add(carafe);
    parent.add(g);
  }

  private buildNapCouch(parent: THREE.Group, x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const fabric = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.95 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.36, 1.45), fabric);
    seat.position.y = 0.18;
    seat.castShadow = true;
    g.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 1.45), fabric);
    back.position.set(-0.28, 0.42, 0);
    back.castShadow = true;
    g.add(back);
    parent.add(g);
  }

  private buildPlant(parent: THREE.Group, x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.32, 10),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
    );
    pot.position.y = 0.16;
    g.add(pot);

    const leaves = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.34, 0),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 })
    );
    leaves.position.y = 0.58;
    leaves.castShadow = true;
    g.add(leaves);
    parent.add(g);
  }

  setServerLed(mode: "ok" | "running" | "fail") {
    const color = mode === "fail" ? 0xef4444 : mode === "running" ? 0xf59e0b : 0x22c55e;
    this.serverLedMat.color.setHex(color);
    this.serverLedMat.emissive.setHex(color);
  }

  /** Dramatic mockumentary zoom-in on a character for Jim-stare! */
  focusCharacter(key: AgentKey | null, zoom = 1.42) {
    if (!key) {
      this.targetZoom = this.baseZoom;
      this.desiredLookTarget.set(0, 0.4, 0.2);
      return;
    }
    const rig = this.characters.get(key);
    if (!rig) return;
    this.targetZoom = zoom;
    this.desiredLookTarget.set(rig.root.position.x * 0.45, 0.65, rig.root.position.z * 0.45);
  }

  /** Projects a character's head or foot world coordinate to 2D DOM pixels */
  projectToScreen(key: AgentKey, yOffset = 1.48): { x: number; y: number } | null {
    const rig = this.characters.get(key);
    if (!rig) return null;
    const pos = rig.root.position.clone().add(new THREE.Vector3(0, yOffset, 0));
    pos.project(this.camera);
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    return {
      x: (pos.x * 0.5 + 0.5) * w,
      y: (-pos.y * 0.5 + 0.5) * h,
    };
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.rafId === null && this.tickFn) {
      this.clock.getDelta();
      this.rafId = requestAnimationFrame(this.tickFn);
    }
  }

  start(onFrame?: () => void) {
    this.onFrameCallback = onFrame;

    const tick = () => {
      if (this.paused || document.hidden) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      // Smooth mockumentary zoom & pan
      this.camera.zoom = THREE.MathUtils.lerp(this.camera.zoom, this.targetZoom, dt * 4.5);
      this.camera.updateProjectionMatrix();
      this.cameraTarget.lerp(this.desiredLookTarget, dt * 4.5);
      this.camera.lookAt(this.cameraTarget);

      this.characters.forEach((rig) => {
        updateCharacterRig(rig, dt, elapsed, this.camera.position);
      });
      this.pranks.update(dt, elapsed);
      this.renderer.render(this.scene, this.camera);
      this.onFrameCallback?.();
    };

    this.tickFn = tick;

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !this.paused && this.rafId === null) {
        this.clock.getDelta();
        this.rafId = requestAnimationFrame(tick);
      }
    });

    this.rafId = requestAnimationFrame(tick);
  }

  private handleResize = () => {
    const w = this.host.clientWidth || 760;
    const h = this.host.clientHeight || 520;
    const aspect = w / h;
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleWheel = (e: WheelEvent) => {
    this.baseZoom = THREE.MathUtils.clamp(this.baseZoom - e.deltaY * 0.0008, 0.72, 1.85);
    this.targetZoom = this.baseZoom;
  };

  private handlePointerDown = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hitMeshes = Array.from(this.characters.values()).map((c) => c.hitMesh);
    const hits = this.raycaster.intersectObjects(hitMeshes, false);
    if (hits.length > 0) {
      const key = hits[0].object.userData.agentKey as AgentKey;
      this.onSelectAgent(key);
    } else {
      this.onSelectAgent(null);
    }
  };
}

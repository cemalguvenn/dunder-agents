import * as THREE from "three";

interface FlyingFolder {
  mesh: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  progress: number;
  duration: number;
  onImpact: () => void;
}

interface PaperBit {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

interface PaperAirplane {
  mesh: THREE.Group;
  t: number;
  duration: number;
  center: THREE.Vector3;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface FloatingZzz {
  mesh: THREE.Mesh;
  velY: number;
  life: number;
  maxLife: number;
  baseX: number;
  phase: number;
}

interface CoffeePuddle {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

const MAX_PAPERS = 60;
const MAX_SMOKES = 30;
const MAX_ZZZS = 16;

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

export class PrankFX {
  private group = new THREE.Group();
  private folders: FlyingFolder[] = [];
  private papers: PaperBit[] = [];
  private airplanes: PaperAirplane[] = [];
  private smokes: SmokePuff[] = [];
  private zzzs: FloatingZzz[] = [];
  private puddles: CoffeePuddle[] = [];
  private jelloMeshes = new Map<string, THREE.Group>();
  private stickyMeshes = new Map<string, THREE.Mesh>();
  private fireDrillTimer = 0;
  private smokeSpawnAccum = 0;
  private napTimer = 0;
  private napSpawnAccum = 0;
  private napOrigin = new THREE.Vector3(-3.55, 1.35, -2.1);
  private serverRackPos: THREE.Vector3;
  private alarmLight: THREE.PointLight;

  constructor(scene: THREE.Scene, serverRackPos: THREE.Vector3) {
    this.serverRackPos = serverRackPos.clone();
    scene.add(this.group);

    this.alarmLight = new THREE.PointLight(0xff2222, 0, 7);
    this.alarmLight.position.set(serverRackPos.x, 2.3, serverRackPos.z);
    this.group.add(this.alarmLight);
  }

  /** Reviewer throws a glowing red review folder straight at the implementer's desk! */
  throwFolder(from: THREE.Vector3, to: THREE.Vector3, onImpact?: () => void) {
    const folder = new THREE.Group();
    const cover = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.05, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
    );
    const pages = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.06, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
    );
    folder.add(cover, pages);
    folder.position.copy(from).add(new THREE.Vector3(0, 1.0, 0));
    this.group.add(folder);

    const endPos = to.clone().add(new THREE.Vector3(0, 0.9, 0));
    this.folders.push({
      mesh: folder,
      start: folder.position.clone(),
      end: endPos,
      progress: 0,
      duration: 0.68,
      onImpact: () => {
        this.spawnPaperBurst(endPos);
        onImpact?.();
      },
    });
  }

  private spawnPaperBurst(origin: THREE.Vector3) {
    const count = Math.min(14, Math.max(0, MAX_PAPERS - this.papers.length));
    for (let i = 0; i < count; i++) {
      const geo = new THREE.PlaneGeometry(0.18, 0.24);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.8,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin);
      this.group.add(m);
      this.papers.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.2,
          1.3 + Math.random() * 1.9,
          (Math.random() - 0.5) * 3.2
        ),
        spin: new THREE.Vector3(
          Math.random() * 8,
          Math.random() * 8,
          Math.random() * 8
        ),
        life: 2.8 + Math.random() * 0.9,
      });
    }
  }

  /** Colorful confetti cannon burst on DONE! */
  spawnConfetti(origin: THREE.Vector3) {
    const colors = [0xf59e0b, 0x38bdf8, 0x22c55e, 0xec4899, 0xa855f7, 0xfef08a];
    const count = Math.min(28, Math.max(0, MAX_PAPERS - this.papers.length));
    for (let i = 0; i < count; i++) {
      const geo = new THREE.PlaneGeometry(0.13, 0.13);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
        roughness: 0.4,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(new THREE.Vector3(0, 1.35, 0));
      this.group.add(m);
      this.papers.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.4,
          2.2 + Math.random() * 2.4,
          (Math.random() - 0.5) * 4.4
        ),
        spin: new THREE.Vector3(
          Math.random() * 12,
          Math.random() * 12,
          Math.random() * 12
        ),
        life: 3.4 + Math.random() * 1.2,
      });
    }
  }

  /** Drops the iconic translucent lime Jell-O with a stapler trapped inside onto a desk! */
  placeJelloStapler(agentKey: string, deskPos: [number, number]) {
    if (this.jelloMeshes.has(agentKey)) return;

    const jelloGroup = new THREE.Group();
    const jello = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.22, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0x84cc16,
        transparent: true,
        opacity: 0.75,
        roughness: 0.12,
        transmission: 0.35,
      })
    );
    jello.position.y = 0.11;

    const stapler = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.06, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 })
    );
    stapler.position.y = 0.09;
    stapler.rotation.y = 0.4;

    jelloGroup.add(jello, stapler);
    jelloGroup.position.set(deskPos[0] + 0.42, 0.78, deskPos[1] + 0.12);
    this.group.add(jelloGroup);
    this.jelloMeshes.set(agentKey, jelloGroup);
  }

  clearJelloStapler(agentKey: string) {
    const g = this.jelloMeshes.get(agentKey);
    if (g) {
      this.group.remove(g);
      disposeObject(g);
      this.jelloMeshes.delete(agentKey);
    }
  }

  /** Slaps a bright yellow/red "FIX ME" sticky note right over an agent's monitor! */
  stickNoteOnMonitor(agentKey: string, deskPos: [number, number]) {
    if (this.stickyMeshes.has(agentKey)) return;
    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.22,
        roughness: 0.7,
      })
    );
    note.position.set(deskPos[0] + 0.08, 1.03, deskPos[1] - 0.09);
    note.rotation.z = -0.14;
    this.group.add(note);
    this.stickyMeshes.set(agentKey, note);
  }

  clearStickyNote(agentKey: string) {
    const m = this.stickyMeshes.get(agentKey);
    if (m) {
      this.group.remove(m);
      disposeObject(m);
      this.stickyMeshes.delete(agentKey);
    }
  }

  /** Spills a dark coffee puddle on the carpet next to an agent's desk! */
  spillCoffee(pos: THREE.Vector3) {
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 18),
      new THREE.MeshStandardMaterial({
        color: 0x3b1d0a,
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.88,
      })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(pos.x + 0.35, 0.025, pos.z + 0.25);
    puddle.scale.set(0.1, 0.1, 1);
    this.group.add(puddle);
    this.puddles.push({ mesh: puddle, life: 9.0, maxLife: 9.0 });
  }

  /** Floating sleep particles over the nap couch when quota runs out! */
  startQuotaNapParticles(origin: THREE.Vector3, durationSec = 7.5) {
    this.napOrigin.copy(origin).add(new THREE.Vector3(0, 1.25, 0));
    this.napTimer = Math.max(this.napTimer, durationSec);
  }

  /** Triggers server-rack smoke & red spinning alarm for Verify FAIL! */
  triggerFireDrill(durationSec = 5.0) {
    this.fireDrillTimer = Math.max(this.fireDrillTimer, durationSec);
  }

  /** Launches a celebratory paper airplane circling the office on DONE! */
  launchPaperAirplane(origin: THREE.Vector3) {
    const plane = new THREE.Group();
    const shape = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, 0.28, -0.18, 0, -0.18, 0, 0.06, -0.12,
      0, 0, 0.28, 0, 0.06, -0.12, 0.18, 0, -0.18,
    ]);
    shape.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(
      shape,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.4,
      })
    );
    plane.add(mesh);
    plane.position.copy(origin).add(new THREE.Vector3(0, 1.3, 0));
    this.group.add(plane);

    this.airplanes.push({
      mesh: plane,
      t: 0,
      duration: 4.2,
      center: new THREE.Vector3(0, 2.2, 0),
    });
  }

  update(dt: number, elapsed: number) {
    // 1. Flying red folders
    for (let i = this.folders.length - 1; i >= 0; i--) {
      const f = this.folders[i];
      f.progress += dt / f.duration;
      if (f.progress >= 1) {
        this.group.remove(f.mesh);
        disposeObject(f.mesh);
        f.onImpact();
        this.folders.splice(i, 1);
      } else {
        const p = f.progress;
        f.mesh.position.lerpVectors(f.start, f.end, p);
        f.mesh.position.y += Math.sin(p * Math.PI) * 1.9;
        f.mesh.rotation.x += dt * 11;
        f.mesh.rotation.z += dt * 7;
      }
    }

    // 2. Fluttering paper bits & confetti
    for (let i = this.papers.length - 1; i >= 0; i--) {
      const p = this.papers[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        disposeObject(p.mesh);
        this.papers.splice(i, 1);
      } else {
        p.vel.y -= 3.2 * dt;
        p.vel.x *= 0.985;
        p.vel.z *= 0.985;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.03) {
          p.mesh.position.y = 0.03;
          p.vel.set(0, 0, 0);
        } else {
          p.mesh.rotation.x += p.spin.x * dt;
          p.mesh.rotation.y += p.spin.y * dt;
        }
      }
    }

    // 3. Wobbly Jell-O staplers
    this.jelloMeshes.forEach((g) => {
      const wobble = 1 + Math.sin(elapsed * 9) * 0.045;
      g.scale.set(wobble, 1 / wobble, wobble);
    });

    // 4. Expanding & fading coffee puddles
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const c = this.puddles[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.group.remove(c.mesh);
        disposeObject(c.mesh);
        this.puddles.splice(i, 1);
      } else {
        const grown = Math.min(1, (c.maxLife - c.life) * 3.5);
        c.mesh.scale.set(grown, grown * 0.82, 1);
        const fade = Math.min(1, c.life / 1.5);
        (c.mesh.material as THREE.MeshStandardMaterial).opacity = 0.88 * fade;
      }
    }

    // 5. Floating Zzz sleep bubbles
    if (this.napTimer > 0) {
      this.napTimer -= dt;
      this.napSpawnAccum += dt;
      if (this.napSpawnAccum > 0.55 && this.zzzs.length < MAX_ZZZS) {
        this.napSpawnAccum = 0;
        const zMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.14, 0.14),
          new THREE.MeshStandardMaterial({
            color: 0x818cf8,
            emissive: 0x6366f1,
            emissiveIntensity: 0.5,
            transparent: true,
            opacity: 0.85,
          })
        );
        zMesh.position.copy(this.napOrigin);
        this.group.add(zMesh);
        this.zzzs.push({
          mesh: zMesh,
          velY: 0.72,
          life: 2.2,
          maxLife: 2.2,
          baseX: this.napOrigin.x,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    for (let i = this.zzzs.length - 1; i >= 0; i--) {
      const z = this.zzzs[i];
      z.life -= dt;
      if (z.life <= 0) {
        this.group.remove(z.mesh);
        disposeObject(z.mesh);
        this.zzzs.splice(i, 1);
      } else {
        z.mesh.position.y += z.velY * dt;
        z.mesh.position.x = z.baseX + Math.sin(elapsed * 3.5 + z.phase) * 0.22;
        z.mesh.rotation.y += dt * 2.2;
        const ratio = z.life / z.maxLife;
        z.mesh.scale.setScalar(0.6 + (1 - ratio) * 0.9);
        (z.mesh.material as THREE.MeshStandardMaterial).opacity = ratio * 0.85;
      }
    }

    // 6. Fire drill smoke & red alarm light
    if (this.fireDrillTimer > 0) {
      this.fireDrillTimer -= dt;
      this.alarmLight.intensity = 2.6 + Math.sin(elapsed * 16) * 2.2;
      this.smokeSpawnAccum += dt;
      if (this.smokeSpawnAccum > 0.14 && this.smokes.length < MAX_SMOKES) {
        this.smokeSpawnAccum = 0;
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({
            color: Math.random() > 0.3 ? 0x64748b : 0xf97316,
            transparent: true,
            opacity: 0.72,
            roughness: 1,
          })
        );
        puff.position.set(
          this.serverRackPos.x + (Math.random() - 0.5) * 0.4,
          1.75,
          this.serverRackPos.z + (Math.random() - 0.5) * 0.3
        );
        this.group.add(puff);
        this.smokes.push({
          mesh: puff,
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.15, (Math.random() - 0.5) * 0.4),
          life: 1.5,
          maxLife: 1.5,
        });
      }
    } else {
      this.alarmLight.intensity = 0;
    }

    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        disposeObject(s.mesh);
        this.smokes.splice(i, 1);
      } else {
        s.mesh.position.addScaledVector(s.vel, dt);
        const ratio = s.life / s.maxLife;
        s.mesh.scale.setScalar(1 + (1 - ratio) * 1.4);
        (s.mesh.material as THREE.MeshStandardMaterial).opacity = ratio * 0.65;
      }
    }

    // 7. Paper airplanes
    for (let i = this.airplanes.length - 1; i >= 0; i--) {
      const a = this.airplanes[i];
      a.t += dt;
      if (a.t >= a.duration) {
        this.group.remove(a.mesh);
        disposeObject(a.mesh);
        this.airplanes.splice(i, 1);
      } else {
        const angle = a.t * 2.4;
        const radius = 3.2;
        const nx = a.center.x + Math.cos(angle) * radius;
        const nz = a.center.z + Math.sin(angle) * radius * 0.7;
        const ny = a.center.y + Math.sin(a.t * 3.5) * 0.35;
        a.mesh.lookAt(nx, ny, nz);
        a.mesh.position.set(nx, ny, nz);
      }
    }
  }
}

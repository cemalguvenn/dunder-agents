import * as THREE from "three";
import { AgentKey, AgentProfile, AGENT_PROFILES } from "../types";

export interface CharacterRig {
  key: AgentKey;
  profile: AgentProfile;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  hitMesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  homePos: THREE.Vector3;
  facingYaw: number;
  phase: number;
  status:
    | "idle"
    | "walking"
    | "typing"
    | "reviewing"
    | "verifying"
    | "panicking"
    | "napping"
    | "jim_stare"
    | "celebrating";
}

export function createCharacterRig(key: AgentKey): CharacterRig {
  const profile = AGENT_PROFILES[key];
  const root = new THREE.Group();
  root.userData.agentKey = key;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Subtle ground shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.32, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.28,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: profile.shirtColor, roughness: 0.72 });
  const tieMat = new THREE.MeshStandardMaterial({ color: profile.tieColor, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: profile.skinColor, roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: profile.hairColor, roughness: 0.9 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  // Legs
  const legGeo = new THREE.BoxGeometry(0.14, 0.34, 0.14);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.1, 0.17, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.1, 0.17, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // Torso (dress shirt)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.24), shirtMat);
  torso.position.set(0, 0.58, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Tie
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.32, 0.03), tieMat);
  tie.position.set(0, 0.58, 0.13);
  bodyGroup.add(tie);

  // Arms (pivoting at shoulder)
  const armGeo = new THREE.BoxGeometry(0.11, 0.36, 0.11);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.76, 0);
  const leftArmMesh = new THREE.Mesh(armGeo, shirtMat);
  leftArmMesh.position.y = -0.15;
  leftArmMesh.castShadow = true;
  leftArm.add(leftArmMesh);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.76, 0);
  const rightArmMesh = new THREE.Mesh(armGeo, shirtMat);
  rightArmMesh.position.y = -0.15;
  rightArmMesh.castShadow = true;
  rightArm.add(rightArmMesh);
  bodyGroup.add(rightArm);

  // Co-Managers hold a tiny coffee mug in right hand!
  if (key === "opus" || key === "neon") {
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.05, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.4 })
    );
    mug.position.set(0, -0.34, 0.08);
    rightArm.add(mug);
  }

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.86, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.34), skinMat);
  head.position.y = 0.18;
  head.castShadow = true;
  headGroup.add(head);

  // Hair cap
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.13, 0.37), hairMat);
  hair.position.set(0, 0.34, -0.01);
  hair.castShadow = true;
  headGroup.add(hair);

  // Eyes
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.05, 0.03);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.08, 0.2, 0.17);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.08, 0.2, 0.17);
  headGroup.add(rightEye);

  // Glasses for Dwight-energy Sol & ruthless Carbon!
  if (key === "sol" || key === "carbon") {
    const frameMat = new THREE.MeshStandardMaterial({
      color: key === "carbon" ? 0xef4444 : 0x1e293b,
      roughness: 0.3,
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.03), frameMat);
    bridge.position.set(0, 0.21, 0.185);
    headGroup.add(bridge);
  }

  // Invisible generous hit cylinder for easy clicking
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 1.35, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.68;
  hitMesh.userData.agentKey = key;
  root.add(hitMesh);

  const isArtist = key === "banana" || key === "luna";
  const homePos = isArtist
    ? new THREE.Vector3(profile.deskPos[0] + 0.42, 0, profile.deskPos[1])
    : new THREE.Vector3(profile.deskPos[0], 0, profile.deskPos[1] + 0.55);
  root.position.copy(homePos);
  root.rotation.y = profile.deskFacing;

  return {
    key,
    profile,
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    hitMesh,
    targetPos: homePos.clone(),
    homePos,
    facingYaw: profile.deskFacing,
    phase: Math.random() * Math.PI * 2,
    status: "idle",
  };
}

export function updateCharacterRig(
  rig: CharacterRig,
  dt: number,
  elapsed: number,
  cameraWorldPos: THREE.Vector3
) {
  const speed = 2.6;
  const dx = rig.targetPos.x - rig.root.position.x;
  const dz = rig.targetPos.z - rig.root.position.z;
  const dist = Math.hypot(dx, dz);

  let isWalking = false;
  if (dist > 0.06) {
    isWalking = true;
    const step = Math.min(dist, speed * dt);
    rig.root.position.x += (dx / dist) * step;
    rig.root.position.z += (dz / dist) * step;
    const moveYaw = Math.atan2(dx, dz);
    rig.root.rotation.y = lerpAngle(rig.root.rotation.y, moveYaw, Math.min(1, dt * 10));
  } else {
    let desiredYaw = rig.facingYaw;
    if (rig.status === "jim_stare") {
      // Turn dead-on toward the isometric camera for the iconic Office stare!
      desiredYaw = Math.atan2(
        cameraWorldPos.x - rig.root.position.x,
        cameraWorldPos.z - rig.root.position.z
      );
    }
    rig.root.rotation.y = lerpAngle(rig.root.rotation.y, desiredYaw, Math.min(1, dt * 8));
  }

  // Reset base transforms smoothly
  rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(rig.bodyGroup.rotation.x, 0, dt * 8);
  rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(rig.bodyGroup.rotation.z, 0, dt * 8);
  rig.headGroup.rotation.y = THREE.MathUtils.lerp(rig.headGroup.rotation.y, 0, dt * 8);

  const t = elapsed + rig.phase;

  if (isWalking) {
    const stride = Math.sin(t * 11);
    rig.leftLeg.rotation.x = stride * 0.65;
    rig.rightLeg.rotation.x = -stride * 0.65;
    rig.leftArm.rotation.x = -stride * 0.55;
    rig.rightArm.rotation.x = stride * 0.55;
    rig.bodyGroup.position.y = Math.abs(stride) * 0.06;
    return;
  }

  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.bodyGroup.position.y = 0;

  switch (rig.status) {
    case "typing": {
      const fast = Math.sin(t * 20);
      rig.leftArm.rotation.x = -1.15 + fast * 0.22;
      rig.rightArm.rotation.x = -1.15 - fast * 0.22;
      rig.headGroup.rotation.x = 0.14 + Math.sin(t * 6) * 0.04;
      break;
    }
    case "reviewing": {
      rig.leftArm.rotation.x = -0.8;
      rig.rightArm.rotation.x = -1.25;
      rig.headGroup.rotation.y = Math.sin(t * 2.5) * 0.28;
      rig.headGroup.rotation.x = 0.08;
      break;
    }
    case "verifying": {
      rig.leftArm.rotation.x = -0.5;
      rig.rightArm.rotation.x = -0.9 + Math.sin(t * 7) * 0.2;
      rig.bodyGroup.position.y = Math.abs(Math.sin(t * 4)) * 0.04;
      break;
    }
    case "panicking": {
      // "EVERYBODY STAY CALM!" arms waving in the air
      rig.leftArm.rotation.x = -2.6 + Math.sin(t * 18) * 0.45;
      rig.rightArm.rotation.x = -2.6 - Math.sin(t * 18) * 0.45;
      rig.bodyGroup.position.y = Math.abs(Math.sin(t * 14)) * 0.16;
      break;
    }
    case "napping": {
      rig.bodyGroup.rotation.x = 0.38;
      rig.headGroup.rotation.x = 0.35 + Math.sin(t * 1.8) * 0.06;
      rig.leftArm.rotation.x = -0.2;
      rig.rightArm.rotation.x = -0.2;
      break;
    }
    case "jim_stare": {
      // Deadpan stillness + slight eyebrow-raise tilt
      rig.leftArm.rotation.x = -0.15;
      rig.rightArm.rotation.x = -0.15;
      rig.headGroup.rotation.x = -0.05;
      rig.headGroup.rotation.z = 0.06;
      break;
    }
    case "celebrating": {
      rig.leftArm.rotation.x = -2.7;
      rig.rightArm.rotation.x = -2.7;
      rig.bodyGroup.position.y = Math.abs(Math.sin(t * 10)) * 0.22;
      break;
    }
    default: {
      // Idle gentle breathing
      rig.leftArm.rotation.x = Math.sin(t * 1.6) * 0.07;
      rig.rightArm.rotation.x = -Math.sin(t * 1.6) * 0.07;
      rig.headGroup.rotation.x = Math.sin(t * 1.2) * 0.04;
      rig.headGroup.rotation.z = 0;
      break;
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

(function (window) {
  "use strict";

  function createChocolatCuffMotion(root, THREE) {
    var namedBones = new Map();
    root.traverse(function (bone) {
      if (!bone.isBone) return;
      var match = /^(Reditura_hand_String_00[1-7]_[LR])(?:\$.*)?$/.exec(bone.name);
      if (match) namedBones.set(match[1], bone);
    });

    var chains = ["L", "R"].map(function (side) {
      var bones = Array.from({ length: 7 }, function (_, index) {
        return namedBones.get("Reditura_hand_String_00" + (index + 1) + "_" + side);
      });
      if (bones.some(function (bone, index) { return !bone || (index > 0 && bone.parent !== bones[index - 1]); })) return null;
      var joints = bones.slice(0, -1).map(function (bone, index) {
        var offset = bones[index + 1].position;
        return {
          bone: bone,
          rest: bone.quaternion.clone(),
          axis: offset.clone().normalize().applyQuaternion(bone.quaternion),
          length: offset.length()
        };
      });
      return {
        joints: joints,
        root: bones[0],
        points: bones.map(function () { return new THREE.Vector3(); }),
        previous: bones.map(function () { return new THREE.Vector3(); }),
        anchor: new THREE.Vector3(),
        scale: 0
      };
    });
    if (chains.some(function (chain) { return !chain; })) return null;

    var anchor = new THREE.Vector3();
    var scale = new THREE.Vector3();
    var delta = new THREE.Vector3();
    var velocity = new THREE.Vector3();
    var position = new THREE.Vector3();
    var parentInverse = new THREE.Quaternion();
    var rotation = new THREE.Quaternion();

    function reset(chain, size) {
      chain.scale = size;
      chain.points[0].copy(anchor);
      chain.previous[0].copy(anchor);
      chain.anchor.copy(anchor);
      chain.joints.forEach(function (joint, index) {
        var tip = chain.points[index + 1].copy(chain.points[index]);
        tip.y -= joint.length * size;
        chain.previous[index + 1].copy(tip);
      });
    }

    function simulate(chain, dt) {
      var steps = Math.max(1, Math.ceil(dt * 120));
      var step = dt / steps;
      var retain = Math.exp(-8.5 * step);
      var gravity = 9.81 * step * step;
      var points = chain.points;
      var previous = chain.previous;
      var joints = chain.joints;

      for (var substep = 1; substep <= steps; substep++) {
        points[0].lerpVectors(chain.anchor, anchor, substep / steps);
        for (var tip = 1; tip < points.length; tip++) {
          position.copy(points[tip]);
          velocity.copy(position).sub(previous[tip]).multiplyScalar(retain);
          points[tip].add(velocity);
          points[tip].y -= gravity;
          previous[tip].copy(position);
        }

        for (var pass = 0; pass < 4; pass++) {
          for (var link = 0; link < joints.length; link++) {
            delta.copy(points[link + 1]).sub(points[link]);
            var distance = delta.length();
            if (distance < 1e-8) continue;
            var excess = (distance - joints[link].length * chain.scale) / distance;
            delta.multiplyScalar(link === 0 ? excess : excess * 0.5);
            points[link + 1].sub(delta);
            if (link > 0) points[link].add(delta);
          }
        }

        for (var index = 0; index < joints.length; index++) {
          delta.copy(points[index + 1]).sub(points[index]);
          if (delta.lengthSq() < 1e-16) delta.set(0, -1, 0);
          delta.setLength(joints[index].length * chain.scale);
          points[index + 1].copy(points[index]).add(delta);
        }
      }
      chain.anchor.copy(anchor);
    }

    return function updateCuffs(seconds) {
      var dt = Math.min(Math.max(seconds, 0), 0.06);
      chains.forEach(function (chain) {
        chain.root.getWorldPosition(anchor);
        var size = chain.root.getWorldScale(scale).y;
        if (Math.abs(size - chain.scale) > 1e-5 || anchor.distanceToSquared(chain.anchor) > 0.16) {
          reset(chain, size);
        } else if (dt > 0) {
          simulate(chain, dt);
        }

        chain.joints.forEach(function (joint, index) {
          joint.bone.parent.getWorldQuaternion(parentInverse).invert();
          delta.copy(chain.points[index + 1]).sub(chain.points[index]).normalize().applyQuaternion(parentInverse);
          joint.bone.quaternion.copy(rotation.setFromUnitVectors(joint.axis, delta)).multiply(joint.rest);
        });
      });
    };
  }

  window.createChocolatCuffMotion = createChocolatCuffMotion;
})(window);
